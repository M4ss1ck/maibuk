import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import "@/i18n";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { useSettingsStore } from "@/features/settings/store";
import { createTestDatabase } from "@/test/support/db-test-context";

const mockGetDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

const { PresentationGallery } = await import("@/pages/PresentationGallery");
const { readPresentation, listPresentationRows, insertPresentation, updatePresentationRow } =
  await import("@/features/presentations/write");
const { createPresentationDoc } = await import("@/features/presentations/slides");
const { runCommand } = await import("@/lib/command-runner");
const { useBookStore } = await import("@/features/books/store");

function Where() {
  return <output>{useLocation().pathname}</output>;
}

function renderGallery() {
  return render(
    <MemoryRouter initialEntries={["/presentations"]}>
      <Routes>
        <Route path="presentations" element={<PresentationGallery />} />
        <Route path="presentations/:presentationId" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Presentation Gallery", () => {
  let db: DatabaseAdapter;
  const user = userEvent.setup();

  beforeEach(async () => {
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    await db.execute(
      "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b1', 'Dune', 'Frank', 1, 1)"
    );
    await db.execute(
      `INSERT INTO chapters (id, book_id, title, content, "order", created_at, updated_at) VALUES ('c1', 'b1', 'Arrakis', '<h2>Sand</h2><p>prose</p>', 0, 1, 1), ('c2', 'b1', 'Caladan', NULL, 1, 1, 1)`
    );
    useBookStore.setState({ books: [] });
  });

  afterEach(async () => {
    await db.close();
  });

  const openDialog = async () => {
    await user.tab();
    await user.keyboard("{Enter}");
    return await screen.findByRole("dialog");
  };

  const onlyPresentation = async () => {
    const [summary] = await listPresentationRows();
    const record = await readPresentation(summary.id);
    if (!record) throw new Error("missing");
    return record;
  };

  it("creates a blank Presentation from the keyboard and opens it", async () => {
    renderGallery();
    await openDialog();
    await user.keyboard("My talk{Enter}");

    await screen.findByText(/^\/presentations\/.+/);
    const created = await onlyPresentation();
    expect(created).toMatchObject({ title: "My talk", bookId: null });
    expect(created.doc).toMatchObject({ size: "16:9", themeId: "paper" });
    expect(created.doc.slides).toHaveLength(1);
  });

  it("creates from a Book's chosen Chapters and attaches the Presentation", async () => {
    renderGallery();
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: /Start from/ }));
    await user.click(await screen.findByRole("option", { name: "A Book" }));
    await user.click(await within(dialog).findByRole("checkbox", { name: "Caladan" }));
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    await screen.findByText(/^\/presentations\/.+/);
    const created = await onlyPresentation();
    expect(created).toMatchObject({ title: "Dune", bookId: "b1" });
    const texts = created.doc.slides.map((slide) =>
      slide.scene.layers.flatMap((layer) => (layer.kind === "label" ? [layer.text] : []))
    );
    expect(texts).toEqual([
      ["Dune", "Frank"],
      ["Arrakis", "Sand"],
    ]);
  });

  it("shows the attached Book, detaches it and deletes with a confirmation", async () => {
    renderGallery();
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await screen.findByText(/^\/presentations\/.+/);
    const id = (await onlyPresentation()).id;
    await db.execute("UPDATE presentations SET book_id = 'b1' WHERE id = ?", [id]);
    renderGallery();

    const bookSelect = await screen.findByRole("button", { name: /^Dune Book of/ });
    await user.click(bookSelect);
    await user.click(await screen.findByRole("option", { name: "No Book" }));
    await waitFor(async () => expect((await onlyPresentation()).bookId).toBeNull());

    await user.click(screen.getByRole("button", { name: "Delete Presentation" }));
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Delete Presentation" }));
    await waitFor(async () => expect(await listPresentationRows()).toHaveLength(0));
  });

  describe("Sort by Book", () => {
    const titlesInOrder = () =>
      screen
        .getAllByRole("row")
        .map((row) => ["Alpha", "Mike", "Zulu"].find((title) => row.textContent?.includes(title)))
        .filter((title): title is string => title !== undefined);

    const seed = async (pinnedTitle?: string) => {
      await db.execute(
        "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b2', 'Arrakis', 'Frank', 1, 1)"
      );
      const blank = () => createPresentationDoc("paper", "16:9", []);
      await insertPresentation({ title: "Zulu", bookId: "b1", doc: blank() });
      const alpha = await insertPresentation({ title: "Alpha", bookId: null, doc: blank() });
      await insertPresentation({ title: "Mike", bookId: "b2", doc: blank() });
      if (pinnedTitle !== undefined) await updatePresentationRow(alpha, { pinned: true });
    };

    it("sorts by the Book title with Presentations that have no Book last A to Z and first Z to A", async () => {
      await seed();
      renderGallery();
      await waitFor(() =>
        expect(useBookStore.getState().books.map((book) => book.title)).toEqual(
          expect.arrayContaining(["Dune", "Arrakis"])
        )
      );

      await act(async () => {
        await runCommand("presentations.sortBookAsc", { source: "palette" });
      });
      await waitFor(() => expect(titlesInOrder()).toEqual(["Mike", "Zulu", "Alpha"]));

      await act(async () => {
        await runCommand("presentations.sortBookDesc", { source: "palette" });
      });
      await waitFor(() => expect(titlesInOrder()).toEqual(["Alpha", "Zulu", "Mike"]));
    });

    it("keeps a pinned Presentation without a Book first", async () => {
      await seed("Alpha");
      renderGallery();

      await act(async () => {
        await runCommand("presentations.sortBookAsc", { source: "palette" });
      });
      await waitFor(() => expect(titlesInOrder()).toEqual(["Alpha", "Mike", "Zulu"]));
    });
  });

  describe("Gallery layout", () => {
    it("stores the layout for Presentations only and keeps the Sort", async () => {
      await db.execute(
        "INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b2', 'Arrakis', 'Frank', 1, 1)"
      );
      await insertPresentation({
        title: "Zulu",
        bookId: null,
        doc: createPresentationDoc("paper", "16:9", []),
      });
      renderGallery();
      await screen.findByRole("grid");
      useSettingsStore.setState({ presentationsSort: "title-asc" });

      await user.click(await screen.findByRole("button", { name: "List" }));

      expect(useSettingsStore.getState().galleryLayouts).toEqual({
        books: "cards",
        notes: "cards",
        canvas: "cards",
        presentations: "list",
      });
      expect(useSettingsStore.getState().presentationsSort).toBe("title-asc");
      const table = await screen.findByRole("grid");
      expect(table.closest("[data-gallery-layout]")).toHaveAttribute("data-gallery-layout", "list");
    });
  });
});
