import { readFileSync } from "node:fs";
import { createElement, useEffect } from "react";
import { join } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, vi } from "vitest";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { createTestHost as createKitHost } from "@/features/plugins/test-kit";
import type { TestHost, TestPdfFont } from "@/features/plugins/types";
import {
  registerPluginCommands,
  type CommandId,
  type PluginCommandDeclaration,
} from "@/lib/shortcut-registry";
import { useShortcuts } from "@/lib/shortcuts";
import { createPluginClient, type PluginClient, type PluginFrame } from "@/plugin-sdk";
import { PLUGIN_COMMAND_RUN_REQUEST } from "@/plugin-sdk/protocol";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { type MapEditor } from "./editor";
import { ASSETS_KEY, assetKey, type AssetIndexEntry, type MapAsset } from "./assets";
import type { FrameFontMessage } from "./frame-protocol";
import en from "./locales/runtime/en.json";
import {
  INDEX_KEY,
  mapKey,
  type MapDocument,
  type MapElement,
  type MapFillContent,
  type MapFillElement,
  type MapIndexEntry,
  type MapImageElement,
  type MapLineElement,
} from "./maps";
import { startMaps, type MapsRuntime } from "./runtime";

const hoistedTooltipStub = vi.hoisted(() => ({ useRealTooltip: false }));
export const tooltipStub = hoistedTooltipStub;

vi.mock("@/components/ui/Tooltip", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/Tooltip")>();
  function Tooltip(props: Parameters<typeof actual.Tooltip>[0]) {
    if (tooltipStub.useRealTooltip) return createElement(actual.Tooltip, props);
    return props.children;
  }
  return { ...actual, Tooltip };
});

export type User = ReturnType<typeof userEvent.setup>;

export const hostBytes = new TextEncoder().encode("");
export const globalsWithBytes = globalThis as {
  Uint8Array: Uint8ArrayConstructor;
  ArrayBuffer: ArrayBufferConstructor;
};
globalsWithBytes.Uint8Array = hostBytes.constructor as Uint8ArrayConstructor;
globalsWithBytes.ArrayBuffer = hostBytes.buffer.constructor as ArrayBufferConstructor;

export const FRAME_LIBRARY = readFileSync(
  join(__dirname, "assets/ui/lib/htm-preact-standalone.umd.js"),
  "utf8"
);
export const FRAME_SCRIPT = readFileSync(join(__dirname, "assets/ui/map.js"), "utf8");

export const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

export const openHosts = new Set<TestHost>();
afterEach(async () => {
  for (const host of openHosts) await host.stop();
  openHosts.clear();
});

export function createTestHost(...args: Parameters<typeof createKitHost>): TestHost {
  const host = createKitHost(...args);
  openHosts.add(host);
  return host;
}

export function mapsManifest() {
  const result = parsePluginManifest(readFileSync(join(__dirname, "manifest.json"), "utf8"), {
    builtIn: true,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

export function book(id: string, title: string) {
  return {
    id,
    title,
    subtitle: null,
    authorName: "Ana",
    genre: null,
    language: "en",
    wordCount: 0,
    targetWordCount: null,
    status: "draft" as const,
    updatedAt: 1,
  };
}

export const BOOKS = [book("b1", "Tides of Ash"), book("b2", "The Salt Road")];

export function entry(
  id: string,
  name: string,
  bookId: string | null,
  updatedAt: number
): MapIndexEntry {
  return {
    id,
    bookId,
    name,
    preset: "portrait",
    updatedAt,
    preview: "data:image/svg+xml,%3Csvg%2F%3E",
  };
}

export function seededStorage(): Map<string, unknown> {
  const rows = [
    entry("m1", "Coast", "b1", 30),
    entry("m2", "Isles", "b1", 20),
    entry("m3", "Loose", null, 10),
  ];
  const storage = new Map<string, unknown>([[INDEX_KEY, rows]]);
  for (const row of rows) {
    storage.set(mapKey(row.id), {
      id: row.id,
      name: row.name,
      bookId: row.bookId,
      page: { preset: "portrait", widthMm: 152.4, heightMm: 228.6 },
      elements: [],
    });
  }
  return storage;
}

export function hostFor(storage = new Map<string, unknown>(), language = "en") {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: BOOKS },
    storage,
    language,
  });
  startMaps(createPluginClient(host.port), servePluginUi);
  return host;
}

