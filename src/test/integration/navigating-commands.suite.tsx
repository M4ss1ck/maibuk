import { render, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { createMemoryRouter, RouterProvider, useLocation, useNavigate } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { mockVirtualizerLayout } from "@/test/support/virtualizer-layout";

const { authorDb, platform } = vi.hoisted(() => ({
  authorDb: { current: null as DatabaseAdapter | null },
  platform: { desktop: true },
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  get IS_DESKTOP() {
    return platform.desktop;
  },
  createDatabase: vi.fn(async () => authorDb.current),
  createBackup: vi.fn(async () => ({
    listBackups: async () => [],
    listBackupsPage: async () => ({
      entries: [],
      totalCount: 0,
      totalSizeBytes: 0,
      page: 1,
      pageSize: 10,
    }),
  })),
  isLaunchOnStartupEnabled: vi.fn(async () => false),
  setLaunchOnStartup: vi.fn(async () => undefined),
}));

vi.mock("@/lib/metrics/MetricsService", () => ({
  metricsService: {
    init: vi.fn(async () => undefined),
    recordEvents: vi.fn(),
    markActive: vi.fn(),
    endSession: vi.fn(),
    discardSession: vi.fn(),
    flushNow: vi.fn(async () => undefined),
    getAggregate: vi.fn(async () => ({})),
    shutdown: vi.fn(),
  },
}));

vi.mock("@/features/releases/release-check", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/releases/release-check")>()),
  installReleaseCheck: () => () => {},
}));

vi.mock("@/features/backup/lifecycle", () => ({
  hasLaunchBackupSettled: vi.fn(() => false),
  onLaunchBackupSettled: vi.fn(() => () => {}),
  scheduleDailyBackup: vi.fn(),
  runBackgroundBackup: vi.fn(async () => undefined),
  createDailyBackup: vi.fn(async () => undefined),
}));

const dictationRuntime = vi.hoisted(() => ({
  getDictation: vi.fn(),
}));

vi.mock("@/features/dictation/runtime", () => ({
  getDictation: dictationRuntime.getDictation,
  resetDictationForTests: vi.fn(),
}));

dictationRuntime.getDictation.mockImplementation(async () => ({
  session: {
    toggle: vi.fn(async () => {}),
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setLanguage: vi.fn(async () => {}),
    getSnapshot: () => ({ status: "idle" }),
  },
  host: { start: vi.fn(async () => {}), load: vi.fn(async () => {}) },
  install: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  cancelInstall: vi.fn(),
  setNotifier: vi.fn(),
  stats: {
    summary: () => ({
      lines: 0,
      medianLatencyMs: null,
      medianInterpreterMs: null,
      maxInterpreterMs: null,
      spokenPunctuationCount: 0,
      scratchCount: 0,
      voiceCommandCount: 0,
      voiceCommandUnavailableCount: 0,
      voiceCommandRefusedCount: 0,
    }),
  },
}));

vi.mock("@/components/settings/MetricsSection", () => ({
  MetricsSection: () => <h2>Metrics</h2>,
}));
vi.mock("@/components/settings/BackupSection", () => ({
  BackupSection: () => <h2>Backups</h2>,
}));
vi.mock("@/components/settings/AsciiBanner", () => ({ AsciiBanner: () => null }));
vi.mock("@/components/settings/AsciiFieldBackground", () => ({ AsciiFieldBackground: () => null }));

