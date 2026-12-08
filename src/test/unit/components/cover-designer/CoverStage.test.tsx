import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoverStage } from "@/components/cover-designer/CoverStage";
import { createCoverEditor, type CoverEditor } from "@/features/covers/editor/cover-editor";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { CoverLayer } from "@/features/covers/scene/v2";
import {
  createCoverController,
  type CoverController,
} from "@/features/covers/stage/cover-controller";
import type { CoverStageStrings } from "@/features/covers/stage/cover-frame-scene";
import type { StagePort } from "@/features/covers/stage/frame-protocol";
import { STAGE_CSS } from "@/features/covers/stage/surface";

const { capturedPort, capturedStrings } = vi.hoisted(() => ({
  capturedPort: { current: null as StagePort | null },
  capturedStrings: { current: null as CoverStageStrings | null },
}));

// Like i18next, a count given to `t` is written into the text, so a template
// the surface must fill in itself would show up here already filled.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count === undefined ? key : `${key}:${options.count}`,
    i18n: { language: "en" },
  }),
}));

vi.mock("@/features/covers/stage/cover-frame-scene", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/covers/stage/cover-frame-scene")>();
  return {
    ...actual,
    coverFrameScene: (...args: Parameters<typeof actual.coverFrameScene>) => {
      capturedStrings.current = args[2];
      return actual.coverFrameScene(...args);
    },
  };
});

vi.mock("@/features/covers/stage/surface", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/covers/stage/surface")>();
  return {
    ...actual,
    createStageSurface: (
      surface: HTMLElement,
      port: StagePort,
      hooks?: Parameters<typeof actual.createStageSurface>[2]
    ) => {
      capturedPort.current = port;
      return actual.createStageSurface(surface, port, hooks);
    },
  };
});

const DOC: CoverDoc = { width: 400, height: 600, dpi: 300, bleed: 0, safeMargin: 40 };

function shape(id: string): CoverLayer {
  return {
    id,
    name: id,
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "shape",
    x: 100,
    y: 100,
    width: 100,
    height: 60,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 0,
    fill: { type: "solid", color: "#000000" },
  };
}

function setup(): { editor: CoverEditor; controller: CoverController } {
  const editor = createCoverEditor({
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: {},
    layers: [shape("a")],
  });
  const controller = createCoverController(editor, {
    strokeColor: () => "#000000",
    fillColor: () => "#4a6fa5",
    strokeWidth: () => 4,
    layerNames: () => ({
      label: "Label",
      line: "Line",
      ellipse: "Ellipse",
      rectangle: "Rectangle",
      polygon: "Polygon",
    }),
  });
  return { editor, controller };
}

function mount(
  props: { editor: CoverEditor; controller: CoverController; readOnly?: boolean } = setup()
) {
  return {
    ...props,
    ...render(
      <CoverStage
        editor={props.editor}
        controller={props.controller}
        readOnly={props.readOnly ?? false}
      />
    ),
  };
}

/** The first scene arrives on a microtask, after the surface mounted its root. */
async function firstScene(): Promise<HTMLElement> {
  return screen.findByTestId("cover-page");
}

beforeEach(() => {
  capturedPort.current = null;
  capturedStrings.current = null;
});

afterEach(() => {
  document.head.innerHTML = "";
});

