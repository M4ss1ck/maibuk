// @vitest-environment jsdom
import { Editor, Extension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { DomSelectionSync } from "@/components/editor/extensions/DomSelectionSync";

const seen: number[] = [];
const KeymapProbe = Extension.create({
  name: "keymapProbe",
  addKeyboardShortcuts() {
    const record = () => {
      seen.push(this.editor.state.selection.from);
      return false;
    };
    return { Backspace: record, Enter: record, "Mod-b": record };
  },
});

const editors: Editor[] = [];
afterEach(() => {
  seen.length = 0;
  for (const editor of editors.splice(0)) {
    editor.view.dom.parentElement?.remove();
    editor.destroy();
  }
});

const leaveOnEscape = {
  handleKeyDown(
    view: { state: { selection: { from: number; to: number } }; dom: HTMLElement },
    event: KeyboardEvent
  ) {
    if (event.key !== "Escape") return false;
    seen.push(view.state.selection.to);
    view.dom.blur();
    return true;
  },
};

function mount(withSync: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  const editor = new Editor({
    element: host,
    extensions: withSync ? [StarterKit, KeymapProbe, DomSelectionSync] : [StarterKit, KeymapProbe],
    content: "<p>The storm came without warning.</p>",
    editorProps: leaveOnEscape,
  });
  editors.push(editor);
  editor.view.focus();
  editor.commands.setTextSelection(1);
  return editor;
}

function extendDomSelection(editor: Editor, chars: number) {
  const text = editor.view.dom.querySelector("p")!.firstChild!;
  const selection = document.getSelection()!;
  selection.setBaseAndExtent(text, 0, text, chars);
}

function moveDomCaretToEnd(editor: Editor) {
  const text = editor.view.dom.querySelector("p")!.firstChild!;
  const range = document.createRange();
  range.setStart(text, text.textContent!.length);
  range.collapse(true);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function press(editor: Editor, key: string, init: KeyboardEventInit = {}) {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })
  );
}

const END = "The storm came without warning.".length + 1;

describe("DomSelectionSync", () => {
  it("hands Backspace, Enter, and shortcuts the caret the DOM already shows, so End then Backspace does not act on the stale caret and delete nothing (Chromium, 8 of 12 runs)", () => {
    const editor = mount(true);

    moveDomCaretToEnd(editor);
    press(editor, "Backspace");
    expect(seen).toEqual([END]);
    expect(editor.state.selection.from).toBe(END);

    editor.commands.setTextSelection(1);
    moveDomCaretToEnd(editor);
    press(editor, "Enter");
    editor.commands.setTextSelection(1);
    moveDomCaretToEnd(editor);
    press(editor, "b", { ctrlKey: true });
    expect(seen).toEqual([END, END, END]);
  });

  it("syncs before the editor's own key props, so Escape keeps the whole selection (editor-text-case, 3 of 20 Chromium runs)", () => {
    const editor = mount(true);

    extendDomSelection(editor, 3);
    press(editor, "Escape");

    expect(seen).toEqual([4]);
    expect(editor.state.selection.to).toBe(4);
  });

  it("is what makes the difference: without it the keymap sees the stale caret, and jsdom has no native editing so the probe records the caret a keymap sees", () => {
    const editor = mount(false);
    moveDomCaretToEnd(editor);

    press(editor, "Backspace");

    expect(seen).toEqual([1]);
  });

  it("leaves navigation keys to the browser", () => {
    const editor = mount(true);
    moveDomCaretToEnd(editor);
    const before = editor.state;

    for (const key of ["ArrowLeft", "End", "Home", "Shift", "PageDown"]) press(editor, key);

    expect(editor.state).toBe(before);
  });
});