vi.mock("@xyflow/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xyflow/react")>()),
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => children,
  ReactFlow: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="react-flow">{children}</div>
  ),
  useReactFlow: () => ({
    fitView: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    screenToFlowPosition: (point: { x: number; y: number }) => point,
    flowToScreenPosition: (point: { x: number; y: number }) => point,
    getZoom: () => 1,
    getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    setViewport: vi.fn(),
  }),
  useViewport: () => ({ x: 0, y: 0, zoom: 1 }),
  useViewportStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ transform: [0, 0, 1], width: 800, height: 600 }),
  useReactFlowStoreApi: () => {
    const store = {
      getState: () => ({ transform: [0, 0, 1], width: 800, height: 600 }),
      subscribe: () => () => {},
    };
    return { viewportStore: store, nodesStore: store };
  },
  ViewportPortal: ({ children }: { children: React.ReactNode }) => children,
}));

Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const App = (await import("@/App")).default;
const { closeDatabase } = await import("@/lib/db");
const { createBookRow } = await import("@/features/books/write");
const { createNoteRow } = await import("@/features/notes/write");
const { createCanvasRow } = await import("@/features/canvas/write");
const librarySwitch = await import("@/features/tutorial/library-switch");
const { useTutorialStore, EMPTY_TUTORIAL_PROGRESS } = await import("@/features/tutorial");
const { useSettingsStore } = await import("@/features/settings/store");
const { useBookStore } = await import("@/features/books/store");
const { useNoteStore } = await import("@/features/notes/store");
const { useCanvasStore } = await import("@/features/canvas/store");
const { useEphemeralStore } = await import("@/features/ephemeral/store");
const { useBoundShortcutStore } = await import("@/lib/bound-shortcuts");
const { useModalStore } = await import("@/components/ui/modal-store");
const { COMMANDS, getCommand } = await import("@/lib/shortcut-registry");
import type { CommandId } from "@/lib/shortcut-registry";
const { runCommand } = await import("@/lib/command-runner");
const { resetSyncEngineForTests } = await import("@/features/sync/sync-engine");
const { resetAutoSyncForTests } = await import("@/features/sync/auto-sync");
const { registerPluginContributions } = await import("@/features/plugins/contributions");
const { readPluginManifest } = await import("@/features/plugins/runtime");
const { removePluginApproval, savePluginApproval } = await import("@/features/plugins/approvals");
const { setPluginLifecycleInstance } = await import("@/features/plugins/lifecycle-instance");
const { useSettingsRevealStore } = await import("@/features/settings/settings-reveal-store");
const { pluginFolder } = await import("@/test/support/plugin-fixtures");
import type { PluginLifecycle } from "@/features/plugins/types";

let path = "/";
const pathLog: string[] = [];
let navigateTo: (to: string) => void = () => {};
function LocationProbe() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    path = pathname;
    if (pathLog.at(-1) !== pathname) pathLog.push(pathname);
  }, [pathname]);
  const navigate = useNavigate();
  navigateTo = (to: string) =>
    navigate(to, to === STOPPED_PLUGIN_PAGE ? { state: PLUGIN_PAGE_RETURN } : undefined);
  return null;
}

function renderApp(initialPath = "/") {
  path = initialPath;
  return render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: "*",
            element: (
              <>
                <App />
                <LocationProbe />
              </>
            ),
          },
        ],
        { initialEntries: [initialPath] }
      )}
    />
  );
}

async function settleOn(screenPath: string) {
  await waitFor(() => expect(path).toBe(screenPath));
  await waitFor(() => expect(document.querySelector("[data-route-heading]")).not.toBeNull());
  await waitFor(() =>
    expect(Object.keys(useBoundShortcutStore.getState().counts).length).toBeGreaterThan(0)
  );
}

async function closeLeftoverDialogs() {
  for (let i = 0; i < 5; i++) {
    const { modalIds, closers } = useModalStore.getState();
    if (modalIds.length === 0) return;
    const topmost = modalIds[modalIds.length - 1];
    const close = closers[topmost];
    if (!close) break;
    close();
    await waitFor(() => expect(useModalStore.getState().modalIds).not.toContain(topmost));
  }
  const { modalIds } = useModalStore.getState();
  if (modalIds.length > 0) {
    useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
  }
}

const SKIP: Partial<Record<CommandId, string>> = {
  "bookList.importEpub": "opens the native file picker",
  "bookList.downloadApp": "opens the download page in a browser tab",
  "bookEditor.importFiles": "opens the native file picker",
  "editor.insertImage": "opens the file chooser",
  "editor.exportMarkdown": "saves a file through the native dialog",
  "editor.exportPdf": "saves a file through the native dialog",
  "editor.exportImage": "saves a file through the native dialog",
  "canvas.importCanvas": "opens the native file picker",
  "canvas.exportCanvas": "saves a file through the native dialog",
  "global.syncNow": "starts a network sync run",
  "global.toggleAlwaysOnTop": "calls the desktop window control",
  "global.startTutorial": "starts a Tutorial run, which would gate every later run",
  "dictation.toggle": "needs the microphone and a downloaded model",
  "dictation.cycleLanguage": "needs the dictation runtime",
  "chapterItem.delete": "destructive: deletes the seeded chapter",
  "noteItem.delete": "destructive: deletes the seeded note",
  "canvasNode.delete": "destructive: deletes canvas content",
  "editor.spellCheck": "toggles the spellcheck worker, which jsdom does not have",
  "pluginPage.tryAgain": "starts the Plugin again, a side effect no test may trigger",
};

const GOTO_TARGET: Partial<Record<CommandId, string>> = {
  "global.gotoProjects": "/",
  "global.gotoNotes": "/notes",
  "global.gotoCanvas": "/canvas",
  "global.gotoPresentations": "/presentations",
  "global.gotoEphemeral": "/ephemeral",
  "global.gotoMetrics": "/metrics",
  "global.gotoSettings": "/settings",
  "global.openPluginsSettings": "/settings",
};