describe("CoverStage", () => {
  it("mounts one surface and paints the page once the first scene arrives", async () => {
    mount();
    // The surface element is the named, focusable stage, as #surface is in Maps.
    const stage = screen.getByRole("application", { name: "cover.svg.stageLabel" });
    expect(screen.getByTestId("cover-stage").querySelectorAll("[data-cover-surface]")).toEqual(
      expect.objectContaining({ length: 1, 0: stage })
    );

    const page = await firstScene();
    expect(page.getAttribute("fill")).toBe("#ffffff");
    expect(document.querySelector('[data-layer-id="a"]')).not.toBeNull();
  });

  it("mounts the surface's stylesheet with the stage, as map.html carries it in Maps", async () => {
    mount();
    await firstScene();
    const styles = [...screen.getByTestId("cover-stage").querySelectorAll("style")];
    expect(styles.map((style) => style.textContent)).toContain(STAGE_CSS);
  });

  it("hands the surface its templates unfilled, for it to write the count and sizes into", async () => {
    mount();
    await firstScene();
    expect(capturedStrings.current?.penLabel).toEqual({
      one: "cover.stage.penLabel.one",
      other: "cover.stage.penLabel.other",
    });
    expect(capturedStrings.current?.readout.size).toBe("cover.stage.readout.size");
  });

  it("repaints from an editor dispatch without recreating the surface", async () => {
    const { editor } = mount();
    await firstScene();
    const surface = document.querySelector("[data-cover-surface]");

    act(() => {
      editor.dispatch({ type: "add", layer: shape("added") });
    });

    await waitFor(() => expect(document.querySelector('[data-layer-id="added"]')).not.toBeNull());
    expect(document.querySelector("[data-cover-surface]")).toBe(surface);
  });

  it("traces a selection outline when a select message reaches the controller", async () => {
    const { controller } = mount();
    await firstScene();
    expect(document.querySelector('[data-testid="cover-selection"]')).toBeNull();

    act(() => {
      controller.handle({ kind: "select", id: "a" });
    });

    await screen.findByTestId("cover-selection");
  });

  it("forwards only Select, Zoom and Pan from the surface when read-only", async () => {
    const { editor, controller } = setup();
    const handle = vi.spyOn(controller, "handle");
    mount({ editor, controller, readOnly: true });
    await firstScene();
    const port = capturedPort.current;
    if (port === null) throw new Error("the surface did not capture a port");
    handle.mockClear();

    act(() => {
      port.postMessage({
        kind: "stroke",
        points: [
          [0, 0],
          [1, 1],
        ],
      });
      port.postMessage({ kind: "insert", point: [0, 0] });
      port.postMessage({ kind: "select", id: "a" });
      port.postMessage({ kind: "zoom", factor: 2, point: [0, 0] });
      port.postMessage({ kind: "pan", dx: 1, dy: 0 });
    });

    expect(handle.mock.calls.map(([message]) => message.kind)).toEqual(["select", "zoom", "pan"]);
  });

  it("paints a Bucket pour from a keyboard Enter on the surface", async () => {
    const { editor, controller } = mount();
    await firstScene();
    // The page owns the active tool; the host only relays the scene it is given.
    act(() => controller.setTool("bucket"));

    // Tab reaches the stage, and its own keys work from there: nothing is
    // focused by hand, so a key the host swallowed would fail here.
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("application"));
    await user.keyboard("{ArrowRight}{Enter}");

    await waitFor(() => expect(editor.scene.background).toMatchObject({ color: "#4a6fa5" }));
    expect((await firstScene()).getAttribute("fill")).toBe("#4a6fa5");
  });

  it("places a Label with the Text tool's Enter, takes the typing, and closes on Escape", async () => {
    const { editor, controller } = mount();
    await firstScene();
    act(() => controller.setTool("text"));
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard("{Enter}");

    const field = await screen.findByRole("textbox");
    await waitFor(() => expect(field).toHaveFocus());
    await user.keyboard("Hello Cover");
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    const placed = editor.scene.layers.at(-1);
    expect(placed).toMatchObject({ kind: "label", text: "Hello Cover", name: "Hello Cover" });
  });

  it("unsubscribes and removes the surface on unmount", async () => {
    const { editor, controller } = setup();
    const editorUnsubscribe = vi.fn();
    const controllerUnsubscribe = vi.fn();
    const realEditorSubscribe = editor.subscribe.bind(editor);
    const realControllerSubscribe = controller.subscribe.bind(controller);
    vi.spyOn(editor, "subscribe").mockImplementation((listener) => {
      const unsubscribe = realEditorSubscribe(listener);
      return () => {
        editorUnsubscribe();
        unsubscribe();
      };
    });
    vi.spyOn(controller, "subscribe").mockImplementation((listener) => {
      const unsubscribe = realControllerSubscribe(listener);
      return () => {
        controllerUnsubscribe();
        unsubscribe();
      };
    });

    const { unmount } = mount({ editor, controller });
    await firstScene();
    unmount();

    expect(editorUnsubscribe).toHaveBeenCalled();
    expect(controllerUnsubscribe).toHaveBeenCalled();
    expect(document.querySelector("[data-cover-surface]")).toBeNull();

    act(() => {
      editor.dispatch({ type: "add", layer: shape("after-unmount") });
    });
    expect(document.querySelector('[data-layer-id="after-unmount"]')).toBeNull();
  });

  it("mounts a fresh surface under StrictMode double effects", async () => {
    const { editor, controller } = setup();
    render(
      <StrictMode>
        <CoverStage editor={editor} controller={controller} readOnly={false} />
      </StrictMode>
    );
    await firstScene();
    expect(document.querySelectorAll("[data-cover-surface]")).toHaveLength(1);
  });
});
