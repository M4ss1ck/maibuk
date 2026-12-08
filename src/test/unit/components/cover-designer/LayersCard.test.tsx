import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { describe, expect, it, vi } from "vitest";
import { LayersCard } from "@/components/cover-designer/LayersCard";
import {
  COVER_DRAFT_ID,
  createCoverEditor,
  type CoverEditor,
} from "@/features/covers/editor/cover-editor";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type {
  CoverLabel,
  CoverLayer,
  CoverLine,
  CoverPicture,
  CoverSceneV2,
} from "@/features/covers/scene/v2";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

const DOC: CoverDoc = { width: 400, height: 600, dpi: 300, bleed: 0, safeMargin: 40 };

function label(over: Partial<CoverLabel> = {}): CoverLabel {
  return {
    id: "title",
    name: "Title",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: 100,
    y: 100,
    width: 120,
    height: 60,
    rotation: 0,
    text: "Title",
    font: "Inter",
    size: 24,
    weight: "normal",
    italic: false,
    align: "left",
    letterSpacing: 0,
    lineHeight: 1,
    sizing: "auto",
    bend: 0,
    fill: { type: "solid", color: "#000000" },
    ...over,
  };
}

function picture(over: Partial<CoverPicture> = {}): CoverPicture {
  return {
    id: "photo",
    name: "Photo",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "picture",
    x: 100,
    y: 100,
    width: 120,
    height: 60,
    rotation: 0,
    image: "img-1",
    ...over,
  };
}

function line(over: Partial<CoverLine> = {}): CoverLine {
  return {
    id: "rule",
    name: "Rule",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "line",
    points: [
      [100, 300],
      [200, 300],
    ],
    closed: false,
    curves: [false],
    stroke: { color: "#000000", width: 2 },
    ...over,
  };
}

function sceneOf(...layers: CoverLayer[]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: { "img-1": "data:image/png;base64,AA" },
    layers,
  };
}

function Harness({
  editor,
  readOnly = false,
  onOpenProperties = vi.fn(),
  onClose = vi.fn(),
  fullHeight = false,
  onToggleFullHeight = vi.fn(),
}: {
  editor: CoverEditor;
  readOnly?: boolean;
  onOpenProperties?: () => void;
  onClose?: () => void;
  fullHeight?: boolean;
  onToggleFullHeight?: () => void;
}) {
  const snapshot = useSyncExternalStore(editor.subscribe, () => editor.getSnapshot());
  return (
    <LayersCard
      editor={editor}
      snapshot={snapshot}
      readOnly={readOnly}
      onOpenProperties={onOpenProperties}
      onClose={onClose}
      fullHeight={fullHeight}
      onToggleFullHeight={onToggleFullHeight}
    />
  );
}

function mount(editor: CoverEditor, readOnly = false, onOpenProperties = vi.fn()) {
  render(<Harness editor={editor} readOnly={readOnly} onOpenProperties={onOpenProperties} />);
  const list = () => screen.getByTestId("cover-svg-layers");
  const rows = () => within(list()).getAllByRole("listitem");
  return { list, rows, onOpenProperties };
}

function ids(editor: CoverEditor) {
  return editor.getSnapshot().scene.layers.map((layer) => layer.id);
}

function layerOf(editor: CoverEditor, id: string) {
  return editor.getSnapshot().scene.layers.find((layer) => layer.id === id)!;
}

async function openMenu(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
  const trigger = within(row).getByRole("button", { name: "cover.svg.layers.menu" });
  trigger.focus();
  await user.keyboard("{Enter}");
  const menu = await screen.findByRole("menu");
  return { trigger, menu };
}

// A menu item with a Command shows its shortcut hint, which joins the accessible name.
function startsWith(name: string) {
  return (accessibleName: string) => accessibleName.startsWith(name);
}