const IN_PLACE: Partial<Record<CommandId, (screen: string) => string | null>> = {
  "notes.newNote": (screen) =>
    screen.startsWith("/notes/") ? "swaps the open note without navigating" : null,
};

const STOPPED_PLUGIN_PAGE = "/plugin/sample/report";
const PLUGIN_PAGE_RETURN = { returnTo: "/", returnLabel: "Library" };

const SKIP_ON_SCREEN: Partial<Record<string, Partial<Record<CommandId, string>>>> = {
  [STOPPED_PLUGIN_PAGE]: {
    "focus.activate": "presses the focused Plugin settings button, which navigates",
    "focus.toggle": "presses Space on the focused Plugin settings button, which navigates",
  },
};

function installStoppedPluginPage(): () => void {
  const folder = pluginFolder(
    {},
    {
      id: "sample",
      name: "Sample",
      platforms: ["desktop", "web"],
      contributes: {
        commands: [{ id: "open", label: "Open report", contexts: ["global"], navigates: true }],
        pages: [{ id: "report", title: "Sample report", command: "open" }],
      },
    }
  );
  const parsed = readPluginManifest(folder);
  if (!parsed.ok) throw new Error("fixture manifest is invalid");
  const unregister = registerPluginContributions({ manifest: parsed.manifest, folder });
  savePluginApproval({
    pluginId: "sample",
    pinnedHash: "h1:test",
    granted: [],
    enabled: true,
    approvedVersion: "",
    approvedPermissions: { required: [], optional: [] },
    approvedFiles: {},
  });
  setPluginLifecycleInstance({
    state: (pluginId: string) =>
      pluginId === "sample" ? { status: "stopped", reason: "crashed", refusal: null } : null,
    runtime: () => null,
    launchRefusal: () => null,
    launchScanned: () => true,
    onLaunchScanned: () => () => {},
    subscribe: () => () => {},
    surfaceReached: () => {},
    surfaceLeft: () => {},
    start: async () => ({ ok: false, refusal: { code: "not-installed" } }),
    installed: () => [],
    stop: () => {},
    dispose: () => {},
  } as unknown as PluginLifecycle);
  return () => {
    unregister();
    setPluginLifecycleInstance(null);
    removePluginApproval("sample");
    useSettingsRevealStore.getState().clearRow();
  };
}

let restoreVirtualizerLayout: () => void = () => {};
beforeAll(() => {
  restoreVirtualizerLayout = mockVirtualizerLayout();
});
afterAll(() => restoreVirtualizerLayout());

beforeEach(async () => {
  await closeDatabase();
  librarySwitch.resetLibrarySwitchForTests();
  resetSyncEngineForTests();
  resetAutoSyncForTests();
  authorDb.current = await createTestDatabase();
  platform.desktop = true;
  localStorage.clear();
  const i18n = (await import("@/i18n")).default;
  await i18n.changeLanguage("en");
  useTutorialStore.setState({ progress: EMPTY_TUTORIAL_PROGRESS, status: "idle", run: null });
  useSettingsStore.setState({
    lastPath: null,
    lastNoteId: null,
    autoSync: false,
    spellCheckEnabled: false,
  });
  useBookStore.setState({ books: [], currentBook: null, error: null });
  useNoteStore.setState({ notes: [], currentNote: null, error: null });
  useCanvasStore.setState({ canvases: [] });
  useEphemeralStore.setState({ content: "", wordCount: 0 });
  useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
});

const exercised = new Set<CommandId>();
const seen = new Set<CommandId>();

const SCREENS: {
  name: string;
  path: (ids: { book: string; note: string; canvas: string }) => string;
}[] = [
  { name: "Books", path: () => "/" },
  { name: "Notes", path: () => "/notes" },
  { name: "a Note", path: ({ note }) => `/notes/${note}` },
  { name: "Canvases", path: () => "/canvas" },
  { name: "a Canvas", path: ({ canvas }) => `/canvas/${canvas}` },
  { name: "Ephemeral", path: () => "/ephemeral" },
  { name: "Presentations", path: () => "/presentations" },
  { name: "Settings", path: () => "/settings" },
  { name: "a Book", path: ({ book }) => `/book/${book}` },
  { name: "a stopped Plugin page", path: () => STOPPED_PLUGIN_PAGE },
];
const CASES = SCREENS.flatMap((screen) =>
  (["flagged", "unflagged"] as const).map((kind) => ({ ...screen, kind }))
);

