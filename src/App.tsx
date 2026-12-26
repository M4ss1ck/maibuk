import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, useLocation, Navigate } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { FullPageScreen } from "@/components/FullPageScreen";
import { Home } from "@/pages/Home";
import { StartupRedirect } from "@/components/StartupRedirect";
import { WebLibraryGate } from "@/components/library/WebLibraryGate";
import { Embed } from "@/pages/Embed";
import { PathTracker } from "@/components/PathTracker";
import { PluginCommands } from "@/components/plugins/PluginCommands";
import { PluginChangeNotices } from "@/components/plugins/PluginChangeNotices";
import { PluginHostConsentDialog } from "@/components/plugins/PluginHostConsentDialog";
import { RouteAnnouncer } from "@/components/RouteAnnouncer";
import { ToastViewport } from "@/components/ui";
import { ClickBadges, DictationLiveRegion } from "@/components/dictation";
import { PaneFocusFrame } from "@/components/PaneFocusFrame";
import { GlobalShortcuts } from "@/components/GlobalShortcuts";
import { CommandPalette } from "@/components/command-palette/CommandPalette";
import { SyncConflictHost } from "@/components/sync/SyncConflictHost";
import { DeepLinkHandler } from "@/components/DeepLinkHandler";
import { AndroidBackNavigator } from "@/components/AndroidBackNavigator";
import { TutorialBoundary, TutorialRunner } from "@/components/tutorial/TutorialRunner";
import { TutorialOffer } from "@/components/tutorial/TutorialOffer";
import { scheduleDailyBackup } from "@/features/backup/lifecycle";
import { scheduleMediaFileUpkeep } from "@/features/media-files/upkeep";
import { scheduleVersionStorageUpgrade } from "@/features/versions/upgrade";
import { installDictationFieldTracker } from "@/features/dictation/field-target";
import { installTraySyncIndicator } from "@/features/sync/trayIndicator";
import { installTrayMenu } from "@/lib/window/trayMenu";
import { installAuthKeepAlive } from "@/features/sync/auth-keep-alive";
import { installAutoSync } from "@/features/sync/auto-sync";
import { installReleaseCheck } from "@/features/releases/release-check";
import { useUpdateStore } from "@/features/update/store";
import { installViewRefresh } from "@/features/sync/view-refresh";
import { installSearchIndex } from "@/features/search";
import { isEmbedPath } from "@/lib/embed";
import { IS_ANDROID, IS_DESKTOP, IS_WEB } from "@/lib/platform";
import { installAndroidBackHandler } from "@/lib/window/androidBack";
import { installAndroidLifecycleHandler } from "@/lib/window/androidLifecycle";
import { installWindowCloseHandler } from "@/lib/window/closeHandler";
import { installAlwaysOnTopReapply } from "@/lib/window/alwaysOnTop";
import { installFocusReturn } from "@/lib/window/focusReturn";

const BookEditor = lazy(() =>
  import("@/pages/BookEditor").then((m) => ({ default: m.BookEditor }))
);
const CoverDesigner = lazy(() =>
  import("@/pages/CoverDesigner").then((m) => ({ default: m.CoverDesigner }))
);
const Settings = lazy(() => import("@/pages/Settings").then((m) => ({ default: m.Settings })));
const Metrics = lazy(() => import("@/pages/Metrics").then((m) => ({ default: m.Metrics })));
const Notes = lazy(() => import("@/pages/Notes").then((m) => ({ default: m.Notes })));
const NotesGallery = lazy(() =>
  import("@/pages/NotesGallery").then((m) => ({ default: m.NotesGallery }))
);
const Canvas = lazy(() => import("@/pages/Canvas").then((m) => ({ default: m.Canvas })));
const CanvasGallery = lazy(() =>
  import("@/pages/CanvasGallery").then((m) => ({ default: m.CanvasGallery }))
);
const PresentationGallery = lazy(() =>
  import("@/pages/PresentationGallery").then((m) => ({ default: m.PresentationGallery }))
);
const PresentationEditor = lazy(() =>
  import("@/pages/PresentationEditor").then((m) => ({ default: m.PresentationEditor }))
);
const PresentationPresent = lazy(() =>
  import("@/pages/PresentationPresent").then((m) => ({ default: m.PresentationPresent }))
);
const Ephemeral = lazy(() => import("@/pages/Ephemeral").then((m) => ({ default: m.Ephemeral })));
const PluginPage = lazy(() =>
  import("@/pages/PluginPage").then((m) => ({ default: m.PluginPage }))
);

