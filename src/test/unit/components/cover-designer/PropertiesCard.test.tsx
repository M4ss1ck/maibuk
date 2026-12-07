import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act, useSyncExternalStore } from "react";
import { describe, expect, it, vi } from "vitest";
import { PropertiesCard } from "@/components/cover-designer/PropertiesCard";
import { createCoverEditor, type CoverEditor } from "@/features/covers/editor/cover-editor";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type { CoverLine, CoverSceneV2, CoverShape } from "@/features/covers/scene/v2";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DOC: CoverDoc = { width: 400, height: 600, dpi: 300, bleed: 0, safeMargin: 40 };

function shape(over: Partial<CoverShape> = {}): CoverShape {
  return {
    id: "a",
    name: "A",
    opacity: 0.8,
    locked: false,
    hidden: false,
    kind: "shape",
    x: 100,
    y: 100,
    width: 120,
    height: 60,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 0,
    fill: { type: "solid", color: "#000000" },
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

function sceneOf(...layers: (CoverShape | CoverLine)[]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: {},
    layers,
  };
}

function Harness({ editor, readOnly = false }: { editor: CoverEditor; readOnly?: boolean }) {
  const snapshot = useSyncExternalStore(editor.subscribe, () => editor.getSnapshot());
  return <PropertiesCard editor={editor} snapshot={snapshot} readOnly={readOnly} />;
}

function mount(editor: CoverEditor, readOnly = false) {
  render(<Harness editor={editor} readOnly={readOnly} />);
}

function selected(editor: CoverEditor, id: string) {
  act(() => editor.dispatch({ type: "select", id }));
}

function layerOf(editor: CoverEditor, id = "a") {
  return editor.getSnapshot().scene.layers.find((layer) => layer.id === id)!;
}

async function commitField(user: ReturnType<typeof userEvent.setup>, label: string, value: string) {
  const field = screen.getByRole("spinbutton", { name: label });
  await user.clear(field);
  await user.type(field, value);
  await user.tab();
}

describe("PropertiesCard", () => {
  it("shows a hint with no selection", () => {
    mount(createCoverEditor(sceneOf(shape())));
    expect(screen.getByText("cover.svg.properties.noSelection")).toBeInTheDocument();
  });

  it.each([
    ["cover.svg.properties.x", "150", { x: 150 }],
    ["cover.svg.properties.width", "180", { width: 180 }],
    ["cover.svg.properties.rotation", "45", { rotation: 45 }],
  ] as const)("typing %s commits one history step", async (label, value, patch) => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, label, value);

    expect(layerOf(editor)).toMatchObject(patch);
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBox")).toHaveLength(1);
    expect(editor.getSnapshot().canUndo).toBe(true);
    act(() => editor.dispatch({ type: "undo" }));
    expect(layerOf(editor)).toMatchObject({ x: 100, width: 120, rotation: 0 });
  });

  it("commits opacity as a fraction through setOpacity", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, "cover.svg.properties.opacity", "50");

    expect(layerOf(editor).opacity).toBe(0.5);
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setOpacity")).toHaveLength(1);
  });

  it("aligns the selected layer to the page", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    mount(editor);

    await user.click(screen.getByRole("button", { name: "cover.align.hcenter" }));
    expect((layerOf(editor) as CoverShape).x).toBe(140);
    await user.click(screen.getByRole("button", { name: "cover.align.right" }));
    expect((layerOf(editor) as CoverShape).x).toBe(280);
    await user.click(screen.getByRole("button", { name: "cover.align.top" }));
    expect((layerOf(editor) as CoverShape).y).toBe(0);
  });

  it("exposes only X and Y for a line and moves its points with moveBy", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(line()));
    selected(editor, "rule");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    expect(screen.getAllByRole("spinbutton")).toHaveLength(2);
    await commitField(user, "cover.svg.properties.x", "140");

    const moved = layerOf(editor, "rule") as CoverLine;
    expect(moved.points).toEqual([
      [140, 300],
      [240, 300],
    ]);
    expect(dispatch.mock.calls.filter(([action]) => action.type === "moveBy")).toHaveLength(1);
  });

  it("disables fields and align buttons for a locked layer", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape({ locked: true })));
    selected(editor, "a");
    const before = layerOf(editor);
    mount(editor);

    for (const name of [
      "cover.svg.properties.x",
      "cover.svg.properties.y",
      "cover.svg.properties.width",
      "cover.svg.properties.height",
      "cover.svg.properties.rotation",
      "cover.svg.properties.opacity",
    ]) {
      expect(screen.getByRole("spinbutton", { name })).toBeDisabled();
    }
    await user.click(screen.getByRole("button", { name: "cover.align.left" }));
    expect(layerOf(editor)).toBe(before);
  });

  it("disables fields and align buttons in read-only mode", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    mount(editor, true);

    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.x" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "cover.align.left" })).toBeDisabled();
  });
});
