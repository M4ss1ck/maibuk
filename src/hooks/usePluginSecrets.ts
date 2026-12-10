import { useEffect, useState } from "react";
import { getPluginSecretStore } from "@/features/plugins/secret-store";

export interface PluginSecrets {
  canRemember: boolean;
  names: string[];
  remembered: boolean;
  setRemembered(on: boolean): void;
}

export function usePluginSecrets(pluginId: string, active = true): PluginSecrets {
  const store = getPluginSecretStore();
  const canRemember = typeof store?.setRemembered === "function";
  const [names, setNames] = useState<string[]>([]);
  const [remembered, setRememberedState] = useState<boolean>(() =>
    canRemember ? store?.isRemembered?.(pluginId) === true : false
  );

  useEffect(() => {
    if (!active || !store) return;
    let live = true;
    setRememberedState(store.isRemembered?.(pluginId) === true);
    void Promise.resolve(store.listNames(pluginId))
      .then((next) => {
        if (live) setNames(next);
      })
      .catch(() => {
        if (live) setNames([]);
      });
    return () => {
      live = false;
    };
  }, [store, pluginId, active]);

  function setRemembered(on: boolean): void {
    if (!store?.setRemembered) return;
    setRememberedState(on);
    void Promise.resolve(store.setRemembered(pluginId, on)).catch(() => {});
  }

  return { canRemember, names, remembered, setRemembered };
}
