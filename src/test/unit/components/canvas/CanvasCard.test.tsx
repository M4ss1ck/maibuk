import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CanvasCard, CanvasCardFace } from "@/components/canvas/CanvasCard";
import type { Canvas } from "@/features/canvas/types";
import { createDefaultCanvasDoc } from "@/features/canvas/types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

function makeCanvas(title: string): Canvas {
  return {
    id: "canvas",
    title,
    doc: createDefaultCanvasDoc(),
    pinned: false,
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    contentUpdatedAt: 1,
    sizeBytes: 0,
  };
}

function renderCard() {
  render(
    <CanvasCard
      canvas={makeCanvas("Map")}
      onOpen={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onTogglePinned={vi.fn()}
      onExport={vi.fn()}
    />
  );
}

describe("CanvasCard", () => {
  it("dates the card by Last Edited, not by the last row write", () => {
    const at = (month: number) => new Date(2026, month, 5, 12).getTime() / 1000;
    render(
      <CanvasCardFace
        canvas={{ ...makeCanvas("Map"), contentUpdatedAt: at(0), updatedAt: at(5) }}
      />
    );
    expect(screen.getByText("Jan 5, 2026")).toBeInTheDocument();
  });

  it("keeps the rename input outside the open-canvas button", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "canvas.renameCanvas" }));
    expect(screen.getByDisplayValue("Map").closest("button")).toBeNull();
  });

  it("swaps the metadata for the delete prompt so it fits the fixed-height card", () => {
    renderCard();
    expect(screen.getByText("canvas.nodeCount")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "canvas.deleteCanvas" }));
    expect(screen.getByText("canvas.deleteCanvasConfirm")).toBeInTheDocument();
    expect(screen.queryByText("canvas.nodeCount")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(screen.getByText("canvas.nodeCount")).toBeInTheDocument();
  });

  it("saves a rename on Enter but not while an IME is composing", () => {
    const onRename = vi.fn();
    render(
      <CanvasCard
        canvas={makeCanvas("Map")}
        onOpen={vi.fn()}
        onRename={onRename}
        onDelete={vi.fn()}
        onTogglePinned={vi.fn()}
        onExport={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "canvas.renameCanvas" }));
    const field = screen.getByDisplayValue("Map");
    fireEvent.change(field, { target: { value: "Atlas" } });

    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Atlas")).toBeInTheDocument();

    fireEvent.keyDown(field, { key: "Enter" });
    expect(onRename).toHaveBeenCalledWith("Atlas");
    expect(screen.queryByDisplayValue("Atlas")).toBeNull();
  });
});

describe("CanvasCard export", () => {
  it("calls onExport from the Export button", () => {
    const onExport = vi.fn();
    render(
      <CanvasCard
        canvas={makeCanvas("Map")}
        onOpen={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onTogglePinned={vi.fn()}
        onExport={onExport}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "canvas.exportCanvas" }));
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it("places Export before Pin, alone on the left of the footer", () => {
    renderCard();
    const exportButton = screen.getByRole("button", { name: "canvas.exportCanvas" });
    const pin = screen.getByRole("button", { name: "canvas.pinCanvas" });
    expect(
      exportButton.compareDocumentPosition(pin) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(exportButton.parentElement).toHaveClass("justify-between");
    expect(exportButton.nextElementSibling).toBe(pin.parentElement);
    expect(exportButton.parentElement?.children).toHaveLength(2);
    expect(pin.parentElement).toBe(
      screen.getByRole("button", { name: "canvas.renameCanvas" }).parentElement
    );
    expect(pin.parentElement).toHaveClass("flex", "gap-1");
    expect(pin.parentElement).not.toContainElement(exportButton);
  });

  it("hides Export while the delete confirmation shows", () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "canvas.deleteCanvas" }));
    expect(screen.queryByRole("button", { name: "canvas.exportCanvas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(screen.getByRole("button", { name: "canvas.exportCanvas" })).toBeInTheDocument();
  });
});

describe("CanvasCardFace", () => {
  it("renders the title and metadata with no actions of its own", () => {
    render(<CanvasCardFace canvas={makeCanvas("Map")} />);

    expect(screen.getByRole("heading", { name: "Map" })).toBeInTheDocument();
    expect(screen.getByText("canvas.nodeCount")).toBeInTheDocument();
    expect(screen.getByText("canvas.edgeCount")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CanvasCard size", () => {
  it("shows the stored size on the same line as the date", () => {
    const canvas = { ...makeCanvas("Map"), sizeBytes: 1258291 };
    render(<CanvasCardFace canvas={canvas} />);
    const date = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
      new Date(canvas.updatedAt * 1000)
    );
    expect(screen.getByText("1.2 MB").parentElement).toBe(screen.getByText(date).parentElement);
  });

  it("drops the size with the other metadata in the delete prompt", () => {
    render(
      <CanvasCard
        canvas={{ ...makeCanvas("Map"), sizeBytes: 1258291 }}
        onOpen={vi.fn()}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onTogglePinned={vi.fn()}
        onExport={vi.fn()}
      />
    );
    expect(screen.getByText("1.2 MB")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "canvas.deleteCanvas" }));
    expect(screen.queryByText("1.2 MB")).toBeNull();
  });
});
