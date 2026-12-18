import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const {
  mockGetAuthorDatabase,
  mockPeekAuthorDatabase,
  mockOpenExternal,
  writeClipboard,
  mockSaveBinaryFile,
} = vi.hoisted(() => ({
  mockGetAuthorDatabase: vi.fn(),
  mockPeekAuthorDatabase: vi.fn(),
  mockOpenExternal: vi.fn(async (_url: string) => {}),
  writeClipboard: vi.fn(async (_text: string) => {}),
  mockSaveBinaryFile: vi.fn(
    async (
      _filename: string,
      _bytes: Uint8Array,
      _mimeType: string,
      _filter: { name: string; extensions: string[] }
    ) => true
  ),
}));

vi.mock("@/lib/db", () => ({
  getAuthorDatabase: mockGetAuthorDatabase,
  peekAuthorDatabase: mockPeekAuthorDatabase,
}));

vi.mock("@/lib/platform", () => ({
  IS_WEB: true,
  IS_TAURI: false,
  IS_ANDROID: false,
  IS_DESKTOP: false,
  openExternal: mockOpenExternal,
  getClipboard: vi.fn(async () => ({ writeText: writeClipboard })),
  getOS: vi.fn().mockResolvedValue({ locale: vi.fn().mockResolvedValue("en") }),
  setLaunchOnStartup: vi.fn(),
}));

vi.mock("@/features/export/save-binary-file", () => ({
  saveBinaryFile: mockSaveBinaryFile,
}));

const { DiagnosticsSection } = await import("@/components/settings/DiagnosticsSection");
const { ToastViewport } = await import("@/components/ui/Toast");
const { recordDiagnostic, listDiagnosticEvents, problemReportFileName } = await import(
  "@/features/diagnostics"
);
const { useSettingsStore } = await import("@/features/settings/store");
const { useBoundShortcutStore } = await import("@/lib/bound-shortcuts");
const { COMMANDS } = await import("@/lib/shortcut-registry");
const { default: i18n } = await import("@/i18n");

const ACTION_COMMANDS = [
  "settings.diagnosticsPreview",
  "settings.diagnosticsCopy",
  "settings.diagnosticsSave",
  "settings.diagnosticsReport",
  "settings.diagnosticsClear",
  "settings.diagnosticsWebViewDebugging",
] as const;

function installWebViewDebuggingBridge(enabled = false) {
  const setEnabled = vi.fn();
  const isEnabled = vi.fn(() => enabled);
  (window as { MaibukWebViewDebugging?: unknown }).MaibukWebViewDebugging = {
    isEnabled,
    setEnabled,
  };
  return { isEnabled, setEnabled };
}

let testDb: DatabaseAdapter;

type User = ReturnType<typeof userEvent.setup>;

async function tabTo(user: User, target: HTMLElement): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (document.activeElement === target) return;
    await user.tab();
  }
  expect(document.activeElement).toBe(target);
}

async function activateByKeyboard(user: User, name: string): Promise<HTMLElement> {
  const button = screen.getByRole("button", { name });
  await tabTo(user, button);
  await user.keyboard("{Enter}");
  return button;
}

function renderSection() {
  return render(
    <>
      <DiagnosticsSection />
      <ToastViewport />
    </>
  );
}

