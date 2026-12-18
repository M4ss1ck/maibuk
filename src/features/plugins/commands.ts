import { getPluginApproval } from "@/features/plugins/approvals";
import {
  getPluginCommands,
  pluginPageRoute,
  type PluginTarget,
} from "@/features/plugins/contributions-registry";
import { PLUGIN_TARGETS } from "@/features/plugins/manifest-constants";
import {
  EMPTY_PLUGIN_ITEM_CONTEXT,
  resolvePluginTarget,
  type PluginItemContext,
} from "@/features/plugins/target-context";
import type { PluginLifecycle } from "@/features/plugins/types";
import type { RunnableBinding } from "@/lib/command-runner";
import { PLUGIN_COMMAND_PREFIX, type CommandId } from "@/lib/shortcut-registry";
import { PLUGIN_COMMAND_RUN_REQUEST } from "@/plugin-sdk/protocol";

export type PluginItemTarget =
  | { kind: Exclude<PluginTarget, "selection">; id: string }
  | PluginSelectionTarget;

export interface PluginSelectionTarget {
  kind: "selection";
  entity: { kind: "chapter" | "note"; id: string };
  range: { from: number; to: number };
  text: string;
}

function samePluginTarget(a: PluginItemTarget | null, b: PluginItemTarget | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind !== b.kind) return false;
  if (a.kind === "selection") {
    return (
      b.kind === "selection" &&
      a.entity.kind === b.entity.kind &&
      a.entity.id === b.entity.id &&
      a.range.from === b.range.from &&
      a.range.to === b.range.to &&
      a.text === b.text
    );
  }
  return b.kind !== "selection" && a.id === b.id;
}

export type PluginCommandBinding = RunnableBinding & {
  deferToOtherSource?: boolean;
  allowInInput?: boolean;
};

export type PluginCommandOutcome = "ran" | "unavailable" | "cancelled" | "refused";

export function pluginCommandId(pluginId: string, localId: string): CommandId {
  return `${PLUGIN_COMMAND_PREFIX}${pluginId}.${localId}` as CommandId;
}

export async function runPluginCommand(
  lifecycle: PluginLifecycle,
  pluginId: string,
  localId: string,
  options: { target?: PluginItemTarget; readTarget?: () => PluginItemTarget | null } = {}
): Promise<PluginCommandOutcome> {
  const runtime = lifecycle.runtime(pluginId);
  if (runtime === null) return "unavailable";
  let target: PluginItemTarget | null;
  if (options.readTarget !== undefined) {
    target = options.readTarget();
    if (target === null) return "cancelled";
  } else {
    target = options.target ?? null;
  }
  if (
    target !== null &&
    target.kind === "selection" &&
    !(getPluginApproval(pluginId)?.granted.includes("editor:read") ?? false)
  ) {
    return "refused";
  }
  try {
    await runtime.broker.request(PLUGIN_COMMAND_RUN_REQUEST, {
      id: localId,
      ...(target !== null ? { target } : {}),
    });
  } catch {
    return "refused";
  }
  if (options.readTarget !== undefined) {
    const after = options.readTarget();
    if (!samePluginTarget(after, target)) return "cancelled";
  }
  return "ran";
}

export async function runPluginCommandWarm(
  lifecycle: PluginLifecycle,
  pluginId: string,
  localId: string,
  options: { target?: PluginItemTarget; readTarget?: () => PluginItemTarget | null } = {}
): Promise<PluginCommandOutcome> {
  if (lifecycle.state(pluginId)?.status !== "ready") {
    const started = await lifecycle.start(pluginId, "warmStart");
    if (!started.ok) return "unavailable";
  }
  return runPluginCommand(lifecycle, pluginId, localId, options);
}

const ITEM_COMMAND_CONTEXTS = new Set<string>(["chapterItem", "noteItem", "canvasNode"]);
const BUILTIN_TARGETS: ReadonlySet<string> = new Set(PLUGIN_TARGETS);

