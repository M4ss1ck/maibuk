import type { ComponentType } from "react";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  PLUGIN_MIGRATE_DATA_REQUEST,
  type CanvasReferenceSourceRequests,
  type CanvasReferenceSourceResolution,
  type CanvasReferenceSourceRow,
  type HostRequestHandler,
  type PluginClient,
  type PluginFrame,
  canvasReferenceRequests,
} from "@/plugin-sdk";
import { createMapEditor, type MapEditor } from "./editor";
import type { ExportFont } from "./export";
import { bundledFonts } from "./font-bytes";
import type { FrameFontMessage } from "./frame-protocol";
import { MAP_PAGE_ID, createMapPage } from "./map-page";
import {
  MAP_LABEL_FONT_FAMILIES,
  createMapStore,
  migrateMapsData,
  type MapIndexEntry,
} from "./maps";
import { MAPS_PAGE_ID, createBookFilter, createMapsPage } from "./maps-page";
import { MAP_STYLE_IDS } from "./styles";

export { MAPS_PAGE_ID, MAP_PAGE_ID };

export const OPEN_MAPS = "openMaps";
export const BOOK_MAPS = "bookMaps";
export const OPEN_MAP = "openMap";
export const UNDO = "undo";
export const REDO = "redo";
export const ZOOM_IN = "zoomIn";
export const ZOOM_OUT = "zoomOut";
export const ZOOM_RESET = "zoomReset";
export const PAN_LEFT = "panLeft";
export const PAN_RIGHT = "panRight";
export const PAN_UP = "panUp";
export const PAN_DOWN = "panDown";
export const MOVE_LEFT = "moveLeft";
export const MOVE_RIGHT = "moveRight";
export const MOVE_UP = "moveUp";
export const MOVE_DOWN = "moveDown";
export const MOVE_LEFT_FAR = "moveLeftFar";
export const MOVE_RIGHT_FAR = "moveRightFar";
export const MOVE_UP_FAR = "moveUpFar";
export const MOVE_DOWN_FAR = "moveDownFar";
export const SCALE_UP = "scaleUp";
export const SCALE_DOWN = "scaleDown";
export const SCALE_UP_FINE = "scaleUpFine";
export const SCALE_DOWN_FINE = "scaleDownFine";
export const ROTATE_CLOCKWISE = "rotateClockwise";
export const ROTATE_COUNTER_CLOCKWISE = "rotateCounterClockwise";
export const ROTATE_CLOCKWISE_FINE = "rotateClockwiseFine";
export const ROTATE_COUNTER_CLOCKWISE_FINE = "rotateCounterClockwiseFine";
export const SELECT_TOOL = "selectTool";
export const HAND_TOOL = "handTool";
export const PENCIL_TOOL = "pencilTool";
export const PEN_TOOL = "penTool";
export const BUCKET_TOOL = "bucketTool";
export const AREA_TOOL = "areaTool";
export const INSERT_TOOL = "insertTool";
export const TEXT_TOOL = "textTool";
export const ELLIPSE_TOOL = "ellipseTool";
export const RECTANGLE_TOOL = "rectangleTool";
export const POLYGON_TOOL = "polygonTool";
export const ERASER_TOOL = "eraserTool";
export const ROUGHEN = "roughen";
export const NEXT_MAP_STYLE = "nextMapStyle";
export const DELETE_ELEMENT = "deleteElement";

const MOVE_STEP_MM = 1;
const MOVE_FAR_STEP_MM = 10;

const SCALE_STEP = 0.1;
const SCALE_FINE_STEP = 0.01;
const ROTATE_STEP_DEG = 15;
const ROTATE_FINE_STEP_DEG = 1;

export type MapsServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

export interface MapsRuntime {
  currentMapId: string | null;
  editor: MapEditor | null;
  language: string;
  openMap(id: string): Promise<boolean>;
  backToMaps(options?: { toReturnTarget?: boolean }): Promise<void>;
  exportFonts(): Promise<readonly ExportFont[]>;
}

interface InstalledPdfFont {
  bytes: ArrayBuffer;
  family: string;
}

