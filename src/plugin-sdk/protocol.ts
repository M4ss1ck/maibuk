export const PLUGIN_API_ERROR_CODES = [
  "permission-denied",
  "unknown-method",
  "invalid-params",
  "rate-limited",
  "plugin-stopped",
  "library-unavailable",
  "conflict",
  "not-implemented",
  "message-too-large",
  "network-error",
  "internal-error",
  "user-action-required",
  "file-missing",
  "file-needs-permission",
] as const;

export type PluginApiErrorCode = (typeof PLUGIN_API_ERROR_CODES)[number];

export interface PluginApiErrorData {
  code: PluginApiErrorCode;
  message: string;
  permission?: string;
  method?: string;
}

export function isPluginApiErrorCode(value: unknown): value is PluginApiErrorCode {
  return (PLUGIN_API_ERROR_CODES as readonly unknown[]).includes(value);
}

export const PLUGIN_MESSAGE_MAX_BYTES = 4 * 1024 * 1024;

export const FILE_READ_MAX_BYTES = PLUGIN_MESSAGE_MAX_BYTES - 64 * 1024;

export const PLUGIN_STREAM_CHUNK_MAX_BYTES = 64 * 1024;

export function messageTooLarge(method?: string): PluginApiErrorData {
  return { code: "message-too-large", message: "Messages to Maibuk are capped at 4 MB", method };
}

export type PluginToHostMessage =
  | { kind: "call"; id: number; method: string; params: unknown }
  | { kind: "subscribe"; id: number; event: string }
  | { kind: "unsubscribe"; id: number; event: string }
  | { kind: "reply"; id: number; ok: true; result: unknown }
  | { kind: "reply"; id: number; ok: false; error: PluginApiErrorData }
  | { kind: "chunk"; id: number; chunk: string }
  | { kind: "end"; id: number }
  | { kind: "blob"; id: number; blob: Blob | Uint8Array };

export type HostToPluginMessage =
  | { kind: "result"; id: number; ok: true; result: unknown }
  | { kind: "result"; id: number; ok: false; error: PluginApiErrorData }
  | { kind: "chunk"; id: number; chunk: unknown }
  | { kind: "end"; id: number; error?: PluginApiErrorData }
  | { kind: "event"; event: string; payload: unknown }
  | { kind: "request"; id: number; method: string; params: unknown }
  | { kind: "stopped"; reason: string };

export interface PluginMessagePort {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

export const PLUGIN_MIGRATE_DATA_REQUEST = "migrateData";

export const PLUGIN_COMMAND_RUN_REQUEST = "command.run";

export const PLUGIN_TOOL_CALL_REQUEST = "tool.call";

export const PLUGIN_CANVAS_REFERENCE_LIST_REQUEST = "canvasReference.list";

export interface CanvasReferenceSourceRow {
  id: string;
  title: string;
  subtitle?: string;
}

export const PLUGIN_CANVAS_REFERENCE_RESOLVE_REQUEST = "canvasReference.resolve";

export type CanvasReferenceSourceResolution =
  | {
      status: "present";
      title: string;
      subtitle?: string;
      image?: string;
    }
  | { status: "missing" };

export const PLUGIN_CANVAS_REFERENCE_OPEN_REQUEST = "canvasReference.open";

export const PLUGIN_UI_MOUNT_REQUEST = "ui.mount";

export type PluginUiMountKind = "page" | "settingsRow";

export interface PluginUiMountParams {
  surface: string;
  kind?: PluginUiMountKind;
  page: string;
  port: MessagePort;
}

export const PLUGIN_UI_UNMOUNT_REQUEST = "ui.unmount";

export interface PluginUiUnmountParams {
  surface: string;
}

export const PLUGIN_ENDPOINT_REQUEST = "endpoint.request";

export interface EndpointRequest {
  method: string;
  path: string;
  headers: [string, string][];
  body: string;
}

export interface EndpointAnswer {
  status: number;
  headers: [string, string][];
  body?: string;
  streaming: boolean;
}

export const PLUGIN_BOOT_MESSAGE = { kind: "maibuk:plugin-boot" } as const;
export const PLUGIN_INIT_MESSAGE = { kind: "maibuk:plugin-init" } as const;
export const PLUGIN_READY_MESSAGE = { kind: "maibuk:plugin-ready" } as const;
export const PLUGIN_ERROR_MESSAGE = { kind: "maibuk:plugin-error" } as const;

export interface PluginBootMessage {
  kind: typeof PLUGIN_BOOT_MESSAGE.kind;
  entry: string;
}

export function isPluginBootMessage(value: unknown): value is PluginBootMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === PLUGIN_BOOT_MESSAGE.kind &&
    typeof (value as { entry?: unknown }).entry === "string"
  );
}

