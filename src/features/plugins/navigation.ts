import { getPluginPage, pluginPageRoute } from "@/features/plugins/contributions-registry";
import { waitForPluginEditor } from "@/features/plugins/editor-host";
import type {
  PluginEntityTarget,
  PluginNavigator,
  PluginPageOpenResult,
  PluginReturnTarget,
  PluginRevealRange,
  PluginRoute,
} from "@/features/plugins/types";
import { getDatabase } from "@/lib/db";

let navigator: PluginNavigator | null = null;

const pendingReturnTargets = new Map<string, Array<{ target: PluginReturnTarget }>>();

function currentReturnTarget(callerId: string | undefined): PluginReturnTarget | null {
  if (callerId === undefined) return null;
  const stack = pendingReturnTargets.get(callerId);
  if (stack === undefined || stack.length === 0) return null;
  return stack[stack.length - 1].target;
}

export function setPluginNavigator(next: PluginNavigator | null): () => void {
  navigator = next;
  return () => {
    if (navigator === next) navigator = null;
  };
}

export async function resolvePluginEntityRoute(
  target: PluginEntityTarget
): Promise<PluginRoute | null> {
  const db = await getDatabase();
  switch (target.kind) {
    case "book": {
      const rows = await db.select<{ id: string }[]>("SELECT id FROM books WHERE id = ?", [
        target.id,
      ]);
      if (rows.length === 0) return null;
      return { to: `/book/${target.id}` };
    }
    case "chapter": {
      const rows = await db.select<{ book_id: string }[]>(
        "SELECT book_id FROM chapters WHERE id = ?",
        [target.id]
      );
      if (rows.length === 0) return null;
      return { to: `/book/${rows[0].book_id}`, state: { openChapterId: target.id } };
    }
    case "note": {
      const rows = await db.select<{ id: string }[]>("SELECT id FROM notes WHERE id = ?", [
        target.id,
      ]);
      if (rows.length === 0) return null;
      return { to: `/notes/${target.id}` };
    }
    case "canvas": {
      const rows = await db.select<{ id: string }[]>("SELECT id FROM canvases WHERE id = ?", [
        target.id,
      ]);
      if (rows.length === 0) return null;
      return { to: `/canvas/${target.id}` };
    }
  }
}

export async function openPluginEntity(
  target: PluginEntityTarget,
  reveal?: PluginRevealRange,
  callerId?: string
): Promise<void> {
  const route = await resolvePluginEntityRoute(target);
  if (route === null || navigator === null) return;
  const base = reveal !== undefined ? { ...(route.state ?? {}), reveal } : route.state;
  const returnTarget = currentReturnTarget(callerId);
  const state =
    returnTarget !== null
      ? { ...(base ?? {}), returnTo: returnTarget.to, returnLabel: returnTarget.label }
      : base;
  const editorReady = waitForPluginEditor(target);
  navigator(route.to, state !== undefined ? { state } : undefined);
  await editorReady;
}

export async function withPluginReturnTarget<T>(
  callerId: string,
  target: PluginReturnTarget,
  run: () => Promise<T>
): Promise<T> {
  const entry = { target };
  const stack = pendingReturnTargets.get(callerId);
  if (stack === undefined) pendingReturnTargets.set(callerId, [entry]);
  else stack.push(entry);
  try {
    return await run();
  } finally {
    const entries = pendingReturnTargets.get(callerId);
    if (entries !== undefined) {
      const index = entries.indexOf(entry);
      if (index !== -1) entries.splice(index, 1);
      if (entries.length === 0) pendingReturnTargets.delete(callerId);
    }
  }
}

const shownReturnTargets = new Map<string, { to: string; label: string }>();

const shownReturnTargetListeners = new Set<(pluginId: string, label: string | null) => void>();

export function setShownPluginReturnTarget(
  pluginId: string,
  target: PluginReturnTarget | null
): void {
  const previous = shownReturnTargets.get(pluginId);
  if (target === null) {
    if (previous === undefined) return;
    shownReturnTargets.delete(pluginId);
  } else {
    if (previous?.to === target.to && previous.label === target.label) return;
    shownReturnTargets.set(pluginId, { to: target.to, label: target.label });
  }
  for (const listener of shownReturnTargetListeners) listener(pluginId, target?.label ?? null);
}

export function shownPluginReturnLabel(pluginId: string): string | null {
  return shownReturnTargets.get(pluginId)?.label ?? null;
}

export function onShownPluginReturnTargetChange(
  listener: (pluginId: string, label: string | null) => void
): () => void {
  shownReturnTargetListeners.add(listener);
  return () => {
    shownReturnTargetListeners.delete(listener);
  };
}

export function returnFromPluginPage(pluginId: string): { status: "returned" | "none" } {
  const target = shownReturnTargets.get(pluginId);
  if (target === undefined || navigator === null) return { status: "none" };
  navigator(target.to);
  return { status: "returned" };
}

export async function openPluginPage(
  pluginId: string,
  pageId: string,
  callerId?: string
): Promise<PluginPageOpenResult> {
  if (getPluginPage(pluginId, pageId) === undefined) return { status: "not-found" };
  const route = pluginPageRoute(pluginId, pageId);
  const returnTarget = currentReturnTarget(callerId);
  if (returnTarget === null) {
    navigator?.(route);
  } else {
    navigator?.(route, {
      state: { returnTo: returnTarget.to, returnLabel: returnTarget.label },
    });
  }
  return { status: "opened" };
}