export function startMaps(client: PluginClient, serve: MapsServe): MapsRuntime {
  const store = createMapStore(client.storage);
  const filter = createBookFilter();
  let framePort: MessagePort | null = null;
  let pdfFont: Promise<InstalledPdfFont | null> | null = null;
  let pdfFontFamily: string | null = null;

  const runtime: MapsRuntime = {
    currentMapId: null,
    editor: null,
    language: "en",
    openMap,
    backToMaps,
    exportFonts,
  };

  void client.language
    .get()
    .then((value) => {
      runtime.language = value.language;
    })
    .catch(() => {});
  void client
    .on("language.changed", (payload) => {
      runtime.language = payload.language;
    })
    .catch(() => {});

  client.onFrame(handoff);

  void loadPdfFont();

  async function openMap(id: string): Promise<boolean> {
    if (runtime.editor !== null) {
      await runtime.editor.flush();
      runtime.editor.dispose();
      runtime.editor = null;
    }
    runtime.currentMapId = null;
    const doc = await store.load(id);
    if (doc === null) return false;
    runtime.currentMapId = id;
    const editor = createMapEditor({ store, doc, language: () => runtime.language });
    editor.setPdfFontFamily(pdfFontFamily);
    runtime.editor = editor;
    if (framePort !== null) editor.attachFrame(framePort);
    await client.navigation.openPage({ pageId: MAP_PAGE_ID });
    return true;
  }

  async function backToMaps(options: { toReturnTarget?: boolean } = {}): Promise<void> {
    const editor = runtime.editor;
    if (editor !== null) {
      await editor.flush();
      if (editor.hasPendingSave()) return;
      editor.dispose();
    }
    runtime.editor = null;
    runtime.currentMapId = null;
    if (options.toReturnTarget === true) {
      const answer = await client.navigation.return();
      if (answer.status === "returned") return;
    }
    await client.navigation.openPage({ pageId: MAPS_PAGE_ID });
  }

  async function exportFonts(): Promise<readonly ExportFont[]> {
    const bundled = bundledFonts();
    const pdf = await loadPdfFont();
    if (pdf === null) return bundled;
    return [
      ...bundled,
      {
        family: MAP_LABEL_FONT_FAMILIES.pdf,
        bytes: new Uint8Array(pdf.bytes),
        mime: "font/ttf",
      },
    ];
  }

  function handoff(frame: PluginFrame): void {
    framePort = frame.port;
    frame.port.onmessage = (event: MessageEvent) => runtime.editor?.handleFrameMessage(event.data);
    frame.port.start();
    runtime.editor?.attachFrame(frame.port);
    void sendPdfFont(frame.port);
  }

  async function sendPdfFont(port: MessagePort): Promise<void> {
    const font = await loadPdfFont();
    if (font === null) return;
    const message: FrameFontMessage = {
      kind: "font",
      family: MAP_LABEL_FONT_FAMILIES.pdf,
      bytes: font.bytes,
    };
    port.postMessage(message);
  }

  function loadPdfFont(): Promise<InstalledPdfFont | null> {
    if (pdfFont === null) {
      pdfFont = readPdfFont().then((font) => {
        pdfFontFamily = font?.family ?? null;
        runtime.editor?.setPdfFontFamily(pdfFontFamily);
        return font;
      });
    }
    return pdfFont;
  }

  async function readPdfFont(): Promise<InstalledPdfFont | null> {
    try {
      const installed = await client.fonts.list();
      const first = installed[0];
      if (first === undefined) return null;
      const bytes = await client.fonts.read({ id: first.id });
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return { bytes: copy.buffer, family: first.family };
    } catch {
      return null;
    }
  }

  async function runCommand(params: unknown): Promise<null> {
    const { id, target } = (params ?? {}) as {
      id?: unknown;
      target?: { kind?: unknown; id?: unknown };
    };
    if (typeof id !== "string") return null;
    if (id === BOOK_MAPS && target?.kind === "book" && typeof target.id === "string") {
      filter.set(target.id);
    }
    if (id === BOOK_MAPS || id === OPEN_MAPS) {
      await client.navigation.openPage({ pageId: MAPS_PAGE_ID });
      return null;
    }
    if (id === OPEN_MAP) {
      await client.navigation.openPage({ pageId: MAP_PAGE_ID });
      return null;
    }
    runEditorCommand(runtime.editor, id);
    return null;
  }

  async function referenceRows(entries?: MapIndexEntry[]): Promise<CanvasReferenceSourceRow[]> {
    const listed = entries ?? (await store.list());
    const books = await client.library.books.list().catch(() => []);
    const titles = new Map(books.map((book) => [book.id, book.title]));
    return listed.map((entry) => {
      const bookTitle = entry.bookId === null ? undefined : titles.get(entry.bookId);
      return bookTitle === undefined
        ? { id: entry.id, title: entry.name }
        : { id: entry.id, title: entry.name, subtitle: bookTitle };
    });
  }

  const referenceSource: CanvasReferenceSourceRequests = {
    async list(query) {
      const needle = query.trim().toLocaleLowerCase();
      const rows = await referenceRows();
      return rows.filter((row) => row.title.toLocaleLowerCase().includes(needle));
    },

    async resolve(ids) {
      const entries = await store.list();
      const rows = await referenceRows(entries);
      const answers: Record<string, CanvasReferenceSourceResolution> = {};
      for (const id of ids) {
        const row = rows.find((candidate) => candidate.id === id);
        if (row === undefined) {
          answers[id] = { status: "missing" };
          continue;
        }
        const preview = entries.find((entry) => entry.id === id)?.preview;
        answers[id] = {
          status: "present",
          title: row.title,
          ...(row.subtitle === undefined ? {} : { subtitle: row.subtitle }),
          ...(preview === undefined || preview === "" ? {} : { image: preview }),
        };
      }
      return answers;
    },

    async open(id) {
      return (await openMap(id)) ? "opened" : "missing";
    },
  };

  serve(client, {
    pages: {
      [MAPS_PAGE_ID]: createMapsPage({ client, store, filter, openMap }),
      [MAP_PAGE_ID]: createMapPage({ client, runtime, backToMaps }),
    },
    onHostRequest: canvasReferenceRequests({ maps: referenceSource }, async (method, params) => {
      if (method === "health.check") return "pong";
      if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(params);
      if (method === PLUGIN_MIGRATE_DATA_REQUEST) {
        await migrateMapsData(client.storage, (params as { from: number }).from);
        return null;
      }
      throw new Error(`No handler for ${method}`);
    }),
  });

  return runtime;
}

