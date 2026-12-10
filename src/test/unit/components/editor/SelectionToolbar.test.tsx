import { act, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SelectionToolbar } from "@/components/editor/SelectionToolbar";
import {
  DEFAULT_TOOLBAR_CONFIG,
  registerToolbarButtons,
  setSelectionToolbarMember,
  type ToolbarEntry,
} from "@/features/settings/toolbar-config";
import { useSettingsStore } from "@/features/settings/store";
import { useModalStore } from "@/components/ui/modal-store";

vi.mock("@tiptap/react", () => ({
  useEditorState: ({
    editor,
    selector,
  }: {
    editor: unknown;
    selector: (value: { editor: unknown }) => unknown;
  }) => selector({ editor }),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

function makeEditor() {
  const scrollContainer = document.createElement("div");
  Object.defineProperty(scrollContainer, "getBoundingClientRect", {
    value: () => ({ top: 0, bottom: 500, left: 0, right: 800, width: 800, height: 500 }),
  });
  const dom = document.createElement("div");
  vi.spyOn(dom, "closest").mockReturnValue(scrollContainer);
  const chain = new Proxy({}, { get: () => () => chain });
  const can = new Proxy({}, { get: () => () => false });
  const editor = {
    state: {
      selection: { empty: false, from: 1, to: 3 },
    },
    view: {
      dom,
      coordsAtPos: (position: number) => ({
        top: 100,
        bottom: 120,
        left: position === 1 ? 200 : 260,
        right: position === 1 ? 200 : 260,
      }),
    },
    on: vi.fn(),
    off: vi.fn(),
    isActive: () => false,
    getAttributes: () => ({}),
    can: () => can,
    chain: () => chain,
    schema: { nodes: {} },
    commands: { toggleTaskList: vi.fn() },
  };
  return { editor };
}

beforeEach(() => {
  useSettingsStore.setState({ toolbarConfig: DEFAULT_TOOLBAR_CONFIG });
  useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
});

describe("SelectionToolbar", () => {
  it("mounts the styled bubble when floating groups are configured", () => {
    const { editor } = makeEditor();
    const { container } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );
    expect(container.querySelector(".selection-toolbar-enter")).not.toBeNull();
  });

  it("caps the bubble at the editor's width and scrolls its buttons", () => {
    const config = setSelectionToolbarMember(DEFAULT_TOOLBAR_CONFIG, "align", true);
    useSettingsStore.setState({ toolbarConfig: config });
    const { editor } = makeEditor();
    const { container } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );

    const bubble = container.querySelector(".selection-toolbar-enter") as HTMLElement;
    expect(bubble.style.maxWidth).toBe("784px");
    expect(bubble.querySelector('[role="toolbar"]')).toHaveClass("overflow-x-auto");
  });

  it("does not mount the styled bubble when every floating group is disabled", () => {
    let config = DEFAULT_TOOLBAR_CONFIG;
    for (const id of ["basic-marks", "headings", "highlight", "link-code"] as const) {
      config = setSelectionToolbarMember(config, id, false);
    }
    useSettingsStore.setState({ toolbarConfig: config });
    const { editor } = makeEditor();
    const { container } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );
    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();
  });

  it("mounts and unmounts the bubble as a floating Plugin button registers and unregisters", () => {
    let config = DEFAULT_TOOLBAR_CONFIG;
    for (const id of ["basic-marks", "headings", "highlight", "link-code"] as const) {
      config = setSelectionToolbarMember(config, id, false);
    }
    const retained: ToolbarEntry = {
      kind: "group",
      id: "plugin.echoes.float",
      toolbarVisible: true,
    };
    useSettingsStore.setState({
      toolbarConfig: {
        start: [...config.start, retained],
        end: [],
        selectionToolbar: ["plugin.echoes.float"],
      },
    });
    const { editor } = makeEditor();
    const { container } = render(
      // Plugin toolbar buttons read the active route.
      <MemoryRouter>
        <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
      </MemoryRouter>
    );
    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();

    let unregister!: () => void;
    act(() => {
      unregister = registerToolbarButtons("echoes", { buttons: [{ id: "float" }] });
    });
    try {
      expect(container.querySelector(".selection-toolbar-enter")).not.toBeNull();

      act(() => {
        unregister();
      });
      expect(container.querySelector(".selection-toolbar-enter")).toBeNull();
    } finally {
      unregister();
    }
  });

  it("positions the bubble as soon as the selection moves, without waiting for a frame", () => {
    const frame = vi.fn(() => 0);
    vi.stubGlobal("requestAnimationFrame", frame);
    const { editor } = makeEditor();
    editor.view.coordsAtPos = (position: number) => ({
      top: position === 1 ? 100 : 200,
      bottom: position === 1 ? 120 : 220,
      left: position === 1 ? 200 : 260,
      right: position === 1 ? 200 : 260,
    });
    const { container, rerender } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );

    const bubble = container.querySelector(".selection-toolbar-enter") as HTMLElement;
    expect(bubble).not.toBeNull();
    expect(bubble.style.top).toBe("52px");

    editor.state.selection = { empty: false, from: 9, to: 11 };
    rerender(<SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />);

    expect(bubble.style.top).toBe("152px");
    expect(frame).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("SelectionToolbar modal hiding", () => {
  it("hides the visible toolbar while any modal is open and reappears after the final close", () => {
    const { editor } = makeEditor();
    const { container } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );

    expect(container.querySelector(".selection-toolbar-enter")).not.toBeNull();

    act(() => {
      useModalStore.getState().register("modal-1");
    });

    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();

    act(() => {
      useModalStore.getState().unregister("modal-1");
    });

    expect(container.querySelector(".selection-toolbar-enter")).not.toBeNull();
  });

  it("stays hidden while nested modals are still open", () => {
    const { editor } = makeEditor();
    const { container } = render(
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    );

    act(() => {
      useModalStore.getState().register("outer");
    });
    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();

    act(() => {
      useModalStore.getState().register("inner");
    });
    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();

    act(() => {
      useModalStore.getState().unregister("inner");
    });
    expect(container.querySelector(".selection-toolbar-enter")).toBeNull();

    act(() => {
      useModalStore.getState().unregister("outer");
    });
    expect(container.querySelector(".selection-toolbar-enter")).not.toBeNull();
  });
});
