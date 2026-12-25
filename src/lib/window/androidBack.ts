import type { PluginListener } from "@tauri-apps/api/core";
import { IS_ANDROID } from "@/lib/platform";
import { runTopBackDismiss } from "@/lib/platform/backDismiss";

let backButtonListener: PluginListener | null = null;
let installing = false;
let upNavigator: ((to: string) => void) | null = null;

export function registerBackUpNavigator(navigateTo: (to: string) => void): () => void {
  upNavigator = navigateTo;
  return () => {
    if (upNavigator === navigateTo) upNavigator = null;
  };
}

export function parentRouteOf(path: string): string | null {
  const cover = path.match(/^(\/book\/[^/]+)\/cover$/);
  if (cover) return cover[1];
  if (/^\/book\/[^/]+$/.test(path)) return "/";
  const presenting = path.match(/^(\/presentations\/[^/]+)\/present$/);
  if (presenting) return presenting[1];
  const child = path.match(/^(\/(?:notes|canvas|presentations))\/[^/]+$/);
  if (child) return child[1];
  return null;
}

export async function installAndroidBackHandler(): Promise<void> {
  if (!IS_ANDROID || backButtonListener || installing || typeof window === "undefined") return;
  installing = true;
  try {
    const { onBackButtonPress } = await import("@tauri-apps/api/app");
    backButtonListener = await onBackButtonPress(async ({ canGoBack }) => {
      if (runTopBackDismiss()) return;
      if (canGoBack) {
        window.history.back();
        return;
      }
      const parent = parentRouteOf(window.location.pathname);
      if (parent && upNavigator) {
        upNavigator(parent);
        return;
      }
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("exit_app");
      } catch {
        const { exit } = await import("@tauri-apps/plugin-process");
        await exit(0);
      }
    });
  } catch {
  } finally {
    installing = false;
  }
}