export function frameHostFor(storage: Map<string, unknown>, pdfFonts: TestPdfFont[] = []) {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: BOOKS },
    storage,
    language: "en",
    pdfFonts,
  });
  const handlers: Array<(frame: PluginFrame) => void> = [];
  const client = createPluginClient(host.port);
  const wrapped = new Proxy(client, {
    get(target, property, receiver) {
      if (property === "onFrame") {
        return (handler: (frame: PluginFrame) => void) => {
          handlers.push(handler);
          return target.onFrame(handler);
        };
      }
      return Reflect.get(target, property, receiver);
    },
  }) as PluginClient;
  const runtime = startMaps(wrapped, servePluginUi);
  return {
    host,
    runtime,
    handoff(frameId: string, port: MessagePort): void {
      for (const handler of handlers) handler({ id: frameId, src: "", port });
    },
  };
}

export function recordingPort(): { port: MessagePort; messages: unknown[] } {
  const messages: unknown[] = [];
  const port = {
    onmessage: null,
    start: () => {},
    postMessage: (message: unknown) => messages.push(message),
  } as unknown as MessagePort;
  return { port, messages };
}

export function isFontMessage(message: unknown): message is FrameFontMessage {
  return (message as { kind?: unknown } | null)?.kind === "font";
}

export function frameStandIn(
  editor: MapEditor | null,
  bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  answerIngest?: (message: Record<string, unknown>) => Record<string, unknown> | null
): { port: MessagePort; messages: Array<Record<string, unknown>> } {
  const messages: Array<Record<string, unknown>> = [];
  const port = {
    onmessage: null,
    start: () => {},
    postMessage: (message: Record<string, unknown>) => {
      messages.push(message);
      if (message.kind === "ingest-asset") {
        const reply = answerIngest?.(message);
        if (reply !== undefined && reply !== null) editor?.handleFrameMessage(reply);
        return;
      }
      if (message.kind !== "rasterize") return;
      editor?.handleFrameMessage({
        kind: "rasterized",
        requestId: message.requestId,
        bytes: bytes.slice().buffer,
      });
    },
  } as unknown as MessagePort;
  editor?.attachFrame(port);
  return { port, messages };
}

export function loadMapFrame(runtime: MapsRuntime): MessagePort {
  const surface = document.createElement("div");
  surface.id = "surface";
  document.body.appendChild(surface);
  const framePort = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    start: () => {},
    postMessage: (message: unknown) => runtime.editor?.handleFrameMessage(message),
  };
  const workerPort = {
    onmessage: null,
    start: () => {},
    postMessage: (message: unknown) => framePort.onmessage?.({ data: message } as MessageEvent),
  } as unknown as MessagePort;
  (window as unknown as { maibuk: unknown }).maibuk = { port: framePort };
  (globalThis as Record<string, unknown>).__mapTestHooks = {
    onReady: (cleanup: () => void) =>
      cleanups.push(() => {
        cleanup();
        surface.remove();
        delete (window as unknown as { maibuk?: unknown }).maibuk;
      }),
  };
  try {
    new Function(FRAME_LIBRARY)();
    new Function(FRAME_SCRIPT)();
  } finally {
    delete (globalThis as Record<string, unknown>).__mapTestHooks;
  }
  return workerPort;
}

export function exportHostFor(storage: Map<string, unknown>) {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: BOOKS },
    storage,
    language: "en",
  });
  const runtime = startMaps(createPluginClient(host.port), servePluginUi);
  return { host, runtime };
}

export const PLACE_CHAPTERS = [
  {
    id: "c1",
    bookId: "b1",
    title: "Chapter One",
    order: 1,
    parentId: null,
    chapterType: "chapter" as const,
    wordCount: 0,
    status: "draft" as const,
    updatedAt: 1,
  },
  {
    id: "c2",
    bookId: "b2",
    title: "A Chapter of the Salt Road",
    order: 1,
    parentId: null,
    chapterType: "chapter" as const,
    wordCount: 0,
    status: "draft" as const,
    updatedAt: 1,
  },
];

export const PLACE_NOTES = [
  {
    id: "n1",
    bookId: "b1",
    title: "Field Notes",
    language: "en",
    tags: [],
    wordCount: 0,
    updatedAt: 1,
  },
];

export function placeHostFor(
  storage: Map<string, unknown>,
  chapters: typeof PLACE_CHAPTERS = PLACE_CHAPTERS
) {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: BOOKS, chapters, notes: PLACE_NOTES },
    storage,
    language: "en",
  });
  const client = createPluginClient(host.port);
  const insert = vi.spyOn(client.editor, "insert").mockResolvedValue({ status: "applied" });
  const runtime = startMaps(client, servePluginUi);
  return { host, runtime, insert };
}

export function editorHostFor(storage: Map<string, unknown>, language = "en") {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: BOOKS },
    storage,
    language,
  });
  const runtime = startMaps(createPluginClient(host.port), servePluginUi);
  return { host, runtime };
}

