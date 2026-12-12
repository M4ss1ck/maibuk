// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";
import { SpellCheck } from "@/components/editor/extensions/SpellCheck";
import { withFakeSpellCheckWorker } from "@/test/support/fake-spellcheck-worker";

const fakeWorker = withFakeSpellCheckWorker({ misspelled: ["ola"] });

function errors(editor: Editor): number {
  return editor.view.dom.querySelectorAll(".spellcheck-error").length;
}

describe("SpellCheck with the fake worker", () => {
  it("decorates the word the fake worker reports as misspelled", async () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
        SpellCheck.configure({ language: "en", enabled: true, debounceMs: 0 }),
      ],
      content: "<p>ola hola</p>",
    });

    await vi.waitFor(() => expect(errors(editor)).toBe(1));
    expect(editor.view.dom.querySelector(".spellcheck-error")?.textContent).toBe("ola");
    editor.destroy();
  });

  it("rechecks with no decorations once the word is added to the dictionary", async () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
        SpellCheck.configure({ language: "en", enabled: true, debounceMs: 0 }),
      ],
      content: "<p>ola hola</p>",
    });

    await vi.waitFor(() => expect(errors(editor)).toBe(1));

    fakeWorker.setMisspelledWords([]);
    editor.commands.addToDictionary("ola");

    await vi.waitFor(() => expect(errors(editor)).toBe(0));
    editor.destroy();
  });
});
