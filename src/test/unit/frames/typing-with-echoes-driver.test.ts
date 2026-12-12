import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FrameLocator, FramePage, RoleOptions } from "../../../../e2e/frames/frame-page";
import { FRAME_DRIVERS, waitForToggleEchoHighlightsRunnable } from "../../../../e2e/frames/drivers";

interface FakeState {
  presses: string[];
  types: string[];
  dialogOpen: boolean;
  paletteOpens: number;
  highlightsOn: boolean;
  highlightsStayOff: boolean;
  runnableFromOpen: number;
}

interface FakeElement {
  getAttribute(name: string): string | null;
  getBoundingClientRect(): { width: number; height: number };
  children: FakeElement[];
  parentElement: FakeElement | null;
}

const originalDocument = (globalThis as { document?: unknown }).document;
const originalGetComputedStyle = (globalThis as { getComputedStyle?: unknown }).getComputedStyle;

function fakePage(state: FakeState): FramePage {
  const elements = new Map<string, FakeElement>();
  const fakeDocument = { activeElement: null as unknown };

  function elementFor(kind: string): FakeElement {
    const existing = elements.get(kind);
    if (existing !== undefined) return existing;
    const el: FakeElement = {
      children: [],
      parentElement: null,
      getAttribute(name: string): string | null {
        if (kind === "toggleRow" && name === "aria-disabled") {
          return state.paletteOpens >= state.runnableFromOpen ? null : "true";
        }
        return null;
      },
      getBoundingClientRect(): { width: number; height: number } {
        if (kind === "dialog") {
          const size = state.dialogOpen ? 100 : 0;
          return { width: size, height: size };
        }
        if (kind === "marks") {
          const size = state.highlightsOn ? 10 : 0;
          return { width: size, height: size };
        }
        return { width: 10, height: 10 };
      },
    };
    elements.set(kind, el);
    return el;
  }

  function kindOf(steps: string[]): string {
    const joined = steps.join(" ");
    if (joined.includes(".plugin-highlight")) return "marks";
    if (
      steps.some(
        (step) => step.includes('getByRole("option"') && step.includes('"Toggle echo highlights"')
      )
    )
      return "toggleRow";
    if (steps.some((step) => step.includes('"searchbox"'))) return "paletteInput";
    if (steps.some((step) => step.includes('"textbox"'))) return "editor";
    if (steps.some((step) => step.includes('"dialog"'))) return "dialog";
    if (steps.some((step) => step.includes('"row"'))) return "bookCard";
    return `generic:${joined}`;
  }

  function locatorFor(steps: string[]): FrameLocator {
    const el = elementFor(kindOf(steps));
    const locator: FrameLocator = {
      getByRole(role: string, options?: RoleOptions): FrameLocator {
        const namePart =
          options?.name === undefined
            ? ""
            : typeof options.name === "string"
              ? ` ${JSON.stringify(options.name)}`
              : " /regex/";
        return locatorFor([...steps, `getByRole("${role}"${namePart})`]);
      },
      locator(css: string): FrameLocator {
        return locatorFor([...steps, `locator(${JSON.stringify(css)})`]);
      },
      first(): FrameLocator {
        return locator;
      },
      visible(): FrameLocator {
        return locator;
      },
      evaluate<R, A = undefined>(fn: (el: Element, arg: A) => R, arg?: A): Promise<R> {
        return Promise.resolve(fn(el as unknown as Element, arg as A));
      },
      count(): Promise<number> {
        if (kindOf(steps) === "marks") return Promise.resolve(state.highlightsOn ? 3 : 0);
        return Promise.resolve(1);
      },
      toString(): string {
        return steps.join(".");
      },
    };
    return locator;
  }

  const page: FramePage = {
    keyboard: {
      async press(key: string): Promise<void> {
        state.presses.push(key);
        if (key === "F1") {
          state.dialogOpen = true;
          state.paletteOpens += 1;
          fakeDocument.activeElement = elementFor("paletteInput");
        } else if (key === "Escape") {
          state.dialogOpen = false;
          fakeDocument.activeElement = elementFor("editor");
        } else if (key === "1") {
          fakeDocument.activeElement = elementFor("bookCard");
        } else if (key === "Enter") {
          fakeDocument.activeElement = elementFor("editor");
        } else if (key === "Alt+F7") {
          if (!state.highlightsStayOff) state.highlightsOn = true;
        }
      },
      async type(text: string): Promise<void> {
        state.types.push(text);
      },
    },
    mouse: {
      async move(): Promise<void> {},
      async down(): Promise<void> {},
      async up(): Promise<void> {},
      async wheel(): Promise<void> {},
    },
    async evaluate(): Promise<never> {
      throw new Error("page.evaluate is not used by this driver path");
    },
    getByRole(role: string, options?: RoleOptions): FrameLocator {
      return locatorFor([]).getByRole(role, options);
    },
    getByText(): FrameLocator {
      return locatorFor(["getByText"]);
    },
    locator(css: string): FrameLocator {
      return locatorFor([]).locator(css);
    },
    async goto(): Promise<void> {},
  };
  return Object.assign(page, { __fakeDocument: fakeDocument }) as FramePage & {
    __fakeDocument: typeof fakeDocument;
  };
}

