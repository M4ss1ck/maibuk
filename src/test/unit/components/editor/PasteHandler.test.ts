// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import StarterKit from "@tiptap/starter-kit";
import { PasteHandler } from "@/components/editor/extensions/PasteHandler";
import { useSettingsStore } from "@/features/settings/store";
import { toast } from "@/components/ui/Toast";

const { mockReadCopiedImageFile, runtime } = vi.hoisted(() => ({
  mockReadCopiedImageFile: vi.fn(),
  runtime: { desktop: true },
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  get IS_DESKTOP() {
    return runtime.desktop;
  },
  getClipboard: async () => ({
    readText: vi.fn(),
    writeText: vi.fn(),
    readCopiedImageFile: mockReadCopiedImageFile,
  }),
}));

const editors: Editor[] = [];

function makeEditor(onMarkdownPaste: ((text: string) => void) | null = null) {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = new Editor({
    element,
    extensions: [StarterKit, Image, PasteHandler.configure({ onMarkdownPaste })],
    content: "<p>Before</p>",
  });
  editors.push(editor);
  return editor;
}

// jsdom has no DataTransfer: this keeps the shapes the paste path reads.
function makePasteEvent(data: Record<string, string>, files: File[] = []): ClipboardEvent {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files,
      items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
      types: [...(files.length ? ["Files"] : []), ...Object.keys(data)],
      getData: (type: string) => data[type] ?? "",
    },
  });
  return event as ClipboardEvent;
}

function paste(editor: Editor, data: Record<string, string>, files: File[] = []): Event {
  const event = makePasteEvent(data, files);
  editor.view.dom.dispatchEvent(event);
  return event;
}

function pasteWithoutFormattingChord(editor: Editor): void {
  const keydown = new KeyboardEvent("keydown", {
    key: "V",
    ctrlKey: true,
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(keydown, "keyCode", { value: 86 });
  editor.view.dom.dispatchEvent(keydown);
}

function pasteWithShiftInsertChord(editor: Editor): void {
  const keydown = new KeyboardEvent("keydown", {
    key: "Insert",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(keydown, "keyCode", { value: 45 });
  editor.view.dom.dispatchEvent(keydown);
}

function releaseShift(editor: Editor): void {
  const keyup = new KeyboardEvent("keyup", { key: "Shift", bubbles: true, cancelable: true });
  Object.defineProperty(keyup, "keyCode", { value: 16 });
  editor.view.dom.dispatchEvent(keyup);
}

function dropHtml(editor: Editor, html: string): Event {
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => editor.view.dom,
  });
  const event = new MouseEvent("drop", { bubbles: true, cancelable: true, clientX: 0, clientY: 0 });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      files: [],
      types: ["text/html"],
      getData: (type: string) => (type === "text/html" ? html : ""),
    },
  });
  editor.view.dom.dispatchEvent(event);
  return event;
}

function stubBlobFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["png"], { type: "image/png" }),
    }))
  );
}

function imageSrcs(editor: Editor): string[] {
  const srcs: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "image") srcs.push(node.attrs.src as string);
  });
  return srcs;
}

function spyToastError() {
  return vi.spyOn(toast, "error").mockImplementation(() => {});
}

beforeEach(() => {
  mockReadCopiedImageFile.mockReset();
  runtime.desktop = true;
});

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "elementFromPoint");
});

