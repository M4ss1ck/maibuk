import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCanvasStore } from "@/features/canvas/store";
import {
  createDefaultCanvasDoc,
  type LabelCanvasNode,
  type LabelStylePatch,
} from "@/features/canvas/types";
import { FONT_FAMILIES } from "@/lib/fonts";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  onStyleChange: vi.fn(),
  onDelete: vi.fn(),
  onClose: vi.fn(),
}));

// The real strings: the controls' accessible names are part of what is asserted.
vi.mock("react-i18next", async (importOriginal) => {
  const { default: en } = await import("@/locales/en.json");
  const lookup = (key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en
      );
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t: (key: string) => lookup(key) ?? key }),
  };
});

const { LabelInspectorCard } = await import("@/features/canvas/LabelInspectorCard");

function labelNode(overrides: Partial<LabelCanvasNode> = {}): LabelCanvasNode {
  return {
    id: "label",
    kind: "label",
    text: "Title",
    font: FONT_FAMILIES[0],
    size: 32,
    weight: "normal",
    align: "left",
    sizing: "auto",
    width: 200,
    bend: 0,
    rotation: 0,
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

function card(
  overrides: Partial<LabelCanvasNode> = {},
  onStyleChange: (patch: LabelStylePatch) => void = mocks.onStyleChange
) {
  return (
    <LabelInspectorCard
      label={labelNode(overrides)}
      onStyleChange={onStyleChange}
      onDelete={mocks.onDelete}
      onClose={mocks.onClose}
    />
  );
}

function renderCard(
  overrides: Partial<LabelCanvasNode> = {},
  onStyleChange: (patch: LabelStylePatch) => void = mocks.onStyleChange
) {
  return render(card(overrides, onStyleChange));
}

function storeLabel(sizing: "auto" | "fixed") {
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [labelNode({ sizing })] },
    editorReadOnly: false,
    pristineTextBox: null,
    past: [],
    future: [],
  });
}

function storedLabel(): LabelCanvasNode | undefined {
  const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === "label");
  return node?.kind === "label" ? node : undefined;
}

function fontTrigger() {
  return screen.getByRole("button", { name: /Font/ });
}

function sizeField() {
  return screen.getByRole("spinbutton", { name: "Size" });
}

function bendField() {
  return screen.getByRole("spinbutton", { name: "Bend" });
}

function weightOption(name: string) {
  return within(screen.getByRole("radiogroup", { name: "Weight" })).getByRole("radio", { name });
}

function alignOption(name: string) {
  return within(screen.getByRole("radiogroup", { name: "Alignment" })).getByRole("radio", {
    name,
  });
}

