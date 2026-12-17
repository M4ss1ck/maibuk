import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";
import { ChevronDown, Puzzle } from "lucide-react";
import { Tooltip } from "@/components/ui";
import { runPluginCommand, runPluginCommandWarm } from "@/features/plugins/commands";
import {
  currentUILanguage,
  getPluginCommands,
  onPluginContributionsChange,
  type PluginCommandDef,
} from "@/features/plugins/contributions-registry";
import { resolvePluginTarget } from "@/features/plugins/target-context";
import type { PluginLifecycle } from "@/features/plugins/types";
import { usePluginItemContext } from "@/hooks/usePluginItemContext";
import { useInstalledPluginLifecycle, usePluginLifecycleRevision } from "@/hooks/usePluginSurface";
import { commandLabel } from "@/lib/shortcut-registry";

interface SelectionCommand {
  pluginId: string;
  command: PluginCommandDef;
  onIntent: boolean;
}

function selectionCommandsFor(lifecycle: PluginLifecycle): SelectionCommand[] {
  const commands: SelectionCommand[] = [];
  for (const installed of lifecycle.installed()) {
    const onIntent = installed.manifest.warmStart === "intent";
    const reachable = lifecycle.state(installed.pluginId)?.status === "ready" || onIntent;
    if (!reachable) continue;
    for (const command of getPluginCommands(installed.pluginId)) {
      if (command.pageId !== undefined || !command.targets?.includes("selection")) continue;
      commands.push({ pluginId: installed.pluginId, command, onIntent });
    }
  }
  return commands;
}

export function PluginSelectionMenu() {
  const lifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(lifecycle);
  const [, setContributionsRevision] = useState(0);
  useEffect(
    () => onPluginContributionsChange(() => setContributionsRevision((count) => count + 1)),
    []
  );
  if (lifecycle === null) return null;
  const commands = selectionCommandsFor(lifecycle);
  if (commands.length === 0) return null;
  return <SelectionMenu lifecycle={lifecycle} commands={commands} />;
}

function SelectionMenu({
  lifecycle,
  commands,
}: {
  lifecycle: PluginLifecycle;
  commands: SelectionCommand[];
}) {
  const { t } = useTranslation();
  const itemContext = usePluginItemContext();
  const itemContextRef = useRef(itemContext);
  itemContextRef.current = itemContext;

  if (itemContext.selection === null) return null;

  const label = t("plugins.selectionMenu.label");
  const language = currentUILanguage();
  const run = (commandId: string) => {
    const entry = commands.find((candidate) => candidate.command.id === commandId);
    if (entry === undefined) return;
    const execute = entry.onIntent ? runPluginCommandWarm : runPluginCommand;
    void execute(lifecycle, entry.pluginId, entry.command.localId, {
      readTarget: () => resolvePluginTarget(entry.command.targets, itemContextRef.current),
    });
  };

  return (
    <MenuTrigger>
      <Tooltip content={label}>
        <Button
          aria-label={label}
          className="flex items-center gap-0.5 rounded p-2 transition-colors hover:bg-muted data-pressed:bg-primary data-pressed:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Puzzle className="w-4 h-4" />
          <ChevronDown className="w-3 h-3" />
        </Button>
      </Tooltip>
      <Popover
        placement="bottom start"
        className="z-50 mt-1 min-w-max rounded-lg border border-border bg-card py-1 shadow-lg focus:outline-none"
      >
        <Menu aria-label={label} onAction={(key) => run(String(key))} className="outline-none">
          {commands.map(({ command }) => {
            const commandLabelText = commandLabel(command.id, t, language);
            return (
              <MenuItem
                key={command.id}
                id={command.id}
                data-command={command.id}
                textValue={commandLabelText}
                className="cursor-pointer whitespace-nowrap px-3 py-1.5 text-sm text-foreground outline-none data-focused:bg-muted"
              >
                {commandLabelText}
              </MenuItem>
            );
          })}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
