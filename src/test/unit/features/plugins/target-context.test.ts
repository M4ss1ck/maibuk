import { describe, expect, it } from "vitest";
import type { PluginSelectionTarget } from "@/features/plugins/commands";
import {
  EMPTY_PLUGIN_ITEM_CONTEXT,
  pluginItemContextForPath,
  resolvePluginTarget,
  type PluginItemContext,
} from "@/features/plugins/target-context";

const selection: PluginSelectionTarget = {
  kind: "selection",
  entity: { kind: "chapter", id: "c1" },
  range: { from: 2, to: 5 },
  text: "abc",
};

const noteSelection: PluginSelectionTarget = {
  kind: "selection",
  entity: { kind: "note", id: "n1" },
  range: { from: 0, to: 3 },
  text: "def",
};

const full: PluginItemContext = {
  book: "b1",
  chapter: "c1",
  note: "n1",
  canvas: "v1",
  canvasNode: "node1",
  selection,
};

describe("resolvePluginTarget", () => {
  it("returns the item for each declared kind", () => {
    expect(resolvePluginTarget(["book"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, book: "b1" })).toEqual({
      kind: "book",
      id: "b1",
    });
    expect(
      resolvePluginTarget(["chapter"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "c1" })
    ).toEqual({ kind: "chapter", id: "c1" });
    expect(resolvePluginTarget(["note"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, note: "n1" })).toEqual({
      kind: "note",
      id: "n1",
    });
    expect(resolvePluginTarget(["canvas"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, canvas: "v1" })).toEqual(
      { kind: "canvas", id: "v1" }
    );
    expect(
      resolvePluginTarget(["canvasNode"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, canvasNode: "node1" })
    ).toEqual({ kind: "canvasNode", id: "node1" });
    expect(resolvePluginTarget(["selection"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection })).toEqual(
      selection
    );
  });

  it("prefers a selection over every other kind", () => {
    expect(resolvePluginTarget(["selection", "chapter"], full)).toEqual(selection);
    expect(resolvePluginTarget(["book", "chapter", "selection"], full)).toEqual(selection);
    expect(resolvePluginTarget(["selection", "canvasNode"], full)).toEqual(selection);
  });

  it("prefers the most specific declared kind", () => {
    expect(resolvePluginTarget(["book", "chapter"], full)).toEqual({
      kind: "chapter",
      id: "c1",
    });
    expect(resolvePluginTarget(["book", "note"], full)).toEqual({ kind: "note", id: "n1" });
    expect(resolvePluginTarget(["canvas", "canvasNode"], full)).toEqual({
      kind: "canvasNode",
      id: "node1",
    });
    expect(resolvePluginTarget(["book", "chapter", "canvas"], full)).toEqual({
      kind: "chapter",
      id: "c1",
    });
  });

  it("returns null when there is no item in context", () => {
    expect(resolvePluginTarget(["chapter"], EMPTY_PLUGIN_ITEM_CONTEXT)).toBeNull();
    expect(resolvePluginTarget(["book", "chapter"], { ...EMPTY_PLUGIN_ITEM_CONTEXT })).toBeNull();
    expect(resolvePluginTarget(["selection"], EMPTY_PLUGIN_ITEM_CONTEXT)).toBeNull();
    expect(
      resolvePluginTarget(["selection", "chapter"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "c1" })
    ).toEqual({ kind: "chapter", id: "c1" });
  });

  it("returns null for a kind the Command does not declare", () => {
    expect(
      resolvePluginTarget(["note"], { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "c1" })
    ).toBeNull();
    expect(resolvePluginTarget([], full)).toBeNull();
    expect(resolvePluginTarget(undefined, full)).toBeNull();
  });
});

describe("pluginItemContextForPath", () => {
  it("maps the active route to the item the author is in", () => {
    expect(
      pluginItemContextForPath("/book/b1", { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "c1" })
    ).toEqual({
      book: "b1",
      chapter: "c1",
      note: null,
      canvas: null,
      canvasNode: null,
      selection: null,
    });
    expect(pluginItemContextForPath("/book/b1/cover", EMPTY_PLUGIN_ITEM_CONTEXT)).toEqual({
      book: "b1",
      chapter: null,
      note: null,
      canvas: null,
      canvasNode: null,
      selection: null,
    });
    expect(pluginItemContextForPath("/notes/n1", EMPTY_PLUGIN_ITEM_CONTEXT)).toEqual({
      book: null,
      chapter: null,
      note: "n1",
      canvas: null,
      canvasNode: null,
      selection: null,
    });
    expect(
      pluginItemContextForPath("/canvas/v1", {
        ...EMPTY_PLUGIN_ITEM_CONTEXT,
        canvasNode: "node1",
      })
    ).toEqual({
      book: null,
      chapter: null,
      note: null,
      canvas: "v1",
      canvasNode: "node1",
      selection: null,
    });
  });

  it("keeps a selection only on the editor route its entity belongs to", () => {
    expect(
      pluginItemContextForPath("/book/b1", { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection }).selection
    ).toEqual(selection);
    expect(
      pluginItemContextForPath("/book/b1/cover", { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection })
        .selection
    ).toBeNull();
    expect(
      pluginItemContextForPath("/notes/n1", { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection }).selection
    ).toBeNull();
    expect(
      pluginItemContextForPath("/canvas/v1", { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection }).selection
    ).toBeNull();
    expect(
      pluginItemContextForPath("/", { ...EMPTY_PLUGIN_ITEM_CONTEXT, selection }).selection
    ).toBeNull();

    expect(
      pluginItemContextForPath("/notes/n1", {
        ...EMPTY_PLUGIN_ITEM_CONTEXT,
        selection: noteSelection,
      }).selection
    ).toEqual(noteSelection);
    expect(
      pluginItemContextForPath("/notes/n2", {
        ...EMPTY_PLUGIN_ITEM_CONTEXT,
        selection: noteSelection,
      }).selection
    ).toBeNull();
    expect(
      pluginItemContextForPath("/book/b1", {
        ...EMPTY_PLUGIN_ITEM_CONTEXT,
        selection: noteSelection,
      }).selection
    ).toBeNull();
  });

  it("drops the kinds that do not belong to the active route", () => {
    expect(
      pluginItemContextForPath("/notes/n1", { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "c1" })
    ).toMatchObject({ chapter: null });
    expect(pluginItemContextForPath("/", full)).toMatchObject({ book: null, chapter: null });
    expect(pluginItemContextForPath("/notes", full)).toMatchObject({ note: null, chapter: null });
    expect(pluginItemContextForPath("/canvas", full)).toMatchObject({
      canvas: null,
      canvasNode: null,
    });
    expect(pluginItemContextForPath("/canvas/v1", EMPTY_PLUGIN_ITEM_CONTEXT)).toMatchObject({
      canvas: "v1",
      canvasNode: null,
    });
  });
});
