import {
  PLUGIN_API_BLOB_METHODS,
  PLUGIN_API_METHODS,
  PLUGIN_API_STREAMING_METHODS,
  type PluginApi,
  type PluginApiEventId,
  type PluginApiEvents,
} from "@/plugin-sdk/api.generated";
import {
  type CanvasReferenceSourceResolution,
  type CanvasReferenceSourceRow,
  type EndpointAnswer,
  type EndpointRequest,
  type HostToPluginMessage,
  PLUGIN_CANVAS_REFERENCE_LIST_REQUEST,
  PLUGIN_CANVAS_REFERENCE_OPEN_REQUEST,
  PLUGIN_CANVAS_REFERENCE_RESOLVE_REQUEST,
  PLUGIN_ENDPOINT_REQUEST,
  PLUGIN_FRAME_MESSAGE,
  PLUGIN_MESSAGE_MAX_BYTES,
  PLUGIN_STREAM_CHUNK_MAX_BYTES,
  PLUGIN_TOOL_CALL_REQUEST,
  PluginApiError,
  type PluginApiErrorData,
  type PluginFrame,
  type PluginFrameMessage,
  type PluginMessagePort,
  type PluginStartReason,
  type PluginToHostMessage,
  type PendingReplies,
  type PluginStreamListener,
  base64ToBytes,
  bytesToBase64,
  isPluginInitMessage,
  messageTooLarge,
  utf8ByteLength,
} from "@/plugin-sdk/protocol";

export * from "@/plugin-sdk/api.generated";
export * from "@/plugin-sdk/protocol";
export * from "@/plugin-sdk/ui";

export type HostRequestHandler = (method: string, params: unknown) => unknown;

export interface CanvasReferenceSourceRequests {
  list(query: string): CanvasReferenceSourceRow[] | Promise<CanvasReferenceSourceRow[]>;
  resolve(
    ids: string[]
  ):
    | Record<string, CanvasReferenceSourceResolution>
    | Promise<Record<string, CanvasReferenceSourceResolution>>;
  open(id: string): "opened" | "missing" | Promise<"opened" | "missing">;
}

export function canvasReferenceRequests(
  sources: Record<string, CanvasReferenceSourceRequests>,
  next?: HostRequestHandler
): HostRequestHandler {
  function sourceFor(source: unknown): CanvasReferenceSourceRequests {
    const found = typeof source === "string" ? sources[source] : undefined;
    if (!found) throw new Error(`Unknown Canvas Reference source: ${String(source)}`);
    return found;
  }

  return async (method, params) => {
    const input = (params ?? {}) as { source?: unknown; query: string; ids: string[]; id: string };
    switch (method) {
      case PLUGIN_CANVAS_REFERENCE_LIST_REQUEST:
        return { rows: await sourceFor(input.source).list(input.query) };
      case PLUGIN_CANVAS_REFERENCE_RESOLVE_REQUEST:
        return sourceFor(input.source).resolve(input.ids);
      case PLUGIN_CANVAS_REFERENCE_OPEN_REQUEST:
        return sourceFor(input.source).open(input.id);
      default:
        if (next) return next(method, params);
        throw new Error(`No handler for ${method}`);
    }
  };
}

export type PluginToolHandler = (input: any) => string | Promise<string>;

export function toolRequests(
  tools: Record<string, PluginToolHandler>,
  next?: HostRequestHandler
): HostRequestHandler {
  return async (method, params) => {
    if (method !== PLUGIN_TOOL_CALL_REQUEST) {
      if (next) return next(method, params);
      throw new Error(`No handler for ${method}`);
    }
    const { tool, input } = params as { tool: string; input: unknown };
    if (!Object.hasOwn(tools, tool)) throw new Error(`No handler for the Plugin Tool ${tool}`);
    return tools[tool](input);
  };
}

export interface PluginEndpointRequest {
  method: string;
  path: string;
  headers: [string, string][];
  body: Uint8Array;
  text(): string;
}

export type PluginEndpointBody = string | Uint8Array | AsyncIterable<string | Uint8Array>;

export interface PluginEndpointAnswer {
  status: number;
  headers?: Record<string, string> | [string, string][];
  body?: PluginEndpointBody;
}

