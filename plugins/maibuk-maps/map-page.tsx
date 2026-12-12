import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from "react";
import {
  FILE_READ_MAX_BYTES,
  PLUGIN_UI_LIMITS,
  bytesToBase64,
  ui,
  type PluginClient,
} from "@/plugin-sdk";
import {
  DEFAULT_SOFT_EDGE_MM,
  MAX_ROUGHEN_STRENGTH_MM,
  MAX_SOFT_EDGE_MM,
  MIN_ROUGHEN_STRENGTH_MM,
  MIN_SOFT_EDGE_MM,
  SOFT_EDGE_STEP_MM,
  type MapEditor,
} from "./editor";
import {
  ASSET_MAX_BYTES,
  AssetTooLargeError,
  assetName,
  createAssetStore,
  customStampRef,
  parseCustomStampRef,
  type AssetStore,
  type AssetUse,
  type CustomFill,
  type MapAsset,
  type MapAssetMime,
} from "./assets";
import {
  ALT_TEXT_MAX_CHARS,
  DEFAULT_DPI,
  MAX_DPI,
  MAX_PRINT_WIDTH_IN,
  MIN_DPI,
  MIN_PRINT_WIDTH_IN,
  assetDataUri,
  dataUri,
  defaultPrintWidthIn,
  exportFileName,
  exportLogLine,
  exportSvg,
  fitUnderCap,
  imageHtml,
  insertWhenReady,
  maxDpiForPrint,
  placePixelSize,
  printPixelSize,
  resolveAssetHrefs,
  svgAtPixelSize,
  svgPixelSize,
  type ExportFont,
} from "./export";
import type { MapTool } from "./frame-protocol";
import { format, translate, type MapsKey } from "./i18n";
import type { MapsRuntime } from "./runtime";
import { useLanguage } from "./maps-page";
import {
  LABEL_FONT_IDS,
  LINE_STYLE_IDS,
  MAX_IMAGE_OPACITY,
  MAX_POLYGON_SIDES,
  MIN_IMAGE_OPACITY,
  MIN_LABEL_SIZE_MM,
  MIN_LABEL_WIDTH_MM,
  MIN_POLYGON_SIDES,
  MIN_SHAPE_SIZE_MM,
  MIN_STAMP_SIZE_MM,
  STAMP_SCALE_UNITS,
  isShapeKind,
  randomMapId,
  type LineStyleId,
  type MapDocument,
  type MapElement,
  type MapLabelFont,
  type ShapeKind,
  type StampScaleUnit,
} from "./maps";
import { MAX_SCATTER_SPACING_MM, MIN_SCATTER_SPACING_MM } from "./scatter";
import { mapLibrary, stampPreview } from "./scene";
import {
  BASE_STAMP_IDS,
  baseStampRef,
  isBaseStampId,
  stampNameKey,
  stampTakesColour,
} from "./stamps";
import {
  MAP_STYLE_IDS,
  isStyleRole,
  lineRole,
  resolveColor,
  styleSwatches,
  type MapStyleId,
} from "./styles";
import { TEXTURE_IDS, type TextureId } from "./textures";

export const MAP_PAGE_ID = "map";

export const MAP_FRAME_SRC = "assets/ui/map.html";

type BackToMaps = (options?: { toReturnTarget?: boolean }) => Promise<void>;

export interface MapPageDeps {
  client: PluginClient;
  runtime: Pick<MapsRuntime, "editor" | "currentMapId" | "exportFonts">;
  backToMaps: BackToMaps;
}

interface SaveImageOptions {
  format: "png" | "svg";
  printWidthIn: number;
  dpi: number;
}

interface MapPictureDeps {
  client: PluginClient;
  editor: MapEditor;
  exportFonts(): Promise<readonly ExportFont[]>;
}

async function saveMapImage(
  { client, editor, exportFonts }: MapPictureDeps,
  { format: pictureFormat, printWidthIn, dpi }: SaveImageOptions
): Promise<void> {
  const doc = editor.getSnapshot().doc;
  const fonts = await exportFonts();
  const library = editor.getSnapshot().library;

  if (pictureFormat === "svg") {
    const uris = await editor.assetUris();
    const svg = resolveAssetHrefs(exportSvg(doc, fonts, { library }), (id) => uris.get(id) ?? null);
    const bytes = new TextEncoder().encode(svg);
    const result = await client.files.save({
      name: exportFileName(doc.name, "svg"),
      mimeType: "image/svg+xml",
      bytes,
    });
    if (result.status !== "saved") return;
    const size = svgPixelSize(doc.page);
    console.info(
      exportLogLine({
        action: "save",
        format: "svg",
        widthPx: size.widthPx,
        heightPx: size.heightPx,
        bytes: bytes.length,
      })
    );
    return;
  }

  const size = printPixelSize(doc.page, printWidthIn, dpi);
  const svg = svgAtPixelSize(exportSvg(doc, fonts, { library }), size);
  const bytes = await editor.rasterize(svg, size, "png");
  const result = await client.files.save({
    name: exportFileName(doc.name, "png"),
    mimeType: "image/png",
    bytes,
  });
  if (result.status !== "saved") return;
  console.info(
    exportLogLine({
      action: "save",
      format: "png",
      widthPx: size.widthPx,
      heightPx: size.heightPx,
      bytes: bytes.length,
    })
  );
}

interface PlaceTarget {
  id: string;
  kind: "chapter" | "note";
  label: string;
}

async function listPlaceTargets(
  client: PluginClient,
  map: Pick<MapDocument, "bookId">
): Promise<PlaceTarget[]> {
  if (map.bookId !== null) {
    const [chapters, notes] = await Promise.all([
      client.library.chapters.list({ bookId: map.bookId }),
      client.library.notes.list({ bookId: map.bookId }),
    ]);
    return [
      ...chapters.map((chapter) => ({
        id: chapter.id,
        kind: "chapter" as const,
        label: chapter.title,
      })),
      ...notes.map((note) => ({ id: note.id, kind: "note" as const, label: note.title })),
    ];
  }

  const books = await client.library.books.list();
  const titles = new Map(books.map((book) => [book.id, book.title]));
  const label = (title: string, bookId: string | null): string => {
    const bookTitle = bookId === null ? undefined : titles.get(bookId);
    return bookTitle === undefined ? title : `${bookTitle} — ${title}`;
  };
  const chapters = await Promise.all(
    books.map(async (book) => {
      const list = await client.library.chapters.list({ bookId: book.id });
      return list.map((chapter) => ({
        id: chapter.id,
        kind: "chapter" as const,
        label: label(chapter.title, book.id),
      }));
    })
  );
  const notes = await client.library.notes.list({});
  return [
    ...chapters.flat(),
    ...notes.map((note) => ({
      id: note.id,
      kind: "note" as const,
      label: label(note.title, note.bookId),
    })),
  ];
}

const PLACE_LABEL_MAX = 512;

function clampLabel(text: string): string {
  if (text.length <= PLACE_LABEL_MAX) return text;
  const end = PLACE_LABEL_MAX - 1;
  const last = text.charCodeAt(end - 1);
  return `${text.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end)}…`;
}

function fitOptions(
  options: readonly { value: string; label: string }[],
  selectedValue?: string | null
): Array<{ value: string; label: string }> {
  const kept = options.slice(0, PLUGIN_UI_LIMITS.maxOptions);
  const chosen =
    selectedValue === null || selectedValue === undefined
      ? undefined
      : options.find((option) => option.value === selectedValue);
  if (chosen !== undefined && !kept.includes(chosen)) kept[kept.length - 1] = chosen;
  return kept.map((option) => ({ value: option.value, label: clampLabel(option.label) }));
}

function placeTargetOptions(
  targets: readonly PlaceTarget[],
  selectedId: string | null
): Array<{ value: string; label: string }> {
  return fitOptions(
    targets.map((target) => ({ value: target.id, label: target.label })),
    selectedId
  );
}

function altText(text: string): string {
  return text.slice(0, ALT_TEXT_MAX_CHARS);
}

interface PlacedImage {
  html: string;
  format: "png" | "jpeg";
  widthPx: number;
  heightPx: number;
  bytes: number;
}

