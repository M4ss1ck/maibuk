import { IS_DESKTOP } from "@/lib/platform";
import { useSettingsStore } from "@/features/settings/store";
import { runShutdown } from "@/lib/window/shutdown";

let unlisten: (() => void) | null = null;

let closeGuard: (() => Promise<boolean>) | null = null;

export function setCloseGuard(guard: (() => Promise<boolean>) | null): void {
  closeGuard = guard;
}

export async function installWindowCloseHandler(): Promise<void> {
  if (
    !IS_DESKTOP ||
    unlisten ||
    typeof window === "undefined" ||
    !("__TAURI_INTERNALS__" in window)
  ) {
    return;
  }
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    unlisten = await win.onCloseRequested(async (event) => {
      event.preventDefault();
      if (useSettingsStore.getState().closeToTray) {
        await win.hide();
        return;
      }
      if (closeGuard && !(await closeGuard())) {
        return;
      }
      await runShutdown("exit");
    });
  } catch {}
}
