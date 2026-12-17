import type { PluginSecretStore } from "@/features/plugins/secret-store";
import type {
  PluginApiChunk,
  PluginApiInput,
  PluginApiOutput,
  PluginStreamResult,
} from "@/features/plugins/types";
import type { PluginFetchAdapter } from "@/lib/platform/types";
import {
  PLUGIN_STREAM_CHUNK_MAX_BYTES,
  PluginApiError,
  utf8ByteLength,
} from "@/plugin-sdk/protocol";

type FetchChunk = PluginApiChunk<"network.fetch">;
type FetchOutput = PluginApiOutput<"network.fetch">;

export interface PluginFetchContext {
  pluginId: string;
  store: PluginSecretStore;
  fetch: PluginFetchAdapter;
  signal?: AbortSignal;
}

function invalidParams(message: string): PluginApiError {
  return new PluginApiError({ code: "invalid-params", message });
}

interface RawUrlParts {
  prefix: string;
  authority: string;
  path: string;
  query: string | null;
  fragment: string;
}

function splitRawUrl(raw: string): RawUrlParts | null {
  const hashIndex = raw.indexOf("#");
  const fragment = hashIndex >= 0 ? raw.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? raw.slice(0, hashIndex) : raw;
  const queryIndex = withoutHash.indexOf("?");
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : null;
  const beforeQuery = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const colonIndex = beforeQuery.indexOf(":");
  if (colonIndex < 0) return null;
  const afterScheme = beforeQuery.slice(colonIndex + 1);
  let prefix: string;
  let authority = "";
  let path: string;
  if (afterScheme.startsWith("//")) {
    prefix = beforeQuery.slice(0, colonIndex + 3);
    const rest = afterScheme.slice(2);
    const slashIndex = rest.indexOf("/");
    if (slashIndex < 0) {
      authority = rest;
      path = "";
    } else {
      authority = rest.slice(0, slashIndex);
      path = rest.slice(slashIndex);
    }
  } else {
    prefix = beforeQuery.slice(0, colonIndex + 1);
    path = afterScheme;
  }
  return { prefix, authority, path, query, fragment };
}

function urlFromParts(parts: RawUrlParts): string {
  const query = parts.query === null ? "" : `?${parts.query}`;
  return `${parts.prefix}${parts.authority}${parts.path}${query}${parts.fragment}`;
}

function fixedParts(url: string): string | null {
  try {
    const parsed = new URL(url);
    return [parsed.protocol, parsed.username, parsed.password, parsed.host, parsed.hash].join("\n");
  } catch {
    return null;
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function placeholderMatcher(placeholders: string[]): RegExp {
  return new RegExp(placeholders.map(escapeRegExp).join("|"), "g");
}

const PCHAR = /^[A-Za-z0-9\-._~!$&'()*+,;=:@]$/;

function encodePathValue(value: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(value)) {
    const char = String.fromCharCode(byte);
    if (byte < 0x80 && PCHAR.test(char)) {
      out += char;
    } else {
      out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    }
  }
  return out;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function networkError(url: string): PluginApiError {
  return new PluginApiError({ code: "network-error", message: `Could not fetch ${hostOf(url)}` });
}

async function buildHeaders(
  params: PluginApiInput<"network.fetch">,
  { pluginId, store }: PluginFetchContext
): Promise<Headers> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(params.headers ?? {})) headers.set(name, value);
  for (const [headerName, secretName] of Object.entries(params.secretHeaders ?? {})) {
    if (headers.has(headerName)) {
      throw invalidParams(`Header ${headerName} is already set, so it cannot name a secret`);
    }
    const value = await store.read(pluginId, secretName);
    if (value === null) throw invalidParams(`secret ${secretName} is not set`);
    headers.set(headerName, value);
  }
  return headers;
}

function serializedCost(text: string, index: number): { bytes: number; width: number } {
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
    const next = text.charCodeAt(index + 1);
    if (next >= 0xdc00 && next <= 0xdfff) return { bytes: 4, width: 2 };
  }
  if (code >= 0xd800 && code <= 0xdfff) return { bytes: 6, width: 1 };
  if (code === 0x22 || code === 0x5c) return { bytes: 2, width: 1 };
  if (code < 0x20) {
    if (code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) {
      return { bytes: 2, width: 1 };
    }
    return { bytes: 6, width: 1 };
  }
  if (code < 0x80) return { bytes: 1, width: 1 };
  if (code < 0x800) return { bytes: 2, width: 1 };
  return { bytes: 3, width: 1 };
}

