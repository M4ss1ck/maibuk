import { IS_DESKTOP, setWindowAlwaysOnTop } from "@/lib/platform";
import { useSettingsStore } from "@/features/settings/store";

let unlisten: (() => void) | null = null;
let suspended = false;

export async function applyAlwaysOnTop(enabled: boolean): Promise<void> {
  await setWindowAlwaysOnTop(enabled && !suspended);
}

async function setSuspended(next: boolean): Promise<void> {
  if (suspended === next) return;
  suspended = next;
  if (!useSettingsStore.getState().alwaysOnTop) return;
  try {
    await setWindowAlwaysOnTop(!next);
  } catch (error) {
    console.error("Failed to change always-on-top while presenting:", error);
  }
}

export const suspendAlwaysOnTop = () => setSuspended(true);
export const resumeAlwaysOnTop = () => setSuspended(false);

export async function installAlwaysOnTopReapply(): Promise<void> {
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
    unlisten = await getCurrentWindow().onFocusChanged(({ payload: focused }) => {
      if (!focused || suspended || !useSettingsStore.getState().alwaysOnTop) {
        return;
      }
      void setWindowAlwaysOnTop(true).catch((error) => {
        console.error("Failed to re-apply always-on-top:", error);
      });
    });
  } catch {}
}
