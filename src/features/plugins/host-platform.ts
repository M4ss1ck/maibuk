import {
  WINDOWS_FRAME_RECORD,
  windowsFrameRecordPasses,
  type WindowsFrameRecord,
} from "@/features/plugins/windows-frame-record";
import { IS_WINDOWS, TAURI_PLATFORM } from "@/lib/platform/windows";

export type PluginHostPlatform = "web" | "desktop" | "android";

export const PLUGIN_HOST_UNSUPPORTED_PLATFORMS: readonly PluginHostPlatform[] = [];

export function pluginsRunOn(platform: PluginHostPlatform): boolean {
  return !PLUGIN_HOST_UNSUPPORTED_PLATFORMS.includes(platform);
}

export function manifestRunsOn(
  platforms: readonly string[] | undefined,
  platform: PluginHostPlatform
): boolean {
  if (!pluginsRunOn(platform)) return false;
  if (platforms === undefined) return platform === "desktop" || platform === "web";
  return platforms.includes(platform);
}

export function pluginFrameAvailableOn(
  platform: string | null,
  windowsRecord: WindowsFrameRecord | null | undefined = WINDOWS_FRAME_RECORD
): boolean {
  if (platform === "windows") return windowsFrameRecordPasses(windowsRecord);
  return true;
}

export function isPluginFrameAvailable(): boolean {
  return pluginFrameAvailableOn(IS_WINDOWS ? "windows" : TAURI_PLATFORM);
}
