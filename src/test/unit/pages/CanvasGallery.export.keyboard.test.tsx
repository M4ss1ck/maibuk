import { render, screen, waitFor } from "@testing-library/react";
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
    canvases: [
      {
        id: "c1",
        title: "Alpha",
        pinned: false,
        doc: { nodes: [], edges: [] },
        updatedAt: 0,
        contentUpdatedAt: 0,
      },
      {
        id: "c2",
        title: "Beta",
        pinned: false,
        doc: { nodes: [], edges: [] },
        updatedAt: 0,
        contentUpdatedAt: 0,
      },
    ],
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
import { exportStoredCanvasFile } from "@/features/canvas/canvasFileTransfer";
import { toast } from "@/components/ui/Toast";
import { useSettingsStore } from "@/features/settings/store";

const exportMock = vi.mocked(exportStoredCanvasFile);

async function tabToButton(
  user: ReturnType<typeof userEvent.setup>,
  row: HTMLElement,
  button: HTMLElement
) {
  row.focus();
  for (let step = 0; step < 12 && document.activeElement !== button; step++) {
    await user.tab();
  }
  expect(button).toHaveFocus();
}

describe("CanvasGallery Export by keyboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.setState({ canvasSearch: "" });
    exportMock.mockResolvedValue("saved");
  });

  it.each(["{Enter}", " "])(
    "%s on a card's Export button exports that canvas once, never opens it",
    async (key) => {
      const user = userEvent.setup();
      render(<CanvasGallery />);

      const rows = await screen.findAllByRole("row");
      const exportButton = (
        await screen.findAllByRole("button", { name: "canvas.exportCanvas" })
      )[0];
      await tabToButton(user, rows[0], exportButton);
      await user.keyboard(key);

      await waitFor(() => expect(exportMock).toHaveBeenCalledTimes(1));
      expect(exportMock).toHaveBeenCalledWith("c1");
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(canvasState.updateCanvas).not.toHaveBeenCalled();
    }
  );

  it("shows the success toast when the canvas is saved", async () => {
    const user = userEvent.setup();
    render(<CanvasGallery />);

    const rows = await screen.findAllByRole("row");
    const exportButton = (await screen.findAllByRole("button", { name: "canvas.exportCanvas" }))[0];
    await tabToButton(user, rows[0], exportButton);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("canvas.exportSuccess"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows the error toast when the export fails", async () => {
    exportMock.mockResolvedValueOnce("failed");
    const user = userEvent.setup();
    render(<CanvasGallery />);

    const rows = await screen.findAllByRole("row");
    const exportButton = (await screen.findAllByRole("button", { name: "canvas.exportCanvas" }))[0];
    await tabToButton(user, rows[0], exportButton);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("canvas.exportFailed"));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows no toast when the save dialog is cancelled", async () => {
    exportMock.mockResolvedValueOnce("cancelled");
    const user = userEvent.setup();
    render(<CanvasGallery />);

    const rows = await screen.findAllByRole("row");
    const exportButton = (await screen.findAllByRole("button", { name: "canvas.exportCanvas" }))[0];
    await tabToButton(user, rows[0], exportButton);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(exportMock).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
