import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "@/App";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ingestDeathRecord, installUnhandledErrorHandlers } from "@/features/diagnostics";
import { AppSettingsProvider } from "@/features/settings";
import { seedPluginSidebarFromSnapshot } from "@/features/plugins/sidebar-snapshot";
import { IS_ANDROID, IS_DESKTOP, IS_WEB, SPEAKER_PATH } from "@/lib/platform";
import { endBooting, captureStartupScreen } from "@/lib/startup-screen";
import "@/index.css";

import "@/i18n";

const isSpeakerWindow = window.location.pathname === SPEAKER_PATH;

if (!isSpeakerWindow) {
  seedPluginSidebarFromSnapshot();
  captureStartupScreen();
}

installUnhandledErrorHandlers();
if (!isSpeakerWindow) void ingestDeathRecord();

const SpeakerView = React.lazy(() =>
  import("@/pages/SpeakerView").then((m) => ({ default: m.SpeakerView }))
);

const router = createBrowserRouter([
  {
    path: "*",
    element: isSpeakerWindow ? (
      <ThemeProvider>
        <React.Suspense fallback={null}>
          <SpeakerView />
        </React.Suspense>
      </ThemeProvider>
    ) : (
      <ThemeProvider>
        <AppSettingsProvider>
          <App />
        </AppSettingsProvider>
      </ThemeProvider>
    ),
  },
]);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);

endBooting();

const BENCH_DRIVER_ENABLED = import.meta.env.VITE_PLUGIN_BENCH_DRIVER === "1";

const ENDPOINT_SEAM_ENABLED = import.meta.env.VITE_E2E_ENDPOINT_SEAM === "1";

const UPDATE_SEAM_ENABLED = import.meta.env.VITE_E2E_UPDATE_SEAM === "1";

const installUpdateSeamForE2E = async () => {
  const { installUpdateSeam } = await import("@/features/update/e2e-seam");
  installUpdateSeam();
};

if (UPDATE_SEAM_ENABLED) void installUpdateSeamForE2E();

const loadPluginsBody = async () => {
  const { createMemoryPluginSecretStore, registerPluginSecretStore } = await import(
    "@/features/plugins/secret-store"
  );
  if (IS_DESKTOP) {
    const { createKeychainPluginSecretStore } = await import("@/lib/platform/tauri/secrets");
    registerPluginSecretStore(createKeychainPluginSecretStore());
  } else if (IS_WEB) {
    const { createWebPluginSecretStore } = await import("@/lib/platform/web/secrets");
    registerPluginSecretStore(createWebPluginSecretStore());
  } else {
    registerPluginSecretStore(createMemoryPluginSecretStore());
  }
  const { createMemoryPluginFileGrantStore, registerPluginFileGrantStore } = await import(
    "@/features/plugins/file-grants"
  );
  if (IS_DESKTOP || IS_ANDROID) {
    const { createTauriPluginFileGrantStore } = await import("@/lib/platform/tauri/file-grants");
    registerPluginFileGrantStore(createTauriPluginFileGrantStore());
  } else if (IS_WEB) {
    const { createWebPluginFileGrantStore } = await import("@/lib/platform/web/file-grants");
    registerPluginFileGrantStore(createWebPluginFileGrantStore());
  } else {
    registerPluginFileGrantStore(createMemoryPluginFileGrantStore());
  }
  const { registerPluginFileSaver } = await import("@/features/plugins/file-save");
  if (IS_DESKTOP || IS_ANDROID) {
    const { createTauriPluginFileSaver } = await import("@/lib/platform/tauri/file-save");
    registerPluginFileSaver(createTauriPluginFileSaver());
  } else if (IS_WEB) {
    const { createWebPluginFileSaver } = await import("@/lib/platform/web/file-save");
    registerPluginFileSaver(createWebPluginFileSaver());
  }
  if (BENCH_DRIVER_ENABLED) {
    const { preparePluginsBench } = await import("@/features/plugins/bench");
    await preparePluginsBench();
  }
  const { installPluginLifecycle } = await import("@/features/plugins/lifecycle");
  installPluginLifecycle();
  if (ENDPOINT_SEAM_ENABLED) {
    const { installEndpointSeam } = await import("@/features/plugins/endpoint-seam");
    installEndpointSeam();
  }
  if (BENCH_DRIVER_ENABLED) {
    const { runPluginsBenchDriver } = await import("@/features/plugins/bench");
    void runPluginsBenchDriver();
  }
};

const loadPlugins = async () => {
  if (ENDPOINT_SEAM_ENABLED) {
    const { installPluginLaunchSeam, trackPluginLaunch } = await import(
      "@/features/plugins/launch-seam"
    );
    installPluginLaunchSeam();
    await trackPluginLaunch(loadPluginsBody);
  } else {
    await loadPluginsBody();
  }
};

if (!isSpeakerWindow) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(loadPlugins);
  else setTimeout(loadPlugins, 0);
}
