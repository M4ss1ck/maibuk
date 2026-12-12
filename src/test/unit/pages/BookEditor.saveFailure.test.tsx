import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/locales/en.json";

const { mockUseShortcuts, mockUpdateChapter, mockToastError } = vi.hoisted(() => ({
  mockUseShortcuts: vi.fn(),
  mockUpdateChapter: vi.fn(),
  mockToastError: vi.fn(),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const { default: messages } = await import("@/locales/en.json");
  const lookup = (key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        messages
      );
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t: (key: string) => lookup(key) ?? key }),
  };
});

vi.mock("react-router-dom", () => ({
  useParams: () => ({ bookId: "book-1" }),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ state: null, pathname: "/book/book-1" }),
}));

vi.mock("../../../lib/shortcuts", () => ({
  useShortcuts: mockUseShortcuts,
}));

vi.mock("../../../lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  IS_DESKTOP: false,
  isMac: () => false,
}));

vi.mock("../../../hooks/useAutoSave", () => ({
  useDebouncedCallback: (callback: (...args: unknown[]) => void) => callback,
}));

vi.mock("../../../features/books/store", () => ({
  useBookStore: () => ({
    currentBook: {
      id: "book-1",
      title: "Draft",
      authorName: "Author",
      language: "en",
      wordCount: 0,
      status: "draft",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    },
    isLoading: false,
    loadBook: vi.fn(),
    updateWordCount: vi.fn(),
    updateBook: vi.fn(),
    deleteBook: vi.fn(),
  }),
}));

vi.mock("../../../features/chapters/store", () => ({
  useChapterStore: () => ({
    chapters: [],
    currentBookId: "book-1",
    isLoading: false,
    currentChapter: {
      id: "c1",
      title: "Ch1",
      content: "<p>x</p>",
      wordCount: 1,
      order: 0,
      chapterType: "chapter",
    },
    loadChapters: vi.fn(),
    createChapter: vi.fn(),
    updateChapter: mockUpdateChapter,
    deleteChapter: vi.fn(),
    reorderChapters: vi.fn(),
    setCurrentChapter: vi.fn(),
  }),
}));

vi.mock("../../../features/settings/store", () => ({
  useSettingsStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      sidebarWidth: 256,
      setSidebarWidth: vi.fn(),
      notesSidebarWidth: 256,
      setNotesSidebarWidth: vi.fn(),
      showInlineFootnotes: true,
      showNotesChapter: false,
      setShowNotesChapter: vi.fn(),
      bookSidePanelTab: "footnotes",
      setBookSidePanelTab: vi.fn(),
      hideKeyboardHints: true,
      setHideKeyboardHints: vi.fn(),
      alwaysOnTop: false,
      setAlwaysOnTop: vi.fn(),
    }),
}));

vi.mock("../../../features/versions/useAutoCheckpoint", () => ({
  useAutoCheckpoint: vi.fn(),
}));

vi.mock("../../../features/versions/store", () => ({
  useVersionStore: { getState: () => ({ createVersion: vi.fn().mockResolvedValue(null) }) },
}));

vi.mock("../../../features/notes", () => ({
  useNoteStore: Object.assign(
    (selector?: (s: any) => any) => {
      const state = { notes: [], loadNotes: vi.fn(), createNote: vi.fn() };
      return selector ? selector(state) : state;
    },
    { getState: () => ({ currentNote: null }) }
  ),
}));

vi.mock("../../../features/theme", () => ({
  useThemeStore: (selector: (s: { theme: string; setTheme: () => void }) => unknown) =>
    selector({ theme: "light", setTheme: vi.fn() }),
  getCycledTheme: vi.fn(),
}));

vi.mock("../../../features/sync/store", () => ({
  useSyncStore: {
    getState: () => ({
      authStatus: "logged-in",
      syncStatus: "idle",
      syncSingleBook: vi.fn().mockResolvedValue(undefined),
      syncSingleNote: vi.fn(),
      syncAll: vi.fn(),
    }),
  },
}));

vi.mock("../../../features/sync/crypto", () => ({ getPassphrase: () => "passphrase" }));
vi.mock("../../../components/ShortcutsHelpDialog", () => ({ ShortcutsHelpDialog: () => null }));