describe("LabelInspectorCard keyboard controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens the font Select with Tab and commits the next font with the arrow keys", async () => {
    const user = userEvent.setup();
    renderCard();

    // The card never takes focus on its own (a Label being written keeps it),
    // so Tab walks in: Close first, then the font Select.
    await user.tab();
    await user.tab();
    expect(fontTrigger()).toHaveFocus();

    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ font: FONT_FAMILIES[1] });
  });

  it("commits a typed size once on Enter", async () => {
    const user = userEvent.setup();
    renderCard();

    sizeField().focus();
    await user.clear(sizeField());
    await user.keyboard("48{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ size: 48 });
  });

  it("commits a typed size once on blur", async () => {
    const user = userEvent.setup();
    renderCard();

    sizeField().focus();
    await user.clear(sizeField());
    await user.keyboard("56");
    await user.tab();

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ size: 56 });
  });

  it("reverts an invalid size without committing", async () => {
    const user = userEvent.setup();
    renderCard();

    sizeField().focus();
    await user.clear(sizeField());
    await user.keyboard("0{Enter}");
    expect(sizeField()).toHaveValue(32);

    await user.clear(sizeField());
    await user.keyboard("abc");
    await user.tab();
    expect(sizeField()).toHaveValue(32);

    expect(mocks.onStyleChange).not.toHaveBeenCalled();
  });

  it("commits a typed bend once on Enter", async () => {
    const user = userEvent.setup();
    renderCard();

    bendField().focus();
    await user.clear(bendField());
    await user.keyboard("-12{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ bend: -12 });
  });

  it("steps the bend with ArrowUp and commits it on blur", async () => {
    const user = userEvent.setup();
    renderCard({ bend: 0 });

    bendField().focus();
    await user.keyboard("{ArrowUp}");
    await user.tab();

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ bend: 1 });
  });

  it("steps the bend down with ArrowDown and commits it on blur", async () => {
    const user = userEvent.setup();
    renderCard({ bend: 0 });

    bendField().focus();
    await user.keyboard("{ArrowDown}");
    await user.tab();

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ bend: -1 });
  });

  it("commits a bend of 0 to straighten a Label", async () => {
    const user = userEvent.setup();
    renderCard({ bend: 8 });

    bendField().focus();
    await user.clear(bendField());
    await user.keyboard("0{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ bend: 0 });
  });

  it("disables Bend for a Label of several lines and says why", () => {
    renderCard({ text: "North\nSea" });

    expect(bendField()).toBeDisabled();
    expect(bendField()).toHaveAccessibleDescription("Only a one-line Label bends.");
  });

  it("makes the Label bold with an arrow key", async () => {
    const user = userEvent.setup();
    renderCard();

    expect(weightOption("Normal")).toBeChecked();
    weightOption("Normal").focus();
    await user.keyboard("{ArrowRight}");

    expect(mocks.onStyleChange).toHaveBeenCalledWith({ weight: "bold" });
  });

  it("centers the Label with an arrow key", async () => {
    const user = userEvent.setup();
    renderCard();

    expect(alignOption("Left")).toBeChecked();
    alignOption("Left").focus();
    await user.keyboard("{ArrowRight}");

    expect(mocks.onStyleChange).toHaveBeenCalledWith({ align: "center" });
  });

  it("commits a color picked from the keyboard once", async () => {
    const user = userEvent.setup();
    renderCard();

    screen.getByRole("button", { name: "Color" }).focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Color" });

    // The first preset is #ef4444; every swatch shares one unresolved mock
    // label, so it is picked by its place in the list.
    const swatch = within(dialog).getAllByRole("option")[0];
    swatch.focus();
    await user.keyboard("{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ color: "#EF4444" });
  });

  it("clears the color back to the theme's text color from the keyboard", async () => {
    const user = userEvent.setup();
    renderCard();

    screen.getByRole("button", { name: "Color" }).focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Color" });
    within(dialog).getByRole("button", { name: "Theme text color" }).focus();
    await user.keyboard("{Enter}");

    expect(mocks.onStyleChange).toHaveBeenCalledTimes(1);
    expect(mocks.onStyleChange).toHaveBeenCalledWith({ color: "" });
  });

  it("closes with Escape from a control inside the card", async () => {
    const user = userEvent.setup();
    renderCard();

    sizeField().focus();
    await user.keyboard("{Escape}");

    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves focus where it was when it mounts", () => {
    renderCard();
    expect(document.body).toHaveFocus();
  });

  it("closes from the focused close button with Enter", async () => {
    const user = userEvent.setup();
    renderCard();

    await user.tab();
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });

  it("deletes with the focused delete button", async () => {
    const user = userEvent.setup();
    renderCard();

    screen.getByRole("button", { name: "Delete" }).focus();
    await user.keyboard("{Enter}");

    expect(mocks.onDelete).toHaveBeenCalledTimes(1);
  });

  it("tabs to Auto width and makes a fixed Label Auto width in one undo step", async () => {
    const user = userEvent.setup();
    const onStyleChange = vi.fn((patch: LabelStylePatch) =>
      useCanvasStore.getState().updateLabel("label", patch)
    );
    storeLabel("fixed");
    renderCard({ sizing: "fixed" }, onStyleChange);

    // Close, font, size and its two steppers, bend and its two steppers, color,
    // the two radio groups, then Auto width.
    for (let tab = 0; tab < 12; tab++) await user.tab();
    const autoWidth = screen.getByRole("button", { name: "Auto width" });
    expect(autoWidth).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(onStyleChange).toHaveBeenCalledTimes(1);
    expect(onStyleChange).toHaveBeenCalledWith({ sizing: "auto" });
    expect(storedLabel()?.sizing).toBe("auto");
    expect(useCanvasStore.getState().past).toHaveLength(1);
    act(() => useCanvasStore.getState().undo());
    expect(storedLabel()?.sizing).toBe("fixed");
  });

  it("offers Auto width only while the Label is fixed", () => {
    const { rerender } = renderCard({ sizing: "fixed" });
    expect(screen.getByRole("button", { name: "Auto width" })).toBeInTheDocument();

    rerender(card({ sizing: "auto" }));
    expect(screen.queryByRole("button", { name: "Auto width" })).not.toBeInTheDocument();
  });

  describe("on a locked Label", () => {
    it("changes nothing from the keyboard: every control is out of reach", async () => {
      const user = userEvent.setup();
      renderCard({ locked: true, sizing: "fixed" });

      // Walk the whole card, trying to type and step at every stop.
      for (let stop = 0; stop < 12; stop += 1) {
        await user.tab();
        await user.keyboard("48{ArrowDown}{ArrowRight}{Enter}");
      }

      expect(mocks.onStyleChange).not.toHaveBeenCalled();
      expect(sizeField()).toHaveValue(32);
      expect(bendField()).toHaveValue(0);
    });

    it("keeps typed text out of Size and Bend when they are clicked", async () => {
      const user = userEvent.setup();
      renderCard({ locked: true });

      await user.click(sizeField());
      await user.keyboard("48{Enter}");
      await user.click(bendField());
      await user.keyboard("20{Enter}");

      expect(mocks.onStyleChange).not.toHaveBeenCalled();
      expect(sizeField()).toHaveValue(32);
      expect(bendField()).toHaveValue(0);
    });

    it("offers no Delete, as the Item Menu does for a locked item", () => {
      renderCard({ locked: true });

      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    });

    it("still closes with Escape", async () => {
      const user = userEvent.setup();
      renderCard({ locked: true });

      await user.tab();
      await user.keyboard("{Escape}");

      expect(mocks.onClose).toHaveBeenCalledTimes(1);
    });

    it("enables the controls again once the Label is unlocked", async () => {
      const user = userEvent.setup();
      const { rerender } = renderCard({ locked: true });

      rerender(card());
      sizeField().focus();
      await user.clear(sizeField());
      await user.keyboard("48{Enter}");

      expect(mocks.onStyleChange).toHaveBeenCalledWith({ size: 48 });
      expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    });
  });
});
