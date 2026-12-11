import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

let mounted: Editor | null = null;

function TipTap() {
  const editor = useEditor({ extensions: [StarterKit], content: "<p>hi</p>" });
  mounted = editor;
  return <EditorContent editor={editor} />;
}

describe("TipTap's deferred editor destroy", () => {
  it("mounts an editor and leaves its unmount to the shared cleanup", () => {
    render(<TipTap />);
    expect(mounted?.isDestroyed).toBe(false);
  });

  it("has run by the time the next test starts", () => {
    expect(mounted?.isDestroyed).toBe(true);
  });
});
