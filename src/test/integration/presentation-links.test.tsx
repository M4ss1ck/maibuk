import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

const { getCanvasReferenceSource } = await import("@/features/canvas/references");
const { LinkDialog } = await import("@/components/editor/LinkDialog");
const { formatLinkUri, parseLinkUri } = await import("@/features/links/link-uri");
const { resolveLinkTarget } = await import("@/features/links/resolve-target");
const { loadLinkPreview, clearLinkPreviewCache } = await import("@/features/links/link-preview");
const { rewriteInternalLinksForExport } = await import("@/features/export/internal-link-export");
const { insertPresentation, deletePresentationRow } = await import(
  "@/features/presentations/write"
);
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

describe("links to Presentations", () => {
  let db: DatabaseAdapter;
  let id: string;
  let href: string;

  beforeEach(async () => {
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    clearLinkPreviewCache();
    id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [
        createSlide("title", "paper", "16:9", slideNames, { title: "Opening" }),
      ]),
    });
    href = formatLinkUri({ targetType: "presentation", targetId: id });
  });

  afterEach(async () => {
    await db.close();
  });

  it("round-trips the link URI", () => {
    expect(parseLinkUri(href)).toEqual({ targetType: "presentation", targetId: id });
  });

  it("opens the Presentation and previews its title and Slide count", async () => {
    await expect(resolveLinkTarget(href)).resolves.toEqual({ to: `/presentations/${id}` });
    await expect(loadLinkPreview(href)).resolves.toEqual({
      kind: "presentation",
      title: "Talk",
      slideCount: 1,
    });
  });

  it("reports a missing target after deletion", async () => {
    await deletePresentationRow(id);

    await expect(resolveLinkTarget(href)).resolves.toEqual({
      to: "/presentations",
      toastKey: "deepLink.resourceGone",
    });
    await expect(loadLinkPreview(href)).resolves.toEqual({ kind: "missing" });
  });

  it("keeps the text and drops the address in an exported Book", () => {
    const html = rewriteInternalLinksForExport(`<p><a href="${href}">slides</a></p>`, {
      chapterHref: new Map(),
      firstChapterHref: "a",
    });

    expect(html).toBe("<p><a>slides</a></p>");
  });

  it("offers Presentations in the link dialog and links one from the keyboard", async () => {
    const user = userEvent.setup();
    const run = vi.fn();
    const insertContent = vi.fn(() => ({ run }));
    const editor = {
      state: { selection: { from: 1, to: 1 }, doc: { textBetween: () => "" } },
      getAttributes: () => ({}),
      chain: () => ({ focus: () => ({ insertContent }) }),
    };
    render(<LinkDialog editor={editor as never} isOpen onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: "In Maibuk" }));
    const target = await screen.findByRole("button", { name: /Talk/ });
    target.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(insertContent).toHaveBeenCalledWith(`<a href="${href}">Talk</a>`));
  });
});

describe("Presentations as a Canvas Reference source", () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it("lists, resolves and opens a Presentation, and reports a missing one", async () => {
    const id = await insertPresentation({
      title: "Pitch",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [
        createSlide("blank", "paper", "16:9", slideNames, {}),
      ]),
    });
    const source = getCanvasReferenceSource("presentation");
    const navigate = vi.fn();
    const context = { canvasId: "c", canvasTitle: "C", navigate };

    await expect(source?.list("pit", context)).resolves.toEqual([{ id, title: "Pitch" }]);
    await expect(source?.resolve([id, "gone"])).resolves.toMatchObject({
      [id]: { status: "present", title: "Pitch" },
      gone: { status: "missing" },
    });
    await expect(source?.open(id, context)).resolves.toBe("opened");
    expect(navigate).toHaveBeenCalledWith(`/presentations/${id}`, {
      state: { returnTo: "/canvas/c", returnLabel: "C" },
    });
    await expect(source?.open("gone", context)).resolves.toBe("missing");
  });
});
