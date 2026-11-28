// Platform detection and factory exports
import type {
  DatabaseAdapter,
  FileSystemAdapter,
  DialogAdapter,
  OSAdapter,
  WebDialogAdapter,
  BackupAdapter,
  ClipboardAdapter,
  SystemNotificationAdapter,
  EndpointAdapter,
  PluginDirectoryAdapter,
  PluginFetchAdapter,
  UpdaterAdapter,
  TrayConfig,
  ResourceUsageSummary,
} from "@/lib/platform/types";

import type { DictationPlatform, ModelFiles, RecognizerHost } from "@/features/dictation/types";
import type { DownloadedFiles } from "@/lib/verified-download";

import { IS_WEB } from "@/lib/platform/target";
import { IS_WINDOWS } from "@/lib/platform/windows";
import { setSystemBarsHidden } from "@/lib/platform/system-bars";

export { IS_WEB, IS_WINDOWS };
export const IS_TAURI = !IS_WEB;
const TAURI_PLATFORM = import.meta.env.TAURI_ENV_PLATFORM;
export const IS_ANDROID = IS_TAURI && TAURI_PLATFORM === "android";
export const IS_MOBILE = IS_TAURI && (TAURI_PLATFORM === "android" || TAURI_PLATFORM === "ios");
export const IS_DESKTOP = IS_TAURI && !IS_MOBILE;

export { isMac } from "@/lib/platform/detect";

function isDesktopRuntime(): boolean {
  return IS_DESKTOP && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

// Re-export types
export type {
  DatabaseAdapter,
  FileSystemAdapter,
  DialogAdapter,
  OSAdapter,
  WebDialogAdapter,
  SaveDialogOptions,
  OpenDialogOptions,
  FileWithData,
  BackupAdapter,
  BackupEntry,
  ClipboardAdapter,
  SystemNotificationAdapter,
  SystemNotificationPermission,
  EndpointAdapter,
  EndpointListenerState,
  EndpointRequestMessage,
  PluginDirectoryAdapter,
  PluginFetchAdapter,
  UpdaterAdapter,
  BundleType,
  UpdateFailureReason,
  UpdateProgressEvent,
  TrayConfig,
  TrayLabels,
  ResourceUsageSummary,
} from "@/lib/platform/types";
export { UpdateError } from "@/lib/platform/types";

// Database factory
export async function createDatabase(path: string): Promise<DatabaseAdapter> {
  if (IS_WEB) {
    const { createWebDatabase } = await import("@/lib/platform/web/database");
    return createWebDatabase(path);
  } else {
    const { createTauriDatabase } = await import("@/lib/platform/tauri/database");
    return createTauriDatabase(path);
  }
}

// File system factory
export async function getFileSystem(): Promise<FileSystemAdapter> {
  if (IS_WEB) {
    const { webFileSystem } = await import("@/lib/platform/web/filesystem");
    return webFileSystem;
  } else {
    const { tauriFileSystem } = await import("@/lib/platform/tauri/filesystem");
    return tauriFileSystem;
  }
}

// Dialog factory
export async function getDialog(): Promise<DialogAdapter> {
  if (IS_WEB) {
    const { webDialog } = await import("@/lib/platform/web/dialog");
    return webDialog;
  } else {
    const { tauriDialog } = await import("@/lib/platform/tauri/dialog");
    return tauriDialog;
  }
}

// Web-specific dialog with file data (for web only)
export async function getWebDialog(): Promise<WebDialogAdapter> {
  const { webDialog } = await import("@/lib/platform/web/dialog");
  return webDialog;
}

// Open external URL in the default browser
export async function openExternal(url: string): Promise<void> {
  if (IS_WEB) {
    window.open(url, "_blank", "noopener,noreferrer");
  } else {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  }
}

// Toggle main window "always on top" on supported desktop builds.
export async function setWindowAlwaysOnTop(enabled: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setAlwaysOnTop(enabled);
}

// Fills the screen with the app window (a Frame's full screen request on
// desktop, where the sandboxed Frame cannot use the Fullscreen API). On Android
// it hides the system bars instead (#950). No-op on web.
export async function setWindowFullscreen(enabled: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    setSystemBarsHidden(enabled);
    return;
  }
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setFullscreen(enabled);
}

// Swap the tray icon while a sync is running. No-op on web and on
// platforms without a tray (the Rust command handles that).
export async function setTraySyncing(syncing: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("set_tray_syncing", { syncing });
}

// The tray menu's labels and Resource Usage (#668). Settings live in the
// webview, so Rust learns them only through this call. No-op on web; on a
// desktop build without a tray the command does not exist and the call
// rejects, which the caller ignores.
export async function configureTray(config: TrayConfig): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("configure_tray", { config });
}

