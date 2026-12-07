import { useEffect, useState } from "react";
import {
  Input as AriaInput,
  Label as AriaLabel,
  NumberField as AriaNumberField,
} from "react-aria-components";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import {
  type CoverExportFormat,
  MIN_EXPORT_DPI,
  clampCoverDpi,
  coverExportSize,
  maxCoverDpi,
} from "@/features/covers/export-v2";
import type { CoverDoc } from "@/features/covers/scene/schema";

interface CoverExportDialogProps {
  isOpen: boolean;
  onClose(): void;
  doc: CoverDoc;
  onExport(format: CoverExportFormat, dpi: number): Promise<void>;
}

const FORMATS = [
  { value: "png", labelKey: "cover.svg.formatPng" },
  { value: "jpeg", labelKey: "cover.svg.formatJpeg" },
  { value: "pdf", labelKey: "cover.svg.formatPdf" },
  { value: "svg", labelKey: "cover.svg.formatSvg" },
] as const satisfies readonly { value: CoverExportFormat; labelKey: string }[];

/** Exports the SVG designer's current Cover at a DPI the canvas can encode. */
export function CoverExportDialog({ isOpen, onClose, doc, onExport }: CoverExportDialogProps) {
  const { t } = useTranslation();
  const [format, setFormat] = useState<CoverExportFormat>("png");
  const [dpi, setDpi] = useState(MIN_EXPORT_DPI);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dpiLimit = maxCoverDpi(doc);

  useEffect(() => {
    if (!isOpen) return;
    setFormat("png");
    setDpi(Math.min(300, maxCoverDpi(doc)));
    setBusy(false);
    setFailed(false);
  }, [isOpen, doc]);

  const save = async () => {
    setFailed(false);
    setBusy(true);
    try {
      await onExport(format, clampCoverDpi(doc, dpi));
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const size = coverExportSize(doc, clampCoverDpi(doc, dpi));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("cover.export")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy}>
            {t("cover.svg.exportSave")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span aria-hidden="true" className="text-sm font-medium">
            {t("cover.svg.exportFormat")}
          </span>
          <Select
            ariaLabel={t("cover.svg.exportFormat")}
            value={format}
            onChange={setFormat}
            options={FORMATS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
            isDisabled={busy}
          />
        </div>
        {format !== "svg" && (
          <>
            <AriaNumberField
              value={dpi}
              onChange={setDpi}
              minValue={MIN_EXPORT_DPI}
              maxValue={dpiLimit}
              step={1}
              isDisabled={busy}
              className="w-full"
            >
              <AriaLabel className="block text-sm font-medium mb-1.5">
                {t("cover.svg.exportDpi")}
              </AriaLabel>
              <AriaInput className="w-full px-3 py-2 border rounded-lg bg-background text-foreground border-border focus:border-primary focus:ring-primary focus:outline-none focus:ring-2 focus:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50" />
            </AriaNumberField>
            <p className="text-sm text-muted-foreground">
              {t("cover.svg.exportSize", { width: size.widthPx, height: size.heightPx })}
            </p>
          </>
        )}
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("cover.svg.exportFailed")}
          </p>
        )}
      </div>
    </Modal>
  );
}