async function seedEvent(): Promise<void> {
  await recordDiagnostic({
    kind: "sync-run",
    trigger: "manual",
    scope: "all",
    direction: "bidirectional",
    outcome: "error",
    counts: { pushed: 1, pulled: 0, conflicts: 0, deferred: 0, errors: 1 },
    errorCode: "SYNC_FAILED",
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  useSettingsStore.setState({ diagnosticLogEnabled: true, language: "en" });
  useBoundShortcutStore.setState({ counts: {} });
  mockSaveBinaryFile.mockResolvedValue(true);
  await i18n.changeLanguage("en");
  testDb = await createTestDatabase();
  mockGetAuthorDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
  await seedEvent();
});

afterEach(async () => {
  delete (window as { MaibukWebViewDebugging?: unknown }).MaibukWebViewDebugging;
  await i18n.changeLanguage("en");
});

describe("DiagnosticsSection", () => {
  it("opens the full Problem Report in a dialog by keyboard, and Escape returns focus to Preview", async () => {
    const user = userEvent.setup();
    renderSection();

    const previewButton = await activateByKeyboard(user, "Preview");
    const dialog = await screen.findByRole("dialog", { name: "Problem report" });
    const report = within(dialog).getByText(
      (_content, element) =>
        element?.tagName === "PRE" && (element.textContent?.includes('"kind": "sync-run"') ?? false)
    );
    expect(report.textContent).toContain("SYNC_FAILED");
    expect(report.textContent).toContain('"schemaVersion": 1');

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(previewButton).toHaveFocus());
  });

  it("copies the serialized Problem Report to the clipboard by keyboard and shows a toast", async () => {
    const user = userEvent.setup();
    renderSection();

    await activateByKeyboard(user, "Copy");

    await waitFor(() => expect(writeClipboard).toHaveBeenCalledTimes(1));
    const copied = writeClipboard.mock.calls[0][0];
    const parsed = JSON.parse(copied) as {
      schemaVersion: number;
      events: Array<{ kind: string; errorCode?: string }>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]).toMatchObject({ kind: "sync-run", errorCode: "SYNC_FAILED" });
    await screen.findByText("Problem report copied");
  });

  it("saves the Problem Report as a dated JSON file by keyboard", async () => {
    const user = userEvent.setup();
    renderSection();

    await activateByKeyboard(user, "Save file");

    await waitFor(() => expect(mockSaveBinaryFile).toHaveBeenCalledTimes(1));
    const [filename, bytes, mimeType, filter] = mockSaveBinaryFile.mock.calls[0];
    expect(filename).toBe(problemReportFileName(new Date()));
    expect(filename).toMatch(/^maibuk-problem-report-\d{4}-\d{2}-\d{2}\.json$/);
    expect(mimeType).toBe("application/json");
    expect(filter).toEqual({ name: "JSON", extensions: ["json"] });
    const saved = JSON.parse(new TextDecoder().decode(bytes)) as {
      events: Array<{ kind: string }>;
    };
    expect(saved.events[0]?.kind).toBe("sync-run");
    await screen.findByText("Problem report saved");
  });

  it("opens the GitHub issue URL by keyboard without putting the whole report in it", async () => {
    const user = userEvent.setup();
    renderSection();

    await activateByKeyboard(user, "Report on GitHub");

    await waitFor(() => expect(mockOpenExternal).toHaveBeenCalledTimes(1));
    const url = mockOpenExternal.mock.calls[0][0];
    expect(url.length).toBeLessThan(1800);
    expect(url.startsWith("https://github.com/")).toBe(true);
    const body = decodeURIComponent(url.split("body=")[1] ?? "");
    expect(body).toContain("Problem report");
    expect(body).not.toContain('"schemaVersion"');
    expect(body).not.toContain('"events"');
  });

  it("clears the Diagnostic Log by keyboard and shows a toast", async () => {
    const user = userEvent.setup();
    renderSection();
    expect(await listDiagnosticEvents()).toHaveLength(1);

    await activateByKeyboard(user, "Clear");

    await waitFor(async () => expect(await listDiagnosticEvents()).toEqual([]));
    await screen.findByText("Diagnostic log cleared");
  });

  it("flips diagnosticLogEnabled with Space and records nothing while it is off", async () => {
    const user = userEvent.setup();
    render(<DiagnosticsSection />);
    const toggle = screen.getByRole("switch", { name: "Diagnostic log" });
    expect(useSettingsStore.getState().diagnosticLogEnabled).toBe(true);

    toggle.focus();
    await user.keyboard(" ");
    expect(useSettingsStore.getState().diagnosticLogEnabled).toBe(false);

    const before = (await listDiagnosticEvents()).length;
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "TypeError" });
    expect(await listDiagnosticEvents()).toHaveLength(before);

    await user.keyboard(" ");
    expect(useSettingsStore.getState().diagnosticLogEnabled).toBe(true);
    await recordDiagnostic({ kind: "unhandled-error", source: "error", errorClass: "TypeError" });
    expect(await listDiagnosticEvents()).toHaveLength(before + 1);
  });

  it("hides the Android WebView debugging row without the bridge", () => {
    renderSection();

    expect(screen.queryByRole("switch", { name: "WebView debugging" })).toBeNull();
  });

  it("mirrors the bridge state in the WebView debugging switch on mount", () => {
    installWebViewDebuggingBridge(true);

    renderSection();

    expect(screen.getByRole("switch", { name: "WebView debugging" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("asks before turning WebView debugging on, and Escape or Cancel leaves it off", async () => {
    const user = userEvent.setup();
    const bridge = installWebViewDebuggingBridge();
    renderSection();
    const toggle = screen.getByRole("switch", { name: "WebView debugging" });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    toggle.focus();
    await user.keyboard(" ");
    await screen.findByRole("dialog", { name: "Turn on WebView debugging?" });
    expect(bridge.setEnabled).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(toggle).toHaveFocus());
    expect(bridge.setEnabled).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute("aria-checked", "false");

    await user.keyboard(" ");
    const again = await screen.findByRole("dialog", { name: "Turn on WebView debugging?" });
    within(again).getByRole("button", { name: "Cancel" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bridge.setEnabled).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("turns WebView debugging on after Confirm and off immediately with Space", async () => {
    const user = userEvent.setup();
    const bridge = installWebViewDebuggingBridge();
    renderSection();
    const toggle = screen.getByRole("switch", { name: "WebView debugging" });
    toggle.focus();
    await user.keyboard(" ");

    const dialog = await screen.findByRole("dialog", { name: "Turn on WebView debugging?" });
    within(dialog).getByRole("button", { name: "Turn on debugging" }).focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(bridge.setEnabled).toHaveBeenCalledWith(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toggle).toHaveAttribute("aria-checked", "true");

    await waitFor(() => expect(toggle).toHaveFocus());
    await user.keyboard(" ");
    await waitFor(() => expect(bridge.setEnabled).toHaveBeenLastCalledWith(false));
    expect(bridge.setEnabled.mock.calls).toEqual([[true], [false]]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("binds every Diagnostics action as a Command in the settings context", async () => {
    render(<DiagnosticsSection />);

    await waitFor(() => {
      for (const id of ACTION_COMMANDS) {
        expect(useBoundShortcutStore.getState().counts[id]).toBeGreaterThan(0);
      }
    });
    for (const id of ACTION_COMMANDS) {
      const definition = COMMANDS[id];
      expect(definition.contexts).toEqual(["settings"]);
      expect(definition.defaults).toEqual([]);
    }
  });

  it("shows a localized error toast without the raw error when an action fails", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mockGetAuthorDatabase.mockRejectedValue(new Error("secret database detail"));
      const user = userEvent.setup();
      renderSection();

      await activateByKeyboard(user, "Copy");

      await screen.findByText(/could not be completed/i);
      expect(screen.queryByText(/secret database detail/i)).not.toBeInTheDocument();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
