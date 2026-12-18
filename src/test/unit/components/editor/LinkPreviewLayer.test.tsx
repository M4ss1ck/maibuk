import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { LinkPreviewLayer } from "@/components/editor/LinkPreviewLayer";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { LINK_PREVIEW_DELAY_MS } from "@/constants";
import { clearLinkPreviewCache } from "@/features/links/link-preview";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "../../../support/db-test-context";

let testDb: DatabaseAdapter;
const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));

const i18nMock = vi.hoisted(() => ({
  t: (key: string, options?: Record<string, unknown>) =>
    options ? `${key}(${Object.values(options).join("|")})` : key,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: i18nMock.t,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const editors: Editor[] = [];
const LONG_TEXT = Array.from({ length: 80 }, (_, n) => `word${n}`).join(" ");

beforeEach(async () => {
  i18nMock.t = (key: string, options?: Record<string, unknown>) =>
    options ? `${key}(${Object.values(options).join("|")})` : key;
  clearLinkPreviewCache();
  testDb = await createTestDatabase();
  mockGetDatabase.mockResolvedValue(testDb);
  const now = Math.floor(Date.now() / 1000);
  await testDb.execute(
    `INSERT INTO books (id, title, author_name, description, created_at, updated_at)
     VALUES ('b1', 'The Long Road', 'Ana Ruiz', 'A journey north.', ?, ?)`,
    [now, now]
  );
  await testDb.execute(
    `INSERT INTO chapters (id, book_id, title, content, "order", created_at, updated_at)
     VALUES ('c1', 'b1', 'Departure', '<p>They left at <strong>dawn</strong>.</p>', 0, ?, ?)`,
    [now, now]
  );
  await testDb.execute(
    `INSERT INTO notes (id, title, content, "order", created_at, updated_at)
     VALUES ('n1', 'Ideas', ?, 0, ?, ?)`,
    [`<p>${LONG_TEXT}</p>`, now, now]
  );
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  vi.useRealTimers();
});

function mountEditor(href: string) {
  const editor = new Editor({
    extensions: createRichTextExtensions(),
    content: `<p>Before <a href="${href}">Target</a> after.</p>`,
  });
  editors.push(editor);
  const view = () => (
    <>
      <EditorContent editor={editor} />
      <LinkPreviewLayer editor={editor} />
    </>
  );
  const { rerender } = render(view());
  editor.commands.setTextSelection(1);
  editor.view.dom.focus();
  return {
    editor,
    rerender: () => rerender(view()),
  };
}

function renderEditor(href: string) {
  return mountEditor(href).editor;
}

async function caretIntoLink(user: ReturnType<typeof userEvent.setup>) {
  for (let i = 0; i < 9; i++) await user.keyboard("{ArrowRight}");
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(LINK_PREVIEW_DELAY_MS + 1);
  });
}

function setupUser() {
  return userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
}

describe("Link Preview", () => {
  describe("from the caret", () => {
    it("shows a Chapter Link's target once the caret rests in it", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");

      await caretIntoLink(user);
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();

      await settle();
      const preview = screen.getByRole("tooltip", { name: "linkPreview.label" });
      expect(within(preview).getByText("The Long Road")).toBeInTheDocument();
      expect(within(preview).getByText("Departure")).toBeInTheDocument();
      expect(within(preview).getByText("dawn").tagName).toBe("STRONG");
    });

    it("tells a screen reader where the Link goes", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");

      await caretIntoLink(user);
      await settle();

      expect(screen.getByTestId("link-preview-announcer")).toHaveTextContent(
        "linkPreview.announce(editor.linkTargetChapter|The Long Road › Departure|They left at dawn.)"
      );
    });

    it("stays hidden while the caret is outside every Link", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");

      await user.keyboard("{ArrowRight}");
      await settle();

      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
    });

    it("keeps a pending preview when the translator changes", async () => {
      const user = setupUser();
      const { rerender } = mountEditor("maibuk://chapter/c1");
      await caretIntoLink(user);

      i18nMock.t = (key: string, options?: Record<string, unknown>) =>
        options ? `${key}(${Object.values(options).join("|")})` : key;
      rerender();
      await settle();

      expect(screen.getByRole("tooltip", { name: "linkPreview.label" })).toBeInTheDocument();
    });

    it("hides when the caret leaves the Link", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");
      await caretIntoLink(user);
      await settle();
      screen.getByRole("tooltip", { name: "linkPreview.label" });

      await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}");

      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
    });

    it("hides on typing and comes back once the caret moves again", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");
      await caretIntoLink(user);
      await settle();
      screen.getByRole("tooltip", { name: "linkPreview.label" });

      await user.keyboard("x");
      await settle();
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();

      await user.keyboard("{ArrowLeft}");
      await settle();
      screen.getByRole("tooltip", { name: "linkPreview.label" });
    });

    it("hides on Escape and keeps the caret in the editor", async () => {
      const user = setupUser();
      const editor = renderEditor("maibuk://chapter/c1");
      await caretIntoLink(user);
      await settle();
      screen.getByRole("tooltip", { name: "linkPreview.label" });
      const onEscape = vi.fn();
      document.addEventListener("keydown", onEscape);

      await user.keyboard("{Escape}");
      document.removeEventListener("keydown", onEscape);

      expect(onEscape).not.toHaveBeenCalled();
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(editor.view.dom);
      await settle();
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
    });
  });

  it("leaves Escape to the rest of the app before the preview shows", async () => {
    const user = setupUser();
    renderEditor("maibuk://chapter/c1");
    await caretIntoLink(user);
    const onEscape = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
    document.addEventListener("keydown", onEscape);

    await user.keyboard("{Escape}");
    document.removeEventListener("keydown", onEscape);

    expect(onEscape).toHaveReturnedWith(false);
    await settle();
    expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
  });

  describe("from the pointer", () => {
    it("shows the target while a mouse rests on the Link", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");

      await user.hover(screen.getByText("Target"));
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
      await settle();
      expect(screen.getByRole("tooltip", { name: "linkPreview.label" })).toHaveTextContent(
        "Departure"
      );

      await user.unhover(screen.getByText("Target"));
      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
    });

    it("never opens from a touch", async () => {
      const user = setupUser();
      renderEditor("maibuk://chapter/c1");

      await user.pointer({ keys: "[TouchA]", target: screen.getByText("Target") });
      await settle();

      expect(screen.queryByRole("tooltip", { name: "linkPreview.label" })).not.toBeInTheDocument();
    });
  });

  describe("content", () => {
    async function previewOf(href: string) {
      const user = setupUser();
      renderEditor(href);
      await caretIntoLink(user);
      await settle();
      return screen.getByRole("tooltip", { name: "linkPreview.label" });
    }

    it("fades a cut-off text", async () => {
      const preview = await previewOf("maibuk://note/n1");
      within(preview).getByText(/word0/);
      expect(within(preview).getByTestId("link-preview-snippet")).toHaveAttribute(
        "data-truncated",
        "true"
      );
    });

    it("does not fade a text shown whole", async () => {
      const preview = await previewOf("maibuk://chapter/c1");
      within(preview).getByText("dawn");
      expect(within(preview).getByTestId("link-preview-snippet")).toHaveAttribute(
        "data-truncated",
        "false"
      );
    });

    it.each([
      ["a Note", "maibuk://note/n1", /word0/],
      ["a Chapter", "maibuk://chapter/c1", "dawn"],
      ["a Book", "maibuk://book/b1", "The Long Road"],
    ])("shows %s's text without a type icon", async (_kind, href, text) => {
      const preview = await previewOf(href);
      within(preview).getByText(text);
      expect(preview.querySelector("svg")).toBeNull();
    });

    it.each([
      ["a web address", "https://example.com/guide", "example.com"],
      ["a missing target", "maibuk://note/gone", "deepLink.resourceGone"],
    ])("keeps the type icon for %s", async (_kind, href, text) => {
      const preview = await previewOf(href);
      within(preview).getByText(text);
      expect(preview.querySelector("svg")).not.toBeNull();
    });

    it("shows a Book's author and description", async () => {
      const preview = await previewOf("maibuk://book/b1");
      within(preview).getByText("The Long Road");
      expect(within(preview).getByText("linkPreview.byAuthor(Ana Ruiz)")).toBeInTheDocument();
      expect(within(preview).getByText("A journey north.")).toBeInTheDocument();
    });

    it("shows a web address with its domain first", async () => {
      const preview = await previewOf("https://example.com/guide");
      expect(within(preview).getByText("example.com")).toBeInTheDocument();
      expect(preview).toHaveTextContent("https://example.com/guide");
    });

    it("says when the target no longer exists", async () => {
      const preview = await previewOf("maibuk://note/gone");
      within(preview).getByText("deepLink.resourceGone");
    });

    it("keeps the breadcrumb when the heading is gone", async () => {
      const preview = await previewOf("maibuk://heading/c1/h-gone");
      within(preview).getByText("deepLink.headingGone");
      expect(within(preview).getByText("Departure")).toBeInTheDocument();
    });
  });
});
