import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { CircleHelp, Play, Save, Sparkles, WrapText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal, Tooltip } from "@/components/ui";
import { SpinnerIcon, XIcon } from "@/components/icons";
import {
  loadCodeMirrorTheme,
  useCodeMirror,
  type CodeMirrorHandle,
} from "@/components/editor/useCodeMirror";
import { useDebouncedCallback } from "@/hooks/useAutoSave";
import { useSettingsStore } from "@/features/settings/store";
import { useThemeStore } from "@/features/theme/store";
import { useShortcuts } from "@/lib/shortcuts";
import { useCanvasStore } from "@/features/canvas/store";
import type { WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";
import { findWidgetParts, readWidgetPart, writeWidgetPart } from "@/features/canvas/widget-split";

const PERMISSIONS = ["network", "forms", "modals", "popups", "downloads"] as const;

type WidgetCodeTab = "html" | "css" | "js" | "raw";

const CODE_TABS: readonly WidgetCodeTab[] = ["html", "css", "js", "raw"];

const TAB_LABELS = {
  html: "canvas.widgetCodeHtml",
  css: "canvas.widgetCodeCss",
  js: "canvas.widgetCodeJs",
  raw: "canvas.widgetCodeRaw",
} as const;

const TAB_LANGUAGES: Record<WidgetCodeTab, "html" | "css" | "javascript"> = {
  html: "html",
  css: "css",
  js: "javascript",
  raw: "html",
};

const TAB_CLASS =
  "cursor-pointer rounded-md px-3 py-1 pointer-coarse:py-2 text-sm font-medium outline-none transition-colors text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary data-[selected]:bg-card data-[selected]:text-foreground data-[selected]:shadow-sm";

/** The panel opens for one Widget; the outer component unmounts its editor on close. */
export function WidgetCodePanel() {
  const nodeId = useCanvasStore((state) => state.widgetCodeNodeId);
  const node = useCanvasStore((state) =>
    state.doc.nodes.find((candidate) => candidate.id === state.widgetCodeNodeId)
  );

  useEffect(() => {
    if (nodeId !== null && node === undefined) useCanvasStore.getState().closeWidgetCode();
  }, [nodeId, node]);

  if (nodeId === null || node === undefined || node.kind !== "widget") return null;
  return <CodeView key={nodeId} nodeId={nodeId} node={node} />;
}

function CodeView({ nodeId, node }: { nodeId: string; node: WidgetCanvasNode }) {
  const { t } = useTranslation();
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const draftRef = useRef(node.html);
  const cmHandleRef = useRef<CodeMirrorHandle | null>(null);
  const [cmHandle, setCmHandle] = useState<CodeMirrorHandle | null>(null);
  const [selectedTab, setSelectedTab] = useState<WidgetCodeTab>("html");

  const onHandle = useCallback((handle: CodeMirrorHandle | null) => {
    cmHandleRef.current = handle;
    setCmHandle(handle);
  }, []);

  const onTabChange = useCallback((key: string | number) => {
    setSelectedTab(String(key) as WidgetCodeTab);
    cmHandleRef.current = null;
    setCmHandle(null);
  }, []);

  const preview = useCallback(
    (html: string) => {
      useCanvasStore.getState().previewWidgetHtml(nodeId, html);
    },
    [nodeId]
  );

  const debouncedPreview = useDebouncedCallback(preview, 600);

  const onDraft = useCallback(
    (content: string) => {
      draftRef.current = content;
      setDirty(content !== node.html);
      debouncedPreview(content);
    },
    [debouncedPreview, node.html]
  );

  const run = useCallback(() => {
    debouncedPreview.cancel();
    preview(draftRef.current);
  }, [debouncedPreview, preview]);

  useEffect(() => {
    if (node.html === draftRef.current) setDirty(false);
  }, [node.html]);

  const save = useCallback(() => {
    debouncedPreview.cancel();
    useCanvasStore.getState().updateWidgetNode(nodeId, { html: draftRef.current });
    setDirty(false);
  }, [debouncedPreview, nodeId]);

  useShortcuts([
    // Mod+Enter belongs to the code editor (editor.followLink has it on the Canvas route).
    { id: "canvas.runWidgetCode", onTrigger: run, allowInInput: true },
    { id: "common.save", onTrigger: save, allowInInput: true },
  ]);

  const close = useCallback(() => {
    useCanvasStore.getState().previewWidgetHtml(nodeId, null);
    useCanvasStore.getState().closeWidgetCode();
  }, [nodeId]);

  const requestClose = useCallback(() => {
    if (dirty) setConfirmClose(true);
    else close();
  }, [close, dirty]);

  const title = useMemo(() => widgetTitle(node.html), [node.html]);

  return (
    <aside
      data-focus-pane="widget-code"
      aria-label={t("canvas.widgetCode")}
      className="absolute inset-x-0 bottom-0 z-40 flex h-1/2 flex-col border-t border-border bg-background md:static md:h-auto md:w-[28rem] md:shrink-0 md:border-l md:border-t-0"
    >
      <Tabs
        selectedKey={selectedTab}
        onSelectionChange={onTabChange}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-medium">{t("canvas.widgetCode")}</h2>
              {title && <span className="truncate text-xs text-muted-foreground">{title}</span>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Tooltip content={t("canvas.widgetCodeRun")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={run}
                aria-label={t("canvas.widgetCodeRun")}
              >
                <Play className="w-4 h-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t("common.save")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={save}
                disabled={!dirty}
                aria-label={t("common.save")}
              >
                <Save className="w-4 h-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t("canvas.widgetCodeFormat")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void cmHandleRef.current?.prettify()}
                disabled={!cmHandle}
                aria-label={t("canvas.widgetCodeFormat")}
              >
                <Sparkles className="w-4 h-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t("canvas.widgetCodeWordWrap")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => cmHandleRef.current?.toggleWrap()}
                disabled={!cmHandle}
                aria-label={t("canvas.widgetCodeWordWrap")}
              >
                <WrapText className="w-4 h-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t("canvas.widgetCodeHelp")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setHelpOpen(true)}
                aria-label={t("canvas.widgetCodeHelp")}
              >
                <CircleHelp className="w-4 h-4" />
              </Button>
            </Tooltip>
            <Tooltip content={t("common.close")}>
              <Button
                size="sm"
                variant="ghost"
                onClick={requestClose}
                aria-label={t("common.close")}
              >
                <XIcon className="w-4 h-4" />
              </Button>
            </Tooltip>
          </div>
        </div>
        <div className="border-b border-border bg-card px-3 pb-2">
          <TabList
            aria-label={t("canvas.widgetCodeTabs")}
            className="inline-flex max-w-full gap-1 rounded-lg bg-muted/60 p-1"
          >
            {CODE_TABS.map((tab) => (
              <Tab key={tab} id={tab} className={TAB_CLASS}>
                {t(TAB_LABELS[tab])}
              </Tab>
            ))}
          </TabList>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          {CODE_TABS.map((tab) => (
            <TabPanel key={tab} id={tab} className="h-full outline-none">
              <CodeTab
                tab={tab}
                draftRef={draftRef}
                onDraft={onDraft}
                run={run}
                onHandle={onHandle}
              />
            </TabPanel>
          ))}
        </div>
      </Tabs>

      <Modal
        isOpen={confirmClose}
        onClose={() => setConfirmClose(false)}
        title={t("canvas.widgetCodeUnsavedTitle")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClose(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="ghost" onClick={close}>
              {t("canvas.widgetCodeDiscard")}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                save();
                close();
              }}
            >
              {t("common.save")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">{t("canvas.widgetCodeUnsavedBody")}</p>
      </Modal>

      <Modal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={t("canvas.widgetCodeHelpTitle")}
        footer={
          <Button variant="primary" onClick={() => setHelpOpen(false)}>
            {t("common.ok")}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">{t("canvas.widgetRiskBody")}</p>
        <dl className="mt-4 space-y-3 text-sm">
          {PERMISSIONS.map((key) => (
            <div key={key}>
              <dt className="font-medium">{t(`canvas.widgetPermission.${key}`)}</dt>
              <dd className="text-muted-foreground">{t(`canvas.widgetPermissionHelp.${key}`)}</dd>
            </div>
          ))}
        </dl>
      </Modal>
    </aside>
  );
}

type CodeTabProps = {
  tab: WidgetCodeTab;
  draftRef: RefObject<string>;
  onDraft: (content: string) => void;
  run: () => void;
  onHandle: (handle: CodeMirrorHandle | null) => void;
};

/** One mounted tab's editor: reads the draft at mount and writes its own part back. */
function CodeTab({ tab, draftRef, onDraft, run, onHandle }: CodeTabProps) {
  const { t } = useTranslation();

  const [initialContent] = useState(() => {
    if (tab === "css") return readWidgetPart(draftRef.current, "css");
    if (tab === "js") return readWidgetPart(draftRef.current, "js");
    return draftRef.current;
  });

  const onChange = useCallback(
    (content: string) => {
      if (tab === "css") onDraft(writeWidgetPart(draftRef.current, "css", content));
      else if (tab === "js") onDraft(writeWidgetPart(draftRef.current, "js", content));
      else onDraft(content);
    },
    [tab, draftRef, onDraft]
  );

  const lockedRanges = useCallback(
    (doc: string) => {
      const parts = findWidgetParts(doc);
      const ranges: { from: number; to: number; label: string }[] = [];
      if (parts.css !== null) {
        ranges.push({ ...parts.css, label: t("canvas.widgetCodeCssMarker") });
      }
      if (parts.js !== null) {
        ranges.push({ ...parts.js, label: t("canvas.widgetCodeJsMarker") });
      }
      return ranges;
    },
    [t]
  );

  const { containerRef, isLoading, handle } = useCodeMirror({
    initialContent,
    language: TAB_LANGUAGES[tab],
    lint: false,
    onChange,
    onFocus: () => undefined,
    onBlur: () => undefined,
    keys: [{ key: "Mod-Enter", run }],
    ...(tab === "html" ? { lockedRanges } : {}),
  });

  // Report the mounted tab's handle without re-reporting on every parent render.
  const handleRef = useRef(handle);
  handleRef.current = handle;
  useEffect(() => {
    if (!isLoading) onHandle(handleRef.current);
  }, [isLoading, onHandle]);

  const appTheme = useThemeStore((state) => state.theme);
  const resolvedDark =
    appTheme === "dark" ||
    (appTheme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const lightTheme = useSettingsStore((state) => state.htmlEditorLightTheme);
  const darkTheme = useSettingsStore((state) => state.htmlEditorDarkTheme);
  const currentThemeSetting = resolvedDark ? darkTheme : lightTheme;

  useEffect(() => {
    if (handle === null) return;
    void loadCodeMirrorTheme(currentThemeSetting).then((theme) => handle.setTheme(theme));
  }, [currentThemeSetting, resolvedDark, handle]);

  return (
    <div className="h-full overflow-hidden">
      {isLoading && (
        <div className="flex items-center justify-center h-full">
          <SpinnerIcon className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      )}
      <div ref={containerRef} className={`h-full overflow-auto ${isLoading ? "hidden" : ""}`} />
    </div>
  );
}