function runEditorCommand(editor: MapEditor | null, id: string): void {
  if (editor === null) return;
  switch (id) {
    case UNDO:
      editor.undo();
      break;
    case REDO:
      editor.redo();
      break;
    case ZOOM_IN:
      editor.zoomIn();
      break;
    case ZOOM_OUT:
      editor.zoomOut();
      break;
    case ZOOM_RESET:
      editor.zoomReset();
      break;
    case PAN_LEFT:
      editor.panLeft();
      break;
    case PAN_RIGHT:
      editor.panRight();
      break;
    case PAN_UP:
      editor.panUp();
      break;
    case PAN_DOWN:
      editor.panDown();
      break;
    case MOVE_LEFT:
      editor.move(-MOVE_STEP_MM, 0);
      break;
    case MOVE_RIGHT:
      editor.move(MOVE_STEP_MM, 0);
      break;
    case MOVE_UP:
      editor.move(0, -MOVE_STEP_MM);
      break;
    case MOVE_DOWN:
      editor.move(0, MOVE_STEP_MM);
      break;
    case MOVE_LEFT_FAR:
      editor.move(-MOVE_FAR_STEP_MM, 0);
      break;
    case MOVE_RIGHT_FAR:
      editor.move(MOVE_FAR_STEP_MM, 0);
      break;
    case MOVE_UP_FAR:
      editor.move(0, -MOVE_FAR_STEP_MM);
      break;
    case MOVE_DOWN_FAR:
      editor.move(0, MOVE_FAR_STEP_MM);
      break;
    case SCALE_UP:
      editor.scaleSelection(1 + SCALE_STEP);
      break;
    case SCALE_DOWN:
      editor.scaleSelection(1 - SCALE_STEP);
      break;
    case SCALE_UP_FINE:
      editor.scaleSelection(1 + SCALE_FINE_STEP);
      break;
    case SCALE_DOWN_FINE:
      editor.scaleSelection(1 - SCALE_FINE_STEP);
      break;
    case ROTATE_CLOCKWISE:
      editor.rotateSelection(ROTATE_STEP_DEG);
      break;
    case ROTATE_COUNTER_CLOCKWISE:
      editor.rotateSelection(-ROTATE_STEP_DEG);
      break;
    case ROTATE_CLOCKWISE_FINE:
      editor.rotateSelection(ROTATE_FINE_STEP_DEG);
      break;
    case ROTATE_COUNTER_CLOCKWISE_FINE:
      editor.rotateSelection(-ROTATE_FINE_STEP_DEG);
      break;
    case SELECT_TOOL:
      editor.setTool("select");
      break;
    case HAND_TOOL:
      editor.setTool("hand");
      break;
    case PENCIL_TOOL:
      editor.setTool("pencil");
      break;
    case PEN_TOOL:
      editor.setTool("pen");
      break;
    case BUCKET_TOOL:
      editor.setTool("bucket");
      break;
    case AREA_TOOL:
      editor.setTool("area");
      break;
    case INSERT_TOOL:
      editor.setTool("insert");
      break;
    case TEXT_TOOL:
      editor.setTool("text");
      break;
    case ELLIPSE_TOOL:
      editor.setTool("ellipse");
      break;
    case RECTANGLE_TOOL:
      editor.setTool("rectangle");
      break;
    case POLYGON_TOOL:
      editor.setTool("polygon");
      break;
    case ERASER_TOOL:
      editor.setTool("eraser");
      break;
    case ROUGHEN:
      editor.roughen();
      break;
    case NEXT_MAP_STYLE: {
      const style = editor.getSnapshot().styleId;
      const next = MAP_STYLE_IDS[(MAP_STYLE_IDS.indexOf(style) + 1) % MAP_STYLE_IDS.length];
      editor.setMapStyle(next);
      break;
    }
    case DELETE_ELEMENT: {
      const selected = editor.getSnapshot().selectedId;
      if (selected !== null) editor.deleteElement(selected);
      break;
    }
  }
}