vi.mock("../../../lib/metrics/MetricsService", () => ({
  metricsService: { endSession: vi.fn(), flushNow: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("../../../lib/db", () => ({
  getDatabase: vi.fn(),
}));

vi.mock("../../../components/ui/Toast", () => ({
  toast: { success: vi.fn(), error: mockToastError },
}));

vi.mock("../../../components/editor", async () => {
  const { SaveStatus } = await vi.importActual<typeof import("@/components/editor/SaveStatus")>(
    "@/components/editor/SaveStatus"
  );
  return {
    ChapterList: () => <div data-testid="chapter-list" />,
    Editor: () => (
      // biome-ignore lint/a11y/useSemanticElements: A contenteditable rich-text editor is correctly exposed as a textbox.
      <div
        aria-label="Editor content"
        data-testid="editor"
        contentEditable
        suppressContentEditableWarning
        tabIndex={0}
        role="textbox"
      />
    ),
    SaveStatus,
  };
});
vi.mock("../../../components/book/BookSidePanel", () => ({
  BookSidePanel: () => <div data-testid="book-side-panel" />,
}));
vi.mock("../../../components/ThemeToggle", () => ({
  ThemeToggle: () => <button type="button">theme</button>,
}));
vi.mock("../../../components/export", () => ({
  ExportDialog: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="export-dialog" role="dialog" /> : null,
}));
vi.mock("../../../components/book/BookSettingsDialog", () => ({
  BookSettingsDialog: () => null,
}));
vi.mock("../../../components/sync/SyncStatusButton", () => ({
  SyncStatusButton: () => <button type="button">sync</button>,
}));
vi.mock("../../../components/versions/VersionPanel", () => ({
  VersionPanel: () => null,
}));
vi.mock("../../../components/versions/HistoryMenuButton", () => ({
  HistoryMenuButton: () => null,
}));

import { BookEditor } from "@/pages/BookEditor";

const { useShortcuts: useRealShortcuts } =
  await vi.importActual<typeof import("@/lib/shortcuts")>("@/lib/shortcuts");

type ShortcutConfig = Parameters<typeof useRealShortcuts>[0][number];

function enableRealShortcuts(): void {
  mockUseShortcuts.mockImplementation(
    (configs: ShortcutConfig[], options?: Parameters<typeof useRealShortcuts>[1]) =>
      useRealShortcuts(configs, options)
  );
}

describe("BookEditor explicit save failures", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockUseShortcuts.mockReset();
    mockUseShortcuts.mockImplementation(() => undefined);
    mockUpdateChapter.mockReset();
    mockUpdateChapter.mockResolvedValue(undefined);
    mockToastError.mockClear();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("toasts the localized save failure once when the common.save shortcut's save rejects", async () => {
    mockUpdateChapter.mockRejectedValue(new Error("disk full"));
    enableRealShortcuts();
    const user = userEvent.setup();
    render(<BookEditor />);

    const editor = screen.getByRole("textbox", { name: "Editor content" });
    editor.focus();
    await user.keyboard("{Control>}s{/Control}");

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(1));
    expect(mockToastError).toHaveBeenCalledWith(en.editor.saveFailed);
    expect(screen.getByText(en.editor.notSaved)).toBeInTheDocument();
  });

  it("toasts the localized save failure once when the SaveStatus save button's save rejects", async () => {
    mockUpdateChapter.mockRejectedValue(new Error("disk full"));
    const user = userEvent.setup();
    render(<BookEditor />);

    await user.click(screen.getByRole("button", { name: en.common.save }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledTimes(1));
    expect(mockToastError).toHaveBeenCalledWith(en.editor.saveFailed);
    expect(screen.getByText(en.editor.notSaved)).toBeInTheDocument();
  });

  it("shows no error toast when an explicit save succeeds", async () => {
    enableRealShortcuts();
    const user = userEvent.setup();
    render(<BookEditor />);

    const editor = screen.getByRole("textbox", { name: "Editor content" });
    editor.focus();
    await user.keyboard("{Control>}s{/Control}");

    await waitFor(() =>
      expect(mockUpdateChapter).toHaveBeenCalledWith("c1", { content: "<p>x</p>" })
    );
    await waitFor(() => expect(screen.getByText(en.editor.saved)).toBeInTheDocument());
    expect(mockToastError).not.toHaveBeenCalled();
  });
});
