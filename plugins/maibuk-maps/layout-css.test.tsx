import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { scopePluginCss, splitSelectorList } from "@/features/plugins/remote-ui/css-scope";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import type { MapEditor } from "./editor";
import { INDEX_KEY, mapKey, type MapDocument, type MapLineElement } from "./maps";
import { MAP_EDITOR_CSS, MAP_PAGE_ID } from "./map-page";
import { startMaps } from "./runtime";
import en from "./locales/runtime/en.json";
import { format } from "./i18n";

const ROOT = "div[data-plugin-ui]";
const FRAME = '[data-plugin-frame="embedded"]';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function mapsManifest() {
  const result = parsePluginManifest(readFileSync(join(__dirname, "manifest.json"), "utf8"), {
    builtIn: true,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

function lineElement(): MapLineElement {
  return {
    id: "e1",
    kind: "line",
    name: "Line one",
    hidden: false,
    locked: false,
    points: [
      [10, 10],
      [20, 20],
    ],
    style: "plain",
    enclosesFills: true,
    closed: false,
    curves: [true],
    roughened: false,
  };
}

function mapStorage(): Map<string, unknown> {
  const storage = new Map<string, unknown>();
  storage.set(INDEX_KEY, [
    {
      id: "m1",
      bookId: null,
      name: "Coast",
      preset: "portrait",
      updatedAt: 1,
      preview: "data:image/svg+xml,%3Csvg%2F%3E",
    },
  ]);
  storage.set(mapKey("m1"), {
    id: "m1",
    name: "Coast",
    bookId: null,
    page: { preset: "portrait", widthMm: 152.4, heightMm: 228.6 },
    elements: [lineElement()],
    styleId: "atlas",
    overrides: {},
    createdAt: 1,
    updatedAt: 1,
    dataVersion: 1,
  } satisfies MapDocument);
  return storage;
}

interface Mounted {
  editor: MapEditor;
  scope: string;
  root: HTMLElement;
  unmount(): Promise<void>;
}

async function mount(): Promise<Mounted> {
  const host = createTestHost({
    manifest: mapsManifest(),
    library: { books: [] },
    storage: mapStorage(),
    language: "en",
  });
  cleanups.push(() => void host.stop());
  const runtime = startMaps(createPluginClient(host.port), servePluginUi);
  expect(await runtime.openMap("m1")).toBe(true);
  const page = await host.renderPage(MAP_PAGE_ID);
  const editor = runtime.editor;
  if (editor === null) throw new Error("the page opened no editor");
  await screen.findByRole("button", { name: en["chrome.layers"] });

  const surfaces = Array.from(document.querySelectorAll<HTMLElement>("[data-plugin-ui]"));
  const surface = surfaces[0];
  if (surface === undefined) throw new Error("the editor draws outside a Surface");
  const scope = surface.getAttribute("data-plugin-ui");
  if (scope === null) throw new Error("the Surface has no scope");
  const root = surface.querySelector<HTMLElement>(ROOT);
  if (root === null) throw new Error("the Surface holds no editor root");
  return { editor, scope, root, unmount: () => page.unmount() };
}

function cardOf(root: HTMLElement, control: HTMLElement): HTMLElement {
  let element: HTMLElement | null = control;
  while (element !== null && element.parentElement !== root) {
    element = element.parentElement;
  }
  if (element === null) throw new Error("that control is not inside the editor's root");
  return element;
}

function cardHolding(root: HTMLElement, find: () => HTMLElement): HTMLElement {
  return cardOf(root, find());
}

function frameElement(): HTMLElement {
  const frame = document.querySelector<HTMLElement>(FRAME);
  if (frame === null) throw new Error("the page drew no Frame");
  return frame;
}

function slot(root: HTMLElement, index: number): HTMLElement {
  const element = root.children.item(index - 1);
  if (!(element instanceof HTMLElement)) throw new Error(`the root has no slot ${index}`);
  return element;
}

function selectorsOf(css: string): string[] {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors: string[] = [];
  for (const block of body.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const selector of splitSelectorList(block[1])) selectors.push(selector.trim());
  }
  return selectors;
}

function mountedCss(root: HTMLElement): string {
  const style = root.parentElement?.querySelector("style") ?? null;
  if (style === null) throw new Error("the Surface drew no stylesheet");
  return style.textContent ?? "";
}

type State = "open" | "closed" | "minimised";

interface Expectation {
  selector: string;
  state: State;
  expected(mounted: Mounted): Element | Element[];
  needsFrame?: true;
}

const BELT_LABELS = [
  "tools.select",
  "tools.hand",
  "tools.pencil",
  "tools.pen",
  "tools.bucket",
  "tools.area",
  "tools.ellipse",
  "tools.rectangle",
  "tools.polygon",
  "tools.insert",
  "tools.text",
  "tools.eraser",
  "chrome.layers",
] as const;

const EXPECTATIONS: ReadonlyArray<Expectation> = [
  {
    selector: ROOT,
    state: "open",
    expected: (mounted) => mounted.root,
  },
  {
    selector: `${ROOT} > div:nth-child(5)`,
    state: "open",
    expected: slotFive,
  },
  {
    selector: `${ROOT} > div:nth-child(5) > ${FRAME}`,
    state: "open",
    expected: () => frameElement(),
    needsFrame: true,
  },
  {
    selector: `${ROOT} > div:nth-child(5) > ${FRAME} > div`,
    state: "open",
    expected: () => frameElement().firstElementChild as HTMLElement,
    needsFrame: true,
  },
  {
    selector: `${ROOT} > div:nth-child(1)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () => screen.getByRole("button", { name: en["map.backToMaps"] })),
  },
  {
    selector: `${ROOT} > div:nth-child(2)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () => screen.getByRole("button", { name: en["tools.pencil"] })),
  },
  {
    selector: `${ROOT} > div:nth-child(3)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () =>
        screen.getByRole("button", { name: en["properties.upload"] })
      ),
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:first-child`,
    state: "open",
    expected: (mounted) => stampTiles(mounted)[0].parentElement as Element,
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:first-child > button`,
    state: "open",
    expected: stampTiles,
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:first-child > button > img`,
    state: "open",
    expected: stampPictures,
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:first-child > button:has(> :nth-child(2))`,
    state: "open",
    expected: pickedStampTile,
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:first-child > button > :nth-child(2)`,
    state: "open",
    expected: (mounted) => pickedStampTile(mounted).children.item(1) as Element,
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:has(> hr) > hr`,
    state: "open",
    expected: (mounted) => {
      const row = uploadOwnText().parentElement as Element;
      expect(row.parentElement).toBe(slotThree(mounted));
      return [row.firstElementChild as Element, row.lastElementChild as Element];
    },
  },
  {
    selector: `${ROOT} > div:nth-child(3) > div:has(> hr) > p`,
    state: "open",
    expected: uploadOwnText,
  },
  {
    selector: `${ROOT} > div:nth-child(4)`,
    state: "open",
    expected: (mounted) => cardHolding(mounted.root, () => screen.getByRole("list")),
  },
  {
    selector: `${ROOT} > div:nth-child(6)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () =>
        screen.getByRole("button", { name: en["chrome.minimiseProperties"] })
      ),
  },
  {
    selector: `${ROOT} > div:nth-child(7)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () => screen.getByRole("button", { name: en["export.label"] })),
  },
  {
    selector: `${ROOT} > div:nth-child(7) > div:nth-child(1)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 7).children.item(0) as Element,
  },
  {
    selector: `${ROOT} > div:nth-child(7) > div:nth-child(2)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 7).children.item(1) as Element,
  },
  {
    selector: `${ROOT}:has(> div:nth-child(6) > div) > div:nth-child(3)`,
    state: "open",
    expected: (mounted) => slotThree(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(6) > div) > div:nth-child(4)`,
    state: "open",
    expected: (mounted) => slotFour(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(3):not(:empty)) > div:nth-child(6):has(> div)`,
    state: "open",
    expected: (mounted) => slotSix(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(4):not(:empty)) > div:nth-child(6):has(> div)`,
    state: "open",
    expected: (mounted) => slotSix(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(4) > div:first-child button[aria-pressed="true"]) > div:nth-child(4)`,
    state: "open",
    expected: (mounted) => slotFour(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2)[aria-pressed="true"]) > div:nth-child(6)`,
    state: "open",
    expected: (mounted) => slotSix(mounted),
  },
  {
    selector: `${ROOT} > div:nth-child(8)`,
    state: "open",
    expected: (mounted) =>
      cardHolding(mounted.root, () => screen.getByRole("button", { name: en["chrome.zoomIn"] })),
  },
  {
    selector: `${ROOT} > div:nth-child(1) > button`,
    state: "open",
    expected: () => barButtons(),
  },
  {
    selector: `${ROOT} > div:nth-child(1) > button:nth-of-type(1)`,
    state: "open",
    expected: () => screen.getByRole("button", { name: en["map.backToMaps"] }),
  },
  {
    selector: `${ROOT} > div:nth-child(1) > button:nth-of-type(2)`,
    state: "open",
    expected: () => screen.getByRole("button", { name: "Coast" }),
  },
  {
    selector: `${ROOT} > div:nth-child(6) > div:first-child > div:first-child > p`,
    state: "open",
    expected: () => headerRow().children.item(0) as Element,
  },
  {
    selector: `${ROOT} > div:nth-child(6):has(> button:only-child)`,
    state: "minimised",
    expected: (mounted) => slotSix(mounted),
  },
  {
    selector: `${ROOT} > div:nth-child(4) > ul > li > div > button:first-child`,
    state: "open",
    expected: () => rowButton(),
  },
  {
    selector: `${ROOT} > div:nth-child(4) > ul > li > div > button:first-child > p`,
    state: "open",
    expected: () => Array.from(rowButton().children),
  },
  {
    selector: `${ROOT} > div:nth-child(4) > ul > li > div > button:first-child > p:last-child`,
    state: "open",
    expected: () => rowButton().lastElementChild as Element,
  },
  {
    selector: `${ROOT} > div:nth-child(4) > ul > li > div > button:last-child`,
    state: "open",
    expected: () =>
      screen.getByRole("button", { name: format(en["elements.moreFor"], { name: "Line one" }) }),
  },
  {
    selector: `${ROOT} > div:nth-child(4) > ul > li > div:has(> button[aria-pressed="true"]) > button:first-child`,
    state: "open",
    expected: () => rowButton(),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(3):not(:empty)) > div:nth-child(8)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 8),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(4):not(:empty)) > div:nth-child(8)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 8),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(6) > div) > div:nth-child(8)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 8),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(4) > div:first-child button[aria-pressed="true"]) > div:nth-child(8)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 8),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2)[aria-pressed="true"]) > div:nth-child(8)`,
    state: "open",
    expected: (mounted) => slot(mounted.root, 8),
  },
  {
    selector: `${ROOT} > div:nth-child(4) > div:first-child > div > button:first-child`,
    state: "open",
    expected: () => screen.getByRole("button", { name: en["chrome.expandLayers"] }),
  },
  {
    selector: `${ROOT} > div:nth-child(6) > div:first-child > div:first-child > div:last-child > button:nth-last-child(2)`,
    state: "open",
    expected: () => screen.getByRole("button", { name: en["chrome.expandProperties"] }),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(4):not(:empty)) > div:nth-child(3)`,
    state: "open",
    expected: (mounted) => slotThree(mounted),
  },
  {
    selector: `${ROOT}:has(> div:nth-child(3):not(:empty)) > div:nth-child(4)`,
    state: "open",
    expected: (mounted) => slotFour(mounted),
  },
  { selector: `${ROOT} > div:nth-child(3)`, state: "closed", expected: slotThree },
  { selector: `${ROOT} > div:nth-child(4)`, state: "closed", expected: slotFour },
  { selector: `${ROOT} > div:nth-child(6)`, state: "closed", expected: slotSix },
  {
    selector: `${ROOT} button`,
    state: "open",
    expected: (mounted) => Array.from(mounted.root.querySelectorAll("button")),
  },
  {
    selector: `${ROOT} > div:nth-child(2) > button`,
    state: "open",
    expected: () => BELT_LABELS.map((key) => screen.getByRole("button", { name: en[key] })),
  },
  { selector: `${ROOT} > div:nth-child(3):empty`, state: "closed", expected: slotThree },
  { selector: `${ROOT} > div:nth-child(4):empty`, state: "closed", expected: slotFour },
  { selector: `${ROOT} > div:nth-child(6):empty`, state: "closed", expected: slotSix },
];

