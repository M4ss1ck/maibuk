import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { SwitchRow } from "@/components/presentations/SwitchRow";
import { Modal } from "@/components/ui/Modal";
import { browserDesignMeasure } from "@/features/design/scene/svg";
import type { PresentationExportFormat } from "@/features/presentations/export";
import type { PresentationDoc } from "@/features/presentations/types";
import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";

async function saveExport(
  doc: PresentationDoc,
  title: string,
  format: PresentationExportFormat,
  perClick: boolean
) {
  const { exportPresentation } = await import("@/features/presentations/export");
  const result = await exportPresentation(doc, format, browserDesignMeasure, { perClick });
  const filename = `${title.replace(/[/\\]/g, "-")}.${result.ext}`;
  if (IS_WEB) {
    const fs = await getFileSystem();
    fs.downloadFile(filename, result.bytes, result.mimeType);
    return;
  }
  const dialog = await getDialog();
  const filePath = await dialog.save({
    defaultPath: filename,
    filters: [{ name: result.ext.toUpperCase(), extensions: [result.ext] }],
  });
  if (filePath) {
    const fs = await getFileSystem();
    await fs.writeFile(filePath, result.bytes);
  }
}

export interface ExportSlidesDialogProps {
  doc: PresentationDoc;
  title: string;
  onClose: () => void;
}

export function ExportSlidesDialog({ doc, title, onClose }: ExportSlidesDialogProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  const [perClick, setPerClick] = useState(false);

  const run = async (format: PresentationExportFormat) => {
    setState("working");
    try {
      await saveExport(doc, title, format, perClick);
      onClose();
    } catch (error) {
      console.error("Failed to export Presentation:", error);
      setState("failed");
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t("presentations.export.title")}>
      <div className="flex flex-col gap-3">
        <Button autoFocus disabled={state === "working"} onClick={() => void run("pdf")}>
          {t("presentations.export.pdf")}
        </Button>
        <Button variant="secondary" disabled={state === "working"} onClick={() => void run("png")}>
          {t("presentations.export.png")}
        </Button>
        {doc.slides.some((slide) => slide.builds.length > 0) && (
          <SwitchRow
            label={t("presentations.export.perClick")}
            checked={perClick}
            onChange={setPerClick}
          />
        )}
        <p role="status" className="text-sm text-muted-foreground">
          {state === "working"
            ? t("presentations.export.working")
            : state === "failed"
              ? t("presentations.export.failed")
              : ""}
        </p>
      </div>
    </Modal>
  );
}
