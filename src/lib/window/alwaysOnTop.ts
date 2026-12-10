import { IS_DESKTOP, setWindowAlwaysOnTop } from "@/lib/platform";
import { useSettingsStore } from "@/features/settings/store";

let unlisten: (() => void) | null = null;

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
      if (!focused || !useSettingsStore.getState().alwaysOnTop) {
        return;
      }
      void setWindowAlwaysOnTop(true).catch((error) => {
        console.error("Failed to re-apply always-on-top:", error);
      });
    });
  } catch {}
}
