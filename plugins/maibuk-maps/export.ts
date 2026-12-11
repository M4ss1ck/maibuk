import { PLUGIN_MESSAGE_MAX_BYTES } from "@/plugin-sdk/protocol";
import type { MapAsset } from "./assets";
import { roundedMm } from "./geometry";
import type { MapDocument, MapPage } from "./maps";
import { type SceneContext, sceneToSvg } from "./scene";

const MM_PER_INCH = 25.4;

export const DEFAULT_DPI = 300;

export const MIN_DPI = 72;
export const MAX_DPI = 1200;

export const MIN_PRINT_WIDTH_IN = 1;
export const MAX_PRINT_WIDTH_IN = 40;

export const MAX_CANVAS_SIDE_PX = 16_384;

export const MAX_CANVAS_AREA_PX = 268_435_456;

export const ALT_TEXT_MAX_CHARS = 500;

export const PLACE_LONG_SIDE_PX = 2000;

export const INSERT_ENVELOPE_MARGIN_BYTES = 64 * 1024;

export const INSERT_IMAGE_CAP_BYTES = PLUGIN_MESSAGE_MAX_BYTES - INSERT_ENVELOPE_MARGIN_BYTES;

export const PLACE_RETRY_DELAY_MS = 150;

export const PLACE_RETRY_TIMEOUT_MS = 5000;

export const JPEG_QUALITIES = [0.92, 0.85, 0.75, 0.6, 0.45, 0.3] as const;

export interface PixelSize {
  widthPx: number;
  heightPx: number;
}

export interface FittedImage {
  mime: "image/png" | "image/jpeg";
  bytes: Uint8Array;
  quality?: number;
}

export type EncodeImage = (format: "png" | { jpeg: number }) => Promise<Uint8Array>;

export interface InsertOutcome {
  status: "applied" | "no-target";
}

export interface ExportFont {
  family: string;
  bytes: Uint8Array;
  mime: string;
}

export type ExportMap = Pick<MapDocument, "page" | "elements"> & { styleId?: string };

export interface ExportLogEntry {
  action: "save" | "insert";
  format: "png" | "jpeg" | "svg";
  widthPx: number;
  heightPx: number;
  bytes: number;
}

export class ExportTooLargeError extends Error {
  readonly code = "export-too-large";
  readonly capBytes: number;

  constructor(capBytes: number) {
    super(`no picture fits under the ${capBytes}-byte insert cap`);
    this.name = "ExportTooLargeError";
    this.capBytes = capBytes;
  }
}

export function printPixelSize(page: MapPage, printWidthIn: number, dpi: number): PixelSize {
  const widthPx = Math.round(printWidthIn * dpi);
  return {
    widthPx,
    heightPx: Math.round((widthPx * page.heightMm) / page.widthMm),
  };
}

export function defaultPrintWidthIn(page: MapPage): number {
  return Math.round((page.widthMm / MM_PER_INCH) * 1000) / 1000;
}

export function maxDpiForPrint(page: MapPage, printWidthIn: number): number {
  const widthIn = Math.max(printWidthIn, MIN_PRINT_WIDTH_IN);
  const heightIn = (widthIn * page.heightMm) / page.widthMm;
  const limit = Math.min(
    MAX_CANVAS_SIDE_PX / widthIn,
    MAX_CANVAS_SIDE_PX / heightIn,
    Math.sqrt(MAX_CANVAS_AREA_PX / (widthIn * heightIn))
  );
  return Math.max(1, Math.floor(limit));
}

export const SVG_DPI = 96;

export function svgPixelSize(page: MapPage): PixelSize {
  return {
    widthPx: Math.round((page.widthMm / MM_PER_INCH) * SVG_DPI),
    heightPx: Math.round((page.heightMm / MM_PER_INCH) * SVG_DPI),
  };
}

export function placePixelSize(page: MapPage): PixelSize {
  const longSide = PLACE_LONG_SIDE_PX;
  return page.widthMm >= page.heightMm
    ? { widthPx: longSide, heightPx: Math.round((longSide * page.heightMm) / page.widthMm) }
    : { widthPx: Math.round((longSide * page.widthMm) / page.heightMm), heightPx: longSide };
}

export async function fitUnderCap(
  encode: EncodeImage,
  capBytes: number = INSERT_IMAGE_CAP_BYTES
): Promise<FittedImage> {
  const png = await encode("png");
  if (dataUri("image/png", png).length <= capBytes) {
    return { mime: "image/png", bytes: png };
  }
  for (const quality of JPEG_QUALITIES) {
    const bytes = await encode({ jpeg: quality });
    if (dataUri("image/jpeg", bytes).length <= capBytes) {
      return { mime: "image/jpeg", bytes, quality };
    }
  }
  throw new ExportTooLargeError(capBytes);
}