describe("PasteHandler image paste", () => {
  it("inserts the image file the paste carries as a data URL", async () => {
    const editor = makeEditor();

    const event = paste(editor, {}, [new File(["png"], "cat.png", { type: "image/png" })]);

    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["data:image/png;base64,cG5n"]));
  });

  // WebKitGTK: a file-manager copy reaches the page as one empty text/uri-list.
  it("inserts the image file a file manager copied, instead of a file:// link", async () => {
    mockReadCopiedImageFile.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
    const editor = makeEditor();

    const event = paste(editor, { "text/uri-list": "" });

    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["data:image/png;base64,cG5n"]));
  });

  it("inserts nothing when the copied file is not an image", async () => {
    mockReadCopiedImageFile.mockResolvedValue(null);
    const editor = makeEditor();

    paste(editor, { "text/uri-list": "" });

    await vi.waitFor(() => expect(mockReadCopiedImageFile).toHaveBeenCalledTimes(1));
    expect(imageSrcs(editor)).toEqual([]);
    expect(editor.getHTML()).toBe("<p>Before</p>");
  });

  it("inserts nothing and reports nothing when the copied file is too large", async () => {
    const toastError = spyToastError();
    mockReadCopiedImageFile.mockRejectedValue("too large");
    const editor = makeEditor();

    paste(editor, { "text/uri-list": "" });

    await vi.waitFor(() => expect(mockReadCopiedImageFile).toHaveBeenCalledTimes(1));
    expect(imageSrcs(editor)).toEqual([]);
    expect(editor.getHTML()).toBe("<p>Before</p>");
    expect(toastError).not.toHaveBeenCalled();
    toastError.mockRestore();
  });

  it("reports a copied image that fails to read instead of swallowing the error", async () => {
    const toastError = spyToastError();
    mockReadCopiedImageFile.mockRejectedValue(new Error("clipboard read exploded"));
    const editor = makeEditor();

    paste(editor, { "text/uri-list": "" });

    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith("Couldn't insert the image"));
    expect(imageSrcs(editor)).toEqual([]);
    expect(editor.getHTML()).toBe("<p>Before</p>");
    toastError.mockRestore();
  });

  it("reports an image whose data cannot be read", async () => {
    const toastError = spyToastError();
    vi.stubGlobal(
      "FileReader",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        result: string | null = null;
        error = new Error("read failed");
        readAsDataURL() {
          this.onerror?.();
        }
      }
    );
    const editor = makeEditor();

    paste(editor, {}, [new File(["png"], "cat.png", { type: "image/png" })]);

    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith("Couldn't insert the image"));
    expect(imageSrcs(editor)).toEqual([]);
    vi.unstubAllGlobals();
    toastError.mockRestore();
  });

  it("pastes text as before", () => {
    const editor = makeEditor();
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    paste(editor, { "text/plain": " after" });

    expect(editor.getText()).toBe("Before after");
    expect(mockReadCopiedImageFile).not.toHaveBeenCalled();
  });

  it("converts a blob image in pasted HTML to a data URL before inserting it", async () => {
    stubBlobFetch();
    try {
      const editor = makeEditor();

      const event = paste(editor, {
        "text/html": '<p><img src="blob:http://localhost/pasted"></p>',
      });

      expect(event.defaultPrevented).toBe(true);
      await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["data:image/png;base64,cG5n"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps an expired blob image in pasted HTML so the editor marks it missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("expired blob URL");
      })
    );
    try {
      const editor = makeEditor();

      paste(editor, { "text/html": '<p><img src="blob:http://localhost/expired"></p>' });

      await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["blob:http://localhost/expired"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("converts a blob image in dropped HTML to a data URL before inserting it", async () => {
    stubBlobFetch();
    try {
      const editor = makeEditor();

      const event = dropHtml(editor, '<p><img src="blob:http://localhost/dropped"></p>');

      expect(event.defaultPrevented).toBe(true);
      await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["data:image/png;base64,cG5n"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps an expired blob image in dropped HTML so the editor marks it missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("expired blob URL");
      })
    );
    try {
      const editor = makeEditor();

      const event = dropHtml(editor, '<p><img src="blob:http://localhost/expired"></p>');

      expect(event.defaultPrevented).toBe(true);
      await vi.waitFor(() => expect(imageSrcs(editor)).toEqual(["blob:http://localhost/expired"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("leaves a copied file to the page on web", () => {
    runtime.desktop = false;
    const editor = makeEditor();

    const event = paste(editor, { "text/uri-list": "" });

    // ProseMirror takes over with its own native-paste capture instead.
    expect(mockReadCopiedImageFile).not.toHaveBeenCalled();
    expect(imageSrcs(editor)).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe("PasteHandler Markdown paste prompt", () => {
  const markdown = "# Heading one\n\nSome **bold** words";

  function makeMarkdownEditor() {
    const onMarkdownPaste = vi.fn();
    useSettingsStore.setState({ promptMarkdownOnPaste: true });
    const editor = makeEditor(onMarkdownPaste);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    return { editor, onMarkdownPaste };
  }

  afterEach(() => {
    useSettingsStore.setState({ promptMarkdownOnPaste: false });
  });

  it("prompts to convert a normal paste of Markdown text", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    paste(editor, { "text/plain": markdown });

    expect(onMarkdownPaste).toHaveBeenCalledTimes(1);
    expect(onMarkdownPaste).toHaveBeenCalledWith(markdown);
    expect(editor.getText()).toBe("Before");
  });

  it("does not prompt for a paste without formatting", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    pasteWithoutFormattingChord(editor);
    paste(editor, { "text/plain": markdown });

    expect(onMarkdownPaste).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("# Heading one");
  });

  it("does not prompt for a plain-text paste through the public pasteText API", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    editor.view.pasteText(markdown, makePasteEvent({ "text/plain": markdown }));

    expect(onMarkdownPaste).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("# Heading one");
  });

  it("prompts again on the next normal paste after a paste without formatting", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    pasteWithoutFormattingChord(editor);
    paste(editor, { "text/plain": markdown });
    releaseShift(editor);
    paste(editor, { "text/plain": markdown });

    expect(onMarkdownPaste).toHaveBeenCalledTimes(1);
    expect(onMarkdownPaste).toHaveBeenCalledWith(markdown);
  });

  it("prompts when the clipboard carries a plain HTML payload alongside Markdown text", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    paste(editor, { "text/plain": markdown, "text/html": "<p>raw</p>" });

    expect(onMarkdownPaste).toHaveBeenCalledTimes(1);
    expect(onMarkdownPaste).toHaveBeenCalledWith(markdown);
  });

  it("prompts for Shift+Insert, which ProseMirror pastes with formatting", () => {
    const { editor, onMarkdownPaste } = makeMarkdownEditor();

    pasteWithShiftInsertChord(editor);
    paste(editor, { "text/plain": markdown });

    expect(onMarkdownPaste).toHaveBeenCalledTimes(1);
    expect(onMarkdownPaste).toHaveBeenCalledWith(markdown);
  });
});
