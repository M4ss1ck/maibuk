import { createSandboxElement } from "@/lib/sandbox/document";
import { FRAME_DOCUMENT, FRAME_LOAD_MESSAGE } from "@/features/plugins/frame/shim";
import { normalizeRelativePath } from "@/features/plugins/relative-path";
import type { PluginFolderFile } from "@/features/plugins/types";
import { PLUGIN_FRAME_MESSAGE } from "@/plugin-sdk/protocol";

export interface FrameLoadFile {
  path: string;
  type: string;
  bytes: Uint8Array;
}

export interface FrameLoadMessage {
  kind: typeof FRAME_LOAD_MESSAGE.kind;
  html: string;
  files: FrameLoadFile[];
  tokens: Record<string, string>;
}

export class FrameLoadError extends Error {
  readonly code = "frame-missing" as const;
  readonly path: string;

  constructor(path: string) {
    super(`The Frame page "${path}" is not a loadable HTML file in the Plugin folder`);
    this.name = "FrameLoadError";
    this.path = path;
  }
}

const FRAME_MIME_TYPES: Record<string, string> = {
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  eot: "application/vnd.ms-fontobject",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  opus: "audio/opus",
  mp4: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  mov: "video/quicktime",
};

const MANIFEST_BASENAME = "manifest.json";

export function frameMimeType(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (name === MANIFEST_BASENAME) return null;
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return FRAME_MIME_TYPES[name.slice(dot + 1).toLowerCase()] ?? null;
}

export function buildFrameLoadMessage(
  files: readonly PluginFolderFile[],
  framePath: string,
  tokens: Record<string, string> = {}
): FrameLoadMessage {
  const html = normalizeRelativePath(framePath);
  const payload: FrameLoadFile[] = [];
  let frameIncluded = false;
  for (const file of files) {
    const type = frameMimeType(file.path);
    if (type === null) continue;
    if (file.path === html && type === "text/html") frameIncluded = true;
    payload.push({ path: file.path, type, bytes: file.bytes });
  }
  if (!frameIncluded) throw new FrameLoadError(html);
  return { kind: FRAME_LOAD_MESSAGE.kind, html, files: payload, tokens };
}

let nextFrameId = 0;

export function nextPluginFrameId(): string {
  nextFrameId += 1;
  return `frame:${nextFrameId}`;
}

export function postPluginFrame(
  port: MessagePort,
  frameId: string,
  src: string,
  framePort: MessagePort
): void {
  port.postMessage({ kind: PLUGIN_FRAME_MESSAGE.kind, frameId, src }, [framePort]);
}

export function createFrameElement(doc: Document, options: { title: string }): HTMLIFrameElement {
  const element = createSandboxElement(doc);
  element.title = options.title;
  element.style.cssText = "position:relative;display:block;width:100%;height:100%;border:0";
  element.srcdoc = FRAME_DOCUMENT;
  return element;
}