const BINARY_STRING_CHUNK_BYTES = 0x8000;

function binaryString(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += BINARY_STRING_CHUNK_BYTES) {
    const slice = bytes.subarray(offset, offset + BINARY_STRING_CHUNK_BYTES);
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return parts.join("");
}

export function dataUri(mime: string, bytes: Uint8Array): string {
  return `data:${mime};base64,${btoa(binaryString(bytes))}`;
}

export function imageHtml(alt: string, src: string): string {
  const escaped = alt
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  return `<img src="${src}" alt="${escaped}">`;
}

export async function insertWhenReady(
  insert: () => Promise<InsertOutcome>,
  sleep: (ms: number) => Promise<void>,
  { delayMs = PLACE_RETRY_DELAY_MS, timeoutMs = PLACE_RETRY_TIMEOUT_MS } = {}
): Promise<InsertOutcome> {
  let outcome = await insert();
  for (
    let waited = 0;
    outcome.status === "no-target" && waited + delayMs <= timeoutMs;
    waited += delayMs
  ) {
    await sleep(delayMs);
    outcome = await insert();
  }
  return outcome;
}

function fontFace(font: ExportFont): string {
  return `@font-face{font-family:"${font.family}";src:url(${dataUri(font.mime, font.bytes)})}`;
}

function usedFontFamilies(svg: string): Set<string> {
  const families = new Set<string>();
  const patterns = [/font-family="([^"]*)"/g, /font-family\s*:\s*([^;"']*)/g];
  for (const pattern of patterns) {
    for (const match of svg.matchAll(pattern)) {
      for (const name of match[1].split(",")) {
        const family = name.trim().replace(/^["']|["']$/g, "");
        if (family !== "") families.add(family.toLowerCase());
      }
    }
  }
  return families;
}

const SVG_OPEN_TAG = /<svg\b[^>]*>/;

export function embedFonts(svg: string, fonts: readonly ExportFont[]): string {
  const used = usedFontFamilies(svg);
  const faces = fonts
    .filter((font) => used.has(font.family.toLowerCase()))
    .map((font) => fontFace(font));
  if (faces.length === 0) return svg;
  const style = `<style>${faces.join("")}</style>`;

  if (svg.includes("<defs>")) return svg.replace("<defs>", `<defs>${style}`);

  const opening = SVG_OPEN_TAG.exec(svg);
  if (opening === null) throw new Error("an export SVG must open with an <svg> tag");
  const end = opening.index + opening[0].length;
  return `${svg.slice(0, end)}${style}${svg.slice(end)}`;
}

function withPrintSize(svg: string, page: MapPage): string {
  return svg.replace(
    SVG_OPEN_TAG,
    (tag) =>
      `${tag.slice(0, -1)} width="${roundedMm(page.widthMm)}mm" height="${roundedMm(
        page.heightMm
      )}mm">`
  );
}

export function exportSvg(
  map: ExportMap,
  fonts: readonly ExportFont[],
  context: SceneContext = {}
): string {
  const picture = sceneToSvg(map, { ...context, forExport: true })
    .replace(/ data-element-id="[^"]*"/g, "")
    .replace(/ data-selected="true"/g, "")
    .replace(/<g >/g, "<g>");
  return embedFonts(withPrintSize(picture, map.page), fonts);
}

export function assetDataUri(asset: Pick<MapAsset, "mime" | "data">): string {
  return `data:${asset.mime};base64,${asset.data}`;
}

const ASSET_IMAGE_TAG = /<image\b[^>]*?\bhref="asset:([^"]*)"[^>]*?\/>/g;

export function resolveAssetHrefs(
  svg: string,
  resolve: (assetId: string) => string | null
): string {
  return svg.replace(ASSET_IMAGE_TAG, (tag: string, assetId: string) => {
    const href = resolve(assetId);
    return href === null ? "" : tag.replace(`href="asset:${assetId}"`, `href="${href}"`);
  });
}

export function svgAtPixelSize(svg: string, size: PixelSize): string {
  return svg.replace(SVG_OPEN_TAG, (tag) =>
    tag
      .replace(/\swidth="[^"]*"/, ` width="${size.widthPx}"`)
      .replace(/\sheight="[^"]*"/, ` height="${size.heightPx}"`)
  );
}

export function exportLogLine(entry: ExportLogEntry): string {
  const { action, format, widthPx, heightPx, bytes } = entry;
  return `[maibuk-maps] export ${action} ${format} ${widthPx}x${heightPx} ${bytes} bytes`;
}

export function exportFileName(mapName: string, ext: string): string {
  return `${mapName.trim() || "map"}.${ext}`;
}
