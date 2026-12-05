import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Tab, TabList, TabPanel, Tabs } from "react-aria-components";
import { FocusScope } from "react-aria";
import { CircleHelp, Code, Play, Save, Sparkles, WrapText } from "lucide-react";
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
import { WIDGET_PERMISSION_KEYS, widgetTitle } from "@/features/canvas/widget";
import { WidgetSettingsTab } from "@/features/canvas/WidgetSettingsTab";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import {
  parseWidgetConsoleMessage,
  WIDGET_CONSOLE_LOG_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_THEME_MESSAGE,
} from "@/features/canvas/widgetShim";
import { WidgetConsoleStrip } from "@/features/canvas/WidgetConsoleStrip";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";
import { findWidgetParts, readWidgetPart, writeWidgetPart } from "@/features/canvas/widgetSplit";

type WidgetCodeTab = "html" | "css" | "js" | "raw";
type CodeViewTab = "settings" | WidgetCodeTab;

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
  const [selectedTab, setSelectedTab] = useState<CodeViewTab>(
    () => useCanvasStore.getState().widgetCodeTab ?? "html"
  );

  const onHandle = useCallback((handle: CodeMirrorHandle | null) => {
    cmHandleRef.current = handle;
    setCmHandle(handle);
  }, []);

  const onTabChange = useCallback((key: string | number) => {
    setSelectedTab(String(key) as CodeViewTab);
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
    // A click on the dimmed Canvas asks to close, as the Close button does.
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-2 backdrop-blur-[2px] modal-backdrop-enter sm:p-6"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <FocusScope contain restoreFocus autoFocus>
        <section
          data-focus-pane="widget-code"
          role="dialog"
          aria-modal="true"
          aria-label={t("canvas.widgetCode")}
          tabIndex={-1}
          onKeyDown={(event) => {
            // Esc that CodeMirror or a nested dialog already used stays theirs.
            if (event.key !== "Escape" || event.defaultPrevented) return;
            // A portalled dialog (the network notice) bubbles here through React; its Esc is its own.
            if (!event.currentTarget.contains(event.target as Node)) return;
            if (confirmClose || helpOpen) return;
            event.preventDefault();
            requestClose();
          }}
          className="flex h-full max-h-[56rem] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl outline-none"
        >
          <Tabs
            selectedKey={selectedTab}
            onSelectionChange={onTabChange}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-card px-4 py-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-none">
                <span className="hidden size-8 shrink-0 sm:flex items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Code className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="whitespace-nowrap text-sm font-semibold leading-tight">
                    {t("canvas.widgetCode")}
                  </h2>
                  {title && (
                    <p className="max-w-48 truncate text-xs leading-tight text-muted-foreground">
                      {title}
                    </p>
                  )}
                </div>
              </div>
              <TabList
                aria-label={t("canvas.widgetCodeTabs")}
                className="order-last inline-flex max-w-full gap-1 rounded-lg bg-muted/60 p-1 sm:order-none"
              >
                <Tab id="settings" className={TAB_CLASS}>
                  {t("canvas.widgetCodeSettings")}
                </Tab>
                {CODE_TABS.map((tab) => (
                  <Tab key={tab} id={tab} className={TAB_CLASS}>
                    {t(TAB_LABELS[tab])}
                  </Tab>
                ))}
              </TabList>
              <div className="ml-auto flex shrink-0 items-center gap-1">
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
            <div className="grid min-h-0 flex-1 grid-rows-[3fr_2fr] md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:grid-rows-1">
              <div className="flex min-h-0 flex-col overflow-hidden">
                <div className="min-h-0 flex-1">
                  <TabPanel id="settings" className="h-full overflow-auto p-5 outline-none">
                    <WidgetSettingsTab node={node} />
                  </TabPanel>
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
                <WidgetConsoleStrip nodeId={nodeId} />
              </div>
              <WidgetPreview node={node} dirty={dirty} />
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
              {WIDGET_PERMISSION_KEYS.map((key) => (
                <div key={key}>
                  <dt className="font-medium">{t(`canvas.widgetPermission.${key}`)}</dt>
                  <dd className="text-muted-foreground">
                    {t(`canvas.widgetPermissionHelp.${key}`)}
                  </dd>
                </div>
              ))}
            </dl>
          </Modal>
        </section>
      </FocusScope>
    </div>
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

/**
 * The Widget running from the unsaved draft, at its Canvas size, inside the
 * code window: the window covers the Canvas, so the preview comes with it.
 */
function WidgetPreview({ node, dirty }: { node: WidgetCanvasNode; dirty: boolean }) {
  const { t } = useTranslation();
  const tokens = useSandboxThemeTokens();
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const portRef = useRef<MessagePort | null>(null);
  const previewHtml = useCanvasStore((state) =>
    state.widgetHtmlPreview?.nodeId === node.id ? state.widgetHtmlPreview.html : null
  );
  const widgetConsoleLog = useCanvasStore((state) => state.widgetConsoleLog);
  const { sandbox, csp } = buildWidgetSandbox(node.permissions);
  const srcDoc = useMemo(
    () => buildWidgetDocument(previewHtml ?? node.html, csp, tokensRef.current),
    [previewHtml, node.html, csp]
  );

  // Same init handshake as the Canvas node, so the shim gets its theme port.
  const onLoad = useCallback(() => {
    portRef.current?.close();
    const channel = new MessageChannel();
    portRef.current = channel.port2;
    channel.port2.onmessage = (event: MessageEvent) => {
      const entry = parseWidgetConsoleMessage(event.data);
      if (entry !== null) useCanvasStore.getState().logWidgetConsole(node.id, "preview", entry);
    };
    frameRef.current?.contentWindow?.postMessage(
      {
        kind: WIDGET_INIT_MESSAGE,
        consoleLog: useCanvasStore.getState().widgetConsoleLog,
      },
      "*",
      [channel.port1]
    );
  }, [node.id]);

  useEffect(() => {
    portRef.current?.postMessage({ kind: WIDGET_THEME_MESSAGE, tokens });
  }, [tokens]);

  useEffect(() => {
    portRef.current?.postMessage({ kind: WIDGET_CONSOLE_LOG_MESSAGE, on: widgetConsoleLog });
  }, [widgetConsoleLog]);

  useEffect(() => () => portRef.current?.close(), []);

  return (
    <div className="flex min-h-0 flex-col border-t border-border bg-muted/40 md:border-l md:border-t-0">
      <div className="flex items-center justify-between px-4 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span>{t("canvas.widgetCodePreview")}</span>
        {dirty && (
          <span className="flex items-center gap-1.5 normal-case tracking-normal">
            <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            {t("canvas.widgetCodeUnsaved")}
          </span>
        )}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[radial-gradient(circle,var(--color-border)_1px,transparent_1px)] bg-[length:16px_16px] p-4">
        <iframe
          ref={frameRef}
          key={sandbox}
          sandbox={sandbox}
          srcDoc={srcDoc}
          title={t("canvas.widgetCodePreview")}
          // The pointer works the preview; Tab stays in the window, as on the Canvas node.
          tabIndex={-1}
          onLoad={onLoad}
          style={{ width: node.width, height: node.height }}
          className="max-h-full max-w-full shrink-0 rounded-lg border border-border bg-background shadow-lg"
        />
      </div>
    </div>
  );
}
