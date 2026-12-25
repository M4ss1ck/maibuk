import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Download, LayoutTemplate } from "lucide-react";
import { CoverExportDialog } from "@/components/cover-designer/CoverExportDialog";
import { CoverTemplatePicker } from "@/components/cover-designer/CoverTemplatePicker";
import { DesignWorkspace } from "@/components/design/DesignWorkspace";
import { Button, Select } from "@/components/ui";
import { Tooltip } from "@/components/ui/Tooltip";
import { UnsavedChangesGuard } from "@/components/ui/UnsavedChangesGuard";
import { useBookStore } from "@/features/books/store";
import {
  createDesignEditor,
  type DesignAction,
  type DesignEditor,
  type DesignEditorSnapshot,
} from "@/features/design/editor/design-editor";
import { pruneImages } from "@/features/design/image-ingest";
import type { CoverExportFormat } from "@/features/covers/export-v2";
import { createDefaultScene, PRESETS } from "@/features/covers/scene/defaults";
import { openCoverScene } from "@/features/covers/scene/fit-labels";
import { isNewerSceneV2, loadSceneV2 } from "@/features/covers/scene/migrate-v2";
import { withCoverPreset } from "@/features/covers/scene/templates";
import {
  browserDesignMeasure,
  designSceneSvg,
  rasterizeDesignSvg,
} from "@/features/design/scene/svg";
import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";
import { useShortcuts } from "@/lib/shortcuts";

const DEFAULT_PRESET = "6x9";
const FALLBACK_DOC = createDefaultScene(DEFAULT_PRESET).doc;
const EMPTY_SNAPSHOT = createDesignEditor(loadSceneV2(null, FALLBACK_DOC)).getSnapshot();

function subscribeNoop(): () => void {
  return () => {};
}

function getEmptySnapshot(): DesignEditorSnapshot {
  return EMPTY_SNAPSHOT;
}

export function CoverDesigner() {
  const { t } = useTranslation();
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();

  const { currentBook: storeBook, loadBook, updateBook } = useBookStore();
  const currentBook = storeBook?.id === bookId ? storeBook : null;
  const [editor, setEditor] = useState<DesignEditor | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const subscribe = editor?.subscribe ?? subscribeNoop;
  const snapshot = useSyncExternalStore(subscribe, editor?.getSnapshot ?? getEmptySnapshot);
  const readOnly = isNewerSceneV2(snapshot.scene);

  useEffect(() => {
    if (bookId) void loadBook(bookId);
  }, [bookId, loadBook]);

  useEffect(() => {
    if (!currentBook || editor !== null) return;
    const scene = openCoverScene(currentBook.coverData, FALLBACK_DOC, browserDesignMeasure);
    if (scene.layers.length === 0 && !isNewerSceneV2(scene)) setPickerOpen(true);
    setEditor(createDesignEditor(scene));
  }, [currentBook, editor]);

  const doc = snapshot.scene.doc;

  const dispatch = useCallback(
    (action: DesignAction) => {
      if (editor === null || readOnly) return;
      editor.dispatch(action);
    },
    [editor, readOnly]
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (readOnly || bookId === undefined || editor === null) return false;
    setIsSaving(true);
    try {
      const scene = pruneImages(editor.getSnapshot().scene);
      const coverData = JSON.stringify(scene);
      const coverImagePath = await rasterizeDesignSvg(
        designSceneSvg(scene, browserDesignMeasure),
        scene.doc.width,
        scene.doc.height
      );
      await updateBook(bookId, { coverData, coverImagePath });
      editor.markSaved();
      return true;
    } catch (error) {
      console.error("Failed to save cover:", error);
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [bookId, updateBook, readOnly, editor]);

  const handleExport = useCallback(
    async (format: CoverExportFormat, dpi: number) => {
      if (editor === null) throw new Error("The Cover editor is not ready");
      const { exportCover } = await import("@/features/covers/export-v2");
      const result = await exportCover(
        pruneImages(editor.getSnapshot().scene),
        { format, dpi },
        browserDesignMeasure
      );
      const filename = `${currentBook?.title || "cover"}.${result.ext}`;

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
    },
    [editor, currentBook?.title]
  );

  const handleBack = useCallback(() => {
    navigate(`/book/${bookId}`);
  }, [navigate, bookId]);

  const openTemplates = useCallback(() => {
    if (!readOnly) setPickerOpen(true);
  }, [readOnly]);

  const openExport = useCallback(() => setExportOpen(true), []);

  useShortcuts([
    {
      id: "coverDesigner.templates",
      onTrigger: openTemplates,
    },
    {
      id: "common.save",
      onTrigger: () => void handleSave(),
      allowInInput: true,
    },
    {
      id: "coverDesigner.export",
      onTrigger: openExport,
    },
  ]);

  if (!currentBook) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    );
  }

  const templatesButton = (
    <Tooltip content={t("cover.templates")}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("cover.templates")}
        disabled={readOnly}
        onClick={openTemplates}
        data-tutorial="cover-designer.templates"
      >
        <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
  const sizeSelect = (
    <div data-tutorial="cover-designer.size">
      <Select
        variant="chip-inline"
        ariaLabel={t("cover.sizePreset")}
        value={doc.presetId ?? DEFAULT_PRESET}
        onChange={(id) => dispatch({ type: "replace", scene: withCoverPreset(snapshot.scene, id) })}
        options={PRESETS.map((preset) => ({ value: preset.id, label: preset.name }))}
        isDisabled={readOnly}
      />
    </div>
  );
  const exportButton = (
    <Tooltip content={t("cover.export")}>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("cover.export")}
        onClick={openExport}
        data-tutorial="cover-designer.export"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
  const saveButton = (
    <Button
      variant="secondary"
      size="sm"
      disabled={!snapshot.dirty || isSaving || readOnly}
      onClick={() => void handleSave()}
    >
      {isSaving ? t("common.loading") : snapshot.dirty ? t("cover.saveCover") : t("cover.saved")}
    </Button>
  );

  return (
    <main data-owns-arrows className="relative h-full min-h-0 w-full overflow-hidden @container">
      <h1 data-route-heading className="sr-only">
        {t("cover.title")}
      </h1>

      {readOnly && (
        <div
          role="status"
          className="absolute left-1/2 top-14 z-20 max-w-[calc(100%-6rem)] -translate-x-1/2 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground shadow-lg"
        >
          {t("cover.newerVersionReadOnly")}
        </div>
      )}

      <DesignWorkspace
        editor={editor}
        readOnly={readOnly}
        title={currentBook.title}
        onBack={handleBack}
        testIdPrefix="cover"
        layersTutorial="cover-designer.layers cover-designer.labels cover-designer.pictures"
        controls={
          <>
            {templatesButton}
            {sizeSelect}
            {exportButton}
            {saveButton}
          </>
        }
      />

      <CoverExportDialog
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        doc={doc}
        onExport={handleExport}
      />

      <CoverTemplatePicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        presetId={doc.presetId ?? DEFAULT_PRESET}
        title={currentBook.title}
        author={currentBook.authorName ?? ""}
        hasLayers={snapshot.scene.layers.length > 0}
        onApply={(scene) => dispatch({ type: "replace", scene })}
      />

      <UnsavedChangesGuard dirty={snapshot.dirty} onSave={handleSave} />
    </main>
  );
}
