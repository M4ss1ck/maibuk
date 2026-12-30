import type {
  DatabaseAdapter,
  FileSystemAdapter,
  DialogAdapter,
  OSAdapter,
  WebDialogAdapter,
  BackupAdapter,
  MediaFileAdapter,
  ClipboardAdapter,
  SystemNotificationAdapter,
  EndpointAdapter,
  PluginDirectoryAdapter,
  PluginFetchAdapter,
  UpdaterAdapter,
  TrayConfig,
  ResourceUsageSummary,
  SpeakerChannel,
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
  MediaFileAdapter,
  MediaFileInfo,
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

export async function createDatabase(path: string): Promise<DatabaseAdapter> {
  if (IS_WEB) {
    const { createWebDatabase } = await import("@/lib/platform/web/database");
    return createWebDatabase(path);
  } else {
    const { createTauriDatabase } = await import("@/lib/platform/tauri/database");
    return createTauriDatabase(path);
  }
}

export async function getFileSystem(): Promise<FileSystemAdapter> {
  if (IS_WEB) {
    const { webFileSystem } = await import("@/lib/platform/web/filesystem");
    return webFileSystem;
  } else {
    const { tauriFileSystem } = await import("@/lib/platform/tauri/filesystem");
    return tauriFileSystem;
  }
}

export async function createMediaFiles(): Promise<MediaFileAdapter> {
  if (IS_WEB) {
    const { createWebMediaFiles } = await import("@/lib/platform/web/media-files");
    return createWebMediaFiles();
  }
  const { createTauriMediaFiles } = await import("@/lib/platform/tauri/media-files");
  return createTauriMediaFiles();
}

export async function getDialog(): Promise<DialogAdapter> {
  if (IS_WEB) {
    const { webDialog } = await import("@/lib/platform/web/dialog");
    return webDialog;
  } else {
    const { tauriDialog } = await import("@/lib/platform/tauri/dialog");
    return tauriDialog;
  }
}

export async function getWebDialog(): Promise<WebDialogAdapter> {
  const { webDialog } = await import("@/lib/platform/web/dialog");
  return webDialog;
}

export async function openExternal(url: string): Promise<void> {
  if (IS_WEB) {
    window.open(url, "_blank", "noopener,noreferrer");
  } else {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  }
}

export async function setWindowAlwaysOnTop(enabled: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setAlwaysOnTop(enabled);
}

export async function setWindowFullscreen(enabled: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    setSystemBarsHidden(enabled);
    return;
  }
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setFullscreen(enabled);
}

export async function setTraySyncing(syncing: boolean): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("set_tray_syncing", { syncing });
}

