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

/**
 * The Remote UI host renderer is only needed when a Plugin page opens, so it is
 * split out of the entry chunk (#438).
 */
const PluginRemoteUiBoundary = lazy(() =>
  import("@/features/plugins/remote-ui").then((module) => ({
    default: module.PluginRemoteUiBoundary,
  }))
);

/**
 * The one route a Plugin's page opens at. It is its own Shortcut Context, so
 * the Commands declared for this page bind here and nowhere else, and mounting
 * it marks the page reachable (an on-demand Plugin warm-starts). The body is
 * the Remote UI host renderer, which draws whatever tree the Plugin sends, or
 * its Frame; a Stopped Plugin shows why instead, with Try again (#618).
 */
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
  // An explicit start from the panel: the panel stays, reading "Starting…",
  // until the Plugin is ready or stops again.
  const [retrying, setRetrying] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [pageElement, setPageElement] = useState<HTMLDivElement | null>(null);
  // A file dropped on this page goes to this Plugin, and while a file drag is
  // over it an embedded Frame must not swallow the drop (#828).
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
  // A Command scoped only to this page may take a bare Arrow as Fixed
  // navigation (`registerPluginCommands`). That Arrow belongs to the page, not
  // to spatial arrow-navigation, so the host-rendered body owns its arrows and
  // the page's own lists and menus still keep theirs inside it (#745).
  const ownsArrows = useMemo(
    () =>
      (lifecycle ? pluginPageCommands(pluginId, pageId) : []).some(
        ({ id }) => isCommandId(id) && fixedShortcuts(id).length > 0
      ),
    [lifecycle, pluginId, pageId, revision, lifecycleRevision, scanned]
  );

  // A Plugin the launch scan refused registered no page; the sidebar entry
  // the last launch saved still names it, so its page can say why (#618).
  const savedEntry =
    page === undefined && stopped !== null
      ? getPluginSidebarEntries().find(
          (entry) => entry.pluginId === pluginId && entry.pageId === pageId
        )
      : undefined;
  // A page that opened this one hands back where to return (#786). It is read
  // from this visit's navigation state, so it lives exactly as long as the
  // visit does, Back/Forward included.
  const returnState = location.state as { returnTo?: string; returnLabel?: string } | null;
  const returnTo = returnState?.returnTo;
  const returnLabel = returnState?.returnLabel || t("common.untitled");
  // The Plugin hears the return target of its page on screen through
  // navigation.returnTargetChanged, so a hideBack page can draw its own Back (#786).
  useEffect(() => {
    if (returnTo !== undefined) {
      setShownPluginReturnTarget(pluginId, { to: returnTo, label: returnLabel });
    } else {
      setShownPluginReturnTarget(pluginId, null);
    }
    return () => setShownPluginReturnTarget(pluginId, null);
  }, [pluginId, returnTo, returnLabel]);
  // The page on screen, so a volume-key claim ends when it leaves (#952).
  useEffect(() => {
    if (!lifecycle) return;
    return showPluginPage({
      pluginId,
      pageId,
      run: (localId) => void runPluginCommand(lifecycle, pluginId, localId),
    });
  }, [lifecycle, pluginId, pageId]);
  // Back is a Command of this page, so the author can bind a key to it (#786).
  const goBack = () => {
    if (returnTo !== undefined) navigate(returnTo);
  };
  useShortcuts([{ id: "pluginPage.back", enabled: returnTo !== undefined, onTrigger: goBack }]);
  const title = page?.title ?? savedEntry?.title ?? t("plugins.page.notFoundTitle");
  const name = page?.displayName ?? savedEntry?.displayName ?? pluginId;
  const showPanel =
    scanned && (page !== undefined || savedEntry !== undefined) && (stopped !== null || retrying);
  // When the panel goes (the retried Plugin is ready), its focused button goes
  // with it: keep focus on the page instead of dropping it to the document.
  const hadPanel = useRef(showPanel);
  useEffect(() => {
    if (hadPanel.current && !showPanel && document.activeElement === document.body) {
      headingRef.current?.focus();
    }
    hadPanel.current = showPanel;
  }, [showPanel]);

  // While the lifecycle has not finished its launch scan (it installs in idle
  // time after the first render, and the scan waits for the Library, the
  // launch Auto Sync, and the launch Backup), the contributions registry is
  // still empty: a missing page means "still loading", not "not installed".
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

  // A whole-page Frame fills the page and scrolls inside itself, so the page
  // around it never scrolls; a page that draws its own heading keeps the title
  // for screen readers and route focus only.
  const isFrame = page?.frame !== undefined && !showPanel;
  const hideTitle = page?.hideTitle === true && !showPanel;
  // A page that draws its own Back keeps Maibuk's off while it runs; the
  // stopped panel draws it, so a stopped page is never stranded.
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
        // A page whose contribution declares `frame` is a whole-page Frame
        // (#454, D2): the sandboxed surface replaces the Remote UI tree.
        <PluginFrameSurface
          pluginId={pluginId}
          src={page.frame}
          title={page.title}
          variant="page"
        />
      ) : (
        // The host-rendered tree is a flex item so a `fill` embedded Frame can
        // take the remaining page height: the page is a column and the tree's
        // single root fills it before its own panels hand the rest to the Frame.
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
