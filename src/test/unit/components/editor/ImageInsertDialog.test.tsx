import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { ImageInsertDialog } from "@/components/editor/ImageInsertDialog";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function renderDialog(content = "<p>Body</p>", caret?: number) {
  const editor = new Editor({ extensions: createRichTextExtensions(), content });
  editors.push(editor);
  if (caret !== undefined) editor.commands.setTextSelection(caret);
  render(
    <>
      <EditorContent editor={editor} />
      <ImageInsertDialog editor={editor} isOpen onClose={() => {}} />
    </>
  );
  return editor;
}

describe("ImageInsertDialog", () => {
  it("selects the inserted image so its keyboard menu is one shortcut away", async () => {
    const user = userEvent.setup();
    const editor = renderDialog();

    const url = screen.getByRole("textbox", { name: "editor.imageUrl" });
    await user.type(url, "data:image/png;base64,AAAA");
    await user.click(screen.getByRole("button", { name: "common.insert" }));

    expect(editor.getHTML()).toContain("<img");
    const selected = (editor.state.selection as unknown as { node?: { type: { name: string } } })
      .node;
    expect(selected?.type.name).toBe("image");
  });

  // Picking the image nearest the caret chose an existing neighbour whenever
  // one sat closer than the inserted image (audit of #225).
  it.each([
    ["at the start of a short paragraph before an image", '<p>x</p><img src="old.png">', 1],
    ["right after an existing image", '<img src="old.png"><p>x</p>', 3],
    ["between two existing images", '<img src="before.png"><p>ab</p><img src="after.png">', 3],
  ])("selects the inserted image, not a neighbour, %s", async (_case, content, caret) => {
    const user = userEvent.setup();
    const editor = renderDialog(content, caret);

    await user.type(
      screen.getByRole("textbox", { name: "editor.imageUrl" }),
      "data:image/png;base64,AAAA"
    );
    await user.click(screen.getByRole("button", { name: "common.insert" }));

    const selected = (
      editor.state.selection as unknown as {
        node?: { type: { name: string }; attrs: { src: string } };
      }
    ).node;
    expect(selected?.type.name).toBe("image");
    expect(selected?.attrs.src).toBe("data:image/png;base64,AAAA");
  });

  it("selects the inserted image when a neighbour shows the same picture", async () => {
    const user = userEvent.setup();
    const src = "data:image/png;base64,AAAA";
    const editor = renderDialog(`<p>x</p><img src="${src}">`, 1);

    await user.type(screen.getByRole("textbox", { name: "editor.imageUrl" }), src);
    await user.click(screen.getByRole("button", { name: "common.insert" }));

    const imagePositions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "image") imagePositions.push(pos);
    });
    expect(imagePositions).toHaveLength(2);
    // The new image lands before the paragraph; the old one stays after it.
    expect(editor.state.selection.from).toBe(imagePositions[0]);
  });
});

describe("ImageInsertDialog with a blob URL", () => {
  it("converts a live blob URL to a data URL before inserting it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(["png"], { type: "image/png" }),
      }))
    );
    try {
      const user = userEvent.setup();
      const editor = renderDialog();

      await user.type(
        screen.getByRole("textbox", { name: "editor.imageUrl" }),
        "blob:http://localhost/live"
      );
      await user.click(screen.getByRole("button", { name: "common.insert" }));

      await vi.waitFor(() => {
        const srcs: string[] = [];
        editor.state.doc.descendants((node) => {
          if (node.type.name === "image") srcs.push(node.attrs.src as string);
        });
        expect(srcs).toEqual(["data:image/png;base64,cG5n"]);
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("refuses an expired blob URL instead of inserting it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("expired blob URL");
      })
    );
    try {
      const user = userEvent.setup();
      const editor = renderDialog();

      await user.type(
        screen.getByRole("textbox", { name: "editor.imageUrl" }),
        "blob:http://localhost/expired"
      );
      await user.click(screen.getByRole("button", { name: "common.insert" }));

      await screen.findByText("editor.imageBlobExpired");
      expect(editor.getHTML()).not.toContain("<img");
      expect(screen.getByRole("button", { name: "common.insert" })).toBeEnabled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("ImageInsertDialog with a submit handler", () => {
  it("hands a converted data URL to the handler for a blob URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(["png"], { type: "image/png" }),
      }))
    );
    try {
      const user = userEvent.setup();
      const onSubmit = vi.fn(async () => {});
      render(<ImageInsertDialog isOpen onClose={() => {}} onSubmit={onSubmit} />);

      await user.type(
        screen.getByRole("textbox", { name: "editor.imageUrl" }),
        "blob:http://localhost/live"
      );
      await user.click(screen.getByRole("button", { name: "common.insert" }));

      await vi.waitFor(() =>
        expect(onSubmit).toHaveBeenCalledWith({
          src: "data:image/png;base64,cG5n",
          alt: "",
          fileName: undefined,
        })
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hands the image to the handler, then closes once it resolves", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    let release: () => void = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    render(<ImageInsertDialog isOpen onClose={onClose} onSubmit={onSubmit} />);

    const url = screen.getByRole("textbox", { name: "editor.imageUrl" });
    await user.type(url, "https://example.com/cat.png");
    await user.type(screen.getByRole("textbox", { name: "editor.altTextOptional" }), "A cat");
    await user.click(screen.getByRole("button", { name: "common.insert" }));

    expect(onSubmit).toHaveBeenCalledWith({
      src: "https://example.com/cat.png",
      alt: "A cat",
      fileName: undefined,
    });

    // Insert cannot start a second run while the first is still working.
    await user.click(screen.getByRole("button", { name: "common.insert" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    release();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("shows the handler's message and stays open when it rejects", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn(async () => {
      throw new Error("canvas.imageUnsupported");
    });
    render(<ImageInsertDialog isOpen onClose={onClose} onSubmit={onSubmit} />);

    await user.type(
      screen.getByRole("textbox", { name: "editor.imageUrl" }),
      "https://example.com/broken.heic"
    );
    await user.click(screen.getByRole("button", { name: "common.insert" }));

    await screen.findByText("canvas.imageUnsupported");
    expect(onClose).not.toHaveBeenCalled();
  });
});
