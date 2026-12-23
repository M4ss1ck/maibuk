import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CanvasToolPanel } from "@/features/canvas/CanvasToolPanel";
import { useCanvasStore } from "@/features/canvas/store";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("@/components/ui", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
  TooltipGroup: ({ children }: { children: ReactNode }) => children,
}));

function callbacks() {
  return {
    onPlaceAtCenter: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onFitView: vi.fn(),
  };
}

describe("CanvasToolPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCanvasStore.setState({ toolMode: "pen", interactivityLocked: false });
  });

  it("keyboard-activates every toolbar control in focus order", async () => {
    const user = userEvent.setup();
    const handlers = callbacks();
    render(<CanvasToolPanel {...handlers} />);

    const actions = [
      [
        "canvas.toolSelect",
        "{Enter}",
        () => expect(useCanvasStore.getState().toolMode).toBe("select"),
      ],
      ["canvas.toolPen", " ", () => expect(useCanvasStore.getState().toolMode).toBe("pen")],
      [
        "canvas.toolEraser",
        "{Enter}",
        () => expect(useCanvasStore.getState().toolMode).toBe("eraser"),
      ],
      [
        "canvas.addLabel",
        "{Enter}",
        () => expect(useCanvasStore.getState().toolMode).toBe("label"),
      ],
      ["canvas.addTextBox", " ", () => expect(useCanvasStore.getState().toolMode).toBe("textBox")],
      [
        "canvas.addReference",
        "{Enter}",
        () => expect(useCanvasStore.getState().toolMode).toBe("reference"),
      ],
      ["canvas.addImage", " ", () => expect(useCanvasStore.getState().toolMode).toBe("image")],
      [
        "canvas.addWidget",
        "{Enter}",
        () => expect(useCanvasStore.getState().toolMode).toBe("widget"),
      ],
      ["canvas.zoomIn", " ", () => expect(handlers.onZoomIn).toHaveBeenCalledOnce()],
      ["canvas.zoomOut", "{Enter}", () => expect(handlers.onZoomOut).toHaveBeenCalledOnce()],
      ["canvas.fitView", " ", () => expect(handlers.onFitView).toHaveBeenCalledOnce()],
      [
        "canvas.lockInteractivity",
        "{Enter}",
        () => expect(useCanvasStore.getState().interactivityLocked).toBe(true),
      ],
    ] as const;

    await user.tab();
    for (const [index, [label, key, assertOutcome]] of actions.entries()) {
      if (index > 0) await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("button", { name: label })).toHaveFocus();
      await user.keyboard(key);
      assertOutcome();
    }
    await user.tab();
    expect(screen.getByRole("toolbar")).not.toContainElement(document.activeElement as HTMLElement);
    expect(handlers.onPlaceAtCenter).not.toHaveBeenCalled();
  });

  it("uses larger mobile targets while preserving desktop dimensions", () => {
    render(<CanvasToolPanel {...callbacks()} />);

    const selectButton = screen.getByRole("button", { name: "canvas.toolSelect" });
    expect(selectButton).toHaveClass(
      "size-9",
      "md:size-7",
      "border-border",
      "bg-card",
      "hover:bg-muted"
    );
    expect(selectButton).not.toHaveClass("bg-primary/10");
    expect(screen.getByRole("button", { name: "canvas.toolPen" })).toHaveClass(
      "border-primary",
      "bg-primary/10",
      "text-primary"
    );
    expect(selectButton.parentElement?.parentElement).toHaveClass("w-11", "md:w-9");
  });

  it("exposes the active tool as a pressed toggle and plain actions without aria-pressed", () => {
    render(<CanvasToolPanel {...callbacks()} />);

    expect(screen.getByRole("button", { name: "canvas.toolSelect" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "canvas.toolPen" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "canvas.addTextBox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "canvas.zoomIn" })).not.toHaveAttribute(
      "aria-pressed"
    );
  });

  it("shows the Text Box tool as pressed only while it is armed", () => {
    useCanvasStore.setState({ toolMode: "textBox" });
    render(<CanvasToolPanel {...callbacks()} />);

    expect(screen.getByRole("button", { name: "canvas.addTextBox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "canvas.addReference" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("shows the Label tool as pressed only while it is armed and arms it on click", async () => {
    const user = userEvent.setup();
    render(<CanvasToolPanel {...callbacks()} />);

    const label = screen.getByRole("button", { name: "canvas.addLabel" });
    expect(label).toHaveAttribute("aria-pressed", "false");
    expect(label).toHaveAttribute("data-tutorial", "canvas.label");

    await user.click(label);

    expect(useCanvasStore.getState().toolMode).toBe("label");
    expect(label).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "canvas.addTextBox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("shows the Image tool as pressed only while it is armed", () => {
    useCanvasStore.setState({ toolMode: "image" });
    render(<CanvasToolPanel {...callbacks()} />);

    const image = screen.getByRole("button", { name: "canvas.addImage" });
    expect(image).toHaveAttribute("aria-pressed", "true");
    expect(image).toHaveAttribute("data-tutorial", "canvas.image");
    expect(screen.getByRole("button", { name: "canvas.addReference" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "canvas.addTextBox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("turns into a horizontal toolbar that ArrowRight moves through on a narrow canvas", async () => {
    const user = userEvent.setup();
    let emitWidth: ((width: number) => void) | null = null;
    class FakeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        emitWidth = (width: number) =>
          callback(
            [{ contentRect: { width } } as ResizeObserverEntry],
            this as unknown as ResizeObserver
          );
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);

    try {
      render(
        <main>
          <CanvasToolPanel {...callbacks()} />
        </main>
      );
      const toolbar = screen.getByRole("toolbar", { name: "canvas.tools" });
      expect(toolbar).toHaveAttribute("aria-orientation", "vertical");

      act(() => emitWidth!(500));

      expect(toolbar).toHaveAttribute("aria-orientation", "horizontal");
      expect(toolbar).toHaveClass(
        "@max-[640px]:flex-row",
        "@max-[640px]:w-full",
        "@max-[640px]:overflow-x-auto"
      );

      const select = screen.getByRole("button", { name: "canvas.toolSelect" });
      const pen = screen.getByRole("button", { name: "canvas.toolPen" });
      select.focus();
      await user.keyboard("{ArrowRight}");
      expect(pen).toHaveFocus();
      await user.keyboard("{ArrowLeft}");
      expect(select).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("moves focus vertically and activates the focused canvas tool", async () => {
    const user = userEvent.setup();
    render(<CanvasToolPanel {...callbacks()} />);
    const select = screen.getByRole("button", { name: "canvas.toolSelect" });
    const pen = screen.getByRole("button", { name: "canvas.toolPen" });

    select.focus();
    await user.keyboard("{ArrowDown}");
    expect(pen).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(useCanvasStore.getState().toolMode).toBe("pen");

    await user.keyboard("{ArrowUp}");
    expect(select).toHaveFocus();
    await user.keyboard(" ");
    expect(useCanvasStore.getState().toolMode).toBe("select");
  });

  describe.each([
    ["canvas.addTextBox", "textBox"],
    ["canvas.addLabel", "label"],
    ["canvas.addReference", "reference"],
    ["canvas.addImage", "image"],
    ["canvas.addWidget", "widget"],
  ] as const)("placement tool %s", (label, mode) => {
    it("arms with the first Enter and places at the center with the second", async () => {
      const user = userEvent.setup();
      const handlers = callbacks();
      render(<CanvasToolPanel {...handlers} />);

      screen.getByRole("button", { name: label }).focus();
      await user.keyboard("{Enter}");
      expect(useCanvasStore.getState().toolMode).toBe(mode);
      expect(handlers.onPlaceAtCenter).not.toHaveBeenCalled();

      await user.keyboard("{Enter}");
      expect(handlers.onPlaceAtCenter).toHaveBeenCalledOnce();
      expect(useCanvasStore.getState().toolMode).toBe(mode);
    });

    it("returns to Select without placing when the armed button is clicked with the mouse", async () => {
      const user = userEvent.setup();
      const handlers = callbacks();
      render(<CanvasToolPanel {...handlers} />);

      await user.click(screen.getByRole("button", { name: label }));
      expect(useCanvasStore.getState().toolMode).toBe(mode);

      await user.click(screen.getByRole("button", { name: label }));
      expect(useCanvasStore.getState().toolMode).toBe("select");
      expect(handlers.onPlaceAtCenter).not.toHaveBeenCalled();
    });

    it("switches to Pen without placing when Pen is chosen while armed", async () => {
      const user = userEvent.setup();
      const handlers = callbacks();
      render(<CanvasToolPanel {...handlers} />);

      screen.getByRole("button", { name: label }).focus();
      await user.keyboard("{Enter}");
      expect(useCanvasStore.getState().toolMode).toBe(mode);

      screen.getByRole("button", { name: "canvas.toolPen" }).focus();
      await user.keyboard("{Enter}");
      expect(useCanvasStore.getState().toolMode).toBe("pen");
      expect(handlers.onPlaceAtCenter).not.toHaveBeenCalled();
    });
  });
});