function isItemContext(context: string, targets: readonly PluginTarget[] | undefined): boolean {
  if (ITEM_COMMAND_CONTEXTS.has(context)) return true;
  return (
    !BUILTIN_TARGETS.has(context) &&
    targets !== undefined &&
    targets.some((target) => target === context)
  );
}

function isItemOnlyContext(
  contexts: readonly string[],
  targets: readonly PluginTarget[] | undefined
): boolean {
  return contexts.length > 0 && contexts.every((context) => isItemContext(context, targets));
}

function runCommandFor(
  lifecycle: PluginLifecycle,
  pluginId: string,
  localId: string,
  onIntent: boolean,
  options: { target?: PluginItemTarget; readTarget?: () => PluginItemTarget | null } = {}
): Promise<PluginCommandOutcome> {
  return onIntent
    ? runPluginCommandWarm(lifecycle, pluginId, localId, options)
    : runPluginCommand(lifecycle, pluginId, localId, options);
}

export function pluginCommandBindings(
  lifecycle: PluginLifecycle,
  navigate: (route: string) => void,
  readContext: () => PluginItemContext = () => EMPTY_PLUGIN_ITEM_CONTEXT
): PluginCommandBinding[] {
  const bindings: PluginCommandBinding[] = [];
  for (const installed of lifecycle.installed()) {
    const ready = lifecycle.state(installed.pluginId)?.status === "ready";
    const onIntent = installed.manifest.warmStart === "intent";
    const reachable = ready || onIntent;
    for (const command of getPluginCommands(installed.pluginId)) {
      if (command.pageId !== undefined) {
        const route = pluginPageRoute(installed.pluginId, command.pageId);
        bindings.push({ id: command.id, enabled: true, onTrigger: () => navigate(route) });
        continue;
      }
      const allowInInput = command.contexts.includes("editor");
      const targets = command.targets;
      const hasTargets = (targets?.length ?? 0) > 0;
      if (hasTargets && !isItemOnlyContext(command.contexts, command.targets)) {
        const target = resolvePluginTarget(targets, readContext());
        if (target === null && targets?.every((candidate) => candidate === "selection")) continue;
        const hasItemContext = command.contexts.some((context) =>
          isItemContext(context, command.targets)
        );
        bindings.push({
          id: command.id,
          enabled: reachable && target !== null,
          deferToOtherSource: hasItemContext,
          allowInInput,
          onTrigger: () => {
            const live = resolvePluginTarget(targets, readContext());
            if (live === null) return;
            void runCommandFor(
              lifecycle,
              installed.pluginId,
              command.localId,
              onIntent,
              live.kind === "selection"
                ? { readTarget: () => resolvePluginTarget(targets, readContext()) }
                : { target: live }
            );
          },
        });
        continue;
      }
      bindings.push({
        id: command.id,
        enabled: reachable && !hasTargets,
        allowInInput,
        onTrigger: () => {
          void runCommandFor(lifecycle, installed.pluginId, command.localId, onIntent);
        },
      });
    }
  }
  return bindings;
}

export function pluginPageCommands(
  pluginId: string,
  pageId: string
): { localId: string; id: CommandId }[] {
  const context = `${PLUGIN_COMMAND_PREFIX}${pluginId}.${pageId}`;
  return getPluginCommands(pluginId)
    .filter((command) => command.contexts.includes(context))
    .map((command) => ({ localId: command.localId, id: command.id }));
}

export function pluginPageCommandBindings(
  lifecycle: PluginLifecycle,
  pluginId: string,
  pageId: string
): RunnableBinding[] {
  const ready = lifecycle.state(pluginId)?.status === "ready";
  return pluginPageCommands(pluginId, pageId).map((command) => ({
    id: command.id,
    enabled: ready,
    onTrigger: () => {
      void runPluginCommand(lifecycle, pluginId, command.localId);
    },
  }));
}
