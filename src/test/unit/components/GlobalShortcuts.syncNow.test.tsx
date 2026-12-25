import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";

interface ShortcutConfig {
  id: string;
  onTrigger: () => void;
}

const { mockUseShortcuts } = vi.hoisted(() => ({
  mockUseShortcuts: vi.fn(),
}));

let currentPathname = "/";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: currentPathname }),
  useNavigate: () => vi.fn(),
}));

vi.mock("../../../lib/shortcuts", () => ({
  useShortcuts: mockUseShortcuts,
}));

vi.mock("../../../lib/platform", () => ({
  IS_TAURI: false,
  IS_DESKTOP: false,
  isMac: () => false,
}));

const themeState = { theme: "light", setTheme: vi.fn() };
vi.mock("../../../features/theme", () => ({
  useThemeStore: (selector: (s: typeof themeState) => unknown) => selector(themeState),
}));

vi.mock("../../../features/settings/store", async () => {
  const { DEFAULT_SHORTCUT_SETTINGS } =
    await vi.importActual<typeof import("@/lib/shortcut-resolve")>("@/lib/shortcut-resolve");
  const state = {
    hideKeyboardHints: false,
    setHideKeyboardHints: vi.fn(),
    alwaysOnTop: false,
    setAlwaysOnTop: vi.fn(),
    shortcuts: DEFAULT_SHORTCUT_SETTINGS,
  };
  return {
    useSettingsStore: Object.assign((selector: (s: typeof state) => unknown) => selector(state), {
      getState: () => state,
      setState: vi.fn(),
      subscribe: () => () => {},
    }),
  };
});

let passphrase: string | null = "passphrase";
const syncState = {
  authStatus: "logged-in",
  syncStatus: "idle",
  setPassphrase: (value: string) => {
    passphrase = value;
  },
  syncAll: vi.fn().mockResolvedValue(undefined),
  syncSingleBook: vi.fn().mockResolvedValue(undefined),
  syncSingleNote: vi.fn().mockResolvedValue(undefined),
};
vi.mock("../../../features/sync/store", () => ({
  useSyncStore: Object.assign(() => syncState, {
    getState: () => syncState,
    setState: (partial: object) => Object.assign(syncState, partial),
  }),
}));

let currentNote: { id: string } | null = null;
vi.mock("../../../features/notes", () => ({
  useNoteStore: { getState: () => ({ currentNote }) },
}));

vi.mock("../../../features/sync/crypto", () => ({
  getPassphrase: () => passphrase,
}));

vi.mock("../../components/ShortcutsHelpDialog", () => ({
  ShortcutsHelpDialog: () => null,
}));

const { useConflictStore } = await import("@/features/sync/conflict-store");
const { GlobalShortcuts } = await import("@/components/GlobalShortcuts");

function triggerSyncNow() {
  const calls = mockUseShortcuts.mock.calls;
  const configs = calls[calls.length - 1]?.[0] as ShortcutConfig[];
  const syncShortcut = configs.find((c) => c.id === "global.syncNow");
  if (!syncShortcut) throw new Error("Sync Now shortcut not registered");
  syncShortcut.onTrigger();
}

describe("GlobalShortcuts — context-aware Sync Now", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentPathname = "/";
    currentNote = null;
    passphrase = "passphrase";
    syncState.syncStatus = "idle";
  });

  it("pushes only the current book when in the book editor", () => {
    currentPathname = "/book/book-1";
    render(<GlobalShortcuts />);

    triggerSyncNow();

    expect(syncState.syncSingleBook).toHaveBeenCalledWith(
      "book-1",
      "passphrase",
      expect.any(Function)
    );
    expect(syncState.syncAll).not.toHaveBeenCalled();
  });

  it("pushes only the current note when one is open on the notes page", () => {
    currentPathname = "/notes/note-1";
    currentNote = { id: "note-1" };
    render(<GlobalShortcuts />);

    triggerSyncNow();

    expect(syncState.syncSingleNote).toHaveBeenCalledWith(
      "note-1",
      "passphrase",
      expect.any(Function)
    );
    expect(syncState.syncAll).not.toHaveBeenCalled();
  });

  it("falls back to a full sync on the notes page when no note is open", () => {
    currentPathname = "/notes";
    currentNote = null;
    render(<GlobalShortcuts />);

    triggerSyncNow();

    expect(syncState.syncAll).toHaveBeenCalled();
    expect(syncState.syncSingleNote).not.toHaveBeenCalled();
  });

  it("falls back to a full sync elsewhere", () => {
    currentPathname = "/";
    render(<GlobalShortcuts />);

    triggerSyncNow();

    expect(syncState.syncAll).toHaveBeenCalled();
    expect(syncState.syncSingleBook).not.toHaveBeenCalled();
    expect(syncState.syncSingleNote).not.toHaveBeenCalled();
  });

  it.each([
    ["/book/book-1", "syncSingleBook"],
    ["/notes/note-1", "syncSingleNote"],
    ["/", "syncAll"],
  ] as const)("asks which side wins a conflict on %s", (path, action) => {
    currentPathname = path;
    currentNote = { id: "note-1" };
    render(<GlobalShortcuts />);

    triggerSyncNow();

    const resolver = syncState[action].mock.lastCall?.find((arg) => typeof arg === "function");
    expect(resolver).toBe(useConflictStore.getState().requestConflict);
  });

  it("asks for a missing Passphrase, then syncs the open Note", async () => {
    const user = userEvent.setup();
    passphrase = null;
    currentPathname = "/notes/note-1";
    currentNote = { id: "note-1" };
    render(<GlobalShortcuts />);

    act(() => triggerSyncNow());
    expect(syncState.syncSingleNote).not.toHaveBeenCalled();

    await screen.findByRole("dialog", { name: "sync.enterPassphrase" });
    await user.keyboard("secret{Enter}");
    screen.getByRole("button", { name: "sync.downloadPassphraseBackup" });
    await user.keyboard("{Escape}");

    expect(syncState.syncSingleNote).toHaveBeenCalledWith("note-1", "secret", expect.any(Function));
  });

  it("starts nothing when the Passphrase dialog is dismissed", async () => {
    const user = userEvent.setup();
    passphrase = null;
    render(<GlobalShortcuts />);

    act(() => triggerSyncNow());
    await screen.findByRole("dialog", { name: "sync.enterPassphrase" });
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(syncState.syncAll).not.toHaveBeenCalled();
  });

  it.each(["syncing", "awaiting-confirmation"])("starts no second run while %s", (status) => {
    syncState.syncStatus = status;
    render(<GlobalShortcuts />);

    triggerSyncNow();

    expect(syncState.syncAll).not.toHaveBeenCalled();
  });
});
