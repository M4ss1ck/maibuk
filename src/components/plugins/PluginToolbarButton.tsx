import { useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { ToolbarButton } from "@/components/editor/ToolbarButton";
import { PluginIcon } from "@/components/plugins/PluginIcon";
import { pluginCommandId, runPluginCommand } from "@/features/plugins/commands";
import { currentUILanguage, getPluginCommand } from "@/features/plugins/contributions-registry";
import { onEditorFocusChanged, pluginEditorTargetKey } from "@/features/plugins/editor-host";
import { resolvePluginTarget } from "@/features/plugins/target-context";
import {
  isToolbarPressed,
  subscribeToolbarPressed,
  toolbarPressedRevision,
} from "@/features/plugins/toolbar-pressed";
import { registeredToolbarButtons } from "@/features/settings/toolbar-config";
import type { PluginToolbarButtonId } from "@/features/settings/toolbar-config";
import {
  useInstalledPluginLifecycle,
  usePluginLifecycleRevision,
  usePluginSurface,
} from "@/hooks/usePluginSurface";
import { usePluginItemContext } from "@/hooks/usePluginItemContext";
import { useToolbarRegistryRevision } from "@/hooks/useToolbarRegistryRevision";
import { commandLabel } from "@/lib/shortcut-registry";

export function PluginToolbarButton({
  id,
  iconSize,
}: {
  id: PluginToolbarButtonId;
  iconSize: "sm" | "md";
}) {
  const { t } = useTranslation();
  useToolbarRegistryRevision();
  const lifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(lifecycle);
  const button = registeredToolbarButtons().find((candidate) => candidate.id === id);
  usePluginSurface(button?.pluginId, `toolbar:${id}`);
  const itemContext = usePluginItemContext();
  const itemContextRef = useRef(itemContext);
  itemContextRef.current = itemContext;
  useSyncExternalStore(subscribeToolbarPressed, toolbarPressedRevision);
  const editorTarget = useSyncExternalStore(onEditorFocusChanged, pluginEditorTargetKey);

  if (button === undefined || button.command === undefined) return null;
  const commandId = pluginCommandId(button.pluginId, button.command);
  const label = commandLabel(commandId, t, currentUILanguage());
  const ready = lifecycle?.state(button.pluginId)?.status === "ready";
  const isActive = button.toggle
    ? ready && isToolbarPressed(button.pluginId, button.localId)
    : undefined;
  const command = getPluginCommand(button.pluginId, button.command);
  const targets = command?.targets;
  const needsEditor =
    command !== undefined &&
    command.contexts.length > 0 &&
    command.contexts.every((context) => context === "editor");
  const hasTargets = (targets?.length ?? 0) > 0;
  const target =
    hasTargets && targets !== undefined ? resolvePluginTarget(targets, itemContext) : null;
  const icon = iconSize === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";

  return (
    <ToolbarButton
      label={label}
      shortcut={commandId}
      disabled={!ready || (hasTargets && target === null) || (needsEditor && editorTarget === null)}
      isActive={isActive}
      onClick={() => {
        if (!lifecycle) return;
        const live =
          hasTargets && targets !== undefined
            ? resolvePluginTarget(targets, itemContextRef.current)
            : null;
        if (hasTargets && live === null) return;
        void runPluginCommand(
          lifecycle,
          button.pluginId,
          button.command as string,
          live !== null ? { target: live } : {}
        );
      }}
    >
      <PluginIcon icon={button.icon} className={icon} />
    </ToolbarButton>
  );
}
