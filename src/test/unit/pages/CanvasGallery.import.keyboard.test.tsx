import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/platform", () => ({
  IS_ANDROID: false,
  IS_TAURI: false,
  IS_DESKTOP: false,
  IS_WEB: false,
  getOS: vi.fn(),
  setLaunchOnStartup: vi.fn(),
}));

const { mockNavigate, canvasState } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  canvasState: {
    canvases: [],
    loadCanvases: vi.fn(() => Promise.resolve()),
    createCanvas: vi.fn(() => Promise.resolve({ id: "c3" })),
    deleteCanvas: vi.fn(),
    renameCanvas: vi.fn(),
    updateCanvas: vi.fn(),
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("@/features/canvas/store", () => ({
  useCanvasStore: (selector: (s: typeof canvasState) => unknown) => selector(canvasState),
}));

vi.mock("@/features/canvas/canvasFileTransfer", () => ({
  exportStoredCanvasFile: vi.fn(),
  importCanvasFile: vi.fn(),
}));

vi.mock("@/components/ui/Toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { CanvasGallery } from "@/pages/CanvasGallery";
import { importCanvasFile } from "@/features/canvas/canvasFileTransfer";
import { toast } from "@/components/ui/Toast";
import { useSettingsStore } from "@/features/settings/store";
import { runCommand } from "@/lib/command-runner";

const importMock = vi.mocked(importCanvasFile);

async function pressImport(key: string) {
  const user = userEvent.setup();
  render(<CanvasGallery />);
  await user.tab();
  const button = screen.getByRole("button", { name: "canvas.importCanvas" });
  expect(button).toHaveFocus();
  await user.keyboard(key);
  return { user, button };
}

describe("CanvasGallery Import by keyboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.setState({ canvasSearch: "", widgetRiskNoticeDismissed: false });
    importMock.mockResolvedValue({ status: "created", id: "c9", hasWidgets: false });
  });

  it.each(["{Enter}", " "])("%s on Import creates one Canvas and opens it", async (key) => {
    await pressImport(key);

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/canvas/c9"));
    expect(importMock).toHaveBeenCalledTimes(1);
    expect(importMock).toHaveBeenCalledWith(canvasState.createCanvas);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each(["not-json", "not-canvas-file", "newer-version", "damaged", "failed"] as const)(
    "explains a file refused as %s and stays in the Gallery",
    async (reason) => {
      importMock.mockResolvedValue({ status: "refused", reason });
      const { button } = await pressImport("{Enter}");

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(`canvas.importRefused.${reason}`)
      );
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(button).toHaveFocus();
    }
  );

  it("says nothing when the picker is dismissed", async () => {
    importMock.mockResolvedValue({ status: "cancelled" });
    const { button } = await pressImport("{Enter}");

    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    expect(toast.error).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each(["{Escape}", "{Enter}"])(
    "warns about Widgets and opens the Canvas once %s closes the notice",
    async (key) => {
      importMock.mockResolvedValue({ status: "created", id: "c9", hasWidgets: true });
      const { user } = await pressImport("{Enter}");

      await screen.findByRole("dialog", { name: "canvas.widgetRiskTitle" });
      expect(mockNavigate).not.toHaveBeenCalled();

      const ok = screen.getByRole("button", { name: "common.ok" });
      for (let step = 0; step < 6 && document.activeElement !== ok; step++) await user.tab();
      expect(ok).toHaveFocus();
      await user.keyboard(key);

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/canvas/c9"));
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    }
  );

  it("skips the Widget notice once it has been dismissed for good", async () => {
    useSettingsStore.setState({ widgetRiskNoticeDismissed: true });
    importMock.mockResolvedValue({ status: "created", id: "c9", hasWidgets: true });
    await pressImport("{Enter}");

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/canvas/c9"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores a second press while a file is being imported, keeping focus", async () => {
    let finish!: (outcome: { status: "cancelled" }) => void;
    importMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const { user, button } = await pressImport("{Enter}");
    await user.keyboard("{Enter}");

    expect(importMock).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();

    await act(async () => finish({ status: "cancelled" }));
    await user.keyboard("{Enter}");
    expect(importMock).toHaveBeenCalledTimes(2);
  });

  it("leaves the author where they went when the Gallery closes before the import ends", async () => {
    let finish!: (outcome: { status: "created"; id: string; hasWidgets: boolean }) => void;
    importMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const user = userEvent.setup();
    const { unmount } = render(<CanvasGallery />);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(importMock).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => finish({ status: "created", id: "c9", hasWidgets: false }));

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("runs from its Command", async () => {
    render(<CanvasGallery />);

    await act(async () => {
      expect(await runCommand("canvas.importCanvas", { source: "palette" })).toBe("ran");
    });

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/canvas/c9"));
  });
});