export function line(
  id: string,
  name: string,
  points: [number, number][],
  extra: Partial<MapLineElement> = {}
): MapLineElement {
  return {
    id,
    kind: "line",
    name,
    hidden: false,
    locked: false,
    points,
    style: "plain",
    enclosesFills: true,
    closed: false,
    curves: points.slice(1).map(() => true),
    roughened: false,
    ...extra,
  };
}

export function areaFill(content: MapFillContent): MapFillElement {
  return {
    id: "f1",
    kind: "fill",
    name: "Fill 1",
    hidden: false,
    locked: false,
    anchor: [50, 50],
    outline: {
      points: [
        [10, 10],
        [90, 10],
        [90, 90],
        [10, 90],
      ],
      curves: [false, false, false, false],
      roughened: false,
    },
    content,
  };
}

export function mapStorage(elements: MapElement[]): Map<string, unknown> {
  const storage = new Map<string, unknown>([[INDEX_KEY, [entry("m1", "Coast", "b1", 30)]]]);
  storage.set(mapKey("m1"), {
    id: "m1",
    name: "Coast",
    bookId: "b1",
    page: { preset: "portrait", widthMm: 152.4, heightMm: 228.6 },
    elements,
    styleId: "atlas",
    overrides: {},
    createdAt: 1,
    updatedAt: 1,
    dataVersion: 1,
  } satisfies MapDocument);
  return storage;
}

export function storedMap(storage: Map<string, unknown>): MapDocument {
  return storage.get(mapKey("m1")) as MapDocument;
}

export const PICTURE_DATA = "iVBORw0KGgo=";

export function pictureStorage(): Map<string, unknown> {
  const image = (id: string, exportable: boolean): MapImageElement => ({
    id,
    kind: "image",
    name: id,
    hidden: false,
    locked: false,
    assetRef: "a1",
    transform: { x: 76.2, y: 60, size: 80, rotation: 0 },
    opacity: 1,
    exportable,
  });
  const storage = mapStorage([image("trace", true), image("kept", false)]);
  const row: AssetIndexEntry = {
    id: "a1",
    name: "Trace",
    mime: "image/png",
    width: 40,
    height: 20,
    recolorable: false,
    use: "image",
  };
  storage.set(ASSETS_KEY, [row]);
  storage.set(assetKey("a1"), { ...row, data: PICTURE_DATA });
  return storage;
}

let mapCommandsRegistered = false;
let commandKeysMounted = false;

export function registerMapCommands(): void {
  const unregister = registerPluginCommands("maibuk-maps", {
    defaultLanguage: "en",
    pages: ["maps", "map"],
    commands: (mapsManifest().contributes?.commands ?? []) as PluginCommandDeclaration[],
  });
  mapCommandsRegistered = true;
  cleanups.push(() => {
    unregister();
    mapCommandsRegistered = false;
  });
}

export function CommandKeys({ host }: { host: TestHost }) {
  const commands = (mapsManifest().contributes?.commands ?? []) as PluginCommandDeclaration[];
  useEffect(() => {
    commandKeysMounted = true;
    return () => {
      commandKeysMounted = false;
    };
  }, []);
  useShortcuts(
    commands
      .filter((command) => command.contexts.includes("map"))
      .map((command) => ({
        id: `plugin.maibuk-maps.${command.id}` as CommandId,
        onTrigger: () => {
          void host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: command.id });
        },
      }))
  );
  return null;
}

export async function openEditor(
  storage: Map<string, unknown>,
  language = "en"
): Promise<{ host: TestHost; runtime: MapsRuntime }> {
  const { host, runtime } = editorHostFor(storage, language);
  expect(await runtime.openMap("m1")).toBe(true);
  return { host, runtime };
}

export function elementsList(): HTMLElement {
  return screen.getByRole("list");
}

export async function selectRow(user: User, name: string): Promise<HTMLElement> {
  await openLayers(user);
  const list = await screen.findByRole("list");
  const row = await within(list).findByRole("button", { name: new RegExp(`^${name}`) });
  await tabTo(user, row, 300);
  await user.keyboard("{Enter}");
  await waitFor(() =>
    expect(
      (screen.getByRole("textbox", { name: en["properties.name"] }) as HTMLInputElement).value
    ).toMatch(new RegExp(`^${name}`))
  );
  return row;
}