const CONFORMANCE_ENABLED = import.meta.env.VITE_PLUGIN_CONFORMANCE === "1";
const CONFORMANCE_ROUTE = "/__conformance/plugins";
const ConformancePage = CONFORMANCE_ENABLED
  ? lazy(() => import("@/features/plugins/conformance"))
  : null;

function App() {
  const { pathname } = useLocation();
  const embedMode = isEmbedPath(pathname);

  useEffect(() => installDictationFieldTracker(), []);

  useEffect(() => installFocusReturn(), []);

  useEffect(() => {
    if (embedMode) return;
    scheduleDailyBackup();
    scheduleVersionStorageUpgrade();
    scheduleMediaFileUpkeep();
    installAuthKeepAlive();
    installAutoSync();
    installViewRefresh();
    installSearchIndex();
    installReleaseCheck();
    void useUpdateStore.getState().loadBundleType();
    if (IS_ANDROID) {
      void installAndroidBackHandler();
      void installAndroidLifecycleHandler();
    }
    if (!IS_DESKTOP) return;
    void installWindowCloseHandler();
    void installAlwaysOnTopReapply();
    installTraySyncIndicator();
    installTrayMenu();
  }, [embedMode]);

  if (embedMode) {
    return (
      <Routes>
        <Route path="embed" element={<Embed />} />
      </Routes>
    );
  }

  if (CONFORMANCE_ENABLED && pathname === "/") {
    return <Navigate to={CONFORMANCE_ROUTE} replace />;
  }

  const app = (
    <>
      <DeepLinkHandler />
      <AndroidBackNavigator />
      <StartupRedirect>
        <PathTracker />
        <RouteAnnouncer />
        <GlobalShortcuts />
        <PluginCommands />
        <PaneFocusFrame />
        <CommandPalette />
        <SyncConflictHost />
        <TutorialBoundary>
          <Suspense fallback={null}>
            <Routes>
              {CONFORMANCE_ENABLED && ConformancePage !== null && (
                <Route
                  path={CONFORMANCE_ROUTE}
                  element={
                    <Suspense fallback={null}>
                      <ConformancePage />
                    </Suspense>
                  }
                />
              )}
              <Route path="/" element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="notes" element={<NotesGallery />} />
                <Route path="canvas" element={<CanvasGallery />} />
                <Route path="presentations" element={<PresentationGallery />} />
                <Route path="ephemeral" element={<Ephemeral />} />
                <Route path="metrics" element={<Metrics />} />
                <Route path="settings" element={<Settings />} />
                <Route path="plugin/:pluginId/:pageId" element={<PluginPage />} />
              </Route>
              <Route element={<FullPageScreen />}>
                <Route path="notes/:noteId" element={<Notes />} />
                <Route path="canvas/:canvasId" element={<Canvas />} />
                <Route path="presentations/:presentationId" element={<PresentationEditor />} />
                <Route
                  path="presentations/:presentationId/present"
                  element={<PresentationPresent />}
                />
                <Route path="book/:bookId" element={<BookEditor />} />
                <Route path="book/:bookId/cover" element={<CoverDesigner />} />
              </Route>
            </Routes>
          </Suspense>
        </TutorialBoundary>
        <TutorialRunner />
        <TutorialOffer />
        <ToastViewport />
        <PluginChangeNotices />
        <PluginHostConsentDialog />
        <DictationLiveRegion />
        <ClickBadges />
      </StartupRedirect>
    </>
  );

  return IS_WEB ? <WebLibraryGate>{app}</WebLibraryGate> : app;
}

export default App;