const CHUNK_ENVELOPE_BYTES = utf8ByteLength(JSON.stringify({ text: "" }));

function splitChunk(text: string): string[] {
  if (text.length === 0) return [];
  const budget = PLUGIN_STREAM_CHUNK_MAX_BYTES - CHUNK_ENVELOPE_BYTES;
  const parts: string[] = [];
  let start = 0;
  let bytes = 0;
  let index = 0;
  while (index < text.length) {
    const { bytes: size, width } = serializedCost(text, index);
    if (bytes + size > budget) {
      parts.push(text.slice(start, index));
      start = index;
      bytes = 0;
    }
    bytes += size;
    index += width;
  }
  parts.push(text.slice(start));
  return parts;
}

function readHeaders(headers: Headers, restore: (text: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    out[name] = restore(value);
  });
  return out;
}

function bytesChunks(bytes: Uint8Array): ArrayBuffer[] {
  const chunks: ArrayBuffer[] = [];
  for (let start = 0; start < bytes.byteLength; start += PLUGIN_STREAM_CHUNK_MAX_BYTES) {
    const end = Math.min(start + PLUGIN_STREAM_CHUNK_MAX_BYTES, bytes.byteLength);
    const buffer = new ArrayBuffer(end - start);
    new Uint8Array(buffer).set(bytes.subarray(start, end));
    chunks.push(buffer);
  }
  return chunks;
}

function bodyOf(
  response: Response,
  controller: AbortController,
  url: string,
  responseType: "text" | "arrayBuffer"
): AsyncIterable<FetchChunk> {
  const stream = response.body;
  return {
    [Symbol.asyncIterator](): AsyncIterator<FetchChunk> {
      if (!stream) {
        return { next: () => Promise.resolve({ done: true, value: undefined }) };
      }
      const reader = stream.getReader();
      const binary = responseType === "arrayBuffer";
      const decoder = binary ? null : new TextDecoder();
      let queue: (string | ArrayBuffer)[] = [];
      let ended = false;

      return {
        async next(): Promise<IteratorResult<FetchChunk>> {
          while (queue.length === 0) {
            if (ended) return { done: true, value: undefined };
            let step: ReadableStreamReadResult<Uint8Array>;
            try {
              step = await reader.read();
            } catch {
              throw networkError(url);
            }
            if (step.done) {
              ended = true;
              queue = binary ? [] : splitChunk(decoder!.decode());
            } else if (binary) {
              queue = bytesChunks(step.value);
            } else {
              queue = splitChunk(decoder!.decode(step.value, { stream: true }));
            }
          }
          const piece = queue.shift() as string | ArrayBuffer;
          return {
            done: false,
            value: typeof piece === "string" ? { text: piece } : { bytes: piece },
          };
        },
        async return(): Promise<IteratorResult<FetchChunk>> {
          ended = true;
          controller.abort();
          try {
            await reader.cancel();
          } catch {}
          return { done: true, value: undefined };
        },
      };
    },
  };
}

function linkSignal(external: AbortSignal | undefined, controller: AbortController): void {
  if (!external) return;
  if (external.aborted) {
    controller.abort();
    return;
  }
  external.addEventListener("abort", () => controller.abort(), { once: true });
}

function redirectRefused(): PluginApiError {
  return new PluginApiError({ code: "network-error", message: "redirect refused" });
}

function isRedirect(status: number): boolean {
  return status >= 300 && status <= 399 && status !== 304;
}