export async function chooseRowMenu(user: User, label: string): Promise<void> {
  const item = (document.activeElement as HTMLElement | null)?.closest("li");
  if (item === null || item === undefined) throw new Error("no row has focus");
  const buttons = within(item).getAllByRole("button");
  const trigger = buttons[buttons.length - 1];
  await tabTo(user, trigger, 5);
  await user.keyboard("{Enter}");
  const dialog = await screen.findByRole("dialog");
  const target = await within(dialog).findByRole("button", { name: label });
  await tabTo(user, target, 10);
  await user.keyboard("{Enter}");
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
}

export async function focusPanelButton(user: User): Promise<HTMLElement> {
  const button = screen.getByRole("button", { name: en["map.backToMaps"] });
  await tabTo(user, button, 120);
  return button;
}

export function linePoints(storage: Map<string, unknown>, index = 0): [number, number][] {
  const element = storedMap(storage).elements[index] as MapLineElement;
  return element.points.map(([x, y]) => [x, y]);
}

export function tabStops(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]'
    )
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !(element as HTMLButtonElement).disabled &&
      element.closest("[inert], [hidden]") === null
  );
}

export async function tabTo(user: User, element: HTMLElement, max = 120): Promise<void> {
  const stops = tabStops();
  const from = stops.indexOf(document.activeElement as HTMLElement);
  const to = stops.indexOf(element);
  const forward = (to - from + stops.length) % stops.length;
  const shift = from >= 0 && to >= 0 && stops.length - forward < forward;
  for (let i = 0; i < max && document.activeElement !== element; i++) await user.tab({ shift });
}

export async function backToRows(user: User): Promise<HTMLElement> {
  await openLayers(user);
  const list = elementsList();
  for (let i = 0; i < 300 && !list.contains(document.activeElement); i++)
    await user.tab({ shift: true });
  return list;
}

export function fillNow(runtime: MapsRuntime): MapFillElement {
  const element = runtime.editor
    ?.getSnapshot()
    .elements.find((candidate): candidate is MapFillElement => candidate.kind === "fill");
  if (element === undefined) throw new Error("no Fill");
  return element;
}

export function lineNow(runtime: MapsRuntime): MapLineElement {
  const element = runtime.editor
    ?.getSnapshot()
    .elements.find((candidate): candidate is MapLineElement => candidate.kind === "line");
  if (element === undefined) throw new Error("no Map Line");
  return element;
}

export function storedFill(storage: Map<string, unknown>): MapFillElement {
  const element = storedMap(storage).elements.find(
    (candidate): candidate is MapFillElement => candidate.kind === "fill"
  );
  if (element === undefined) throw new Error("no stored Fill");
  return element;
}

export function storedLine(storage: Map<string, unknown>): MapLineElement {
  const element = storedMap(storage).elements.find(
    (candidate): candidate is MapLineElement => candidate.kind === "line"
  );
  if (element === undefined) throw new Error("no stored Map Line");
  return element;
}

export const TOOL_KEYS = new Map(
  ((mapsManifest().contributes?.commands ?? []) as PluginCommandDeclaration[])
    .filter((command) => command.id.endsWith("Tool"))
    .map((command) => [
      en[`tools.${command.id.slice(0, -"Tool".length)}` as keyof typeof en],
      command.defaults?.[0]?.[0] ?? "",
    ])
);

export async function pickTool(user: User, name: string): Promise<HTMLElement> {
  const button = await screen.findByRole("button", { name });
  const key = TOOL_KEYS.get(name);
  if (!key) throw new Error(`no Shortcut for the tool "${name}"`);
  if (!mapCommandsRegistered) registerMapCommands();
  const host = [...openHosts].at(-1);
  if (!commandKeysMounted && host) render(<CommandKeys host={host} />);
  const active = document.activeElement;
  if (
    active === null ||
    active === document.body ||
    active.matches("input, textarea, [contenteditable]") ||
    active.closest('[role="list"], ul, [role="listbox"]') !== null
  )
    await focusPanelButton(user);
  await user.keyboard(key);
  await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
  return button;
}

export function pickedTool(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

export async function openLayers(user: User, label = en["chrome.layers"]): Promise<void> {
  const toggle = await screen.findByRole("button", { name: label });
  if (toggle.getAttribute("aria-pressed") === "false") {
    await tabTo(user, toggle, 120);
    await user.keyboard("{Enter}");
  }
  await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "true"));
}

export async function closeLayers(user: User): Promise<void> {
  const toggle = await screen.findByRole("button", { name: en["chrome.layers"] });
  if (toggle.getAttribute("aria-pressed") === "true") {
    await tabTo(user, toggle, 120);
    await user.keyboard("{Enter}");
  }
  await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "false"));
}

export async function openExport(user: User): Promise<HTMLElement> {
  const trigger = await screen.findByRole("button", { name: en["export.label"] });
  await tabTo(user, trigger, 120);
  await user.keyboard("{Enter}");
  return screen.findByRole("button", { name: en["export.save"] });
}

