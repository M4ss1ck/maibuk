import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act, useSyncExternalStore } from "react";
import { describe, expect, it, vi } from "vitest";
import { PropertiesCard, type CoverToolDefaults } from "@/components/cover-designer/PropertiesCard";
import {
  createCoverEditor,
  type CoverEditor,
  type CoverTool,
} from "@/features/covers/editor/cover-editor";
import type { CoverDoc } from "@/features/covers/scene/schema";
import type {
  CoverFill,
  CoverLabel,
  CoverLayer,
  CoverLine,
  CoverLineShape,
  CoverPicture,
  CoverSceneV2,
  CoverShape,
} from "@/features/covers/scene/v2";

const { mockIngestCoverImage } = vi.hoisted(() => ({ mockIngestCoverImage: vi.fn() }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

vi.mock("@/features/covers/image-ingest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/covers/image-ingest")>()),
  ingestCoverImage: mockIngestCoverImage,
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

function label(over: Partial<CoverLabel> = {}): CoverLabel {
  return {
    id: "txt",
    name: "Title",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "label",
    x: 40,
    y: 40,
    width: 320,
    height: 50,
    rotation: 0,
    text: "A Title",
    font: "Georgia",
    size: 40,
    weight: "normal",
    italic: false,
    align: "center",
    letterSpacing: 0,
    lineHeight: 1.2,
    sizing: "fixed",
    bend: 0,
    fill: { type: "solid", color: "#ffffff" },
    ...over,
  };
}

function picture(over: Partial<CoverPicture> = {}): CoverPicture {
  return {
    id: "pic",
    name: "Picture",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "picture",
    x: 40,
    y: 40,
    width: 200,
    height: 200,
    rotation: 0,
    image: "first",
    ...over,
  };
}

function fill(over: Partial<CoverFill> = {}): CoverFill {
  return {
    id: "pour",
    name: "Fill",
    opacity: 1,
    locked: false,
    hidden: false,
    kind: "fill",
    anchor: [150, 120],
    color: "#ffffff",
    ...over,
  };
}

function rectangle(): CoverLine {
  const shape: CoverLineShape = {
    kind: "rectangle",
    cx: 150,
    cy: 120,
    width: 100,
    height: 80,
    rotation: 0,
    sides: 4,
    cornerRadius: 0,
  };
  return line({
    shape,
    closed: true,
    points: [
      [100, 80],
      [200, 80],
      [200, 160],
      [100, 160],
    ],
    curves: [false, false, false, false],
  });
}

function polygon(): CoverLine {
  const shape: CoverLineShape = {
    kind: "polygon",
    cx: 150,
    cy: 120,
    width: 100,
    height: 100,
    rotation: 0,
    sides: 4,
    cornerRadius: 0,
  };
  return line({
    shape,
    closed: true,
    points: [
      [150, 70],
      [200, 120],
      [150, 170],
      [100, 120],
    ],
    curves: [false, false, false, false],
  });
}

function sceneOf(...layers: CoverLayer[]): CoverSceneV2 {
  return {
    schemaVersion: 2,
    doc: DOC,
    background: { type: "solid", color: "#ffffff" },
    images: { first: "data:image/png;base64,AA" },
    layers,
  };
}

function Harness({
  editor,
  readOnly = false,
  tool = "select",
  onDefaultsChange = vi.fn(),
}: {
  editor: CoverEditor;
  readOnly?: boolean;
  tool?: CoverTool;
  onDefaultsChange?: (patch: Partial<CoverToolDefaults>) => void;
}) {
  const snapshot = useSyncExternalStore(editor.subscribe, () => editor.getSnapshot());
  return (
    <PropertiesCard
      editor={editor}
      snapshot={snapshot}
      readOnly={readOnly}
      tool={tool}
      defaults={{ strokeColor: "#000000", strokeWidth: 4, fillColor: "#4a6fa5" }}
      onDefaultsChange={onDefaultsChange}
      fullHeight={false}
      onToggleFullHeight={vi.fn()}
      onMinimise={vi.fn()}
    />
  );
}

function mount(editor: CoverEditor, readOnly = false) {
  render(<Harness editor={editor} readOnly={readOnly} />);
}

function selected(editor: CoverEditor, id: string) {
  act(() => editor.dispatch({ type: "select", id }));
}

function layerOf(editor: CoverEditor, id: string) {
  return editor.getSnapshot().scene.layers.find((layer) => layer.id === id)!;
}

function updateCount(dispatch: { mock: { calls: readonly unknown[][] } }): number {
  return dispatch.mock.calls.filter(([action]) => (action as { type: string }).type === "update")
    .length;
}

async function commitField(user: ReturnType<typeof userEvent.setup>, label: string, value: string) {
  const field = screen.getByRole("spinbutton", { name: label });
  await user.clear(field);
  await user.type(field, value);
  await user.tab();
}

async function commitHex(user: ReturnType<typeof userEvent.setup>, label: string, hex: string) {
  screen.getByRole("button", { name: label }).focus();
  await user.keyboard("{Enter}");
  const field = await screen.findByRole("textbox", { name: "colorPicker.hexValue" });
  await user.clear(field);
  await user.type(field, hex);
  await user.keyboard("{Enter}");
}

function pngFile(): File {
  return new File([Uint8Array.from([137, 80, 78, 71])], "tiny.png", { type: "image/png" });
}

describe("PropertiesCard", () => {
  it("shows the Page with no selection under Select", () => {
    mount(createCoverEditor(sceneOf(shape())));
    expect(screen.getByText("cover.svg.properties.page")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "cover.svg.props.backgroundColor" })
    ).toBeInTheDocument();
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

    expect(layerOf(editor, "a")).toMatchObject(patch);
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBox")).toHaveLength(1);
    expect(editor.getSnapshot().canUndo).toBe(true);
    act(() => editor.dispatch({ type: "undo" }));
    expect(layerOf(editor, "a")).toMatchObject({ x: 100, width: 120, rotation: 0 });
  });

  it("shows label values rounded to one decimal", () => {
    const editor = createCoverEditor(
      sceneOf(label({ x: 12.3456, rotation: 7.891, size: 14.3999, letterSpacing: 0.333 }))
    );
    mount(editor);
    selected(editor, "txt");

    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.x" })).toHaveValue(12.3);
    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.rotation" })).toHaveValue(
      7.9
    );
    expect(screen.getByRole("spinbutton", { name: "cover.props.size" })).toHaveValue(14.4);
    expect(screen.getByRole("spinbutton", { name: "cover.props.letterSpacing" })).toHaveValue(0.3);
  });

  it("commits opacity as a fraction through setOpacity", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, "cover.svg.properties.opacity", "50");

    expect(layerOf(editor, "a").opacity).toBe(0.5);
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setOpacity")).toHaveLength(1);
  });

  it("aligns the selected layer to the page", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    mount(editor);

    await user.click(screen.getByRole("button", { name: "cover.align.hcenter" }));
    expect((layerOf(editor, "a") as CoverShape).x).toBe(140);
    await user.click(screen.getByRole("button", { name: "cover.align.right" }));
    expect((layerOf(editor, "a") as CoverShape).x).toBe(280);
    await user.click(screen.getByRole("button", { name: "cover.align.top" }));
    expect((layerOf(editor, "a") as CoverShape).y).toBe(0);
  });

  it("exposes X and Y for a line and moves its points with moveBy", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(line()));
    selected(editor, "rule");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.x" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.y" })).toBeInTheDocument();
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
    const before = layerOf(editor, "a");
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
    expect(layerOf(editor, "a")).toBe(before);
  });

  it("disables fields and align buttons in read-only mode", () => {
    const editor = createCoverEditor(sceneOf(shape()));
    selected(editor, "a");
    mount(editor, true);

    expect(screen.getByRole("spinbutton", { name: "cover.svg.properties.x" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "cover.align.left" })).toBeDisabled();
  });

  it("edits the tool defaults' stroke width", async () => {
    const user = userEvent.setup();
    const onDefaultsChange = vi.fn();
    render(
      <Harness
        editor={createCoverEditor(sceneOf(shape()))}
        tool="pencil"
        onDefaultsChange={onDefaultsChange}
      />
    );

    await commitField(user, "cover.svg.props.strokeWidth", "7.5");

    expect(onDefaultsChange).toHaveBeenCalledWith({ strokeWidth: 7.5 });
  });

  it("disables the tool defaults in read-only mode", () => {
    render(<Harness editor={createCoverEditor(sceneOf(shape()))} tool="pencil" readOnly />);

    expect(screen.getByRole("spinbutton", { name: "cover.svg.props.strokeWidth" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "cover.props.strokeColor" })).toBeDisabled();
  });

  function mountLabel() {
    const editor = createCoverEditor(sceneOf(label()));
    selected(editor, "txt");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);
    return { editor, dispatch };
  }

  it("edits a label's size with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await commitField(user, "cover.props.size", "28");

    expect((layerOf(editor, "txt") as CoverLabel).size).toBe(28);
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a label's font family with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await user.click(screen.getByRole("button", { name: /cover.props.fontFamily/ }));
    await user.click(await screen.findByRole("option", { name: "Verdana" }));

    expect((layerOf(editor, "txt") as CoverLabel).font).toBe("Verdana");
    expect(updateCount(dispatch)).toBe(1);
  });

  it("toggles a label's bold weight with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await user.click(screen.getByRole("button", { name: "cover.svg.props.bold" }));

    expect((layerOf(editor, "txt") as CoverLabel).weight).toBe("bold");
    expect(updateCount(dispatch)).toBe(1);
  });

  it("changes a label's alignment with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await user.click(screen.getByRole("button", { name: "cover.svg.props.alignRight" }));

    expect((layerOf(editor, "txt") as CoverLabel).align).toBe("right");
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a label's letter spacing with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await commitField(user, "cover.props.letterSpacing", "3");

    expect((layerOf(editor, "txt") as CoverLabel).letterSpacing).toBe(3);
    expect(updateCount(dispatch)).toBe(1);
  });

  it("adds and removes a label shadow with one update each", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();
    const toggle = screen.getByRole("switch", { name: "cover.props.shadow" });

    // The colour appears beside the toggle, with no visible label of its own.
    expect(screen.queryByRole("button", { name: "cover.svg.props.shadowColor" })).toBeNull();
    await user.click(toggle);
    expect((layerOf(editor, "txt") as CoverLabel).shadow).toEqual({
      color: "#000000",
      blur: 8,
      offsetX: 2,
      offsetY: 2,
    });
    expect(screen.getByRole("button", { name: "cover.svg.props.shadowColor" })).toBeInTheDocument();
    expect(screen.queryByText("cover.svg.props.shadowColor")).toBeNull();
    await commitField(user, "cover.svg.props.shadowBlur", "12");
    expect((layerOf(editor, "txt") as CoverLabel).shadow?.blur).toBe(12);
    await user.click(toggle);
    expect((layerOf(editor, "txt") as CoverLabel).shadow).toBeUndefined();
    expect(updateCount(dispatch)).toBe(3);
  });

  it("labels the dropdowns and colour swatches like the number fields", () => {
    mountLabel();
    // Every control in the grid starts with the same visible label row.
    expect(screen.getByText("cover.props.fontFamily")).toBeInTheDocument();
    expect(screen.getByText("cover.props.fill")).toBeInTheDocument();
  });

  it("edits a label's solid fill color with one update", async () => {
    const user = userEvent.setup();
    const { editor, dispatch } = mountLabel();

    await commitHex(user, "cover.props.fill", "#f50");

    await waitFor(() =>
      expect((layerOf(editor, "txt") as CoverLabel).fill).toEqual({
        type: "solid",
        color: "#FF5500",
      })
    );
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a picture's brightness through filters with one update", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(picture()));
    selected(editor, "pic");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, "cover.filters.brightness", "-0.5");

    expect((layerOf(editor, "pic") as CoverPicture).filters).toEqual({
      brightness: -0.5,
      contrast: 0,
      saturation: 0,
      blur: 0,
    });
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a line's stroke thickness with one update", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(line()));
    selected(editor, "rule");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, "cover.svg.props.strokeWidth", "3.5");

    expect((layerOf(editor, "rule") as CoverLine).stroke.width).toBe(3.5);
    expect(updateCount(dispatch)).toBe(1);
  });

  it("recomputes a polygon line's points when its sides change", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(polygon()));
    selected(editor, "rule");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    expect((layerOf(editor, "rule") as CoverLine).points).toHaveLength(4);
    await commitField(user, "cover.svg.props.sides", "6");

    const edited = layerOf(editor, "rule") as CoverLine;
    expect(edited.shape?.sides).toBe(6);
    expect(edited.points).toHaveLength(6);
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a picture's contrast, saturation and blur through filters", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(picture()));
    selected(editor, "pic");
    mount(editor);

    await commitField(user, "cover.filters.contrast", "0.25");
    await commitField(user, "cover.filters.saturation", "-0.5");
    await commitField(user, "cover.filters.blur", "0.75");

    expect((layerOf(editor, "pic") as CoverPicture).filters).toEqual({
      brightness: 0,
      contrast: 0.25,
      saturation: -0.5,
      blur: 0.75,
    });
  });

  it("edits a rectangle line's shape width and corner radius", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(rectangle()));
    selected(editor, "rule");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitField(user, "cover.svg.properties.width", "160");
    expect((layerOf(editor, "rule") as CoverLine).points).toHaveLength(4);
    await commitField(user, "cover.props.radius", "10");

    const edited = layerOf(editor, "rule") as CoverLine;
    expect(edited.shape).toMatchObject({ width: 160, cornerRadius: 10 });
    expect(edited.points.length).toBeGreaterThan(4);
    expect(updateCount(dispatch)).toBe(2);
  });

  it("edits a fill's color with one update", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf(polygon(), fill()));
    selected(editor, "pour");
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitHex(user, "cover.props.fill", "#f50");

    await waitFor(() => expect((layerOf(editor, "pour") as CoverFill).color).toBe("#FF5500"));
    expect(updateCount(dispatch)).toBe(1);
  });

  it("edits a solid background color with one setBackground", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await commitHex(user, "cover.svg.props.backgroundColor", "#f50");

    await waitFor(() =>
      expect(editor.getSnapshot().scene.background).toEqual({ type: "solid", color: "#FF5500" })
    );
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBackground")).toHaveLength(
      1
    );
  });

  it("sets an image background from an uploaded file and edits its filters", async () => {
    mockIngestCoverImage.mockResolvedValue({
      src: "data:image/png;base64,AAAA",
      width: 2,
      height: 2,
    });
    const user = userEvent.setup();
    const editor = createCoverEditor(sceneOf());
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);
    const file = pngFile();

    await user.upload(screen.getByLabelText("cover.svg.props.choosePicture"), file);

    await waitFor(() => expect(mockIngestCoverImage).toHaveBeenCalledWith(file, DOC));
    const background = () => editor.getSnapshot().scene.background;
    await waitFor(() => expect(background().type).toBe("image"));
    expect(
      dispatch.mock.calls.filter(([action]) => action.type === "setBackgroundImage")
    ).toHaveLength(1);

    await commitField(user, "cover.filters.brightness", "0.5");

    expect(background()).toMatchObject({ filters: { brightness: 0.5 } });
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBackground")).toHaveLength(
      1
    );
  });

  it("edits an image background's fit and opacity through setBackground", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor({
      ...sceneOf(),
      background: { type: "image", image: "first", fit: "cover", opacity: 1 },
    });
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await user.click(screen.getByRole("button", { name: /cover.svg.props.backgroundFit/ }));
    await user.click(await screen.findByRole("option", { name: "cover.fit.contain" }));
    await commitField(user, "cover.props.opacity", "0.5");

    expect(editor.getSnapshot().scene.background).toMatchObject({ fit: "contain", opacity: 0.5 });
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBackground")).toHaveLength(
      2
    );
  });

  it("removes an image background with a solid color", async () => {
    const user = userEvent.setup();
    const editor = createCoverEditor({
      ...sceneOf(),
      background: {
        type: "image",
        image: "first",
        fit: "cover",
        opacity: 1,
      },
    });
    const dispatch = vi.spyOn(editor, "dispatch");
    mount(editor);

    await user.click(screen.getByRole("button", { name: "cover.svg.props.removePicture" }));

    expect(editor.getSnapshot().scene.background).toEqual({ type: "solid", color: "#1a1a2e" });
    expect(dispatch.mock.calls.filter(([action]) => action.type === "setBackground")).toHaveLength(
      1
    );
  });
});