export async function configureTray(config: TrayConfig): Promise<void> {
  if (!isDesktopRuntime()) {
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("configure_tray", { config });
}

export async function getResourceUsageSummary(): Promise<ResourceUsageSummary | null> {
  if (!isDesktopRuntime()) {
    return null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ResourceUsageSummary | null>("resource_usage_summary");
}

export async function onResourceUsageSummary(
  listener: (summary: ResourceUsageSummary) => void
): Promise<() => void> {
  if (!isDesktopRuntime()) {
    return () => {};
  }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<ResourceUsageSummary>("resource-usage://changed", (event) =>
    listener(event.payload)
  );
}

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

export async function isLaunchOnStartupEnabled(): Promise<boolean> {
  if (!isDesktopRuntime()) {
    return false;
  }
  const { isEnabled } = await import("@tauri-apps/plugin-autostart");
  return isEnabled();
}

export async function getOS(): Promise<OSAdapter> {
  if (IS_WEB) {
    const { webOS } = await import("@/lib/platform/web/os");
    return webOS;
  } else {
    const { tauriOS } = await import("@/lib/platform/tauri/os");
    return tauriOS;
  }
}

export async function getUpdater(): Promise<UpdaterAdapter> {
  if (!IS_DESKTOP) {
    const { webUpdater } = await import("@/lib/platform/web/updater");
    return webUpdater;
  }
  const { tauriUpdater } = await import("@/lib/platform/tauri/updater");
  return tauriUpdater;
}

export async function getClipboard(): Promise<ClipboardAdapter> {
  if (IS_WEB) {
    const { webClipboard } = await import("@/lib/platform/web/clipboard");
    return webClipboard;
  }
  const { tauriClipboard } = await import("@/lib/platform/tauri/clipboard");
  return tauriClipboard;
}

export async function getSystemNotifications(): Promise<SystemNotificationAdapter> {
  if (IS_WEB) {
    const { webSystemNotifications } = await import("@/lib/platform/web/system-notifications");
    return webSystemNotifications;
  }
  const { tauriSystemNotifications } = await import("@/lib/platform/tauri/system-notifications");
  return tauriSystemNotifications;
}

export async function getPluginFetch(): Promise<PluginFetchAdapter> {
  if (IS_WEB) {
    const { webPluginFetch } = await import("@/lib/platform/web/network");
    return webPluginFetch;
  }
  const { tauriPluginFetch } = await import("@/lib/platform/tauri/network");
  return tauriPluginFetch;
}

export async function createBackup(customDir?: string | null): Promise<BackupAdapter> {
  if (IS_WEB) {
    const { createWebBackup } = await import("@/lib/platform/web/backup");
    return createWebBackup();
  }
  if (customDir) await restoreBackupDirectory(customDir);
  const { createTauriBackup } = await import("@/lib/platform/tauri/backup");
  return createTauriBackup(customDir ?? undefined);
}

export async function getPluginDirectory(): Promise<PluginDirectoryAdapter> {
  if (IS_WEB) {
    const { createWebPluginDirectory } = await import("@/lib/platform/web/plugins");
    return createWebPluginDirectory();
  }
  const { createTauriPluginDirectory } = await import("@/lib/platform/tauri/plugins");
  return createTauriPluginDirectory();
}

export async function getPluginEndpoint(): Promise<EndpointAdapter> {
  if (!IS_DESKTOP) {
    const { webPluginEndpoint } = await import("@/lib/platform/web/endpoint");
    return webPluginEndpoint;
  }
  const { tauriPluginEndpoint } = await import("@/lib/platform/tauri/endpoint");
  return tauriPluginEndpoint;
}

export async function getDefaultBackupDirectory(): Promise<string | null> {
  if (IS_WEB) return null;
  const { resolveTauriBackupDir } = await import("@/lib/platform/tauri/backup");
  return resolveTauriBackupDir();
}

export const BACKUP_DIRECTORY_NOT_APPROVED = "BACKUP_DIRECTORY_NOT_APPROVED";

async function invokeBackupCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
}

export async function pickBackupDirectory(defaultPath?: string): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  return invokeBackupCommand<string | null>("pick_backup_directory", {
    defaultPath: defaultPath || null,
  });
}

export async function requestBackupDirectory(path: string, locale: string): Promise<boolean> {
  if (!isDesktopRuntime()) return true;
  return invokeBackupCommand<boolean>("request_backup_directory", { path, locale });
}

export async function restoreBackupDirectory(path: string): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeBackupCommand<void>("restore_backup_directory", { path });
}

export async function forgetBackupDirectory(): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeBackupCommand<void>("forget_backup_directory");
}

export function dictationPlatform(): DictationPlatform | null {
  if (IS_WEB) return "web";
  if (IS_DESKTOP && TAURI_PLATFORM === "windows") return "tauri-windows";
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

export type { SpeakerChannel } from "@/lib/platform/types";

export const SPEAKER_PATH = "/speaker";

export async function openSpeakerChannel(
  listener: (message: unknown) => void
): Promise<SpeakerChannel> {
  if (isDesktopRuntime()) {
    const { openTauriSpeakerChannel } = await import("@/lib/platform/tauri/speaker");
    return openTauriSpeakerChannel(listener);
  }
  const { openWebSpeakerChannel } = await import("@/lib/platform/web/speaker");
  return openWebSpeakerChannel(listener);
}

export async function openSpeakerWindow(title: string): Promise<void> {
  if (!isDesktopRuntime()) {
    window.open(SPEAKER_PATH, "maibuk-speaker", "popup,width=960,height=640");
    return;
  }
  const { openTauriSpeakerWindow } = await import("@/lib/platform/tauri/speaker");
  await openTauriSpeakerWindow(SPEAKER_PATH, title);
}

export async function closeSpeakerWindow(): Promise<void> {
  if (!isDesktopRuntime()) {
    window.close();
    return;
  }
  const { closeTauriSpeakerWindow } = await import("@/lib/platform/tauri/speaker");
  await closeTauriSpeakerWindow();
}
