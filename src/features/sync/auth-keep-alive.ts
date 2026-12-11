import { useSyncStore } from "@/features/sync/store";
import { AUTH_CHECK_INTERVAL_MS } from "@/features/sync/auth-policy";

let uninstall: (() => void) | null = null;

export function installAuthKeepAlive(): () => void {
  if (uninstall) return uninstall;

  const check = () => {
    void useSyncStore.getState().keepSessionAlive();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") check();
  };

  const timer = setInterval(check, AUTH_CHECK_INTERVAL_MS);
  window.addEventListener("online", check);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", onVisibilityChange);

  uninstall = () => {
    clearInterval(timer);
    window.removeEventListener("online", check);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    uninstall = null;
  };
  return uninstall;
}
