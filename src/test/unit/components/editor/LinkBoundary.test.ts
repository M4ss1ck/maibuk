// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** Editor with the app's real rich-text extension set. */
function makeEditor(content: string): Editor {
  editor = new Editor({ extensions: createRichTextExtensions(), content });
  return editor;
}

/**
 * Types `text` at the caret the way a keystroke does: every `handleTextInput`
 * prop gets the first say, then ProseMirror's default `tr.insertText`, which
 * picks the marks at the caret (stored marks, else the boundary-aware marks).
 */
function type(target: Editor, text: string): void {
  const { view } = target;
  for (const char of text) {
    const { from, to } = view.state.selection;
    const deflt = () => view.state.tr.insertText(char, from, to);
    const handled = view.someProp("handleTextInput", (f) => f(view, from, to, char, deflt));
    if (!handled) view.dispatch(deflt());
  }
}

/** Text position right after the link label in `<p>(<a>label</a>)</p>`. */
function positionAfterLink(target: Editor): number {
  let end = -1;
  target.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some((mark) => mark.type.name === "link")) {
      end = pos + node.nodeSize;
    }
  });
  return end;
}

const URL = "https://example.com";
const LINK_IN_PARENS = `<p>(<a href="${URL}">${URL}</a>)</p>`;

describe("caret at the trailing edge of a link", () => {
  it("types plain text between a link and a closing parenthesis", () => {
    const e = makeEditor(LINK_IN_PARENS);
    e.commands.setTextSelection(positionAfterLink(e));

    type(e, " ok");

    const html = e.getHTML();
    expect(html).toContain(`>${URL}</a> ok)`);
    expect(html).not.toContain(`${URL} ok</a>`);
  });

  it("types plain text after a link at the end of the paragraph", () => {
    const e = makeEditor(`<p><a href="${URL}">${URL}</a></p>`);
    e.commands.setTextSelection(positionAfterLink(e));

    type(e, "x");

    expect(e.getHTML()).toContain(`${URL}</a>x</p>`);
  });

  it("keeps the caret inside the link between its characters", () => {
    const e = makeEditor(LINK_IN_PARENS);
    e.commands.setTextSelection(positionAfterLink(e) - 1);

    type(e, "X");

    expect(e.getHTML()).toContain(`${URL.slice(0, -1)}X${URL.slice(-1)}</a>`);
  });

  it("still autolinks a URL typed in running text", () => {
    const e = makeEditor("<p>see</p>");
    e.commands.setTextSelection(4);

    type(e, ` ${URL} next`);

    expect(e.getHTML()).toContain(`<a`);
    expect(e.getHTML()).toContain(`>${URL}</a> next`);
  });

  it("still autolinks a URL typed inside parentheses", () => {
    const e = makeEditor("<p>see</p>");
    e.commands.setTextSelection(4);

    type(e, ` (${URL}) next`);

    expect(e.getHTML()).toContain(`(<a`);
    expect(e.getHTML()).toContain(`>${URL}</a>) next`);
  });
});
