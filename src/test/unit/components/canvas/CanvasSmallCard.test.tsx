import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GridList } from "react-aria-components/GridList";
import { CanvasSmallCard } from "@/components/canvas/CanvasSmallCard";
import type { ItemAction } from "@/components/ui";
import type { Canvas } from "@/features/canvas/types";
import { createDefaultCanvasDoc } from "@/features/canvas/types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      key === "canvas.untitled"
        ? "Untitled canvas"
        : options?.count !== undefined
          ? `${key}:${options.count}`
          : key,
    i18n: { language: "en" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

function makeCanvas(overrides: Partial<Canvas> = {}): Canvas {
  return {
    id: "c1",
    title: "Harbour map",
    doc: createDefaultCanvasDoc(),
    pinned: false,
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    contentUpdatedAt: 1_700_000_000,
    sizeBytes: 0,
    ...overrides,
  };
}

function renderCards(
  canvases: Canvas[],
  options: {
    onOpen?: () => void;
    onRename?: (id: string, title: string) => void;
    actions?: (canvas: Canvas, startRename: () => void) => ItemAction[];
  } = {}
) {
  return render(
    <GridList aria-label="Canvases" layout="grid" selectionMode="none">
      {canvases.map((canvas) => (
        <CanvasSmallCard
          key={canvas.id}
          canvas={canvas}
          onOpen={options.onOpen ?? vi.fn()}
          onRename={options.onRename ?? vi.fn()}
          actions={options.actions ?? (() => [])}
        />
      ))}
    </GridList>
  );
}

const rowFor = (title: string): HTMLElement => {
  const row = screen.getByText(title).closest<HTMLElement>('[role="row"]');
  if (row === null) throw new Error(`No row for ${title}`);
  return row;
};

async function tabTo(
  user: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  target: HTMLElement
) {
  row.focus();
  for (let step = 0; step < 10 && document.activeElement !== target; step++) {
    await user.tab();
  }
  expect(target).toHaveFocus();
}

function focusedElement(): HTMLElement {
  if (!(document.activeElement instanceof HTMLElement)) throw new Error("Nothing is focused");
  return document.activeElement;
}

describe("CanvasSmallCard content", () => {
  it("shows the title, node count and medium date", () => {
    renderCards([makeCanvas({ doc: { ...createDefaultCanvasDoc(), nodes: [] } })]);
    expect(screen.getByText("Harbour map")).toBeInTheDocument();
    expect(screen.getByText("canvas.nodeCount:0")).toBeInTheDocument();
    expect(
      screen.getByText(
        new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(1_700_000_000_000))
      )
    ).toBeInTheDocument();
  });

  it("shows the untitled placeholder and keeps a long title", () => {
    const long = "A long canvas title that goes on well past one line of a small card";
    const { rerender } = renderCards([makeCanvas({ title: "" })]);
    expect(screen.getByText("Untitled canvas")).toBeInTheDocument();
    rerender(
      <GridList aria-label="Canvases" layout="grid" selectionMode="none">
        <CanvasSmallCard
          canvas={makeCanvas({ title: long })}
          onOpen={vi.fn()}
          onRename={vi.fn()}
          actions={() => []}
        />
      </GridList>
    );
    expect(screen.getByText(long)).toBeInTheDocument();
  });
});

describe("CanvasSmallCard opening and the Item Menu", () => {
  it("opens the Canvas on Enter and on click", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderCards([makeCanvas()], { onOpen });
    rowFor("Harbour map")?.focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.click(screen.getByText("Harbour map"));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("opens the ⋯ actions from the keyboard, runs Delete, and never opens the Canvas", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    renderCards([makeCanvas()], {
      onOpen,
      actions: () => [{ id: "delete", label: "Delete", onAction: onDelete }],
    });
    const menuButton = screen.getByRole("button", { name: "common.moreActionsFor" });
    await tabTo(user, rowFor("Harbour map"), menuButton);
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("clicking ⋯ opens the menu and not the Canvas", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderCards([makeCanvas()], {
      onOpen,
      actions: () => [{ id: "pin", label: "Pin", onAction: vi.fn() }],
    });
    await user.click(screen.getByRole("button", { name: "common.moreActionsFor" }));
    await screen.findByRole("menu");
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("a right-click opens the same menu", async () => {
    renderCards([makeCanvas()], {
      actions: () => [{ id: "pin", label: "Pin", onAction: vi.fn() }],
    });
    fireEvent.contextMenu(screen.getByText("Harbour map"), { clientX: 40, clientY: 40 });
    await screen.findByRole("menu");
  });
});

describe("CanvasSmallCard rename", () => {
  it("Rename from the ⋯ menu turns the title into an input and Enter saves it", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    renderCards([makeCanvas()], {
      onRename,
      actions: (_canvas, startRename) => [
        { id: "rename", label: "canvas.renameCanvas", onAction: startRename },
      ],
    });
    await user.click(screen.getByRole("button", { name: "common.moreActionsFor" }));
    await user.click(await screen.findByRole("menuitem", { name: "canvas.renameCanvas" }));
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.clear(input);
    await user.type(input, "New name{Enter}");
    expect(onRename).toHaveBeenCalledWith("c1", "New name");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    await waitFor(() => expect(rowFor("Harbour map")).toContainElement(focusedElement()));
  });

  it("Escape cancels the rename and keeps the saved title", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();
    renderCards([makeCanvas()], {
      onRename,
      actions: (_canvas, startRename) => [
        { id: "rename", label: "canvas.renameCanvas", onAction: startRename },
      ],
    });
    await user.click(screen.getByRole("button", { name: "common.moreActionsFor" }));
    await user.click(await screen.findByRole("menuitem", { name: "canvas.renameCanvas" }));
    const input = await screen.findByRole("textbox", { name: "canvas.renameCanvas" });
    await user.type(input, "Discarded{Escape}");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(onRename).not.toHaveBeenCalled();
    expect(within(rowFor("Harbour map")).getByText("Harbour map")).toBeInTheDocument();
  });
});
