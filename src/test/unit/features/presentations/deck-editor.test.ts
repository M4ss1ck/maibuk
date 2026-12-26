import { describe, expect, it } from "vitest";
import { createDeckEditor } from "@/features/presentations/deck-editor";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { slideNames } from "./support";

function deck(layouts: Array<"title" | "titleBody" | "blank"> = ["title", "titleBody"]) {
  return createDeckEditor(
    createPresentationDoc(
      "paper",
      "16:9",
      layouts.map((layout) => createSlide(layout, "paper", "16:9", slideNames))
    )
  );
}

const ids = (editor: ReturnType<typeof deck>) => editor.getSnapshot().doc.slides.map((s) => s.id);

describe("Deck editor", () => {
  it("adds a Slide after the current one and selects it", () => {
    const editor = deck();
    const added = createSlide("blank", "paper", "16:9", slideNames);
    editor.addSlide(added);
    expect(ids(editor)[1]).toBe(added.id);
    expect(editor.getSnapshot().slideId).toBe(added.id);
    expect(editor.design.scene).toBe(added.scene);
  });

  it("duplicates, moves and deletes Slides, keeping at least one", () => {
    const editor = deck();
    const [first, second] = ids(editor);
    editor.duplicateSlide(first);
    expect(ids(editor)).toHaveLength(3);
    editor.moveSlide(second, 0);
    expect(ids(editor)[0]).toBe(second);
    for (const id of ids(editor)) editor.removeSlide(id);
    expect(ids(editor)).toHaveLength(1);
    expect(editor.design.scene).toBe(editor.getSnapshot().doc.slides[0].scene);
  });

  it("undoes a layer edit made on another Slide and shows that Slide", () => {
    const editor = deck();
    const [first, second] = ids(editor);
    const layerId = editor.design.scene.layers[0].id;
    editor.design.dispatch({ type: "remove", id: layerId });
    editor.selectSlide(second);
    editor.undo();
    expect(editor.getSnapshot().slideId).toBe(first);
    expect(editor.design.scene.layers.some((layer) => layer.id === layerId)).toBe(true);
    editor.redo();
    expect(editor.design.scene.layers.some((layer) => layer.id === layerId)).toBe(false);
  });

  it("shares one history between layer edits and Slide operations", () => {
    const editor = deck(["title"]);
    editor.addSlide(createSlide("blank", "paper", "16:9", slideNames));
    editor.design.dispatch({ type: "undo" });
    expect(ids(editor)).toHaveLength(1);
    expect(editor.design.getSnapshot().canRedo).toBe(true);
  });

  it("undoes a run of speaker-note typing in one step", () => {
    const editor = deck();
    const [first] = ids(editor);
    editor.setNotes(first, "H");
    editor.setNotes(first, "He");
    editor.setNotes(first, "Hey");
    editor.undo();
    expect(editor.getSnapshot().doc.slides[0].notes).toBe("");
    expect(editor.getSnapshot().canUndo).toBe(false);
  });

  it("shows a picture that arrived from sync without an undo step", () => {
    const deck = createDeckEditor(
      createPresentationDoc("paper", "16:9", [createSlide("title", "paper", "16:9", slideNames)])
    );
    deck.design.dispatch({
      type: "addPicture",
      src: "data:image/png;base64,AA==",
      width: 1,
      height: 1,
    });
    const whole = deck.getSnapshot().doc;
    const waiting = structuredClone(whole);
    waiting.slides[0].scene.images = {};
    const other = createDeckEditor(waiting);

    other.adopt(whole);

    expect(other.getSnapshot()).toMatchObject({ doc: whole, canUndo: false });
  });
});