export async function pluginFetch(
  params: PluginApiInput<"network.fetch">,
  context: PluginFetchContext
): Promise<PluginStreamResult<FetchOutput, FetchChunk>> {
  const headers = await buildHeaders(params, context);
  const placeholderEntries = Object.entries(params.secretPlaceholders ?? {});
  let requestUrl = params.url;
  let requestBody = params.body;
  let restore = (text: string): string => text;
  if (placeholderEntries.length > 0) {
    for (const [placeholder] of placeholderEntries) {
      if (placeholder.length === 0) throw invalidParams("Secret placeholder cannot be empty");
    }
    for (const [placeholder] of placeholderEntries) {
      for (const [other] of placeholderEntries) {
        if (other !== placeholder && placeholder.includes(other)) {
          throw invalidParams(`Secret placeholder ${other} cannot be contained in ${placeholder}`);
        }
      }
    }
    const parts = splitRawUrl(params.url);
    if (!parts) throw invalidParams("Invalid URL");
    for (const [placeholder] of placeholderEntries) {
      if (
        parts.prefix.includes(placeholder) ||
        parts.authority.includes(placeholder) ||
        parts.fragment.includes(placeholder)
      ) {
        throw invalidParams(
          `Secret placeholder ${placeholder} is not allowed in the URL scheme, host, or fragment`
        );
      }
    }
    const rawBody = params.body ?? "";
    for (const [placeholder] of placeholderEntries) {
      if (
        !parts.path.includes(placeholder) &&
        !(parts.query ?? "").includes(placeholder) &&
        !rawBody.includes(placeholder)
      ) {
        throw invalidParams(`Secret placeholder ${placeholder} does not appear in the URL or body`);
      }
    }
    const placeholderOnly = placeholderMatcher(
      placeholderEntries.map(([placeholder]) => placeholder)
    );
    const withSentinel = (sentinel: string): string =>
      urlFromParts({
        ...parts,
        path: parts.path.replace(placeholderOnly, sentinel),
        query: parts.query === null ? null : parts.query.replace(placeholderOnly, sentinel),
      });
    const sentinelA = fixedParts(withSentinel("a"));
    if (sentinelA === null || sentinelA !== fixedParts(withSentinel("b"))) {
      throw invalidParams("Secret placeholder is not allowed outside the URL path and query");
    }
    const replacements = new Map<string, string>();
    for (const [placeholder, secretName] of placeholderEntries) {
      const value = await context.store.read(context.pluginId, secretName);
      if (value === null) throw invalidParams(`secret ${secretName} is not set`);
      replacements.set(placeholder, value);
    }
    const matcher = placeholderMatcher([...replacements.keys()]);
    const substitute = (text: string, transform: (value: string) => string): string =>
      text.replace(matcher, (match) => transform(replacements.get(match) as string));
    parts.path = substitute(parts.path, encodePathValue);
    if (parts.query !== null) parts.query = substitute(parts.query, encodeURIComponent);
    requestUrl = urlFromParts(parts);
    if (requestBody !== undefined) {
      requestBody = substitute(requestBody, (value) => value);
    }
    let original: URL;
    try {
      original = new URL(params.url);
    } catch {
      throw invalidParams("Invalid URL");
    }
    let substituted: URL;
    try {
      substituted = new URL(requestUrl);
    } catch {
      throw invalidParams("Invalid URL after secret substitution");
    }
    if (
      substituted.origin !== original.origin ||
      substituted.username !== original.username ||
      substituted.password !== original.password
    ) {
      throw invalidParams("Secret placeholder changed the URL origin");
    }
    const valueToPlaceholder = new Map<string, string>();
    const byValue = [...replacements.entries()]
      .flatMap(([placeholder, value]): [string, string][] => [
        [placeholder, value],
        [placeholder, encodePathValue(value)],
        [placeholder, encodeURIComponent(value)],
      ])
      .sort((a, b) => b[1].length - a[1].length);
    for (const [placeholder, value] of byValue) {
      if (value.length > 0 && !valueToPlaceholder.has(value.toLowerCase())) {
        valueToPlaceholder.set(value.toLowerCase(), placeholder);
      }
    }
    if (valueToPlaceholder.size > 0) {
      const restoreMatcher = new RegExp(
        placeholderMatcher([...valueToPlaceholder.keys()]).source,
        "gi"
      );
      restore = (text: string): string =>
        text.replace(
          restoreMatcher,
          (match) => valueToPlaceholder.get(match.toLowerCase()) as string
        );
    }
  }
  const controller = new AbortController();
  linkSignal(context.signal, controller);

  let response: Response;
  try {
    response = await context.fetch(requestUrl, {
      method: params.method ?? "GET",
      headers,
      body: requestBody,
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    throw networkError(params.url);
  }

  if (isRedirect(response.status)) {
    controller.abort();
    try {
      await response.body?.cancel();
    } catch {}
    throw redirectRefused();
  }

  return {
    result: {
      status: response.status,
      statusText: restore(response.statusText),
      headers: readHeaders(response.headers, restore),
    },
    body: bodyOf(response, controller, params.url, params.responseType ?? "text"),
  };
}
