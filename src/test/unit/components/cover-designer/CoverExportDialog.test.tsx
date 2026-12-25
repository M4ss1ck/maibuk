import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { CoverExportDialog } from "@/components/cover-designer/CoverExportDialog";
import { maxCoverDpi } from "@/features/covers/export-v2";
import type { DesignDoc } from "@/features/design/scene/paint-types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { width?: number; height?: number }) =>
      key === "cover.svg.exportSize" ? `${options?.width} × ${options?.height}` : key,
    i18n: { language: "en" },
  }),
}));

type DialogProps = ComponentProps<typeof CoverExportDialog>;

const DOC: DesignDoc = { width: 1800, height: 2700, dpi: 300, bleed: 0, safeMargin: 40 };

function mount(overrides: Partial<DialogProps> = {}) {
  const onClose = vi.fn();
  const onExport = vi.fn().mockResolvedValue(undefined);
  render(
    <CoverExportDialog isOpen onClose={onClose} doc={DOC} onExport={onExport} {...overrides} />
  );
  return { onClose, onExport };
}

function saveButton(): HTMLElement {
  return screen.getByRole("button", { name: "cover.svg.exportSave" });
}

async function chooseFormat(user: ReturnType<typeof userEvent.setup>, label: string) {
  const trigger = screen.getByRole("button", { name: /cover\.svg\.exportFormat/ });
  trigger.focus();
  await user.keyboard("{Enter}");
  const listbox = await screen.findByRole("listbox");
  within(listbox).getByRole("option", { name: label }).focus();
  await user.keyboard("{Enter}");
}

async function setDpi(user: ReturnType<typeof userEvent.setup>, value: string) {
  const field = screen.getByLabelText("cover.svg.exportDpi");
  field.focus();
  await user.clear(field);
  await user.type(field, value);
  await user.tab();
}

describe("CoverExportDialog", () => {
  it("exports the chosen JPEG at a typed DPI by keyboard and shows its pixel size", async () => {
    const user = userEvent.setup();
    const { onClose, onExport } = mount();

    await chooseFormat(user, "cover.svg.formatJpeg");
    await setDpi(user, "600");
    expect(screen.getByText("3600 × 5400")).toBeInTheDocument();

    saveButton().focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onExport).toHaveBeenCalledWith("jpeg", 600));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("clamps a DPI above the canvas limit and one below the minimum when exporting", async () => {
    const user = userEvent.setup();
    const { onExport } = mount();

    await setDpi(user, "5000");
    saveButton().focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(onExport).toHaveBeenCalledWith("png", maxCoverDpi(DOC)));

    await setDpi(user, "10");
    saveButton().focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(onExport).toHaveBeenCalledWith("png", 72));
  });

  it("hides the DPI field and pixel size for SVG", async () => {
    const user = userEvent.setup();
    mount();

    await chooseFormat(user, "cover.svg.formatSvg");

    expect(screen.queryByLabelText("cover.svg.exportDpi")).not.toBeInTheDocument();
    expect(screen.queryByText(/×/)).not.toBeInTheDocument();
  });

  it("shows a localized alert and stays open when the export is rejected", async () => {
    const user = userEvent.setup();
    const { onClose, onExport } = mount();
    onExport.mockRejectedValueOnce(new Error("refused"));

    saveButton().focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("cover.svg.exportFailed");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