// The Resource Usage totals Rust last measured, or null while it is off or
// outside the desktop app.
export async function getResourceUsageSummary(): Promise<ResourceUsageSummary | null> {
  if (!isDesktopRuntime()) {
    return null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ResourceUsageSummary | null>("resource_usage_summary");
}

// Calls `listener` with each new set of totals Rust pushes. Resolves the
// unlisten; never fires outside the desktop app.
export async function onResourceUsageSummary(
  listener: (summary: ResourceUsageSummary) => void
): Promise<() => void> {
  if (!isDesktopRuntime()) {
    return () => {};
  }
  const { listen } = await import("@tauri-apps/api/event");
  // SUMMARY_EVENT in src-tauri/src/resource_usage/mod.rs.
  return listen<ResourceUsageSummary>("resource-usage://changed", (event) =>
    listener(event.payload)
  );
}

// Tell the desktop shell the color the page paints, so the next launch opens
// the window on it instead of a white frame (#624). No-op on web and Android,
// where nothing creates the window hidden. A failure only costs that first
// frame, so it is logged and swallowed rather than breaking the theme change.
export async function setWindowBackground(color: string): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    await invoke("set_window_background", { color });
  } catch (error) {
    console.warn("Window background not recorded", error);
  }
}

// Launch the app at login (hidden in the tray). No-op on web.
export async function setLaunchOnStartup(enabled: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { enable, disable } = await import("@tauri-apps/plugin-autostart");
  if (enabled) {
    await enable();
  } else {
    await disable();
  }
}

// Whether the OS autostart entry is currently registered. False on web.
export async function isLaunchOnStartupEnabled(): Promise<boolean> {
  if (!isDesktopRuntime()) {
    return false;
  }
  const { isEnabled } = await import("@tauri-apps/plugin-autostart");
  return isEnabled();
}

// OS factory
export async function getOS(): Promise<OSAdapter> {
  if (IS_WEB) {
    const { webOS } = await import("@/lib/platform/web/os");
    return webOS;
  } else {
    const { tauriOS } = await import("@/lib/platform/tauri/os");
    return tauriOS;
  }
}

// Updater factory. Only desktop builds can Update; the web reports an unknown
// bundle type, so no Update UI shows there (ADR 0037).
export async function getUpdater(): Promise<UpdaterAdapter> {
  if (!IS_DESKTOP) {
    const { webUpdater } = await import("@/lib/platform/web/updater");
    return webUpdater;
  }
  const { tauriUpdater } = await import("@/lib/platform/tauri/updater");
  return tauriUpdater;
}

// Clipboard factory. Desktop and Android go through the clipboard-manager
// plugin; the web build uses the browser's `navigator.clipboard`, which may
// refuse a call without focus or a user gesture.
export async function getClipboard(): Promise<ClipboardAdapter> {
  if (IS_WEB) {
    const { webClipboard } = await import("@/lib/platform/web/clipboard");
    return webClipboard;
  }
  const { tauriClipboard } = await import("@/lib/platform/tauri/clipboard");
  return tauriClipboard;
}

// System Notifications factory. Desktop and Android go through the
// notification plugin (ADR 0042); the web build uses the Web Notifications API,
// which a mobile browser refuses outside a service worker.
export async function getSystemNotifications(): Promise<SystemNotificationAdapter> {
  if (IS_WEB) {
    const { webSystemNotifications } = await import("@/lib/platform/web/system-notifications");
    return webSystemNotifications;
  }
  const { tauriSystemNotifications } = await import("@/lib/platform/tauri/system-notifications");
  return tauriSystemNotifications;
}

// Plugin network factory. The web build uses the browser's `fetch` (subject to
// CORS); desktop uses the http plugin's `fetch` (no CORS). Which hosts a Plugin
// may reach is the broker's decision, not this adapter's.
export async function getPluginFetch(): Promise<PluginFetchAdapter> {
  if (IS_WEB) {
    const { webPluginFetch } = await import("@/lib/platform/web/network");
    return webPluginFetch;
  }
  const { tauriPluginFetch } = await import("@/lib/platform/tauri/network");
  return tauriPluginFetch;
}

// Backup factory
export async function createBackup(customDir?: string | null): Promise<BackupAdapter> {
  if (IS_WEB) {
    const { createWebBackup } = await import("@/lib/platform/web/backup");
    return createWebBackup();
  }
  // Every launch starts with an empty fs scope; the Rust side grants the
  // approved directory again and refuses any other path.
  if (customDir) await restoreBackupDirectory(customDir);
  const { createTauriBackup } = await import("@/lib/platform/tauri/backup");
  return createTauriBackup(customDir ?? undefined);
}