export const PLUGIN_FRAME_MESSAGE = { kind: "maibuk:plugin-frame" } as const;

export interface PluginFrameMessage {
  kind: typeof PLUGIN_FRAME_MESSAGE.kind;
  frameId: string;
  src: string;
}

export interface PluginFrame {
  id: string;
  src: string;
  port: MessagePort;
}

export type PluginStartReason =
  | "enable"
  | "launch"
  | "update"
  | "restore"
  | "resetLibrary"
  | "databaseLoad"
  | "settingsReset"
  | "warmStart"
  | "restart";

export interface PluginInitMessage {
  kind: typeof PLUGIN_INIT_MESSAGE.kind;
  startReason?: PluginStartReason;
}

export function isPluginInitMessage(value: unknown): value is PluginInitMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === PLUGIN_INIT_MESSAGE.kind
  );
}

export type PendingReplies = Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: unknown) => void }
>;

export interface PluginStreamListener<Chunk> {
  onChunk(chunk: Chunk): void;
  onEnd?(error?: PluginApiError): void;
}

export class PluginApiError extends Error {
  readonly code: PluginApiErrorCode;
  readonly permission?: string;
  readonly method?: string;

  constructor(data: PluginApiErrorData) {
    super(data.message);
    this.name = "PluginApiError";
    this.code = data.code;
    this.permission = data.permission;
    this.method = data.method;
  }
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_VALUES: Record<string, number> = {};
for (let i = 0; i < BASE64_ALPHABET.length; i++) BASE64_VALUES[BASE64_ALPHABET[i]] = i;

const BASE64_CODES = new Uint8Array(64);
for (let i = 0; i < 64; i++) BASE64_CODES[i] = BASE64_ALPHABET.charCodeAt(i);
const BASE64_PAD = 0x3d;

const BASE64_CHUNK_CODES = 0x8000;

export function base64ToBytes(text: string): Uint8Array {
  const length = base64DecodedLength(text);
  if (length < 0) throw new Error("Invalid base64");
  const bytes = new Uint8Array(length);
  let buffer = 0;
  let bits = 0;
  let written = 0;
  for (let i = 0; i < text.length; i++) {
    const value = BASE64_VALUES[text[i]];
    if (value === undefined) break;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[written++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes;
}

export function base64DecodedLength(text: string): number {
  if (text.length === 0) return 0;
  if (text.length % 4 !== 0) return -1;
  let padding = 0;
  if (text.charCodeAt(text.length - 1) === 61) {
    padding = text.charCodeAt(text.length - 2) === 61 ? 2 : 1;
  }
  for (let i = 0; i < text.length - padding; i++) {
    if (BASE64_VALUES[text[i]] === undefined) return -1;
  }
  return (text.length / 4) * 3 - padding;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const groups = Math.floor(bytes.length / 3);
  const rest = bytes.length - groups * 3;
  const codes = new Uint8Array(groups * 4 + (rest === 0 ? 0 : 4));
  let written = 0;
  let i = 0;
  for (let group = 0; group < groups; group++) {
    const value = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    i += 3;
    codes[written++] = BASE64_CODES[(value >> 18) & 63];
    codes[written++] = BASE64_CODES[(value >> 12) & 63];
    codes[written++] = BASE64_CODES[(value >> 6) & 63];
    codes[written++] = BASE64_CODES[value & 63];
  }
  if (rest === 1) {
    const value = bytes[i] << 16;
    codes[written++] = BASE64_CODES[(value >> 18) & 63];
    codes[written++] = BASE64_CODES[(value >> 12) & 63];
    codes[written++] = BASE64_PAD;
    codes[written++] = BASE64_PAD;
  } else if (rest === 2) {
    const value = (bytes[i] << 16) | (bytes[i + 1] << 8);
    codes[written++] = BASE64_CODES[(value >> 18) & 63];
    codes[written++] = BASE64_CODES[(value >> 12) & 63];
    codes[written++] = BASE64_CODES[(value >> 6) & 63];
    codes[written++] = BASE64_PAD;
  }
  if (codes.length === 0) return "";
  const parts: string[] = [];
  for (let offset = 0; offset < codes.length; offset += BASE64_CHUNK_CODES) {
    const slice = codes.subarray(offset, offset + BASE64_CHUNK_CODES) as unknown as number[];
    parts.push(String.fromCharCode.apply(null, slice));
  }
  return parts.join("");
}