export function describeNavigatingCommands(kind: "flagged" | "unflagged") {
  describe("navigating Commands (issue #319)", { concurrent: false }, () => {
    it.each(CASES.filter((testCase) => testCase.kind === kind))(
      "a run of a $kind Command on $name changes the route iff it is flagged navigates",
      async ({ path: screenPath, kind }) => {
        const book = await createBookRow({ title: "Nav Book", authorName: "Nav Author" }, "local");
        const note = await createNoteRow({ title: "Nav Note", bookId: null }, "local");
        const canvas = await createCanvasRow({ title: "Nav Canvas" }, "local");
        const screen = screenPath({ book: book.id, note: note.id, canvas: canvas.id });
        const undoStoppedPluginPage =
          screen === STOPPED_PLUGIN_PAGE ? installStoppedPluginPage() : null;
        if (undoStoppedPluginPage !== null) onTestFinished(undoStoppedPluginPage);
        renderApp("/");

        navigateTo(screen);
        await settleOn(screen);
        if (screen === "/ephemeral") {
          useEphemeralStore.setState({ content: "<p>draft</p>", wordCount: 1 });
          await waitFor(() =>
            expect(useBoundShortcutStore.getState().counts["ephemeral.createNote"]).toBeGreaterThan(
              0
            )
          );
        }
        if (screen === STOPPED_PLUGIN_PAGE) {
          await waitFor(() =>
            expect(
              useBoundShortcutStore.getState().counts["pluginPage.openSettings"]
            ).toBeGreaterThan(0)
          );
        }
        const bound = Object.keys(useBoundShortcutStore.getState().counts) as CommandId[];

        let negatives: { id: CommandId; mark: number }[] = [];
        const judgeNegatives = async () => {
          if (negatives.length === 0) return;
          const windowsEnd = pathLog.length;
          const witnessTo = path === "/notes" ? "/" : "/notes";
          const witnessId: CommandId =
            witnessTo === "/" ? "global.gotoProjects" : "global.gotoNotes";
          await runCommand(witnessId, { source: "palette" });
          await waitFor(() => expect(path).toBe(witnessTo));
          const moves = negatives.flatMap((negative, index) => {
            const end = negatives[index + 1]?.mark ?? windowsEnd;
            return pathLog.slice(negative.mark, end).map((to) => `${negative.id} -> ${to}`);
          });
          const judged = negatives.map((negative) => negative.id).join(", ");
          negatives = [];
          expect(moves, `non-navigating Commands (${judged}) on ${screen} moved the route`).toEqual(
            []
          );
          navigateTo(screen);
          await settleOn(screen);
        };
        for (const id of bound) {
          const skipReason = SKIP[id] ?? SKIP_ON_SCREEN[screen]?.[id];
          if (skipReason) continue;
          if ((getCommand(id).navigates === true) !== (kind === "flagged")) continue;
          if (GOTO_TARGET[id] === path) continue;
          if (id === "ephemeral.createNote") {
            useEphemeralStore.setState({ content: "<p>draft</p>", wordCount: 1 });
            await waitFor(() =>
              expect(
                useBoundShortcutStore.getState().counts["ephemeral.createNote"]
              ).toBeGreaterThan(0)
            );
          }
          if (!(useBoundShortcutStore.getState().counts[id] ?? 0)) continue;
          seen.add(id);
          const before = path;
          const inPlaceReason = IN_PLACE[id]?.(screen);
          if (getCommand(id).navigates === true && !inPlaceReason) await judgeNegatives();
          const mark = pathLog.length;
          const outcome = await runCommand(id, { source: "palette" });
          if (getCommand(id).navigates === true && !inPlaceReason) {
            await waitFor(() =>
              expect(
                path,
                `${id} on ${screen}: route stayed ${before}, navigates=true, outcome=${outcome}`
              ).not.toBe(before)
            );
            const after = path;
            if (outcome === "ran") exercised.add(id);
            if (after !== before) {
              navigateTo(screen);
              await settleOn(screen);
            }
          } else {
            negatives.push({ id, mark });
          }
          await closeLeftoverDialogs();
        }

        await judgeNegatives();
      }
    );

    if (kind === "flagged") {
      it("ran every flagged Command on some screen", () => {
        const flagged = (Object.keys(COMMANDS) as CommandId[]).filter(
          (id) => getCommand(id).navigates === true
        );
        for (const id of flagged) {
          expect(exercised.has(id) || seen.has(id), `${id} was never exercised`).toBe(true);
          expect(exercised, `${id} never ran`).toContain(id);
        }
      });
    }
  });
}
