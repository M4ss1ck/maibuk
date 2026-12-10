import { useEffect, useMemo, useRef } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import { pluginCommandBindings } from "@/features/plugins/commands";
import { setPluginNavigator } from "@/features/plugins/navigation";
import { useCommandRegistryRevision } from "@/hooks/useCommandRegistryRevision";
import { useInstalledPluginLifecycle, usePluginLifecycleRevision } from "@/hooks/usePluginSurface";
import { usePluginItemContext } from "@/hooks/usePluginItemContext";
import { useShortcuts } from "@/lib/shortcuts";
import type { PluginLifecycle } from "@/features/plugins/types";
import {
  ROUTE_CONTEXTS,
  commandIds,
  getCommand,
  isPluginCommandId,
  pluginIdOfCommand,
} from "@/lib/shortcut-registry";

export function activeRouteContexts(pathname: string): Set<string> {
  const active = new Set<string>(["global"]);
  for (const [pattern, contexts] of Object.entries(ROUTE_CONTEXTS)) {
    if (matchPath({ path: pattern, end: true }, pathname) !== null) {
      for (const context of contexts) active.add(context);
    }
  }
  return active;
}

function pluginsOfActiveContexts(active: ReadonlySet<string>): string[] {
  const pluginIds = new Set<string>();
  for (const id of commandIds()) {
    if (!isPluginCommandId(id)) continue;
    if (!getCommand(id).contexts.some((context) => active.has(context))) continue;
    const pluginId = pluginIdOfCommand(id);
    if (pluginId !== null) pluginIds.add(pluginId);
  }
  return [...pluginIds];
}

export function PluginCommands() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const lifecycle = useInstalledPluginLifecycle();
  const revision = useCommandRegistryRevision();
  const lifecycleRevision = usePluginLifecycleRevision(lifecycle);
  const itemContext = usePluginItemContext();
  const itemContextRef = useRef(itemContext);
  itemContextRef.current = itemContext;

  const bindings = useMemo(() => {
    if (!lifecycle) return [];
    const active = activeRouteContexts(pathname);
    return pluginCommandBindings(
      lifecycle,
      (route) => navigate(route),
      () => itemContextRef.current
    ).filter((binding) => getCommand(binding.id).contexts.some((context) => active.has(context)));
  }, [lifecycle, pathname, navigate, revision, lifecycleRevision, itemContext]);

  useShortcuts(bindings);

  useEffect(() => setPluginNavigator((to, options) => navigate(to, options)), [navigate]);

  const reached = useRef<{ owner: PluginLifecycle | null; ids: string[] }>({
    owner: null,
    ids: [],
  });
  useEffect(() => {
    if (!lifecycle) return;
    if (reached.current.owner !== lifecycle) reached.current = { owner: lifecycle, ids: [] };
    const current = pluginsOfActiveContexts(activeRouteContexts(pathname));
    for (const pluginId of reached.current.ids) {
      if (!current.includes(pluginId)) lifecycle.surfaceLeft(pluginId, "context");
    }
    for (const pluginId of current) {
      if (!reached.current.ids.includes(pluginId)) lifecycle.surfaceReached(pluginId, "context");
    }
    reached.current = { owner: lifecycle, ids: current };
  }, [lifecycle, pathname, revision]);

  useEffect(
    () => () => {
      if (!lifecycle) return;
      const { owner, ids } = reached.current;
      if (owner !== lifecycle) return;
      for (const pluginId of ids) lifecycle.surfaceLeft(pluginId, "context");
      reached.current = { owner, ids: [] };
    },
    [lifecycle]
  );

  return null;
}