// Plugin Directory factory. The web keeps Plugins in OPFS (ADR 0020); on
// desktop and Android only Rust reads the folder, through the commands in
// src-tauri/src/plugins/.
export async function getPluginDirectory(): Promise<PluginDirectoryAdapter> {
  if (IS_WEB) {
    const { createWebPluginDirectory } = await import("@/lib/platform/web/plugins");
    return createWebPluginDirectory();
  }
  const { createTauriPluginDirectory } = await import("@/lib/platform/tauri/plugins");
  return createTauriPluginDirectory();
}

// Plugin Endpoint factory. Only the desktop build binds an HTTP socket (the
// Rust listener, #586); Android's commands are desktop-only and the web has no
// socket, so both get the adapter that stays off and never delivers.
export async function getPluginEndpoint(): Promise<EndpointAdapter> {
  if (!IS_DESKTOP) {
    const { webPluginEndpoint } = await import("@/lib/platform/web/endpoint");
    return webPluginEndpoint;
  }
  const { tauriPluginEndpoint } = await import("@/lib/platform/tauri/endpoint");
  return tauriPluginEndpoint;
}

// The directory Backups live in when the author has not chosen one. Null on
// the web build, where Backups live in IndexedDB and there is no folder.
export async function getDefaultBackupDirectory(): Promise<string | null> {
  if (IS_WEB) return null;
  const { resolveTauriBackupDir } = await import("@/lib/platform/tauri/backup");
  return resolveTauriBackupDir();
}

// A custom Backup Directory enters the fs scope only through native UI the
// webview cannot fake (ADR 0010). Outside the desktop app there is no fs scope
// and no custom directory, so these do nothing.
export const BACKUP_DIRECTORY_NOT_APPROVED = "BACKUP_DIRECTORY_NOT_APPROVED";

async function invokeBackupCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    // Commands reject with a bare string; callers match on the message.
    throw error instanceof Error ? error : new Error(String(error));
  }
}

// Open the native folder picker; the folder picked is approved. Null when the
// picker is cancelled.
export async function pickBackupDirectory(defaultPath?: string): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  return invokeBackupCommand<string | null>("pick_backup_directory", {
    defaultPath: defaultPath || null,
  });
}

// Ask the author, in a native dialog, to confirm a typed directory. False when
// they decline.
export async function requestBackupDirectory(path: string, locale: string): Promise<boolean> {
  if (!isDesktopRuntime()) return true;
  return invokeBackupCommand<boolean>("request_backup_directory", { path, locale });
}

// Grant the approved directory again. Rejects with
// BACKUP_DIRECTORY_NOT_APPROVED for a directory the author never approved,
// such as one saved before approvals existed.
export async function restoreBackupDirectory(path: string): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeBackupCommand<void>("restore_backup_directory", { path });
}

// Drop the approval once the author is back on the default directory.
export async function forgetBackupDirectory(): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeBackupCommand<void>("forget_backup_directory");
}

/** Which dictation backend this build has, or null when it has none. */
export function dictationPlatform(): DictationPlatform | null {
  if (IS_WEB) return "web";
  // The native engine exists for Linux only; the Rust side confirms at runtime.
  if (IS_DESKTOP && typeof navigator !== "undefined" && /Linux/.test(navigator.userAgent))
    return "tauri-linux";
  return null;
}

export async function createRecognizerHost(): Promise<RecognizerHost> {
  if (IS_WEB) {
    const { createWebRecognizerHost } = await import("@/lib/platform/web/dictation/host");
    return createWebRecognizerHost();
  }
  const { createTauriRecognizerHost } = await import("@/lib/platform/tauri/dictation");
  return createTauriRecognizerHost();
}

export async function getModelFiles(): Promise<ModelFiles> {
  if (IS_WEB) {
    const { cacheModelFiles } = await import("@/lib/platform/web/dictation/cache-model-files");
    return cacheModelFiles;
  }
  const { tauriModelFiles } = await import("@/lib/platform/tauri/dictation");
  return tauriModelFiles;
}

export async function getSpellCheckDictionaryFiles(): Promise<DownloadedFiles> {
  if (IS_WEB) {
    const { webDownloadedFiles } = await import("@/lib/platform/web/downloaded-files");
    return webDownloadedFiles("maibuk-spellcheck-v1", "/spell-check/");
  }
  const { tauriDownloadedFiles } = await import("@/lib/platform/tauri/downloaded-files");
  return tauriDownloadedFiles("spell-check-dictionaries");
}

export async function getPdfFontFiles(): Promise<DownloadedFiles> {
  if (IS_WEB) {
    const { webDownloadedFiles } = await import("@/lib/platform/web/downloaded-files");
    return webDownloadedFiles("maibuk-pdf-fonts-v1", "/pdf-fonts/");
  }
  const { tauriDownloadedFiles } = await import("@/lib/platform/tauri/downloaded-files");
  return tauriDownloadedFiles("pdf-fonts");
}