export async function pickMapStyle(user: User, style: string): Promise<void> {
  const trigger = await screen.findByRole("button", { name: en["properties.mapStyle"] });
  await tabTo(user, trigger, 120);
  await user.keyboard("{Enter}");
  const group = await screen.findByRole("radiogroup", { name: en["properties.mapStyle"] });
  const option = within(group).getByRole("radio", { name: style });
  const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
  const start = Math.max(
    0,
    radios.findIndex((radio) => radio.checked)
  );
  await tabTo(user, radios[start], 4);
  const steps =
    (radios.indexOf(option as HTMLInputElement) - start + radios.length) % radios.length;
  for (let i = 1; i <= steps; i++) {
    await user.keyboard("{ArrowDown}");
    await waitFor(() => expect(radios[(start + i) % radios.length]).toBeChecked());
  }
  expect(option).toBeChecked();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument());
}

export async function placeShape(
  user: User,
  tool: "ellipse" | "rectangle" | "polygon"
): Promise<void> {
  await pickTool(user, en[`tools.${tool}`]);
  const place = await screen.findByRole("button", { name: en[`properties.placeShape.${tool}`] });
  await tabTo(user, place, 120);
  await user.keyboard("{Enter}");
}

export async function pickOption(
  user: User,
  label: string,
  option: string,
  scope: HTMLElement = document.body
) {
  const trigger = await within(scope).findByLabelText(label);
  await tabTo(user, trigger);
  await user.keyboard("{Enter}");
  const listbox = await screen.findByRole("listbox");
  const target = within(listbox).getByRole("option", { name: option });
  await user.keyboard("{Home}");
  for (let i = 0; i < 30 && document.activeElement !== target; i++)
    await user.keyboard("{ArrowDown}");
  await user.keyboard("{Enter}");
}

export async function pickStamp(user: User, name: string): Promise<HTMLElement> {
  const tile = await screen.findByRole("button", { name });
  await tabTo(user, tile, 200);
  expect(tile).toHaveFocus();
  await user.keyboard("{Enter}");
  return tile;
}

export function tilePicture(tile: HTMLElement): string {
  const src = within(tile).getByRole("img").getAttribute("src") ?? "";
  expect(src.startsWith("data:image/svg+xml,")).toBe(true);
  return decodeURIComponent(src.slice("data:image/svg+xml,".length));
}

export function names(): string[] {
  const list = screen.queryByRole("list");
  if (list === null) return [];
  return within(list)
    .getAllByRole("listitem")
    .map((item) => within(item).getByRole("img").getAttribute("alt") ?? "");
}

export function index(storage: Map<string, unknown>): MapIndexEntry[] {
  return storage.get(INDEX_KEY) as MapIndexEntry[];
}

export const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="40" height="20"/></svg>';
export const svgBytes = () => new TextEncoder().encode(SVG);

export function storedAssets(storage: Map<string, unknown>): AssetIndexEntry[] {
  return (storage.get(ASSETS_KEY) as AssetIndexEntry[] | undefined) ?? [];
}

export function storedAsset(storage: Map<string, unknown>, id: string): MapAsset {
  return storage.get(assetKey(id)) as MapAsset;
}

export function seedAsset(storage: Map<string, unknown>, row: AssetIndexEntry): void {
  storage.set(ASSETS_KEY, [...storedAssets(storage), row]);
  storage.set(assetKey(row.id), { ...row, data: PICTURE_DATA });
}

export function addMap(storage: Map<string, unknown>, id: string, name: string): void {
  const rows = (storage.get(INDEX_KEY) as MapIndexEntry[] | undefined) ?? [];
  storage.set(INDEX_KEY, [...rows, entry(id, name, "b1", 10)]);
  storage.set(mapKey(id), {
    id,
    name,
    bookId: "b1",
    page: { preset: "portrait", widthMm: 152.4, heightMm: 228.6 },
    elements: [],
    styleId: "atlas",
    overrides: {},
    createdAt: 1,
    updatedAt: 1,
    dataVersion: 1,
  } satisfies MapDocument);
}

export function ingested(message: Record<string, unknown>): Record<string, unknown> {
  return {
    kind: "asset-ingested",
    requestId: message.requestId,
    data: message.data,
    width: 40,
    height: 20,
    recolorable: true,
  };
}

export async function tabToUpload(user: User): Promise<HTMLElement> {
  const upload = await screen.findByRole("button", { name: en["properties.upload"] });
  await tabTo(user, upload, 120);
  return upload;
}
