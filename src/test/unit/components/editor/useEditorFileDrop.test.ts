// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { schema } from "@tiptap/pm/schema-basic";
import { EditorState } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import {
  createFileDropCaretPlugin,
  fileDropCaretKey,
  registerFileDropCaretPlugin,
} from "@/components/editor/useEditorFileDrop";

describe("registerFileDropCaretPlugin()", () => {
  it("replaces a caret plugin that is still registered instead of throwing", () => {
    const editor = new Editor({ extensions: [StarterKit] });
    registerFileDropCaretPlugin(editor);
    expect(() => registerFileDropCaretPlugin(editor)).not.toThrow();
    const carets = editor.state.plugins.filter((p) => p.spec.key === fileDropCaretKey);
    expect(carets).toHaveLength(1);
    editor.destroy();
  });
});

describe("file drop caret plugin", () => {
  it("stores the caret position from meta and clears it with null", () => {
    const plugin = createFileDropCaretPlugin();
    let state = EditorState.create({ schema, plugins: [plugin] });
    expect(fileDropCaretKey.getState(state)).toBeNull();

    state = state.apply(state.tr.setMeta(fileDropCaretKey, 1));
    expect(fileDropCaretKey.getState(state)).toBe(1);

    state = state.apply(state.tr.setMeta(fileDropCaretKey, null));
    expect(fileDropCaretKey.getState(state)).toBeNull();
  });
});
