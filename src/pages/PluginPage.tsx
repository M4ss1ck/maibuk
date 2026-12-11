import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { PluginFrameSurface } from "@/components/plugins/PluginFrame";
import { PluginStoppedPanel } from "@/components/plugins/PluginStoppedPanel";
import { usePluginFileDrop } from "@/components/plugins/usePluginFileDrop";
import { Button } from "@/components/ui/Button";
import {
  pluginPageCommandBindings,
  pluginPageCommands,
  runPluginCommand,
} from "@/features/plugins/commands";
import { getPluginPage, getPluginSidebarEntries } from "@/features/plugins/contributions-registry";
import { setShownPluginReturnTarget } from "@/features/plugins/navigation";
import { showPluginPage } from "@/features/plugins/volume-keys";
import { useCommandRegistryRevision } from "@/hooks/useCommandRegistryRevision";
import {
  useInstalledPluginLifecycle,
  usePluginLaunchScanned,
  usePluginLifecycleRevision,
  usePluginSurface,
  useStoppedPlugin,
} from "@/hooks/usePluginSurface";
import { fixedShortcuts, isCommandId } from "@/lib/shortcut-registry";
import { useShortcuts } from "@/lib/shortcuts";

const PluginRemoteUiBoundary = lazy(() =>
  import("@/features/plugins/remote-ui").then((module) => ({
    default: module.PluginRemoteUiBoundary,
  }))
);

export function PluginPage() {
  const { t } = useTranslation();
  const { pluginId = "", pageId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const lifecycle = useInstalledPluginLifecycle();
  const revision = useCommandRegistryRevision();
  const lifecycleRevision = usePluginLifecycleRevision(lifecycle);
  const scanned = usePluginLaunchScanned(lifecycle);
  const page = getPluginPage(pluginId, pageId);
  usePluginSurface(pluginId, `page:${pageId}`, page !== undefined);
  const stopped = useStoppedPlugin(pluginId);
  const status = lifecycle?.state(pluginId)?.status ?? null;
  const [retrying, setRetrying] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [pageElement, setPageElement] = useState<HTMLDivElement | null>(null);
  const acceptsFileDrop = usePluginFileDrop(lifecycle, pluginId, pageId, pageElement);
  const tryAgain = () => {
    if (!lifecycle) return;
    setRetrying(true);
    void lifecycle.start(pluginId, "restart").finally(() => setRetrying(false));
  };

  const bindings = useMemo(
    () => (lifecycle ? pluginPageCommandBindings(lifecycle, pluginId, pageId) : []),
    [lifecycle, pluginId, pageId, revision, lifecycleRevision, scanned]
  );
  useShortcuts(bindings);
  const ownsArrows = useMemo(
    () =>
      (lifecycle ? pluginPageCommands(pluginId, pageId) : []).some(
        ({ id }) => isCommandId(id) && fixedShortcuts(id).length > 0
      ),
    [lifecycle, pluginId, pageId, revision, lifecycleRevision, scanned]
  );

  const savedEntry =
    page === undefined && stopped !== null
      ? getPluginSidebarEntries().find(
          (entry) => entry.pluginId === pluginId && entry.pageId === pageId
        )
      : undefined;
  const returnState = location.state as { returnTo?: string; returnLabel?: string } | null;
  const returnTo = returnState?.returnTo;
  const returnLabel = returnState?.returnLabel || t("common.untitled");
  useEffect(() => {
    if (returnTo !== undefined) {
      setShownPluginReturnTarget(pluginId, { to: returnTo, label: returnLabel });
    } else {
      setShownPluginReturnTarget(pluginId, null);
    }
    return () => setShownPluginReturnTarget(pluginId, null);
  }, [pluginId, returnTo, returnLabel]);
  useEffect(() => {
    if (!lifecycle) return;
    return showPluginPage({
      pluginId,
      pageId,
      run: (localId) => void runPluginCommand(lifecycle, pluginId, localId),
    });
  }, [lifecycle, pluginId, pageId]);
  const goBack = () => {
    if (returnTo !== undefined) navigate(returnTo);
  };
  useShortcuts([{ id: "pluginPage.back", enabled: returnTo !== undefined, onTrigger: goBack }]);
  const title = page?.title ?? savedEntry?.title ?? t("plugins.page.notFoundTitle");
  const name = page?.displayName ?? savedEntry?.displayName ?? pluginId;
  const showPanel =
    scanned && (page !== undefined || savedEntry !== undefined) && (stopped !== null || retrying);
  const hadPanel = useRef(showPanel);
  useEffect(() => {
    if (hadPanel.current && !showPanel && document.activeElement === document.body) {
      headingRef.current?.focus();
    }
    hadPanel.current = showPanel;
  }, [showPanel]);

  if (lifecycle === null || !scanned) {
    return (
      <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
        <h1 data-route-heading className="text-xl font-semibold tracking-tight">
          {t("plugins.page.loadingTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("plugins.page.loadingDescription")}</p>
      </div>
    );
  }

  const isFrame = page?.frame !== undefined && !showPanel;
  const hideTitle = page?.hideTitle === true && !showPanel;
  const drawsBack = returnTo !== undefined && !(page?.hideBack === true && !showPanel);
  return (
    <div
      ref={setPageElement}
      className={[
        isFrame
          ? "flex h-full min-h-0 flex-col overflow-hidden px-4 sm:px-6"
          : "flex h-full min-h-0 flex-col overflow-y-auto px-4 sm:px-6",
        hideTitle ? "py-4" : "py-6",
        acceptsFileDrop ? "[&_iframe]:pointer-events-none" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {drawsBack && (
        <Button
          variant="ghost"
          size="sm"
          className="mb-2 self-start shrink-0"
          data-command="pluginPage.back"
          onClick={goBack}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("nav.backTo", { title: returnLabel })}
        </Button>
      )}
      <h1
        ref={headingRef}
        tabIndex={-1}
        data-route-heading
        className={
          hideTitle ? "sr-only" : "text-xl font-semibold tracking-tight mb-6 outline-none shrink-0"
        }
      >
        {title}
      </h1>
      {status === "unavailable" && !showPanel && (
        <p role="status" className="mb-4 shrink-0 text-sm text-muted-foreground">
          {t("plugins.stoppedPanel.notResponding", { name })}
        </p>
      )}
      {showPanel ? (
        <PluginStoppedPanel
          pluginId={pluginId}
          name={name}
          stopped={retrying && status === "starting" ? null : stopped}
          starting={retrying}
          onTryAgain={tryAgain}
        />
      ) : page === undefined ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("plugins.page.notFoundDescription")}
        </p>
      ) : page.frame !== undefined ? (
        <PluginFrameSurface
          pluginId={pluginId}
          src={page.frame}
          title={page.title}
          variant="page"
        />
      ) : (
        <div
          data-plugin-page-body
          {...(ownsArrows ? { "data-owns-arrows": "" } : {})}
          className="flex flex-1 flex-col [&>*:only-child]:flex-1"
        >
          <Suspense fallback={null}>
            <PluginRemoteUiBoundary pluginId={pluginId} pageId={pageId} />
          </Suspense>
        </div>
      )}
    </div>
  );
}