function slotFive(mounted: Mounted): Element {
  const frame = document.querySelector<HTMLElement>(FRAME);
  return frame?.parentElement ?? slot(mounted.root, 5);
}

function slotThree(mounted: Mounted): Element {
  return slot(mounted.root, 3);
}

function stampPictures(mounted: Mounted): HTMLElement[] {
  return within(slotThree(mounted) as HTMLElement).getAllByRole("img");
}

function stampTiles(mounted: Mounted): HTMLElement[] {
  return stampPictures(mounted).map((picture) => picture.parentElement as HTMLElement);
}

function pickedStampTile(mounted: Mounted): HTMLElement {
  return within(slotThree(mounted) as HTMLElement).getByRole("button", {
    name: en["stamp.capital"],
  });
}

function uploadOwnText(): HTMLElement {
  return screen.getByText(en["properties.uploadOwn"]);
}

function slotFour(mounted: Mounted): Element {
  return slot(mounted.root, 4);
}

function slotSix(mounted: Mounted): Element {
  return slot(mounted.root, 6);
}

function barButtons(): Element[] {
  return [
    screen.getByRole("button", { name: en["map.backToMaps"] }),
    screen.getByRole("button", { name: "Coast" }),
    screen.getByRole("button", { name: en["chrome.undo"] }),
    screen.getByRole("button", { name: en["chrome.redo"] }),
  ];
}

