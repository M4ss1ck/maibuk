import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { EditorContextMenu } from "@/components/editor/EditorContextMenu";
import { ImageContextMenu } from "@/components/editor/ImageContextMenu";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const IMAGE_HTML =
  '<p>before</p><figure data-image data-alignment="center"><img src="data:image/png;base64,AAAA" alt="A lamp"><figcaption></figcaption></figure><p>after</p>';

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function renderMenu(includeTextMenu = false) {
  const editor = new Editor({ extensions: createRichTextExtensions(), content: IMAGE_HTML });
  editors.push(editor);
  const { container } = render(
    <>
      <EditorContent editor={editor} />
      {includeTextMenu && (
        <EditorContextMenu editor={editor} onInspect={vi.fn()} onLookup={vi.fn()} />
      )}
      <ImageContextMenu editor={editor} />
    </>
  );
  const imagePos = imageNodePos(editor);
  editor.view.coordsAtPos = () =>
    ({ top: 100, bottom: 120, left: 50, right: 60 }) as unknown as DOMRect;
  editor.commands.setNodeSelection(imagePos);
  editor.view.dom.focus();
  return { editor, imagePos, container };
}

function imageNodePos(editor: Editor): number {
  let pos = -1;
  editor.state.doc.descendants((node, nodePos) => {
    if (node.type.name === "image") pos = nodePos;
  });
  return pos;
}

describe("ImageContextMenu", () => {
  it("Shift+F10 opens only the image menu when the text menu is also mounted", async () => {
    const user = userEvent.setup();
    const { editor } = renderMenu(true);
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(screen.getByRole("menu", { name: "editor.imageOptions" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "editor.contextMenu" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  });

  it("opens a named menu with Shift+F10 on a selected image", async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(screen.getByRole("menu", { name: "editor.imageOptions" })).toBeInTheDocument();
  });

  it("anchors the keyboard menu below the image coordinates", async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(screen.getByRole("menu", { name: "editor.imageOptions" })).toBeInTheDocument();
    const anchor = [
      ...document.body.querySelectorAll<HTMLButtonElement>(
        'button[aria-label="editor.imageOptions"]'
      ),
    ].find((el) => el.parentElement === document.body);
    expect(anchor?.style.top).toBe("124px");
    expect(anchor?.style.left).toBe("50px");
  });

  it("does not open the menu when image coordinates cannot be read", async () => {
    const user = userEvent.setup();
    const { editor } = renderMenu();
    editor.view.coordsAtPos = () => {
      throw new Error("coordsAtPos unavailable");
    };
    const errors: string[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.message);
      event.preventDefault();
    };
    window.addEventListener("error", onError);

    await user.keyboard("{Shift>}{F10}{/Shift}");
    window.removeEventListener("error", onError);

    expect(errors).toContain("coordsAtPos unavailable");
    expect(screen.queryByRole("menu", { name: "editor.imageOptions" })).not.toBeInTheDocument();
  });

  it("anchors the menu at the viewport, outside the editor's subtree", () => {
    // A Canvas node sits under a CSS transform, which becomes the containing
    // block for a fixed-position anchor: the anchor has to be portaled to the
    // body so its viewport coordinates still mean the viewport.
    const { container } = renderMenu();

    const anchor = screen.getByRole("button", { name: "editor.imageOptions" });
    expect(container.contains(anchor)).toBe(false);
    expect(anchor.parentElement).toBe(document.body);
  });

  it("runs an alignment action from the keyboard", async () => {
    const user = userEvent.setup();
    const { editor } = renderMenu();

    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = screen.getByRole("menu", { name: "editor.imageOptions" });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "editor.alignRight" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(editor.getHTML()).toContain('data-alignment="right"'));
    expect(screen.queryByRole("menu", { name: "editor.imageOptions" })).not.toBeInTheDocument();
  });

  it("Escape closes the menu and hands focus back to the editor", async () => {
    const user = userEvent.setup();
    const { editor } = renderMenu();

    await user.keyboard("{Shift>}{F10}{/Shift}");
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu", { name: "editor.imageOptions" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  });

  it("does nothing when the selection is not on an image", async () => {
    const user = userEvent.setup();
    const { editor } = renderMenu();
    editor.commands.setTextSelection(1);

    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(screen.queryByRole("menu", { name: "editor.imageOptions" })).not.toBeInTheDocument();
  });

  it("focuses the Alt Text field when Edit Alt Text opens from the menu", async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = screen.getByRole("menu", { name: "editor.imageOptions" });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "editor.imageEditAlt" })).toHaveFocus();

    await user.keyboard("{Enter}");

    // Closing the menu must not pull focus back to the editor, or the dialog's
    // focus containment lands on its Close button instead of the field.
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "editor.imageAltText" })).toHaveFocus()
    );
  });
});