describe("typingWithEchoes ready wait", () => {
  beforeEach(() => {
    (globalThis as { getComputedStyle?: unknown }).getComputedStyle = () => ({
      display: "block",
      visibility: "visible",
    });
  });

  afterEach(() => {
    const globals = globalThis as { document?: unknown; getComputedStyle?: unknown };
    if (originalDocument === undefined) delete globals.document;
    else globals.document = originalDocument;
    if (originalGetComputedStyle === undefined) delete globals.getComputedStyle;
    else globals.getComputedStyle = originalGetComputedStyle;
  });

  function installDocument(page: FramePage): void {
    const fakeDocument = (page as FramePage & { __fakeDocument?: unknown }).__fakeDocument;
    (globalThis as { document?: unknown }).document = fakeDocument;
  }

  it("waits until the toggle row is runnable, then resolves with the editor focused", async () => {
    const state: FakeState = {
      presses: [],
      types: [],
      dialogOpen: false,
      paletteOpens: 0,
      highlightsOn: false,
      highlightsStayOff: false,
      runnableFromOpen: 2,
    };
    const page = fakePage(state);
    installDocument(page);
    const editor = page.getByRole("textbox", { name: "Text of the long Chapter" });

    await waitForToggleEchoHighlightsRunnable(page, editor, 10_000);

    expect(state.paletteOpens).toBe(2);
    expect(state.presses.filter((key) => key === "F1")).toHaveLength(2);
    expect(state.presses).not.toContain("Alt+F7");
    expect(state.dialogOpen).toBe(false);
    const editorFocused = await editor.evaluate(
      (el) =>
        el ===
        (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement
    );
    expect(editorFocused).toBe(true);
  });

  it("fails with a descriptive error when the toggle command never becomes runnable", async () => {
    const state: FakeState = {
      presses: [],
      types: [],
      dialogOpen: false,
      paletteOpens: 0,
      highlightsOn: false,
      highlightsStayOff: false,
      runnableFromOpen: Number.POSITIVE_INFINITY,
    };
    const page = fakePage(state);
    installDocument(page);
    const editor = page.getByRole("textbox", { name: "Text of the long Chapter" });

    await expect(waitForToggleEchoHighlightsRunnable(page, editor, 300)).rejects.toThrow(
      /Toggle echo highlights command never became runnable.*Echoes Worker did not become ready/
    );
    expect(state.presses).not.toContain("Alt+F7");
  });

  it("presses its toggle exactly once, after the command is runnable", async () => {
    const state: FakeState = {
      presses: [],
      types: [],
      dialogOpen: false,
      paletteOpens: 0,
      highlightsOn: false,
      highlightsStayOff: false,
      runnableFromOpen: 1,
    };
    const page = fakePage(state);
    installDocument(page);

    await FRAME_DRIVERS["typing-with-echoes"].prepare({
      page,
      open: async () => {},
    });

    expect(state.presses.filter((key) => key === "Alt+F7")).toHaveLength(1);
    expect(state.presses.indexOf("Alt+F7")).toBeGreaterThan(state.presses.lastIndexOf("F1"));
    expect(state.highlightsOn).toBe(true);
  });

  it("fails when highlights never turn on after its runnable toggle press", async () => {
    const state: FakeState = {
      presses: [],
      types: [],
      dialogOpen: false,
      paletteOpens: 0,
      highlightsOn: false,
      highlightsStayOff: true,
      runnableFromOpen: 1,
    };
    const page = fakePage(state);
    installDocument(page);

    await expect(
      FRAME_DRIVERS["typing-with-echoes"].prepare({
        page,
        open: async () => {},
      })
    ).rejects.toThrow(/highlights never turned on after its toggle command became runnable/);
    expect(state.presses.filter((key) => key === "Alt+F7")).toHaveLength(1);
    expect(state.highlightsOn).toBe(false);
  });
});
