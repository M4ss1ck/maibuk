import { describe, expect, it, beforeEach } from "vitest";
import { useCoverStore } from "@/features/covers/store";
import { createDefaultScene, createTextLayer } from "@/features/covers/scene/defaults";
import { COVER_SCHEMA_VERSION } from "@/features/covers/scene/schema";

const freshTitle = () =>
  createTextLayer({ role: "title", text: "T", docWidth: 1800, docHeight: 2700 });

describe("useCoverStore", () => {
  beforeEach(() => useCoverStore.getState().setScene(createDefaultScene("6x9")));

  it("previews a color without dirtying or adding undo history", () => {
    const state = useCoverStore.getState();
    const original = state.scene;
    state.previewColorScene({ ...original, background: { type: "solid", color: "#FF5500" } });
    expect(useCoverStore.getState().previewScene?.background).toEqual({
      type: "solid",
      color: "#FF5500",
    });
    expect(useCoverStore.getState().scene).toBe(original);
    expect(useCoverStore.getState().past).toHaveLength(0);
    expect(useCoverStore.getState().dirty).toBe(false);
    state.setBackground({ type: "solid", color: "#FF5500" });
    expect(useCoverStore.getState().previewScene).toBeNull();
    expect(useCoverStore.getState().past).toHaveLength(1);
  });

  it("adds a layer and selects it", () => {
    const layer = freshTitle();
    useCoverStore.getState().addLayer(layer);
    const s = useCoverStore.getState();
    expect(s.scene.layers).toHaveLength(1);
    expect(s.selectedId).toBe(layer.id);
    expect(s.dirty).toBe(true);
  });

  it("setScene resets dirty and history", () => {
    useCoverStore.getState().addLayer(freshTitle());
    useCoverStore.getState().setScene(createDefaultScene("6x9"));
    const s = useCoverStore.getState();
    expect(s.dirty).toBe(false);
    expect(s.scene.layers).toHaveLength(0);
    s.undo();
    expect(useCoverStore.getState().scene.layers).toHaveLength(0);
  });

  it("undo/redo restores layer list", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.undo();
    expect(useCoverStore.getState().scene.layers).toHaveLength(0);
    st.redo();
    expect(useCoverStore.getState().scene.layers).toHaveLength(1);
  });

  it("nudges selected layer", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    const x0 = useCoverStore.getState().scene.layers[0].x;
    st.nudgeSelected(10, 0);
    expect(useCoverStore.getState().scene.layers[0].x).toBe(x0 + 10);
  });

  it("does not nudge a locked layer", () => {
    const layer = { ...freshTitle(), locked: true };
    const st = useCoverStore.getState();
    st.addLayer(layer);
    const x0 = useCoverStore.getState().scene.layers[0].x;
    st.nudgeSelected(10, 0);
    expect(useCoverStore.getState().scene.layers[0].x).toBe(x0);
  });

  it("duplicates the selected layer with a new id and offset", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.duplicateSelected();
    const s = useCoverStore.getState();
    expect(s.scene.layers).toHaveLength(2);
    expect(s.scene.layers[1].id).not.toBe(layer.id);
    expect(s.scene.layers[1].x).toBe(layer.x + 20);
    expect(s.selectedId).toBe(s.scene.layers[1].id);
  });

  it("removes the selected layer and clears selection", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.removeLayer(layer.id);
    const s = useCoverStore.getState();
    expect(s.scene.layers).toHaveLength(0);
    expect(s.selectedId).toBeNull();
  });

  it("updates a layer via patch", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.updateLayer(layer.id, { opacity: 0.5 });
    expect(useCoverStore.getState().scene.layers[0].opacity).toBe(0.5);
  });

  it("reorders layers", () => {
    const a = freshTitle();
    const b = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(a);
    st.addLayer(b);
    st.reorder(b.id, 0);
    expect(useCoverStore.getState().scene.layers[0].id).toBe(b.id);
  });

  it("bringForward / sendBackward move a layer one step", () => {
    const a = freshTitle();
    const b = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(a);
    st.addLayer(b);
    st.sendBackward(b.id);
    expect(useCoverStore.getState().scene.layers[0].id).toBe(b.id);
    st.bringForward(b.id);
    expect(useCoverStore.getState().scene.layers[1].id).toBe(b.id);
  });

  it("sets background and toggles flags", () => {
    const layer = freshTitle();
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.setBackground({ type: "solid", color: "#000000" });
    expect(useCoverStore.getState().scene.background).toEqual({ type: "solid", color: "#000000" });
    st.toggleHidden(layer.id);
    expect(useCoverStore.getState().scene.layers[0].hidden).toBe(true);
    st.toggleLocked(layer.id);
    expect(useCoverStore.getState().scene.layers[0].locked).toBe(true);
  });

  it("setDoc changes document size, marks dirty and is undoable", () => {
    const st = useCoverStore.getState();
    st.setDoc({
      width: 1600,
      height: 2560,
      dpi: 300,
      bleed: 0,
      safeMargin: 80,
      presetId: "kindle",
    });
    expect(useCoverStore.getState().scene.doc.width).toBe(1600);
    expect(useCoverStore.getState().dirty).toBe(true);
    st.undo();
    expect(useCoverStore.getState().scene.doc.width).toBe(1800);
  });

  it("alignSelected snaps a layer to canvas edges and center", () => {
    const layer = { ...freshTitle(), x: 5, y: 5, width: 600, height: 100 };
    const st = useCoverStore.getState();
    st.addLayer(layer);
    st.alignSelected("left");
    expect(useCoverStore.getState().scene.layers[0].x).toBe(0);
    st.alignSelected("hcenter");
    expect(useCoverStore.getState().scene.layers[0].x).toBe(Math.round((1800 - 600) / 2));
    st.alignSelected("bottom");
    expect(useCoverStore.getState().scene.layers[0].y).toBe(2700 - 100);
  });

  it("toggles overlays and snapping without dirtying the scene", () => {
    const st = useCoverStore.getState();
    st.addLayer(freshTitle());
    st.markSaved();
    st.setOverlays(false);
    st.setSnapping(false);
    expect(useCoverStore.getState().overlays).toBe(false);
    expect(useCoverStore.getState().snapping).toBe(false);
    expect(useCoverStore.getState().dirty).toBe(false);
  });

  it("replaceScene applies a new scene that is dirty and undoable", () => {
    const st = useCoverStore.getState();
    st.addLayer(freshTitle());
    st.markSaved();
    const next = createDefaultScene("kindle");
    next.layers.push(freshTitle(), freshTitle());
    st.replaceScene(next);
    expect(useCoverStore.getState().scene.doc.presetId).toBe("kindle");
    expect(useCoverStore.getState().scene.layers).toHaveLength(2);
    expect(useCoverStore.getState().dirty).toBe(true);
    st.undo();
    expect(useCoverStore.getState().scene.layers).toHaveLength(1);
  });

  it("markSaved clears dirty without changing the scene", () => {
    const st = useCoverStore.getState();
    st.addLayer(freshTitle());
    st.markSaved();
    expect(useCoverStore.getState().dirty).toBe(false);
    expect(useCoverStore.getState().scene.layers).toHaveLength(1);
  });

  it("opens a newer-version scene read-only and ignores all scene mutations", () => {
    const layer = freshTitle();
    const newer = {
      ...createDefaultScene("6x9"),
      schemaVersion: COVER_SCHEMA_VERSION + 1,
      layers: [layer],
    };
    const st = useCoverStore.getState();
    st.setScene(newer);
    const before = useCoverStore.getState().scene;
    expect(useCoverStore.getState().readOnly).toBe(true);

    st.addLayer(freshTitle());
    st.updateLayer(layer.id, { opacity: 0.25 });
    st.setBackground({ type: "solid", color: "#123456" });
    st.undo();
    st.redo();

    const after = useCoverStore.getState();
    expect(after.scene).toBe(before);
    expect(after.scene).toEqual(newer);
    expect(after.dirty).toBe(false);
  });

  it("edits work normally after loading a current-version scene", () => {
    const st = useCoverStore.getState();
    st.setScene(createDefaultScene("6x9"));
    expect(useCoverStore.getState().readOnly).toBe(false);
    st.addLayer(freshTitle());
    expect(useCoverStore.getState().scene.layers).toHaveLength(1);
    expect(useCoverStore.getState().dirty).toBe(true);
  });
});