interface PlaceCallbacks {
  listTargets(): Promise<PlaceTarget[]>;
  prepare(alt: string): Promise<PlacedImage>;
  finish(target: PlaceTarget, image: PlacedImage): Promise<void>;
  notifyFailed(): Promise<void>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function preparePlace(
  { editor, exportFonts }: Pick<MapPictureDeps, "editor" | "exportFonts">,
  alt: string
): Promise<PlacedImage> {
  const doc = editor.getSnapshot().doc;
  const size = placePixelSize(doc.page);
  const library = editor.getSnapshot().library;
  const svg = svgAtPixelSize(exportSvg(doc, await exportFonts(), { library }), size);
  const fitted = await fitUnderCap((format) => editor.rasterize(svg, size, format));
  return {
    html: imageHtml(alt, dataUri(fitted.mime, fitted.bytes)),
    format: fitted.mime === "image/png" ? "png" : "jpeg",
    widthPx: size.widthPx,
    heightPx: size.heightPx,
    bytes: fitted.bytes.length,
  };
}

async function finishPlace(
  client: PluginClient,
  target: PlaceTarget,
  image: PlacedImage
): Promise<void> {
  await client.navigation.openEntity({ entity: { kind: target.kind, id: target.id } });
  const outcome = await insertWhenReady(
    () => client.editor.insert({ content: { html: image.html } }),
    sleep
  );
  if (outcome.status !== "applied") throw new Error("no editor answered the insert");
  console.info(
    exportLogLine({
      action: "insert",
      format: image.format,
      widthPx: image.widthPx,
      heightPx: image.heightPx,
      bytes: image.bytes,
    })
  );
}

const RENAME = "rename";
const MOVE_UP = "moveUp";
const MOVE_DOWN = "moveDown";
const HIDE = "hide";
const SHOW = "show";
const LOCK = "lock";
const UNLOCK = "unlock";
const DELETE = "delete";
const PROPERTIES = "properties";

const NONE = "none";

const LINE_STYLE_KEYS: Readonly<Record<LineStyleId, MapsKey>> = {
  coast: "properties.style.coast",
  river: "properties.style.river",
  road: "properties.style.road",
  border: "properties.style.border",
  coastRipple: "properties.style.coastRipple",
  plain: "properties.style.plain",
};

const PLACE_SHAPE_KEYS: Readonly<Record<ShapeKind, MapsKey>> = {
  ellipse: "properties.placeShape.ellipse",
  rectangle: "properties.placeShape.rectangle",
  polygon: "properties.placeShape.polygon",
};

const SHAPE_TOOL_ICONS: Readonly<Record<ShapeKind, string>> = {
  ellipse: "circle",
  rectangle: "square",
  polygon: "pentagon",
};

const TOOL_BELT: ReadonlyArray<{ tool: MapTool; label: MapsKey; icon: string }> = [
  { tool: "select", label: "tools.select", icon: "mouse-pointer-2" },
  { tool: "hand", label: "tools.hand", icon: "hand" },
  { tool: "pencil", label: "tools.pencil", icon: "pencil" },
  { tool: "pen", label: "tools.pen", icon: "pen-tool" },
  { tool: "bucket", label: "tools.bucket", icon: "paint-bucket" },
  { tool: "area", label: "tools.area", icon: "lasso-select" },
  { tool: "ellipse", label: "tools.ellipse", icon: "circle" },
  { tool: "rectangle", label: "tools.rectangle", icon: "square" },
  { tool: "polygon", label: "tools.polygon", icon: "pentagon" },
  { tool: "insert", label: "tools.insert", icon: "stamp" },
  { tool: "text", label: "tools.text", icon: "type" },
  { tool: "eraser", label: "tools.eraser", icon: "eraser" },
];

const STAMP_TILE_PICTURE_MAX_CHARS = 150_000;
const STAMP_TILE_PICTURES_MAX_CHARS = 1_000_000;
const STAMP_TILE_PICTURES_MAX = 60;

export const MAP_EDITOR_CSS = `
div[data-plugin-ui] { position: relative; display: block; height: 100%; min-height: 0; overflow: hidden; container-type: inline-size; }
div[data-plugin-ui] > div:nth-child(5) { position: absolute; inset: 0; }
div[data-plugin-ui] > div:nth-child(5) > [data-plugin-frame="embedded"] { height: 100%; min-height: 0; }
div[data-plugin-ui] > div:nth-child(5) > [data-plugin-frame="embedded"] > div { height: 100%; min-height: 0; border-width: 0; border-radius: 0; }
div[data-plugin-ui] > div:nth-child(1),
div[data-plugin-ui] > div:nth-child(2),
div[data-plugin-ui] > div:nth-child(7),
div[data-plugin-ui] > div:nth-child(8) { position: absolute; z-index: 2; padding: 0.25rem; border: 1px solid var(--color-border); border-radius: 0.5rem; background: var(--color-card); box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1); }
div[data-plugin-ui] > div:nth-child(3),
div[data-plugin-ui] > div:nth-child(4),
div[data-plugin-ui] > div:nth-child(6) { position: absolute; z-index: 2; padding: 0.75rem; border: 1px solid var(--color-border); border-radius: 0.5rem; background: var(--color-card); box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1); max-height: calc(100% - 1.5rem); overflow-y: auto; }
div[data-plugin-ui] > div:nth-child(3):empty,
div[data-plugin-ui] > div:nth-child(4):empty,
div[data-plugin-ui] > div:nth-child(6):empty { display: none; }
div[data-plugin-ui] > div:nth-child(1) { top: 0.75rem; left: 0.75rem; }
div[data-plugin-ui] > div:nth-child(2) { top: 50%; left: 0.75rem; transform: translateY(-50%); }
/* Insert is centred on the page's middle, so its height stops 4.5rem short of
   each edge: the top bar's own 3.5rem and a gap, and the card scrolls inside
   itself past that instead of covering the bar. */
div[data-plugin-ui] > div:nth-child(3) { top: 50%; left: 3.75rem; width: 17rem; transform: translateY(-50%); max-height: calc(100% - 9rem); }
/* The Insert card's Stamp grid: square tiles a thumb can hit, as many columns
   as the card is wide, each tile filled by its Stamp's picture. A tile takes
   its column's width: WebKitGTK aligns a grid item with an aspect ratio to the
   start instead of stretching it, which shrank each tile to its picture's 16px
   natural size. */
div[data-plugin-ui] > div:nth-child(3) > div:first-child { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr)); gap: 0.25rem; }
div[data-plugin-ui] > div:nth-child(3) > div:first-child > button { width: 100%; height: auto; min-width: 0; aspect-ratio: 1; padding: 0.1875rem; }
div[data-plugin-ui] > div:nth-child(3) > div:first-child > button > img { width: 100%; height: 100%; max-width: none; object-fit: contain; border-radius: 0.25rem; }
/* The picked tile is the one holding a second child: it takes the primary
   ring, and the child itself, which only marks it, is not drawn. */
div[data-plugin-ui] > div:nth-child(3) > div:first-child > button:has(> :nth-child(2)) { outline: 2px solid var(--color-primary); outline-offset: -2px; background: color-mix(in srgb, var(--color-primary) 10%, transparent); }
div[data-plugin-ui] > div:nth-child(3) > div:first-child > button > :nth-child(2) { display: none; }
/* "or upload your own": the words between two rules that share the row. */
div[data-plugin-ui] > div:nth-child(3) > div:has(> hr) > hr { flex: 1 1 0; margin: 0; }
div[data-plugin-ui] > div:nth-child(3) > div:has(> hr) > p { white-space: nowrap; }
div[data-plugin-ui] > div:nth-child(4) { top: 50%; left: 3.75rem; width: 17rem; transform: translateY(-50%); }
/* Properties sizes to what it holds, and stops above the zoom cluster in the
   same corner, scrolling inside itself past that: 4.5rem above it, and below
   it the cluster's 0.75rem inset, its height at a coarse pointer's 2.75rem
   targets, and a 0.5rem gap. */
div[data-plugin-ui] > div:nth-child(6) { top: 4.5rem; right: 0.75rem; width: 18.5rem; max-height: calc(100% - 9.25rem); }
/* Minimised, Properties is its restore button alone, in a card that fits it,
   where the design draws it: under the top-right pill. */
div[data-plugin-ui] > div:nth-child(6):has(> button:only-child) { width: auto; padding: 0.25rem; }
/* The Properties header: the name takes the row and ends in an ellipsis, and
   the controls keep their width at its right. */
div[data-plugin-ui] > div:nth-child(6) > div:first-child > div:first-child > p { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* An Elements list row: the row button takes the width and stacks the name
   over the kind, each cut to one line, and the eye and the menu keep theirs. */
div[data-plugin-ui] > div:nth-child(4) > ul > li > div > button:first-child { flex: 1 1 auto; min-width: 0; height: auto; flex-direction: column; align-items: flex-start; justify-content: center; gap: 0; padding: 0.25rem 0.5rem; text-align: left; }
div[data-plugin-ui] > div:nth-child(4) > ul > li > div > button:first-child > p { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.25rem; }
div[data-plugin-ui] > div:nth-child(4) > ul > li > div > button:first-child > p:last-child { font-size: 0.75rem; line-height: 1rem; }
div[data-plugin-ui] > div:nth-child(4) > ul > li > div > button:last-child { border-color: transparent; background: transparent; }
/* A hidden Element's row dims its name, beside its pressed eye. */
div[data-plugin-ui] > div:nth-child(4) > ul > li > div:has(> button[aria-pressed="true"]) > button:first-child { opacity: 0.55; }
div[data-plugin-ui] > div:nth-child(7) { top: 0.75rem; right: 0.75rem; }
div[data-plugin-ui] > div:nth-child(8) { right: 0.75rem; bottom: 0.75rem; }
/* The narrow page (#779, #775 Decision 6): the drawing still fills the page,
   but the chrome turns into bars. The switch is on the editor's own container
   width, not the viewport's, so a narrow editor inside a wide window (the app's
   sidebar taking the rest) gets the narrow chrome too. The two top pills become
   one top bar, the belt runs along the bottom and scrolls sideways, and
   Properties and Layers become bottom regions at most half the page tall, the
   pill's three controls fold into one overflow popover, and a toggle gives a
   bottom region the whole page. */
@container (max-width: 639px) {
  /* The left pill spans the bar; the right pill gives up its own box, so the
     bar shows through and the two read as one. */
  div[data-plugin-ui] > div:nth-child(1) { top: 0; left: 0; right: 0; padding: 0.5rem 3.5rem 0.5rem 0.5rem; border-width: 0 0 1px; border-radius: 0; }
  /* The back button keeps its icon and its words on one line, and the Map's
     own name gives up the width instead, ending in an ellipsis (#779). The
     right padding clears the overflow popover the other pill leaves there. */
  div[data-plugin-ui] > div:nth-child(1) > button { flex: 0 0 auto; white-space: nowrap; }
  /* Back shows its arrow alone and the Map's name takes the room: the host
     draws the words as a bare text node inside the button, so the glyphs go
     to zero rather than the node, which leaves the button's accessible name
     the words it still holds (#779). */
  div[data-plugin-ui] > div:nth-child(1) > button:nth-of-type(1) { gap: 0; font-size: 0; padding-inline: 0.75rem; }
  div[data-plugin-ui] > div:nth-child(1) > button:nth-of-type(2) { display: block; flex: 1 1 auto; min-width: 2.75rem; overflow: hidden; text-align: left; text-overflow: ellipsis; }
  div[data-plugin-ui] > div:nth-child(7) { top: 0; right: 0.5rem; left: auto; padding: 0.5rem 0; border-width: 0; border-radius: 0; background: none; box-shadow: none; }
  /* The belt lies along the bottom, one row that scrolls sideways. */
  div[data-plugin-ui] > div:nth-child(2) { top: auto; bottom: 0; left: 0; right: 0; flex-direction: row; overflow-x: auto; overflow-y: hidden; transform: none; padding: 0.5rem; border-width: 1px 0 0; border-radius: 0; }
  /* Every tool stays its own width inside the scrolling row, so the belt never
     squashes a control the author is aiming at (#779). */
  div[data-plugin-ui] > div:nth-child(2) > button { flex: 0 0 auto; }
  /* The three pill controls give way to one overflow popover, so the bar keeps
     one row of icons the width of the page (#779, #775 Decision 6). */
  div[data-plugin-ui] > div:nth-child(7) > div:nth-child(1) { display: none; }
  /* Insert, Layers, and Properties are all bottom regions, each at most half
     the page tall (#779). */
  div[data-plugin-ui] > div:nth-child(3) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; transform: none; max-height: calc(50% - 4.25rem); }
  div[data-plugin-ui] > div:nth-child(4) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; transform: none; max-height: calc(50% - 4.25rem); }
  div[data-plugin-ui] > div:nth-child(6) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; max-height: calc(50% - 4.25rem); }
  /* Minimised, its restore button sits under the top bar at the right, clear
     of the zoom cluster and the belt. */
  div[data-plugin-ui] > div:nth-child(6):has(> button:only-child) { top: 3.75rem; bottom: auto; left: auto; right: 0.5rem; max-height: none; }
  /* With Properties open too, the bottom half is split: Insert and Layers
     above, from the middle of the page down, and Properties below them, so
     none covers another (#779). */
  div[data-plugin-ui]:has(> div:nth-child(6) > div) > div:nth-child(3),
  div[data-plugin-ui]:has(> div:nth-child(6) > div) > div:nth-child(4) { top: 50%; bottom: auto; max-height: calc(25% - 0.25rem); }
  div[data-plugin-ui]:has(> div:nth-child(3):not(:empty)) > div:nth-child(6):has(> div),
  div[data-plugin-ui]:has(> div:nth-child(4):not(:empty)) > div:nth-child(6):has(> div) { top: 75%; bottom: 4.25rem; max-height: calc(25% - 4.25rem); }
  /* The full-height toggle: whichever region holds a pressed toggle takes all
     the page but the bar and the belt, so Properties and Layers each own the
     one toggle (#779). The Frame's own box never moves, so the drawing is not
     resized. */
  div[data-plugin-ui]:has(> div:nth-child(4) > div:first-child button[aria-pressed="true"]) > div:nth-child(4),
  div[data-plugin-ui]:has(> div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2)[aria-pressed="true"]) > div:nth-child(6) { top: 3.25rem; bottom: 4.25rem; max-height: none; }
  /* The zoom cluster sits bottom right, just above the belt, or just above the
     bottom region that is open, so zoom in, zoom out, and the readout stay
     reachable whatever is open (#779, #775 review R2). */
  div[data-plugin-ui] > div:nth-child(8) { top: auto; right: 0.5rem; bottom: 4.25rem; }
  div[data-plugin-ui]:has(> div:nth-child(3):not(:empty)) > div:nth-child(8),
  div[data-plugin-ui]:has(> div:nth-child(4):not(:empty)) > div:nth-child(8),
  div[data-plugin-ui]:has(> div:nth-child(6) > div) > div:nth-child(8) { bottom: calc(50% + 0.5rem); }
  /* A region at full height leaves no room above the middle, so the cluster
     moves under the top bar instead of hiding (#775 review R2). */
  div[data-plugin-ui]:has(> div:nth-child(4) > div:first-child button[aria-pressed="true"]) > div:nth-child(8),
  div[data-plugin-ui]:has(> div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2)[aria-pressed="true"]) > div:nth-child(8) { top: 3.25rem; bottom: auto; }
}
/* At the desktop width the pill's own three controls show again, and the
   overflow stays out of the page (#779). */
@container (min-width: 640px) {
  div[data-plugin-ui] > div:nth-child(7) > div:nth-child(2) { display: none; }
  /* The full-height toggles only exist where a region can react to them: a
     desktop region already takes the room its content needs, so at this width
     the two controls leave the header (#775 review R2). */
  div[data-plugin-ui] > div:nth-child(4) > div:first-child > div > button:first-child { display: none; }
  div[data-plugin-ui] > div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2) { display: none; }
  /* Insert and Layers share one box beside the belt, so with both open they
     stack rather than cover each other: Insert above the middle, Layers below
     it, each held to its own half, and Insert's half stops under the top bar
     (#775 review R2). */
  div[data-plugin-ui]:has(> div:nth-child(4):not(:empty)) > div:nth-child(3) { transform: translateY(calc(-100% - 0.25rem)); max-height: calc(50% - 4.75rem); }
  div[data-plugin-ui]:has(> div:nth-child(3):not(:empty)) > div:nth-child(4) { transform: translateY(0.25rem); max-height: calc(50% - 1rem); }
}
/* A coarse pointer gets a thumb-sized target on every control the page draws,
   at any width (#779, #775 Decision 6): the host's icon buttons are 32px wide
   at their default size, which a thumb cannot hit. This keys on the pointer,
   not the width, so a touchscreen laptop at desktop size is served too. */
@media (pointer: coarse) {
  div[data-plugin-ui] button { min-width: 2.75rem; min-height: 2.75rem; }
}
`;

const CONVERTED_KEYS: Readonly<Record<ShapeKind, MapsKey>> = {
  ellipse: "properties.convertedFrom.ellipse",
  rectangle: "properties.convertedFrom.rectangle",
  polygon: "properties.convertedFrom.polygon",
};

const STAMP_UNIT_KEYS: Readonly<Record<StampScaleUnit, MapsKey>> = {
  km: "properties.stamp.unit.km",
  mi: "properties.stamp.unit.mi",
};

const TEXTURE_KEYS: Readonly<Record<TextureId, MapsKey>> = {
  grass: "properties.texture.grass",
  sand: "properties.texture.sand",
  marsh: "properties.texture.marsh",
  hatching: "properties.texture.hatching",
  dots: "properties.texture.dots",
};

const MAP_STYLE_KEYS: Readonly<Record<MapStyleId, MapsKey>> = {
  atlas: "properties.mapStyle.atlas",
  parchment: "properties.mapStyle.parchment",
  ink: "properties.mapStyle.ink",
  night: "properties.mapStyle.night",
};

function followsStyle(color: string | undefined): boolean {
  return color === undefined || isStyleRole(color);
}

const LABEL_FONT_KEYS: Readonly<Record<Exclude<MapLabelFont, "pdf">, MapsKey>> = {
  "im-fell-english": "font.imFellEnglish",
  cinzel: "font.cinzel",
  "uncial-antiqua": "font.uncialAntiqua",
  "medieval-sharp": "font.medievalSharp",
};

const ELEMENT_KIND_KEYS: Readonly<Partial<Record<MapElement["kind"], MapsKey>>> = {
  line: "element.kind.line",
  fill: "element.kind.fill",
  stamp: "element.kind.stamp",
  label: "element.kind.label",
  image: "element.kind.image",
};

interface RenameDialog {
  id: string;
  name: string;
}

function describe(element: MapElement, t: (key: MapsKey) => string): string {
  const parts: string[] = [];
  const kindKey = ELEMENT_KIND_KEYS[element.kind];
  if (kindKey !== undefined) parts.push(t(kindKey));
  if (element.locked) parts.push(t("elements.locked"));
  return parts.join(" · ");
}

const UPLOAD_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "svg"] as const;