function headerRow(): HTMLElement {
  const button = screen.getByRole("button", { name: en["chrome.minimiseProperties"] });
  const row = button.parentElement?.parentElement ?? null;
  if (row === null) throw new Error("the Minimise control has no header row");
  return row;
}

function rowButton(): HTMLElement {
  return screen.getByRole("button", { name: /^Line one/ });
}

async function fillEveryCard(mounted: Mounted): Promise<void> {
  const user = userEvent.setup();
  mounted.editor.setTool("insert");
  await user.click(await screen.findByRole("button", { name: en["chrome.layers"] }));
  await screen.findByRole("list");
  mounted.editor.select("e1");
  mounted.editor.setHidden("e1", true);
  await screen.findByRole("button", { name: en["chrome.minimiseProperties"] });
  for (const key of ["chrome.expandLayers", "chrome.expandProperties"] as const) {
    await user.click(await screen.findByRole("button", { name: en[key] }));
  }
}

function drawsFrame(): boolean {
  return document.querySelector(FRAME) !== null;
}

describe("the floating editor's stylesheet against the host's DOM", () => {
  it("writes only selectors this suite lists, and nothing is dropped as unscopable", async () => {
    const mounted = await mount();
    try {
      const scope = `[data-plugin-ui="${mounted.scope}"]`;
      const drops: string[] = [];
      const scoped = scopePluginCss(MAP_EDITOR_CSS, scope, (reason) => drops.push(reason));

      expect(drops).toEqual([]);
      expect(mountedCss(mounted.root)).toBe(scoped);
      const written = Array.from(new Set(selectorsOf(scoped))).sort();
      const listed = Array.from(
        new Set(EXPECTATIONS.map((one) => `${scope} ${one.selector}`))
      ).sort();
      expect(written).toEqual(listed);
    } finally {
      await mounted.unmount();
    }
  });

  it("reaches exactly its own element from every selector, with every card open", async () => {
    const mounted = await mount();
    try {
      await fillEveryCard(mounted);
      const scope = `[data-plugin-ui="${mounted.scope}"]`;
      for (const expectation of EXPECTATIONS.filter((one) => one.state === "open")) {
        const selector = `${scope} ${expectation.selector}`;
        const matched = Array.from(document.querySelectorAll(selector));
        if (expectation.needsFrame === true && !drawsFrame()) {
          expect(matched.length, selector).toBe(0);
          continue;
        }
        const expected = expectation.expected(mounted);
        const wanted = Array.isArray(expected) ? expected : [expected];
        expect(matched.length, selector).toBe(wanted.length);
        for (const [index, element] of wanted.entries()) {
          expect(matched[index], selector).toBe(element);
        }
      }
      for (const expectation of EXPECTATIONS.filter((one) => one.state === "minimised")) {
        const selector = `${scope} ${expectation.selector}`;
        expect(document.querySelectorAll(selector).length, selector).toBe(0);
      }
    } finally {
      await mounted.unmount();
    }
  });

  it("matches a shut card's own empty slot, and takes it out of the page", async () => {
    const mounted = await mount();
    try {
      const scope = `[data-plugin-ui="${mounted.scope}"]`;
      for (const expectation of EXPECTATIONS.filter((one) => one.state === "closed")) {
        const selector = `${scope} ${expectation.selector}`;
        const matched = Array.from(document.querySelectorAll(selector));
        expect(matched.length, selector).toBe(1);
        expect(matched[0], selector).toBe(expectation.expected(mounted));
      }

      for (const index of [3, 4, 6]) {
        expect(window.getComputedStyle(slot(mounted.root, index)).display).toBe("none");
      }
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.queryByRole("button", { name: en["chrome.minimiseProperties"] })).toBeNull();
    } finally {
      await mounted.unmount();
    }
  });

  it("fits the minimised Properties card to its restore button, and keeps the open card's selectors off it", async () => {
    const mounted = await mount();
    try {
      const user = userEvent.setup();
      mounted.editor.select("e1");
      await user.click(
        await screen.findByRole("button", { name: en["chrome.minimiseProperties"] })
      );
      const restore = await screen.findByRole("button", { name: en["chrome.restoreProperties"] });
      expect(cardOf(mounted.root, restore)).toBe(slotSix(mounted));
      const scope = `[data-plugin-ui="${mounted.scope}"]`;
      for (const expectation of EXPECTATIONS.filter((one) => one.state === "minimised")) {
        const selector = `${scope} ${expectation.selector}`;
        const matched = Array.from(document.querySelectorAll(selector));
        expect(matched.length, selector).toBe(1);
        expect(matched[0], selector).toBe(expectation.expected(mounted));
      }
      for (const selector of [
        `${ROOT}:has(> div:nth-child(6) > div) > div:nth-child(8)`,
        `${ROOT} > div:nth-child(6) > div:first-child > div:first-child > p`,
      ]) {
        expect(document.querySelectorAll(`${scope} ${selector}`).length, selector).toBe(0);
      }
    } finally {
      await mounted.unmount();
    }
  });

  it("switches the narrow page on the editor container's width, and sizes touch targets by pointer", () => {
    const scope = '[data-plugin-ui="plugin-ui-1"]';
    const scoped = scopePluginCss(MAP_EDITOR_CSS, scope);
    expect(scoped).not.toBe("");

    expect(scoped).toMatch(
      /[^}]*div\[data-plugin-ui\]\s*\{[^}]*container-type: inline-size[^}]*\}/
    );
    expect(scoped).toContain("@container (max-width: 639px)");
    expect(scoped).toContain("@container (min-width: 640px)");
    expect(scoped).not.toMatch(/@media \(max-width/);
    expect(scoped).not.toMatch(/@media \(min-width/);

    expect(scoped).toContain("@media (pointer: coarse)");
    const coarse = scoped.slice(scoped.indexOf("@media (pointer: coarse)"));
    expect(coarse).toContain("min-width: 2.75rem; min-height: 2.75rem");
    expect(scoped.slice(0, scoped.indexOf("@media (pointer: coarse)"))).not.toContain(
      "min-width: 2.75rem; min-height: 2.75rem"
    );
  });

  it("sizes each Stamp tile by its grid column, not by its picture", () => {
    const tile = /div:nth-child\(3\) > div:first-child > button \{([^}]*)\}/.exec(MAP_EDITOR_CSS);
    expect(tile?.[1]).toContain("width: 100%");
    expect(tile?.[1]).toContain("aspect-ratio: 1");
  });
});