async function choose(user: ReturnType<typeof userEvent.setup>, menu: HTMLElement, name: string) {
  const item = within(menu).getByRole("menuitem", { name: startsWith(name) });
  item.focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

describe("LayersCard", () => {
  it("lists layers top first with their localized kind names", () => {
    const editor = createCoverEditor(sceneOf(picture(), line(), label()));
    const { rows } = mount(editor);

    expect(rows()).toHaveLength(3);
    expect(within(rows()[0]).getByText("cover.svg.layers.kindLabel")).toBeInTheDocument();
    expect(within(rows()[1]).getByText("cover.svg.layers.kindLine")).toBeInTheDocument();
    expect(within(rows()[2]).getByText("cover.svg.layers.kindPicture")).toBeInTheDocument();
  });

  it("leaves a drawing draft out of the list until it is committed", () => {
    const editor = createCoverEditor(sceneOf(picture()));
    const { rows } = mount(editor);
    const scene = editor.getSnapshot().scene;

    act(() => {
      editor.preview({ ...scene, layers: [...scene.layers, line({ id: COVER_DRAFT_ID })] });
    });
    expect(rows()).toHaveLength(1);

    act(() => {
      editor.preview({
        ...scene,
        layers: [...scene.layers, line({ id: `${COVER_DRAFT_ID}-cut` })],
      });
    });
    expect(rows()).toHaveLength(1);
  });

  it("selects a row button with Tab and Enter, and with Space", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(picture(), line()));
    const { rows } = mount(editor);
    const first = within(rows()[0]).getByRole("button", { name: /Rule/ });
    const second = within(rows()[1]).getByRole("button", { name: /Photo/ });

    // The card's header holds the expand and close buttons before the list.
    await user.tab();
    await user.tab();
    await user.tab();
    expect(first).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(editor.getSnapshot().selectedId).toBe("rule");
    expect(first).toHaveAttribute("aria-current", "true");

    for (let step = 0; step < 4; step++) await user.tab();
    expect(second).toHaveFocus();
    await user.keyboard(" ");
    expect(editor.getSnapshot().selectedId).toBe("photo");
    expect(second).toHaveAttribute("aria-current", "true");
  });

  it("toggles visibility and lock with the row buttons", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(label()));
    const { rows } = mount(editor);

    await user.click(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.hide" }));
    expect(layerOf(editor, "title").hidden).toBe(true);
    await user.click(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.show" }));
    expect(layerOf(editor, "title").hidden).toBe(false);

    await user.click(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.lock" }));
    expect(layerOf(editor, "title").locked).toBe(true);
    await user.click(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.unlock" }));
    expect(layerOf(editor, "title").locked).toBe(false);
  });

  it("renames inline from the keyboard menu and cancels with Escape", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(label()));
    const { rows } = mount(editor);

    const { menu } = await openMenu(user, rows()[0]);
    await choose(user, menu, "cover.svg.layers.rename");
    const input = within(rows()[0]).getByRole("textbox", {
      name: "cover.svg.layers.rename",
    });
    await user.clear(input);
    await user.type(input, "New title{Enter}");
    expect(layerOf(editor, "title").name).toBe("New title");

    const second = await openMenu(user, rows()[0]);
    await choose(user, second.menu, "cover.svg.layers.rename");
    const again = within(rows()[0]).getByRole("textbox", {
      name: "cover.svg.layers.rename",
    });
    await user.clear(again);
    await user.type(again, "Discard me{Escape}");
    expect(layerOf(editor, "title").name).toBe("New title");
  });

  it("moves a layer up and down, and disables the moves at the ends", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(picture(), line(), label()));
    const { rows } = mount(editor);

    // Bottom-to-top starts as [photo, rule, title]; the second row is the line.
    const middle = await openMenu(user, rows()[1]);
    await choose(user, middle.menu, "cover.svg.layers.moveUp");
    expect(ids(editor)).toEqual(["photo", "title", "rule"]);

    const back = await openMenu(user, rows()[1]);
    await choose(user, back.menu, "cover.svg.layers.moveDown");
    expect(ids(editor)).toEqual(["title", "photo", "rule"]);

    const atTop = await openMenu(user, rows()[0]);
    const moveUp = within(atTop.menu).getByRole("menuitem", {
      name: /^cover\.svg\.layers\.moveUp/,
    });
    expect(moveUp).toHaveAttribute("aria-disabled", "true");
    await user.click(moveUp);
    expect(ids(editor)).toEqual(["title", "photo", "rule"]);
    await user.keyboard("{Escape}");

    const atBottom = await openMenu(user, rows()[2]);
    const moveDown = within(atBottom.menu).getByRole("menuitem", {
      name: /^cover\.svg\.layers\.moveDown/,
    });
    expect(moveDown).toHaveAttribute("aria-disabled", "true");
    await user.click(moveDown);
    expect(ids(editor)).toEqual(["title", "photo", "rule"]);
  });

  it("hides, locks and deletes from the keyboard menu", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(label()));
    const { rows } = mount(editor);

    const hide = await openMenu(user, rows()[0]);
    await choose(user, hide.menu, "cover.svg.layers.hideAction");
    expect(layerOf(editor, "title").hidden).toBe(true);

    const lock = await openMenu(user, rows()[0]);
    await choose(user, lock.menu, "cover.svg.layers.lockAction");
    expect(layerOf(editor, "title").locked).toBe(true);

    const unlock = await openMenu(user, rows()[0]);
    await choose(user, unlock.menu, "cover.svg.layers.unlockAction");
    expect(layerOf(editor, "title").locked).toBe(false);

    const remove = await openMenu(user, rows()[0]);
    await choose(user, remove.menu, "cover.svg.layers.delete");
    expect(ids(editor)).toEqual([]);
  });

  it("selects the layer and opens Properties from the menu", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(label()));
    const onOpenProperties = vi.fn();
    const { rows } = mount(editor, false, onOpenProperties);

    const { menu } = await openMenu(user, rows()[0]);
    await choose(user, menu, "cover.svg.layers.properties");

    expect(editor.getSnapshot().selectedId).toBe("title");
    expect(onOpenProperties).toHaveBeenCalledTimes(1);
  });

  it("disables every edit path in read-only mode", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(label()));
    const before = editor.getSnapshot().scene;
    const { rows } = mount(editor, true);

    expect(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.hide" })).toBeDisabled();
    expect(within(rows()[0]).getByRole("button", { name: "cover.svg.layers.lock" })).toBeDisabled();

    const { menu } = await openMenu(user, rows()[0]);
    for (const name of [
      "cover.svg.layers.rename",
      "cover.svg.layers.moveUp",
      "cover.svg.layers.moveDown",
      "cover.svg.layers.hideAction",
      "cover.svg.layers.lockAction",
      "cover.svg.layers.delete",
    ]) {
      const item = within(menu).getByRole("menuitem", { name: startsWith(name) });
      expect(item).toHaveAttribute("aria-disabled", "true");
    }
    await user.click(within(menu).getByRole("menuitem", { name: /^cover\.svg\.layers\.delete/ }));
    expect(editor.getSnapshot().scene).toBe(before);
  });
});
