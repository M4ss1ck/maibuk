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

function readHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    out[name] = value;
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
  const controller = new AbortController();
  linkSignal(context.signal, controller);

  let response: Response;
  try {
    response = await context.fetch(params.url, {
      method: params.method ?? "GET",
      headers,
      body: params.body,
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
      statusText: response.statusText,
      headers: readHeaders(response.headers),
    },
    body: bodyOf(response, controller, params.url, params.responseType ?? "text"),
  };
}