const UPLOAD_MIMES: Readonly<Record<string, MapAssetMime>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

function uploadMime(name: string): MapAssetMime | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return UPLOAD_MIMES[name.slice(dot + 1).toLowerCase()] ?? null;
}

function fileStem(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? name : name.slice(0, dot);
}

function uploadErrorMessage(error: unknown, t: (key: MapsKey) => string): string {
  if (error instanceof AssetTooLargeError) {
    return format(t("upload.tooLarge"), {
      limit: (ASSET_MAX_BYTES / (1024 * 1024)).toFixed(1),
    });
  }
  return t("upload.invalid");
}

async function readAllBytes(
  client: PluginClient,
  grant: { grant: string; size: number }
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let offset = 0; offset < grant.size; ) {
    const bytes = new Uint8Array(
      await client.files.read({ grant: grant.grant, offset, length: FILE_READ_MAX_BYTES })
    );
    if (bytes.length === 0) break;
    chunks.push(bytes);
    total += bytes.length;
    offset += bytes.length;
    if (bytes.length < FILE_READ_MAX_BYTES) break;
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

async function pickAndSaveAsset(
  client: PluginClient,
  editor: MapEditor,
  assets: AssetStore,
  use: AssetUse
): Promise<MapAsset | null> {
  const picked = await client.files.pick({ extensions: [...UPLOAD_EXTENSIONS] });
  if (picked === null) return null;
  const mime = uploadMime(picked.name);
  if (mime === null) throw new Error("unsupported-image");
  if (picked.size * (4 / 3) > ASSET_MAX_BYTES) throw new AssetTooLargeError(ASSET_MAX_BYTES);
  const bytes = await readAllBytes(client, picked);
  const ingested = await editor.ingestAsset(mime, bytesToBase64(bytes));
  const asset: MapAsset = {
    id: randomMapId(),
    name: assetName(fileStem(picked.name)),
    mime,
    data: ingested.data,
    width: ingested.width,
    height: ingested.height,
    recolorable: ingested.recolorable,
  };
  await assets.saveAsset(asset, use);
  return asset;
}

function MapEditorView({
  editor,
  t,
  returnTarget,
  backToMaps,
  save,
  place,
  pickAsset,
  loadAsset,
  saveCustomFill,
}: {
  editor: MapEditor;
  t: (key: MapsKey) => string;
  returnTarget: string | null;
  backToMaps: BackToMaps;
  save(options: SaveImageOptions): Promise<void>;
  place: PlaceCallbacks;
  pickAsset(use: AssetUse): Promise<MapAsset | null>;
  loadAsset(id: string): Promise<MapAsset | null>;
  saveCustomFill(fill: CustomFill): Promise<void>;
}) {
  const snapshot = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
  const [dialog, setDialog] = useState<RenameDialog | null>(null);
  const [exportFormat, setExportFormat] = useState<"png" | "svg">("png");
  const [printWidthIn, setPrintWidthIn] = useState(() =>
    defaultPrintWidthIn(editor.getSnapshot().doc.page)
  );
  const [dpi, setDpi] = useState(DEFAULT_DPI);
  const [exportFailed, setExportFailed] = useState(false);
  const [asMapImage, setAsMapImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fillStampRefs, setFillStampRefs] = useState<string[]>([]);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [placeTargets, setPlaceTargets] = useState<PlaceTarget[] | null>(null);
  const [placeTargetId, setPlaceTargetId] = useState<string | null>(null);
  const [placeAlt, setPlaceAlt] = useState("");
  const [placeFailed, setPlaceFailed] = useState(false);
  const [propertiesFocus, setPropertiesFocus] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [propertiesMinimised, setPropertiesMinimised] = useState(false);
  const [propertiesFullHeight, setPropertiesFullHeight] = useState(false);
  const [layersFullHeight, setLayersFullHeight] = useState(false);
  const [rowMenuFor, setRowMenuFor] = useState<string | null>(null);
  const [propertiesFocusPending, setPropertiesFocusPending] = useState(false);
  useEffect(() => {
    if (!propertiesFocusPending || rowMenuFor !== null) return;
    setPropertiesFocusPending(false);
    setPropertiesFocus((count) => count + 1);
  }, [propertiesFocusPending, rowMenuFor]);
  const answeredLabelFocus = useRef(0);
  const labelFocusRequested = snapshot.labelTextFocus > answeredLabelFocus.current;
  useEffect(() => {
    answeredLabelFocus.current = snapshot.labelTextFocus;
  }, [snapshot.labelTextFocus]);
  const [mapRename, setMapRename] = useState<string | null>(null);
  const selected =
    snapshot.selectedId === null
      ? null
      : (snapshot.elements.find((element) => element.id === snapshot.selectedId) ?? null);
  const shapeTool = isShapeKind(snapshot.tool) ? snapshot.tool : null;
  const shape = snapshot.selectedShape;
  const stamp = snapshot.selectedStamp;
  const label = selected?.kind === "label" ? selected : null;
  const selectedLine = selected?.kind === "line" ? selected : null;
  const selectedFill = selected?.kind === "fill" ? selected : null;
  const image = selected?.kind === "image" ? selected : null;
  const scatter = snapshot.selectedFillScatter;
  const style = snapshot.styleId;
  const customStamps = [...snapshot.library.assets.values()]
    .filter((asset) => asset.use === "stamp")
    .map((asset) => ({ ref: customStampRef(asset.id), name: asset.name }));
  const stampOptions = fitOptions(
    [
      ...BASE_STAMP_IDS.map((id) => ({ value: id, label: t(stampNameKey(id)) })),
      ...customStamps.map((one) => ({ value: one.ref, label: one.name })),
    ],
    snapshot.currentStampId
  );
  const insertOpen = snapshot.tool === "insert";
  const pictureIds = customStamps
    .slice(0, STAMP_TILE_PICTURES_MAX)
    .map((one) => parseCustomStampRef(one.ref) ?? "")
    .join("\n");
  const stampPictures = useRef(new Map<string, string | null>());
  const [stampPicturesLoaded, setStampPicturesLoaded] = useState(0);
  useEffect(() => {
    if (!insertOpen || pictureIds === "") return;
    let live = true;
    void (async () => {
      const pictures = stampPictures.current;
      let spent = 0;
      for (const picture of pictures.values()) spent += picture?.length ?? 0;
      for (const id of pictureIds.split("\n")) {
        if (pictures.has(id)) continue;
        if (spent >= STAMP_TILE_PICTURES_MAX_CHARS) return;
        const asset = await loadAsset(id).catch(() => null);
        if (!live) return;
        const picture =
          asset !== null && asset.data.length <= STAMP_TILE_PICTURE_MAX_CHARS
            ? assetDataUri(asset)
            : null;
        pictures.set(id, picture);
        spent += picture?.length ?? 0;
        if (picture !== null) setStampPicturesLoaded((count) => count + 1);
      }
    })();
    return () => {
      live = false;
    };
  }, [insertOpen, pictureIds, loadAsset]);
  const library = snapshot.library;
  const stampPreviews = useMemo(
    () => new Map<string, string>(),
    [style, library, stampPicturesLoaded]
  );
  function stampTileSrc(pick: string): string {
    const picture = stampPictures.current.get(parseCustomStampRef(pick) ?? "") ?? undefined;
    const key = isBaseStampId(pick) || picture !== undefined ? pick : "";
    let src = stampPreviews.get(key);
    if (src === undefined) {
      src = stampPreview(isBaseStampId(pick) ? baseStampRef(pick) : pick, {
        styleId: style,
        library,
        picture,
      });
      stampPreviews.set(key, src);
    }
    return src;
  }
  const fillStampRows = customStamps.slice(0, PLUGIN_UI_LIMITS.maxOptions);
  const scatterStampId =
    scatter === null
      ? null
      : (BASE_STAMP_IDS.find((id) => baseStampRef(id) === scatter.stamp) ?? null);
  const pouring = snapshot.tool === "bucket";
  const fillColor = pouring ? snapshot.currentFillColor : snapshot.selectedFillColor;
  const showFillColor = pouring || snapshot.selectedIsFill;
  const useMapStyleColorTarget: { color: string | undefined } | null =
    selected === null
      ? null
      : showFillColor && !pouring && fillColor !== null
        ? { color: fillColor }
        : stamp !== null && stampRecolours(stamp.stampRef)
          ? { color: stamp.color }
          : label !== null
            ? { color: label.color }
            : selectedLine !== null
              ? { color: selectedLine.color }
              : null;

  useEffect(() => () => void editor.flush(), [editor]);

  function menuItems(element: MapElement) {
    return [
      { value: RENAME, label: t("elements.rename") },
      { value: MOVE_UP, label: t("elements.moveUp") },
      { value: MOVE_DOWN, label: t("elements.moveDown") },
      {
        value: element.hidden ? SHOW : HIDE,
        label: element.hidden ? t("elements.show") : t("elements.hide"),
      },
      {
        value: element.locked ? UNLOCK : LOCK,
        label: element.locked ? t("elements.unlock") : t("elements.lock"),
      },
      { value: DELETE, label: t("elements.delete") },
      { value: PROPERTIES, label: t("elements.properties") },
    ];
  }

  function menuAction(element: MapElement, value: string): void {
    switch (value) {
      case RENAME:
        setDialog({ id: element.id, name: element.name });
        break;
      case MOVE_UP:
        editor.moveUp(element.id);
        break;
      case MOVE_DOWN:
        editor.moveDown(element.id);
        break;
      case HIDE:
        editor.setHidden(element.id, true);
        break;
      case SHOW:
        editor.setHidden(element.id, false);
        break;
      case LOCK:
        editor.setLocked(element.id, true);
        break;
      case UNLOCK:
        editor.setLocked(element.id, false);
        break;
      case DELETE:
        editor.deleteElement(element.id);
        break;
      case PROPERTIES:
        editor.select(element.id);
        setPropertiesFocusPending(true);
        break;
    }
  }

  function submitRename(): void {
    if (dialog === null) return;
    editor.rename(dialog.id, dialog.name);
    setDialog(null);
  }

  function submitMapRename(): void {
    if (mapRename === null) return;
    editor.renameMap(mapRename);
    setMapRename(null);
  }

  function stampLabel(pick: string): string {
    if (isBaseStampId(pick)) return t(stampNameKey(pick));
    const assetId = parseCustomStampRef(pick);
    const asset = assetId === null ? undefined : snapshot.library.assets.get(assetId);
    return asset?.name ?? t("element.kind.stamp");
  }

  function stampRecolours(pick: string): boolean {
    const assetId = parseCustomStampRef(pick);
    if (assetId !== null) return snapshot.library.assets.get(assetId)?.recolorable === true;
    return stampTakesColour(pick);
  }

  function newCustomFillName(): string {
    return format(t("customFill.name"), { number: snapshot.library.customFills.size + 1 });
  }

  async function uploadPicture(): Promise<void> {
    setUploadError(null);
    try {
      const asset = await pickAsset(asMapImage ? "image" : "stamp");
      if (asset === null) return;
      if (asMapImage) editor.insertImage(asset.id);
      else editor.insertCustomStamp(asset.id);
    } catch (error) {
      setUploadError(uploadErrorMessage(error, t));
    }
  }

  async function createFillFromTexture(): Promise<void> {
    if (selectedFill === null) return;
    setUploadError(null);
    try {
      const asset = await pickAsset("texture");
      if (asset === null) return;
      const fill: CustomFill = {
        id: randomMapId(),
        name: newCustomFillName(),
        texture: asset.id,
      };
      await saveCustomFill(fill);
      editor.setFillCustomFill(selectedFill.id, fill.id);
    } catch (error) {
      setUploadError(uploadErrorMessage(error, t));
    }
  }

  async function createFillFromStamps(): Promise<void> {
    if (selectedFill === null || fillStampRefs.length === 0) return;
    setUploadError(null);
    try {
      const fill: CustomFill = {
        id: randomMapId(),
        name: newCustomFillName(),
        stamps: [...fillStampRefs],
      };
      await saveCustomFill(fill);
      editor.setFillCustomFill(selectedFill.id, fill.id);
      setFillStampRefs([]);
    } catch {
      setUploadError(t("customFill.failed"));
    }
  }

  const exportSize = printPixelSize(snapshot.doc.page, printWidthIn, dpi);
  const printHeightIn = Math.round((exportSize.heightPx / Math.max(dpi, 1)) * 10) / 10;
  const dpiLimit = dpiLimitAt(printWidthIn);

  function dpiLimitAt(widthIn: number): number {
    return Math.min(MAX_DPI, maxDpiForPrint(snapshot.doc.page, widthIn));
  }

  function setPrintWidth(widthIn: number): void {
    setPrintWidthIn(widthIn);
    setDpi((current) => Math.min(current, dpiLimitAt(widthIn)));
  }

  async function saveExport(): Promise<void> {
    setExportFailed(false);
    try {
      await save({ format: exportFormat, printWidthIn, dpi });
    } catch {
      setExportFailed(true);
    }
  }

  async function openPlace(): Promise<void> {
    setPlaceFailed(false);
    setPlaceTargets(null);
    setPlaceTargetId(null);
    setPlaceAlt(altText(snapshot.doc.name));
    setPlaceOpen(true);
    try {
      const targets = await place.listTargets();
      setPlaceTargets(targets);
      setPlaceTargetId(targets[0]?.id ?? null);
    } catch {
      setPlaceOpen(false);
      setPlaceFailed(true);
    }
  }

  async function submitPlace(): Promise<void> {
    const target = placeTargets?.find((candidate) => candidate.id === placeTargetId);
    if (target === undefined) return;
    setPlaceFailed(false);
    let image: PlacedImage;
    try {
      image = await place.prepare(placeAlt);
    } catch {
      setPlaceFailed(true);
      return;
    }
    setPlaceOpen(false);
    try {
      await place.finish(target, image);
    } catch {
      await place.notifyFailed();
    }
  }

  const rows = [...snapshot.elements].reverse();
  const showProperties =
    selected !== null ||
    snapshot.tool === "pen" ||
    snapshot.tool === "text" ||
    shapeTool !== null ||
    pouring;
  const zoomPercent = Math.round(snapshot.zoom * 100);
  const mapStylePicker = (
    <ui.RadioGroup
      label={t("properties.mapStyle")}
      orientation="vertical"
      options={MAP_STYLE_IDS.map((styleId) => ({
        value: styleId,
        label: t(MAP_STYLE_KEYS[styleId]),
      }))}
      selectedKey={snapshot.styleId}
      onChange={(event) => editor.setMapStyle(event.detail as MapStyleId)}
    />
  );
  const placeButton = (
    <ui.IconButton label={t("place.label")} icon="file-image" onPress={() => void openPlace()} />
  );
  const exportPanel = (
    <>
      <ui.RadioGroup
        label={t("export.format")}
        orientation="horizontal"
        options={[
          { value: "png", label: t("export.format.png") },
          { value: "svg", label: t("export.format.svg") },
        ]}
        selectedKey={exportFormat}
        onChange={(event) => setExportFormat(event.detail as "png" | "svg")}
      />
      {exportFormat === "png" ? (
        <>
          <ui.NumberField
            label={t("export.printWidth")}
            value={printWidthIn}
            minValue={MIN_PRINT_WIDTH_IN}
            maxValue={MAX_PRINT_WIDTH_IN}
            step={0.1}
            onChange={(event) => setPrintWidth(event.detail)}
          />
          <ui.NumberField
            label={t("export.dpi")}
            value={dpi}
            minValue={MIN_DPI}
            maxValue={dpiLimit}
            step={1}
            onChange={(event) => setDpi(event.detail)}
          />
          <ui.Text tone="muted">
            {format(t("export.size"), {
              width: exportSize.widthPx,
              height: exportSize.heightPx,
              heightIn: printHeightIn,
            })}
          </ui.Text>
        </>
      ) : null}
      <ui.Button variant="secondary" onPress={() => void saveExport()}>
        {t("export.save")}
      </ui.Button>
      {exportFailed ? <ui.Status tone="warning">{t("export.failed")}</ui.Status> : null}
    </>
  );

  return (
    <ui.Surface css={MAP_EDITOR_CSS}>
      <ui.Surface>
        <ui.View direction="row" gap="sm" align="center">
          <ui.Button
            variant="ghost"
            icon="arrow-left"
            onPress={() => void backToMaps({ toReturnTarget: returnTarget !== null })}
          >
            {returnTarget === null
              ? t("map.backToMaps")
              : t("map.backTo").replace("{label}", returnTarget)}
          </ui.Button>
          <ui.Button variant="ghost" onPress={() => setMapRename(snapshot.doc.name)}>
            {snapshot.doc.name}
          </ui.Button>
          <ui.IconButton
            label={t("chrome.undo")}
            icon="undo-2"
            isDisabled={!snapshot.canUndo}
            onPress={() => editor.undo()}
          />
          <ui.IconButton
            label={t("chrome.redo")}
            icon="redo-2"
            isDisabled={!snapshot.canRedo}
            onPress={() => editor.redo()}
          />
          {snapshot.saveFailed ? <ui.Status tone="warning">{t("map.saveFailed")}</ui.Status> : null}
        </ui.View>

        <ui.View direction="column" gap="sm" align="center">
          {TOOL_BELT.map((entry) => (
            <ui.IconButton
              key={entry.tool}
              label={t(entry.label)}
              icon={entry.icon}
              isSelected={snapshot.tool === entry.tool}
              onPress={() => editor.setTool(entry.tool)}
            />
          ))}
          <ui.IconButton
            label={t("chrome.layers")}
            icon="layers"
            isSelected={layersOpen}
            onPress={() => setLayersOpen((open) => !open)}
          />
        </ui.View>

        <ui.View direction="column" gap="sm">
          {snapshot.tool === "insert" ? (
            <>
              <ui.View direction="row" gap="sm" wrap>
                {stampOptions.map((option) => (
                  <ui.Button
                    key={option.value}
                    variant="ghost"
                    onPress={() => editor.setStamp(option.value)}
                  >
                    <ui.Image src={stampTileSrc(option.value)} alt={option.label} />
                    {option.value === snapshot.currentStampId ? (
                      <ui.Icon name="check" size="sm" />
                    ) : null}
                  </ui.Button>
                ))}
              </ui.View>
              <ui.NumberField
                label={t("properties.stamp.newSize")}
                value={snapshot.currentStampSize}
                minValue={MIN_STAMP_SIZE_MM}
                onChange={(event) => editor.setStampSize(event.detail)}
              />
              <ui.Button variant="secondary" icon="stamp" onPress={() => editor.insertStamp()}>
                {format(t("properties.placeStamp"), {
                  stamp: stampLabel(snapshot.currentStampId),
                })}
              </ui.Button>
              <ui.View direction="row" gap="sm" align="center">
                <ui.Separator />
                <ui.Text size="sm" tone="muted">
                  {t("properties.uploadOwn")}
                </ui.Text>
                <ui.Separator />
              </ui.View>
              <ui.Checkbox
                label={t("properties.asMapImage")}
                isSelected={asMapImage}
                onChange={(event) => setAsMapImage(event.detail)}
              />
              <ui.Button variant="secondary" icon="upload" onPress={() => void uploadPicture()}>
                {t("properties.upload")}
              </ui.Button>
              {uploadError === null ? null : <ui.Status tone="warning">{uploadError}</ui.Status>}
            </>
          ) : null}
        </ui.View>

        <ui.View direction="column" gap="sm">
          {layersOpen ? (
            <>
              <ui.View direction="row" gap="sm" align="center" justify="between">
                <ui.Text weight="semibold">{t("chrome.layers")}</ui.Text>
                <ui.View direction="row" gap="none" align="center">
                  <ui.IconButton
                    label={t("chrome.expandLayers")}
                    icon="chevrons-down"
                    isSelected={layersFullHeight}
                    onPress={() => setLayersFullHeight((full) => !full)}
                  />
                  <ui.IconButton
                    label={t("chrome.closeLayers")}
                    icon="x"
                    onPress={() => setLayersOpen(false)}
                  />
                </ui.View>
              </ui.View>
              {rows.length === 0 ? (
                <ui.Text size="sm" tone="muted">
                  {t("elements.empty")}
                </ui.Text>
              ) : null}
              <ui.List marker="none">
                {rows.map((element) => (
                  <ui.ListItem key={element.id}>
                    <ui.View direction="row" gap="none" align="center">
                      <ui.Button
                        variant={element.id === snapshot.selectedId ? "secondary" : "ghost"}
                        size="sm"
                        onPress={() => editor.select(element.id)}
                      >
                        <ui.Text size="sm" weight="medium">
                          {element.name}
                        </ui.Text>
                        <ui.Text size="sm" tone="muted">
                          {describe(element, t)}
                        </ui.Text>
                      </ui.Button>
                      <ui.IconButton
                        label={format(t("elements.hideFor"), { name: element.name })}
                        icon={element.hidden ? "eye-off" : "eye"}
                        isSelected={element.hidden}
                        onPress={() => editor.setHidden(element.id, !element.hidden)}
                      />
                      <ui.Popover
                        label={format(t("elements.moreFor"), { name: element.name })}
                        icon="ellipsis"
                        iconOnly
                        isOpen={rowMenuFor === element.id}
                        onOpenChange={(event) => setRowMenuFor(event.detail ? element.id : null)}
                      >
                        {rowMenuFor === element.id ? (
                          <ui.View direction="column" gap="none">
                            {menuItems(element).map((item) => (
                              <ui.Button
                                key={item.value}
                                variant="ghost"
                                size="sm"
                                onPress={() => {
                                  setRowMenuFor(null);
                                  menuAction(element, item.value);
                                }}
                              >
                                {item.label}
                              </ui.Button>
                            ))}
                          </ui.View>
                        ) : null}
                      </ui.Popover>
                    </ui.View>
                  </ui.ListItem>
                ))}
              </ui.List>
            </>
          ) : null}
        </ui.View>

        <ui.View direction="column" gap="none">
          <ui.Frame src={MAP_FRAME_SRC} title={t("map.frameTitle")} fill />
        </ui.View>

        <ui.View direction="column" gap="sm">
          {showProperties ? (
            propertiesMinimised ? (
              <ui.IconButton
                label={t("chrome.restoreProperties")}
                icon="sliders-horizontal"
                onPress={() => setPropertiesMinimised(false)}
              />
            ) : (
              <>
                <ui.View direction="column" gap="sm">
                  <ui.View direction="row" gap="sm" align="center" justify="between">
                    <ui.Text weight="semibold">
                      {selected === null ? t("properties.label") : selected.name}
                    </ui.Text>
                    <ui.View direction="row" gap="none" align="center">
                      {selected === null ? null : (
                        <ui.IconButton
                          label={t("properties.hidden")}
                          icon={selected.hidden ? "eye-off" : "eye"}
                          isSelected={selected.hidden}
                          onPress={() => editor.setHidden(selected.id, !selected.hidden)}
                        />
                      )}
                      {selected === null ? null : (
                        <ui.IconButton
                          label={t("properties.locked")}
                          icon={selected.locked ? "lock" : "lock-open"}
                          isSelected={selected.locked}
                          onPress={() => editor.setLocked(selected.id, !selected.locked)}
                        />
                      )}
                      <ui.IconButton
                        label={t("chrome.expandProperties")}
                        icon="chevrons-down"
                        isSelected={propertiesFullHeight}
                        onPress={() => setPropertiesFullHeight((full) => !full)}
                      />
                      <ui.IconButton
                        label={t("chrome.minimiseProperties")}
                        icon="minus"
                        onPress={() => setPropertiesMinimised(true)}
                      />
                    </ui.View>
                  </ui.View>
                  {selected === null ? null : (
                    <ui.TextField
                      key={`properties-name-${propertiesFocus}`}
                      label={t("properties.name")}
                      value={selected.name}
                      isRequired
                      autoFocus={propertiesFocus > 0}
                      onChange={(event) => editor.rename(selected.id, event.detail)}
                    />
                  )}
                </ui.View>

                <ui.Select
                  label={t("properties.lineStyle")}
                  options={LINE_STYLE_IDS.map((style) => ({
                    value: style,
                    label: t(LINE_STYLE_KEYS[style]),
                  }))}
                  selectedKey={snapshot.selectedLineStyle ?? snapshot.currentLineStyle}
                  onChange={(event) => editor.setLineStyle(event.detail as LineStyleId)}
                />
                {showFillColor ? (
                  <ui.ColorPicker
                    label={t("properties.fillColor")}
                    value={fillColor === null ? undefined : resolveColor(style, fillColor, "land")}
                    swatches={styleSwatches(style)}
                    isDisabled={!pouring && selected?.locked === true}
                    onChange={(event) =>
                      pouring || selected === null
                        ? editor.setFillColor(event.detail)
                        : editor.setElementFillColor(selected.id, event.detail)
                    }
                  />
                ) : null}
                {selected === null ? (
                  <ui.Text tone="muted">{t("properties.empty")}</ui.Text>
                ) : (
                  <>
                    {shape === null ? null : (
                      <>
                        <ui.NumberField
                          label={t("properties.shape.centerX")}
                          value={shape.cx}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setShapeGeometry(selected.id, { cx: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.shape.centerY")}
                          value={shape.cy}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setShapeGeometry(selected.id, { cy: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.shape.width")}
                          value={shape.width}
                          minValue={MIN_SHAPE_SIZE_MM}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setShapeGeometry(selected.id, { width: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.shape.height")}
                          value={shape.height}
                          minValue={MIN_SHAPE_SIZE_MM}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setShapeGeometry(selected.id, { height: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.shape.rotation")}
                          value={shape.rotation}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setShapeGeometry(selected.id, { rotation: event.detail })
                          }
                        />
                        {shape.kind === "polygon" ? (
                          <ui.NumberField
                            label={t("properties.shape.sides")}
                            value={shape.sides}
                            minValue={MIN_POLYGON_SIDES}
                            maxValue={MAX_POLYGON_SIDES}
                            step={1}
                            isDisabled={selected.locked}
                            onChange={(event) =>
                              editor.setShapeGeometry(selected.id, { sides: event.detail })
                            }
                          />
                        ) : null}
                        {shape.kind === "rectangle" ? (
                          <ui.NumberField
                            label={t("properties.shape.cornerRadius")}
                            value={shape.cornerRadius}
                            minValue={0}
                            isDisabled={selected.locked}
                            onChange={(event) =>
                              editor.setShapeGeometry(selected.id, { cornerRadius: event.detail })
                            }
                          />
                        ) : null}
                      </>
                    )}
                    {snapshot.selectedConvertedFrom === null ? null : (
                      <ui.Text tone="muted">
                        {t(CONVERTED_KEYS[snapshot.selectedConvertedFrom])}
                      </ui.Text>
                    )}
                    {stamp === null ? null : (
                      <>
                        <ui.NumberField
                          label={t("properties.stamp.x")}
                          value={stamp.transform.x}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setStampTransform(selected.id, { x: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.stamp.y")}
                          value={stamp.transform.y}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setStampTransform(selected.id, { y: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={
                            stamp.scale === undefined
                              ? t("properties.stamp.size")
                              : t("properties.stamp.maxLength")
                          }
                          value={stamp.transform.size}
                          minValue={MIN_STAMP_SIZE_MM}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setStampTransform(selected.id, { size: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.stamp.rotation")}
                          value={stamp.transform.rotation}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setStampTransform(selected.id, { rotation: event.detail })
                          }
                        />
                        {stampRecolours(stamp.stampRef) ? (
                          <ui.ColorPicker
                            label={t("properties.stamp.color")}
                            value={resolveColor(style, stamp.color, "ink")}
                            swatches={styleSwatches(style)}
                            isDisabled={selected.locked}
                            onChange={(event) => editor.setStampColor(selected.id, event.detail)}
                          />
                        ) : null}
                        {stamp.scale === undefined ? null : (
                          <>
                            <ui.RadioGroup
                              label={t("properties.stamp.unit")}
                              orientation="horizontal"
                              options={STAMP_SCALE_UNITS.map((unit) => ({
                                value: unit,
                                label: t(STAMP_UNIT_KEYS[unit]),
                              }))}
                              selectedKey={stamp.scale.unit}
                              isDisabled={selected.locked}
                              onChange={(event) =>
                                editor.setStampScale(selected.id, {
                                  unit: event.detail as StampScaleUnit,
                                })
                              }
                            />
                            <ui.NumberField
                              label={t("properties.stamp.span")}
                              value={stamp.scale.span}
                              minValue={1}
                              isDisabled={selected.locked}
                              onChange={(event) =>
                                editor.setStampScale(selected.id, { span: event.detail })
                              }
                            />
                          </>
                        )}
                      </>
                    )}
                    {image === null ? null : (
                      <>
                        <ui.NumberField
                          label={t("properties.image.size")}
                          value={image.transform.size}
                          minValue={MIN_STAMP_SIZE_MM}
                          isDisabled={selected.locked}
                          onChange={(event) => editor.setImageSize(selected.id, event.detail)}
                        />
                        <ui.Slider
                          label={t("properties.image.opacity")}
                          value={Math.round(image.opacity * 100)}
                          minValue={Math.round(MIN_IMAGE_OPACITY * 100)}
                          maxValue={Math.round(MAX_IMAGE_OPACITY * 100)}
                          step={1}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setImageOpacity(selected.id, event.detail / 100)
                          }
                        />
                        <ui.Switch
                          label={t("properties.image.exportable")}
                          isSelected={image.exportable}
                          isDisabled={selected.locked}
                          onChange={(event) => editor.setImageExportable(selected.id, event.detail)}
                        />
                      </>
                    )}
                    {label === null ? null : (
                      <>
                        {label.text.includes("\n") ? (
                          <ui.TextArea
                            key={`label-text-${snapshot.labelTextFocus}`}
                            label={t("properties.mapLabel.text")}
                            value={label.text}
                            rows={Math.min(6, label.text.split("\n").length)}
                            autoFocus={labelFocusRequested}
                            placeholder={t("element.labelPlaceholder")}
                            isDisabled={selected.locked}
                            onChange={(event) => editor.setLabelText(selected.id, event.detail)}
                          />
                        ) : (
                          <ui.TextField
                            key={`label-text-${snapshot.labelTextFocus}`}
                            label={t("properties.mapLabel.text")}
                            value={label.text}
                            autoFocus={labelFocusRequested}
                            placeholder={t("element.labelPlaceholder")}
                            isDisabled={selected.locked}
                            onChange={(event) => editor.setLabelText(selected.id, event.detail)}
                          />
                        )}
                        <ui.Select
                          label={t("properties.mapLabel.font")}
                          options={LABEL_FONT_IDS.map((font) => ({
                            value: font,
                            label:
                              font === "pdf"
                                ? snapshot.pdfFontFamily === null
                                  ? t("font.pdfNotInstalled")
                                  : format(t("font.pdfInstalled"), {
                                      family: snapshot.pdfFontFamily,
                                    })
                                : t(LABEL_FONT_KEYS[font]),
                          }))}
                          selectedKey={label.font}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelFont(selected.id, event.detail as MapLabelFont)
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.size")}
                          value={label.size}
                          minValue={MIN_LABEL_SIZE_MM}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { size: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.letterSpacing")}
                          value={label.letterSpacing}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { letterSpacing: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.halo")}
                          value={label.halo}
                          minValue={0}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { halo: event.detail })
                          }
                        />
                        <ui.ColorPicker
                          label={t("properties.mapLabel.color")}
                          value={resolveColor(style, label.color, "label")}
                          swatches={styleSwatches(style)}
                          isDisabled={selected.locked}
                          onChange={(event) => editor.setLabelColor(selected.id, event.detail)}
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.x")}
                          value={label.x}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { x: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.y")}
                          value={label.y}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { y: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.rotation")}
                          value={label.rotation}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { rotation: event.detail })
                          }
                        />
                        <ui.Switch
                          label={t("properties.mapLabel.autoWidth")}
                          isSelected={label.sizing === "auto"}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelSizing(selected.id, event.detail ? "auto" : "fixed")
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.width")}
                          value={
                            Math.round((snapshot.selectedLabelLayout?.width ?? label.width) * 10) /
                            10
                          }
                          minValue={MIN_LABEL_WIDTH_MM}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { width: event.detail })
                          }
                        />
                        <ui.NumberField
                          label={t("properties.mapLabel.bend")}
                          value={label.bend}
                          description={
                            (snapshot.selectedLabelLayout?.lines ?? 1) > 1
                              ? t("properties.mapLabel.bendOneLine")
                              : undefined
                          }
                          isDisabled={
                            selected.locked || (snapshot.selectedLabelLayout?.lines ?? 1) > 1
                          }
                          onChange={(event) =>
                            editor.setLabelLayout(selected.id, { bend: event.detail })
                          }
                        />
                      </>
                    )}
                    {snapshot.selectedIsLine ? (
                      <ui.Switch
                        label={t("properties.enclosesFills")}
                        isSelected={snapshot.selectedEnclosesFills ?? false}
                        onChange={(event) => editor.setEnclosesFills(selected.id, event.detail)}
                      />
                    ) : null}
                    {selectedLine === null ? null : (
                      <ui.ColorPicker
                        label={t("properties.mapLine.color")}
                        value={resolveColor(
                          style,
                          selectedLine.color,
                          lineRole(selectedLine.style)
                        )}
                        swatches={styleSwatches(style)}
                        isDisabled={selected.locked}
                        onChange={(event) => editor.setLineColor(selectedLine.id, event.detail)}
                      />
                    )}
                    {snapshot.selectedIsLine || snapshot.selectedIsFill ? (
                      <>
                        <ui.Switch
                          label={t("properties.softEdge")}
                          isSelected={snapshot.selectedSoftEdge !== null}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setSoftEdge(
                              selected.id,
                              event.detail ? DEFAULT_SOFT_EDGE_MM : null
                            )
                          }
                        />
                        <ui.Slider
                          label={t("properties.softEdgeAmount")}
                          value={snapshot.selectedSoftEdge ?? DEFAULT_SOFT_EDGE_MM}
                          minValue={MIN_SOFT_EDGE_MM}
                          maxValue={MAX_SOFT_EDGE_MM}
                          step={SOFT_EDGE_STEP_MM}
                          isDisabled={selected.locked}
                          onChange={(event) => editor.setSoftEdge(selected.id, event.detail)}
                        />
                      </>
                    ) : null}
                    {snapshot.selectedIsFill ? (
                      <>
                        <ui.Select
                          label={t("properties.fillTexture")}
                          options={[
                            { value: NONE, label: t("properties.none") },
                            ...TEXTURE_IDS.map((id) => ({ value: id, label: t(TEXTURE_KEYS[id]) })),
                          ]}
                          selectedKey={snapshot.selectedFillTexture ?? NONE}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setFillTexture(
                              selected.id,
                              event.detail === NONE ? null : event.detail
                            )
                          }
                        />
                        <ui.Select
                          label={t("properties.fillScatter")}
                          options={[
                            { value: NONE, label: t("properties.none") },
                            ...BASE_STAMP_IDS.map((id) => ({
                              value: id,
                              label: t(stampNameKey(id)),
                            })),
                          ]}
                          selectedKey={scatterStampId ?? NONE}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setFillScatter(
                              selected.id,
                              event.detail === NONE ? null : event.detail
                            )
                          }
                        />
                        {scatter === null ? null : (
                          <ui.Slider
                            label={t("properties.scatterSpacing")}
                            value={scatter.spacing}
                            minValue={MIN_SCATTER_SPACING_MM}
                            maxValue={MAX_SCATTER_SPACING_MM}
                            isDisabled={selected.locked}
                            onChange={(event) =>
                              editor.setFillScatterSpacing(selected.id, event.detail)
                            }
                          />
                        )}
                        <ui.Select
                          label={t("properties.customFill")}
                          options={fitOptions(
                            [
                              { value: NONE, label: t("properties.none") },
                              ...[...snapshot.library.customFills.values()].map((customFill) => ({
                                value: customFill.id,
                                label: customFill.name,
                              })),
                            ],
                            selectedFill?.content.customFill ?? NONE
                          )}
                          selectedKey={selectedFill?.content.customFill ?? NONE}
                          isDisabled={selected.locked}
                          onChange={(event) =>
                            editor.setFillCustomFill(
                              selected.id,
                              event.detail === NONE ? null : event.detail
                            )
                          }
                        />
                        <ui.Text weight="semibold">{t("properties.newCustomFill")}</ui.Text>
                        <ui.IconButton
                          label={t("properties.customFill.texture")}
                          icon="image-plus"
                          isDisabled={selected.locked}
                          onPress={() => void createFillFromTexture()}
                        />
                        {customStamps.length === 0 ? null : (
                          <>
                            <ui.Collection
                              label={t("properties.customFill.stamps")}
                              selectionMode="multiple"
                              selectedKeys={fillStampRefs}
                              onSelectionChange={(event) => setFillStampRefs([...event.detail])}
                            >
                              {fillStampRows.map((customStamp) => (
                                <ui.CollectionRow
                                  key={customStamp.ref}
                                  id={customStamp.ref}
                                  label={clampLabel(customStamp.name)}
                                />
                              ))}
                            </ui.Collection>
                            <ui.IconButton
                              label={t("properties.customFill.create")}
                              icon="plus"
                              isDisabled={selected.locked || fillStampRefs.length === 0}
                              onPress={() => void createFillFromStamps()}
                            />
                          </>
                        )}
                      </>
                    ) : null}
                  </>
                )}

                <ui.View direction="row" gap="sm" align="center" wrap>
                  {useMapStyleColorTarget === null ? null : (
                    <ui.IconButton
                      label={t("properties.useMapStyleColor")}
                      icon="paintbrush"
                      isDisabled={
                        selected?.locked === true || followsStyle(useMapStyleColorTarget.color)
                      }
                      onPress={() =>
                        selected === null ? undefined : editor.clearElementColor(selected.id)
                      }
                    />
                  )}
                  {shapeTool === null ? null : (
                    <ui.IconButton
                      label={t(PLACE_SHAPE_KEYS[shapeTool])}
                      icon={SHAPE_TOOL_ICONS[shapeTool]}
                      onPress={() => editor.placeShape(shapeTool)}
                    />
                  )}
                  {snapshot.tool === "text" ? (
                    <ui.IconButton
                      label={t("properties.mapLabel.place")}
                      icon="type"
                      onPress={() => editor.insertLabel()}
                    />
                  ) : null}
                  {scatter === null || selected === null ? null : (
                    <ui.IconButton
                      label={t("properties.reseed")}
                      icon="dices"
                      isDisabled={selected.locked}
                      onPress={() => editor.reseedFillScatter(selected.id)}
                    />
                  )}
                  {snapshot.selectedIsLine || snapshot.selectedIsAreaFill ? (
                    <>
                      <ui.IconButton
                        label={t("properties.roughen")}
                        icon="waves"
                        onPress={() => editor.roughen()}
                      />
                      <ui.Slider
                        label={t("properties.roughenStrength")}
                        value={snapshot.roughenStrength}
                        minValue={MIN_ROUGHEN_STRENGTH_MM}
                        maxValue={MAX_ROUGHEN_STRENGTH_MM}
                        step={0.1}
                        onChange={(event) => editor.setRoughenStrength(event.detail)}
                      />
                    </>
                  ) : null}
                </ui.View>
              </>
            )
          ) : null}
        </ui.View>

        <ui.View direction="row" gap="sm" align="center">
          <ui.View direction="row" gap="sm" align="center">
            <ui.Popover label={t("properties.mapStyle")} icon="palette" iconOnly>
              {mapStylePicker}
            </ui.Popover>
            {placeButton}
            {placeFailed ? <ui.Status tone="warning">{t("place.failed")}</ui.Status> : null}
            <ui.Popover label={t("export.label")} icon="download" iconOnly>
              <ui.View direction="column" gap="sm">
                {exportPanel}
              </ui.View>
            </ui.Popover>
          </ui.View>
          <ui.View direction="row" gap="sm" align="center">
            <ui.Popover label={t("chrome.more")} icon="ellipsis" iconOnly>
              <ui.View direction="column" gap="sm">
                {mapStylePicker}
                {placeButton}
                <ui.Text weight="semibold">{t("export.label")}</ui.Text>
                {exportPanel}
              </ui.View>
            </ui.Popover>
          </ui.View>
        </ui.View>

        <ui.View direction="row" gap="sm" align="center">
          <ui.IconButton
            label={t("chrome.zoomOut")}
            icon="zoom-out"
            onPress={() => editor.zoomOut()}
          />
          <ui.Button variant="ghost" onPress={() => editor.zoomReset()}>
            {format(t("chrome.zoom"), { percent: zoomPercent })}
          </ui.Button>
          <ui.IconButton
            label={t("chrome.zoomIn")}
            icon="zoom-in"
            onPress={() => editor.zoomIn()}
          />
        </ui.View>
      </ui.Surface>

      <ui.Modal
        title={t("place.title")}
        isOpen={placeOpen}
        onOpenChange={(event) => {
          if (!event.detail) setPlaceOpen(false);
        }}
      >
        {placeOpen ? (
          <ui.View direction="column" gap="md">
            {placeTargets === null ? (
              <ui.Text tone="muted">{t("place.loading")}</ui.Text>
            ) : (
              <ui.Select
                label={t("place.target")}
                options={placeTargetOptions(placeTargets, placeTargetId)}
                selectedKey={placeTargetId ?? undefined}
                onChange={(event) => setPlaceTargetId(event.detail)}
              />
            )}
            <ui.TextField
              label={t("place.alt")}
              value={placeAlt}
              onInput={(event) => setPlaceAlt(altText(event.detail))}
            />
            <ui.View direction="row" gap="sm" justify="end">
              <ui.Button variant="secondary" onPress={() => setPlaceOpen(false)}>
                {t("place.cancel")}
              </ui.Button>
              <ui.Button
                variant="primary"
                isDisabled={placeTargets === null || placeTargetId === null}
                onPress={() => void submitPlace()}
              >
                {t("place.submit")}
              </ui.Button>
            </ui.View>
          </ui.View>
        ) : null}
      </ui.Modal>

      <ui.Modal
        title={t("properties.renameTitle")}
        isOpen={dialog !== null}
        onOpenChange={(event) => {
          if (!event.detail) setDialog(null);
        }}
      >
        {dialog === null ? null : (
          <ui.View direction="column" gap="md">
            <ui.TextField
              label={t("properties.name")}
              value={dialog.name}
              autoFocus
              isRequired
              onInput={(event) =>
                setDialog((current) =>
                  current === null ? null : { ...current, name: event.detail }
                )
              }
            />
            <ui.View direction="row" gap="sm" justify="end">
              <ui.Button variant="secondary" onPress={() => setDialog(null)}>
                {t("properties.cancel")}
              </ui.Button>
              <ui.Button variant="primary" onPress={submitRename}>
                {t("properties.renameSubmit")}
              </ui.Button>
            </ui.View>
          </ui.View>
        )}
      </ui.Modal>

      <ui.Modal
        title={t("rename.title")}
        isOpen={mapRename !== null}
        onOpenChange={(event) => {
          if (!event.detail) setMapRename(null);
        }}
      >
        {mapRename === null ? null : (
          <ui.View direction="column" gap="md">
            <ui.TextField
              label={t("properties.name")}
              value={mapRename}
              autoFocus
              isRequired
              onInput={(event) => setMapRename(event.detail)}
            />
            <ui.View direction="row" gap="sm" justify="end">
              <ui.Button variant="secondary" onPress={() => setMapRename(null)}>
                {t("dialog.cancel")}
              </ui.Button>
              <ui.Button
                variant="primary"
                isDisabled={mapRename.trim() === ""}
                onPress={submitMapRename}
              >
                {t("rename.submit")}
              </ui.Button>
            </ui.View>
          </ui.View>
        )}
      </ui.Modal>
    </ui.Surface>
  );
}

function useReturnTarget(client: PluginClient): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => Promise<void>) | null = null;
    void client
      .on("navigation.returnTargetChanged", (payload) => {
        if (active) setLabel(payload.label);
      })
      .then((off) => {
        if (active) unsubscribe = off;
        else void off();
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unsubscribe !== null) void unsubscribe();
    };
  }, [client]);
  return label;
}

export function createMapPage(deps: MapPageDeps): ComponentType {
  const { client, runtime, backToMaps } = deps;
  const assets = createAssetStore(client.storage);
  const loadAsset = (id: string) => assets.getAsset(id);

  return function MapPage() {
    const language = useLanguage(client);
    const languageRef = useRef(language);
    languageRef.current = language;
    const returnTarget = useReturnTarget(client);
    const editor = runtime.editor;

    useEffect(() => {
      if (editor === null) return;
      let live = true;
      void Promise.all([assets.listAssets(), assets.listCustomFills()])
        .then(([index, customFills]) => {
          if (!live) return;
          editor.setAssetLibrary({
            library: mapLibrary(index, customFills),
            load: (id) => assets.getAsset(id),
          });
        })
        .catch(async (error: unknown) => {
          console.warn("Maps: the Library could not be loaded", error);
          if (!live) return;
          const language = await client.language.get().then(
            (value) => value.language,
            () => languageRef.current
          );
          if (!live) return;
          void client.notifications
            .show({
              variant: "error",
              message: translate(language, "library.loadFailed"),
            })
            .catch((notifyError: unknown) => {
              console.warn("Maps: the Library failure notice could not be shown", notifyError);
            });
        });
      return () => {
        live = false;
      };
    }, [editor]);

    async function refreshLibrary(): Promise<void> {
      if (editor === null) return;
      const [index, customFills] = await Promise.all([
        assets.listAssets(),
        assets.listCustomFills(),
      ]);
      editor.setAssetLibrary({
        library: mapLibrary(index, customFills),
        load: (id) => assets.getAsset(id),
      });
    }

    async function pickAsset(use: AssetUse): Promise<MapAsset | null> {
      if (editor === null) return null;
      const asset = await pickAndSaveAsset(client, editor, assets, use);
      if (asset !== null) await refreshLibrary();
      return asset;
    }

    async function saveCustomFill(fill: CustomFill): Promise<void> {
      await assets.saveCustomFill(fill);
      await refreshLibrary();
    }

    const t = (key: MapsKey) => translate(language, key);
    if (editor === null) {
      return (
        <ui.EmptyState
          title={t("map.emptyTitle")}
          description={t("map.emptyDescription")}
          icon="map"
        >
          <ui.Button variant="primary" onPress={() => void backToMaps()}>
            {t("map.backToMaps")}
          </ui.Button>
        </ui.EmptyState>
      );
    }
    return (
      <MapEditorView
        editor={editor}
        t={t}
        returnTarget={returnTarget}
        backToMaps={backToMaps}
        save={(options) =>
          saveMapImage({ client, editor, exportFonts: runtime.exportFonts }, options)
        }
        place={{
          listTargets: () => listPlaceTargets(client, editor.getSnapshot().doc),
          prepare: (alt) => preparePlace({ editor, exportFonts: runtime.exportFonts }, alt),
          finish: (target, image) => finishPlace(client, target, image),
          notifyFailed: async () => {
            await client.notifications.show({ variant: "error", message: t("place.failed") });
          },
        }}
        pickAsset={pickAsset}
        loadAsset={loadAsset}
        saveCustomFill={saveCustomFill}
      />
    );
  };
}