export type EndpointRequestHandler = (
  request: PluginEndpointRequest
) => PluginEndpointAnswer | Promise<PluginEndpointAnswer>;

export interface PluginActivation {
  readonly startReason: PluginStartReason;
}

export type PluginClient = PluginApi & {
  readonly stopped: boolean;
  readonly activation: PluginActivation | null;
  readonly activated: Promise<void>;
  onHostRequest(handler: HostRequestHandler): void;
  onEndpointRequest(handler: EndpointRequestHandler): void;
  on<E extends PluginApiEventId>(
    event: E,
    listener: (payload: PluginApiEvents[E]) => void
  ): Promise<() => Promise<void>>;
  onFrame(handler: (frame: PluginFrame) => void): () => void;
};

function stoppedError(reason: string): PluginApiError {
  return new PluginApiError({ code: "plugin-stopped", message: `Plugin stopped: ${reason}` });
}

export function createPluginClient(port: PluginMessagePort): PluginClient {
  let nextId = 1;
  let stopReason: string | null = null;
  let hostRequestHandler: HostRequestHandler | null = null;
  let endpointRequestHandler: EndpointRequestHandler | null = null;
  let activationContext: PluginActivation | null = null;
  let settleActivated: () => void = () => {};
  const activated = new Promise<void>((resolve) => {
    settleActivated = resolve;
  });
  const pending: PendingReplies = new Map();
  const streams = new Map<number, PluginStreamListener<unknown>>();
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const frameHandlers = new Set<(frame: PluginFrame) => void>();
  const streaming: ReadonlySet<string> = new Set(PLUGIN_API_STREAMING_METHODS);
  const blobMethods: ReadonlySet<string> = new Set(PLUGIN_API_BLOB_METHODS);

  function send(
    head:
      | { kind: "call"; method: string; params: unknown }
      | { kind: "subscribe" | "unsubscribe"; event: string },
    listener?: PluginStreamListener<unknown>,
    blob?: Blob
  ): Promise<unknown> {
    if (stopReason !== null) return Promise.reject(stoppedError(stopReason));
    const id = nextId++;
    const text =
      head.kind === "call"
        ? JSON.stringify({ kind: head.kind, id, method: head.method, params: head.params ?? {} })
        : JSON.stringify({ kind: head.kind, id, event: head.event });
    if (utf8ByteLength(text) > PLUGIN_MESSAGE_MAX_BYTES) {
      const method = head.kind === "call" ? head.method : head.event;
      return Promise.reject(new PluginApiError(messageTooLarge(method)));
    }
    return new Promise((resolve, reject) => {
      pending.set(id, {
        resolve(value) {
          if (listener) streams.set(id, listener);
          resolve(value);
        },
        reject,
      });
      port.postMessage(text);
      if (blob) port.postMessage({ kind: "blob", id, blob } satisfies PluginToHostMessage);
    });
  }

  async function foldBytes(bytes: unknown, mimeType: string, method: string): Promise<Blob> {
    if (bytes instanceof Blob) {
      return bytes.type === mimeType ? bytes : new Blob([bytes], { type: mimeType });
    }
    if (bytes instanceof Uint8Array) {
      return new Blob([bytes as BlobPart], { type: mimeType });
    }
    if (isAsyncIterable(bytes)) {
      const parts: BlobPart[] = [];
      for await (const part of bytes) {
        if (!(part instanceof Uint8Array)) {
          throw new PluginApiError({
            code: "invalid-params",
            message: "bytes: every piece of the stream must be a Uint8Array",
            method,
          });
        }
        parts.push(part as BlobPart);
      }
      return new Blob(parts, { type: mimeType });
    }
    throw new PluginApiError({
      code: "invalid-params",
      message: "bytes: give a Uint8Array, a Blob, or an AsyncIterable<Uint8Array>",
      method,
    });
  }

  async function sendBlobCall(method: string, params: unknown): Promise<unknown> {
    const { bytes, ...head } = (params ?? {}) as { bytes?: unknown; mimeType?: unknown };
    const mimeType = typeof head.mimeType === "string" ? head.mimeType : "";
    const blob = await foldBytes(bytes, mimeType, method);
    return send({ kind: "call", method, params: head }, undefined, blob);
  }

  const hostSubscriptions = new Map<string, Promise<unknown>>();

  async function subscribe(event: string, listener: (payload: unknown) => void) {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(listener);
    let ready = hostSubscriptions.get(event);
    if (!ready) {
      ready = send({ kind: "subscribe", event });
      hostSubscriptions.set(event, ready);
      ready.catch(() => hostSubscriptions.delete(event));
    }
    try {
      await ready;
    } catch (error) {
      set.delete(listener);
      throw error;
    }
    let active = true;
    return async () => {
      if (!active) return;
      active = false;
      set.delete(listener);
      if (set.size > 0) return;
      hostSubscriptions.delete(event);
      if (stopReason === null) await send({ kind: "unsubscribe", event });
    };
  }

  function postAnswer(id: number, answer: EndpointAnswer) {
    port.postMessage(JSON.stringify({ kind: "reply", id, ok: true, result: answer }));
  }

  function headersOf(headers: PluginEndpointAnswer["headers"]): [string, string][] {
    if (headers === undefined) return [];
    if (Array.isArray(headers)) return headers.map(([name, value]) => [name, value]);
    return Object.entries(headers);
  }

  function isAsyncIterable(value: unknown): value is AsyncIterable<string | Uint8Array> {
    return (
      typeof value === "object" &&
      value !== null &&
      typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === "function"
    );
  }

  function bytesOf(body: string | Uint8Array): Uint8Array {
    return typeof body === "string" ? new TextEncoder().encode(body) : body;
  }

  function postChunks(id: number, bytes: Uint8Array) {
    for (let offset = 0; offset < bytes.length; offset += PLUGIN_STREAM_CHUNK_MAX_BYTES) {
      const slice = bytes.subarray(offset, offset + PLUGIN_STREAM_CHUNK_MAX_BYTES);
      port.postMessage(JSON.stringify({ kind: "chunk", id, chunk: bytesToBase64(slice) }));
    }
  }

  async function answerEndpoint(id: number, request: EndpointRequest) {
    const handler = endpointRequestHandler;
    if (!handler) {
      postAnswer(id, { status: 404, headers: [], streaming: false });
      return;
    }
    let answer: PluginEndpointAnswer;
    try {
      const body = base64ToBytes(request.body);
      const input: PluginEndpointRequest = {
        method: request.method,
        path: request.path,
        headers: request.headers.map(([name, value]) => [name, value]),
        body,
        text: () => new TextDecoder().decode(body),
      };
      answer = await handler(input);
    } catch (error) {
      const data: PluginApiErrorData =
        error instanceof PluginApiError
          ? { code: error.code, message: error.message, permission: error.permission }
          : {
              code: "internal-error",
              message: error instanceof Error ? error.message : String(error),
            };
      port.postMessage(
        JSON.stringify({
          kind: "reply",
          id,
          ok: false,
          error: { ...data, method: PLUGIN_ENDPOINT_REQUEST },
        })
      );
      return;
    }
    if (typeof answer !== "object" || answer === null || typeof answer.status !== "number") {
      port.postMessage(
        JSON.stringify({
          kind: "reply",
          id,
          ok: false,
          error: {
            code: "internal-error",
            message: "The endpoint handler returned no answer",
            method: PLUGIN_ENDPOINT_REQUEST,
          },
        })
      );
      return;
    }
    const headers = headersOf(answer.headers);
    if (isAsyncIterable(answer.body)) {
      postAnswer(id, { status: answer.status, headers, streaming: true });
      try {
        for await (const piece of answer.body) postChunks(id, bytesOf(piece));
      } catch {}
      port.postMessage(JSON.stringify({ kind: "end", id }));
      return;
    }
    const body = answer.body === undefined ? null : bytesOf(answer.body);
    postAnswer(id, {
      status: answer.status,
      headers,
      ...(body === null ? {} : { body: bytesToBase64(body) }),
      streaming: false,
    });
  }

  async function answer(id: number, method: string, params: unknown) {
    if (method === PLUGIN_ENDPOINT_REQUEST) {
      await answerEndpoint(id, params as EndpointRequest);
      return;
    }
    try {
      if (!hostRequestHandler) throw new Error(`No handler for ${method}`);
      const result = await hostRequestHandler(method, params);
      port.postMessage(JSON.stringify({ kind: "reply", id, ok: true, result: result ?? null }));
    } catch (error) {
      const data: PluginApiErrorData =
        error instanceof PluginApiError
          ? { code: error.code, message: error.message, permission: error.permission, method }
          : {
              code: "internal-error",
              message: error instanceof Error ? error.message : String(error),
              method,
            };
      port.postMessage(JSON.stringify({ kind: "reply", id, ok: false, error: data }));
    }
  }

  function endStream(id: number, error?: PluginApiError) {
    const listener = streams.get(id);
    if (!listener) return;
    streams.delete(id);
    listener.onEnd?.(error);
  }

  function deliverFrame(event: MessageEvent): void {
    const port = event.ports[0];
    const handoff = event.data as PluginFrameMessage;
    if (port === undefined) return;
    const frame: PluginFrame = { id: handoff.frameId, src: handoff.src, port };
    for (const handler of [...frameHandlers]) handler(frame);
  }

  function onFrame(handler: (frame: PluginFrame) => void): () => void {
    frameHandlers.add(handler);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      frameHandlers.delete(handler);
    };
  }

  port.onmessage = (event: MessageEvent) => {
    const message: unknown = event.data;
    if (typeof message !== "object" || message === null) return;
    if (isPluginInitMessage(message)) {
      if (message.startReason !== undefined) {
        activationContext = { startReason: message.startReason };
      }
      settleActivated();
      return;
    }
    if ((message as { kind?: unknown }).kind === PLUGIN_FRAME_MESSAGE.kind) {
      deliverFrame(event);
      return;
    }
    const hostMessage = message as HostToPluginMessage;
    switch (hostMessage.kind) {
      case "result": {
        const entry = pending.get(hostMessage.id);
        if (!entry) return;
        pending.delete(hostMessage.id);
        if (hostMessage.ok) entry.resolve(hostMessage.result);
        else entry.reject(new PluginApiError(hostMessage.error));
        return;
      }
      case "chunk":
        streams.get(hostMessage.id)?.onChunk(hostMessage.chunk);
        return;
      case "end":
        endStream(
          hostMessage.id,
          hostMessage.error ? new PluginApiError(hostMessage.error) : undefined
        );
        return;
      case "event":
        for (const listener of listeners.get(hostMessage.event) ?? [])
          listener(hostMessage.payload);
        return;
      case "request":
        void answer(hostMessage.id, hostMessage.method, hostMessage.params);
        return;
      case "stopped": {
        stopReason = hostMessage.reason;
        for (const { reject } of pending.values()) reject(stoppedError(hostMessage.reason));
        pending.clear();
        for (const id of [...streams.keys()]) endStream(id, stoppedError(hostMessage.reason));
        listeners.clear();
        hostSubscriptions.clear();
        frameHandlers.clear();
        endpointRequestHandler = null;
        settleActivated();
        return;
      }
    }
  };

  const client: Record<string, unknown> = {
    get stopped() {
      return stopReason !== null;
    },
    get activation() {
      return activationContext;
    },
    get activated() {
      return activated;
    },
    onHostRequest(handler: HostRequestHandler) {
      hostRequestHandler = handler;
    },
    onEndpointRequest(handler: EndpointRequestHandler) {
      endpointRequestHandler = handler;
    },
    on: subscribe,
    onFrame,
  };
  for (const method of PLUGIN_API_METHODS) {
    const parts = method.split(".");
    let node = client;
    for (const part of parts.slice(0, -1)) {
      node[part] ??= {};
      node = node[part] as Record<string, unknown>;
    }
    node[parts[parts.length - 1]] = streaming.has(method)
      ? (params?: unknown, listener?: PluginStreamListener<unknown>) =>
          send({ kind: "call", method, params }, listener)
      : blobMethods.has(method)
        ? (params?: unknown) => sendBlobCall(method, params)
        : (params?: unknown) => send({ kind: "call", method, params });
  }
  return client as unknown as PluginClient;
}
