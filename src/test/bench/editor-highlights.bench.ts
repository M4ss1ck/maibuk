import { Editor } from "@tiptap/core";
import { describe, test } from "vitest";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { buildPlainTextMap } from "@/components/editor/plain-text-offsets";
import {
  commitPluginEditorTarget,
  registerPluginEditor,
  setPluginEditorHighlights,
} from "@/features/plugins/editor-host";
import { longChapterHtml, spreadHighlightRanges } from "@/test/support/long-chapter";

const editor = new Editor({
  extensions: createRichTextExtensions(),
  content: longChapterHtml(),
});
document.body.appendChild(editor.view.dom);
editor.view.dom.focus();
registerPluginEditor({
  id: "editor-highlights-bench",
  editor,
  entity: { kind: "chapter", id: "bench" },
  language: "en",
});
commitPluginEditorTarget();
const highlightRanges = spreadHighlightRanges(buildPlainTextMap(editor.state.doc).text);
setPluginEditorHighlights("echoes", {
  kind: "info",
  ranges: highlightRanges,
});

describe("plugin editor highlights", () => {
  test("keystroke with highlights:", async ({ bench }) => {
    await bench("keystroke with highlights:", () => {
      editor.commands.insertContentAt(1, "x");
      editor.commands.deleteRange({ from: 1, to: 2 });
    }).run();
  });

  test("highlight update:", async ({ bench }) => {
    await bench("highlight update:", () => {
      setPluginEditorHighlights("echoes", { kind: "info", ranges: highlightRanges });
    }).run();
  });
});
