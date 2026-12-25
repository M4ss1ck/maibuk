// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginEntityTarget } from "@/features/plugins/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

import {
  getPluginEditorContent,
  getPluginEditorSelection,
  insertInFocusedEditor,
  resetPluginEditorHostForTests,
} from "@/features/plugins/editor-host";
import { openPluginEntity, setPluginNavigator } from "@/features/plugins/navigation";
import { useReadingPositionStore } from "@/features/reading-position/store";
import { useSettingsStore } from "@/features/settings/store";
import { BookEditor } from "@/pages/BookEditor";
import { Notes } from "@/pages/Notes";

let navigate: ReturnType<typeof useNavigate>;

function NavigateProbe() {
  navigate = useNavigate();
  return null;
}

describe("a Plugin insert right after openEntity", () => {
  let unregister: () => void;

  beforeEach(async () => {
    useSettingsStore.setState({ spellCheckEnabled: false });
    useReadingPositionStore.setState(useReadingPositionStore.getInitialState(), true);
    const db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    await db.execute(
      `INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b1', 'Dune', 'Frank', 1, 1)`
    );
    await db.execute(
      `INSERT INTO chapters (id, book_id, title, content, "order", word_count, created_at, updated_at)
       VALUES ('c1', 'b1', 'One', '<p>Hello world</p>', 0, 2, 1, 1),
              ('c2', 'b1', 'Two', '<p>Other</p>', 1, 1, 1, 1)`
    );
    await db.execute(
      `INSERT INTO notes (id, title, content, "order", created_at, updated_at)
       VALUES ('n1', 'Note', '<p>Hello world</p>', 0, 1, 1)`
    );
    render(
      <MemoryRouter initialEntries={["/away"]}>
        <NavigateProbe />
        <Routes>
          <Route path="/away" element={null} />
          <Route path="/book/:bookId" element={<BookEditor />} />
          <Route path="/notes/:noteId" element={<Notes />} />
        </Routes>
      </MemoryRouter>
    );
    unregister = setPluginNavigator((to, options) => {
      void navigate(to, options);
    });
  });

  afterEach(() => {
    unregister();
    resetPluginEditorHostForTests();
  });

  async function leave() {
    await act(async () => {
      await navigate("/away");
    });
  }

  it.each<PluginEntityTarget>([
    { kind: "chapter", id: "c1" },
    { kind: "book", id: "b1" },
    { kind: "note", id: "n1" },
  ])("applies on the first and the second opening of a $kind", async (target) => {
    await openPluginEntity(target);
    expect(insertInFocusedEditor({ text: "!" })).toEqual({ status: "applied" });
    await leave();

    await openPluginEntity(target);
    expect(insertInFocusedEditor({ text: "?" })).toEqual({ status: "applied" });
  });

  it("reveals the range in the editor that stays when a Chapter is reopened", async () => {
    await openPluginEntity({ kind: "chapter", id: "c1" });
    await leave();

    await openPluginEntity({ kind: "chapter", id: "c1" }, { from: 5, to: 5 });
    insertInFocusedEditor({ text: "!" });
    expect(getPluginEditorContent()).toMatchObject({
      entity: { kind: "chapter", id: "c1" },
      content: { text: "Hello! world" },
    });
  });

  describe.each<PluginEntityTarget>([
    { kind: "chapter", id: "c1" },
    { kind: "note", id: "n1" },
  ])("with a saved Reading Position in a $kind", (target) => {
    beforeEach(() => {
      useReadingPositionStore
        .getState()
        .savePosition(`${target.kind}:${target.id}`, { caret: 3, top: 0 });
    });

    function caret() {
      const result = getPluginEditorSelection();
      return result.status === "ok" ? result.range : result;
    }

    it("puts the caret on the revealed range on the first and the second opening", async () => {
      await openPluginEntity(target, { from: 5, to: 5 });
      expect(caret()).toEqual({ from: 5, to: 5 });
      await leave();

      await openPluginEntity(target, { from: 7, to: 7 });
      expect(caret()).toEqual({ from: 7, to: 7 });
    });

    it("restores the Reading Position on an opening without a reveal", async () => {
      await openPluginEntity(target);
      expect(caret()).toEqual({ from: 2, to: 2 });
    });

    it("restores the Reading Position again after an opening with a reveal", async () => {
      await openPluginEntity(target, { from: 5, to: 5 });
      await leave();
      useReadingPositionStore
        .getState()
        .savePosition(`${target.kind}:${target.id}`, { caret: 3, top: 0 });

      await openPluginEntity(target);
      expect(caret()).toEqual({ from: 2, to: 2 });
    });
  });
});
