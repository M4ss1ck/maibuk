import i18n from "@/i18n";
import { PLUGIN_PREFIX } from "@/features/plugins/ids";
import { manifestRunsOn } from "@/features/plugins/host-platform";
import { MANIFEST_LANGUAGES } from "@/features/plugins/manifest-constants";
import { applyPluginLocale, parsePluginLocale } from "@/features/plugins/manifest-validate";
import {
  currentUILanguage,
  deleteRegisteredContributions,
  getRegisteredContributions,
  notifyContributionsChange,
  pluginPageRoute,
  setRegisteredContributions,
  type PluginCommandDef,
  type PluginCanvasReferenceSourceDef,
  type PluginItemMenuEntryDef,
  type PluginPageDef,
  type PluginSidebarEntryDef,
  type PluginTarget,
} from "@/features/plugins/contributions-registry";
import type {
  PluginContributionId,
  PluginFolder,
  PluginLocale,
  PluginManifest,
} from "@/features/plugins/types";
import {
  currentSettingsPlatform,
  registerPluginSettingsRows,
  type PluginSettingsRowDeclaration,
  type SettingsPlatform,
} from "@/features/settings/rows";
import {
  registerToolbarButtons,
  type PluginToolbarButtonDeclaration,
} from "@/features/settings/toolbar-config";
import type { Language } from "@/features/settings/types";
import {
  PLUGIN_COMMAND_PREFIX,
  isCoreContextName,
  registerPluginCommands,
  type PluginCommandDeclaration,
  type PluginCommandId,
} from "@/lib/shortcut-registry";

export {
  currentUILanguage,
  getPluginCanvasReferenceSources,
  getPluginCommand,
  getPluginCommands,
  getPluginItemMenuEntries,
  getPluginPage,
  getPluginPages,
  getPluginSidebarEntries,
  onPluginContributionsChange,
  resetPluginContributionsForTests,
} from "@/features/plugins/contributions-registry";
export { pluginPageRoute };
export type {
  PluginCommandDef,
  PluginCanvasReferenceSourceDef,
  PluginItemMenuEntryDef,
  PluginPageDef,
  PluginSidebarEntryDef,
  PluginTarget,
};

function deriveCommandContexts(
  pluginId: string,
  contexts: readonly string[],
  pageLocalIds: ReadonlySet<string>
): readonly string[] {
  return contexts.map((context) => {
    if (isCoreContextName(context)) return context;
    if (pageLocalIds.has(context)) return `${PLUGIN_COMMAND_PREFIX}${pluginId}.${context}`;
    return context;
  });
}

const LOCALE_FILE_PATTERN = /^locales\/([a-z]+)\.json$/;

export function readPluginLocales(
  folder: PluginFolder,
  manifest: PluginManifest
): Partial<Record<Language, PluginLocale>> {
  const locales: Partial<Record<Language, PluginLocale>> = {};
  for (const file of folder.files) {
    const match = LOCALE_FILE_PATTERN.exec(file.path);
    if (!match) continue;
    const language = match[1];
    if (!(MANIFEST_LANGUAGES as readonly string[]).includes(language)) continue;
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
    } catch {
      continue;
    }
    const result = parsePluginLocale(text, language, manifest);
    if (result.ok) locales[language as Language] = result.locale;
    else console.warn(`Plugin ${manifest.id} locale "${language}" was refused`, result.problems);
  }
  return locales;
}

function localizedLabelPerLanguage(
  manifest: PluginManifest,
  locales: Partial<Record<Language, PluginLocale>>,
  localId: string
): Partial<Record<Language, string>> {
  const labels: Partial<Record<Language, string>> = {};
  for (const language of Object.keys(locales) as Language[]) {
    const locale = locales[language];
    if (locale === undefined) continue;
    const command = applyPluginLocale(manifest, locale).contributes?.commands?.find(
      (item) => item.id === localId
    );
    if (command !== undefined) labels[language] = command.label;
  }
  return labels;
}

export interface PluginContributionsSource {
  manifest: PluginManifest;
  folder: PluginFolder;
}

export function registerPluginContributions(source: PluginContributionsSource): () => void {
  const { manifest, folder } = source;
  const locales = readPluginLocales(folder, manifest);
  let unregisters: Array<() => void> = [];

  const apply = (): void => {
    const rollback = (): void => {
      for (const unregister of next.slice().reverse()) unregister();
      for (const unregister of unregisters.slice().reverse()) unregister();
      unregisters = [];
      notifyContributionsChange();
    };
    const next: Array<() => void> = [];
    try {
      const platform = currentSettingsPlatform();
      if (!manifestRunsOn(manifest.platforms as readonly string[] | undefined, platform)) {
        unregisters = [];
        return;
      }
      const localized = applyPluginLocale(manifest, locales[currentUILanguage()] ?? {});
      const contributes = localized.contributes ?? {};
      const onPlatform = <T extends { platforms?: readonly SettingsPlatform[] }>(
        item: T
      ): boolean => item.platforms === undefined || item.platforms.includes(platform);

      const localizedCommands = (contributes.commands ?? []).filter(onPlatform);
      const defaultLanguageCommands = (manifest.contributes?.commands ?? []).filter(onPlatform);
      const commandById = new Map(localizedCommands.map((command) => [command.id, command]));
      const pages = (contributes.pages ?? []).filter(
        (page) => onPlatform(page) && commandById.has(page.command)
      );
      const sidebarEntries = (contributes.sidebarEntries ?? []).filter(onPlatform);
      const settingsRows = (contributes.settingsRows ?? []).filter(onPlatform);
      const toolbarButtons = (contributes.toolbarButtons ?? []).filter(
        (button) => onPlatform(button) && commandById.has(button.command)
      );
      const itemMenuEntries = (contributes.itemMenuEntries ?? []).filter(onPlatform);
      const canvasReferenceSources = contributes.canvasReferenceSources ?? [];

      if (defaultLanguageCommands.length > 0) {
        const declarations: PluginCommandDeclaration[] = defaultLanguageCommands.map((command) => ({
          id: command.id,
          label: command.label,
          labels: localizedLabelPerLanguage(manifest, locales, command.id),
          ...(command.keywords !== undefined ? { keywords: command.keywords } : {}),
          contexts: command.contexts,
          ...(command.defaults !== undefined ? { defaults: command.defaults } : {}),
          ...(command.web !== undefined ? { web: command.web } : {}),
          ...(command.voice !== undefined
            ? { voice: command.voice as unknown as PluginCommandDeclaration["voice"] }
            : {}),
          ...(command.navigates !== undefined ? { navigates: command.navigates } : {}),
          ...(command.opensDialog !== undefined ? { opensDialog: command.opensDialog } : {}),
        }));
        next.push(
          registerPluginCommands(manifest.id, {
            commands: declarations,
            defaultLanguage: manifest.defaultLanguage,
            ...(pages.length > 0 ? { pages: pages.map((page) => page.id) } : {}),
            ...(manifest.commandRenames !== undefined
              ? { commandRenames: manifest.commandRenames }
              : {}),
          })
        );
      }

      if (settingsRows.length > 0) {
        const declarations: PluginSettingsRowDeclaration[] = settingsRows.map((row) => ({
          id: row.id,
          label: row.label,
          ...(row.description !== undefined ? { description: row.description } : {}),
          ...(row.keywords !== undefined ? { keywords: row.keywords } : {}),
          ...(row.platforms !== undefined ? { platforms: row.platforms } : {}),
        }));
        next.push(
          registerPluginSettingsRows(manifest.id, {
            displayName: localized.name,
            rows: declarations,
            ...(manifest.rowRenames !== undefined ? { rowRenames: manifest.rowRenames } : {}),
          })
        );
      }

      if (toolbarButtons.length > 0) {
        const declarations: PluginToolbarButtonDeclaration[] = toolbarButtons.map((button) => ({
          id: button.id,
          command: button.command,
          icon: button.icon,
          toggle: button.toggle,
        }));
        next.push(
          registerToolbarButtons(manifest.id, {
            buttons: declarations,
            ...(manifest.buttonRenames !== undefined
              ? { buttonRenames: manifest.buttonRenames }
              : {}),
          })
        );
      }

      const pageDefs: PluginPageDef[] = pages.map((page) => ({
        pluginId: manifest.id,
        displayName: localized.name,
        localId: page.id,
        id: `${PLUGIN_PREFIX}${manifest.id}.${page.id}` as PluginContributionId,
        title: page.title,
        ...(page.frame !== undefined ? { frame: page.frame } : {}),
        ...(page.hideTitle === true ? { hideTitle: true as const } : {}),
        ...(page.hideBack === true ? { hideBack: true as const } : {}),
        commandId: `${PLUGIN_COMMAND_PREFIX}${manifest.id}.${page.command}` as PluginCommandId,
      }));
      const sidebarDefs: PluginSidebarEntryDef[] = [];
      for (const entry of sidebarEntries) {
        const page = pageDefs.find((candidate) => candidate.localId === entry.page);
        if (page === undefined) continue;
        sidebarDefs.push({
          ...page,
          pageId: page.localId,
          pageRoute: pluginPageRoute(manifest.id, page.localId),
          icon: entry.icon,
        });
      }
      const itemMenuDefs: PluginItemMenuEntryDef[] = [];
      for (const entry of itemMenuEntries) {
        const command = commandById.get(entry.command);
        if (command === undefined || command.targets === undefined) continue;
        itemMenuDefs.push({
          pluginId: manifest.id,
          displayName: localized.name,
          commandId: `${PLUGIN_COMMAND_PREFIX}${manifest.id}.${command.id}` as PluginCommandId,
          localId: command.id,
          label: command.label,
          targets: command.targets,
        });
      }
      const pageLocalIds = new Set(pageDefs.map((page) => page.localId));
      const commandDefs: PluginCommandDef[] = defaultLanguageCommands.map((command) => {
        const fullId = `${PLUGIN_COMMAND_PREFIX}${manifest.id}.${command.id}` as PluginCommandId;
        const page = pageDefs.find((candidate) => candidate.commandId === fullId);
        return {
          id: fullId,
          pluginId: manifest.id,
          localId: command.id,
          contexts: deriveCommandContexts(manifest.id, command.contexts, pageLocalIds),
          ...(command.targets !== undefined ? { targets: command.targets } : {}),
          ...(page !== undefined ? { pageId: page.localId } : {}),
        };
      });

      const canvasSourceDefs: PluginCanvasReferenceSourceDef[] = canvasReferenceSources.map(
        (source) => ({
          pluginId: manifest.id,
          displayName: localized.name,
          localId: source.id,
          id: `${PLUGIN_PREFIX}${manifest.id}.${source.id}` as PluginContributionId,
          label: source.label,
          icon: source.icon,
          ...(source.preview ? { preview: source.preview } : {}),
        })
      );

      const previous = getRegisteredContributions(manifest.id);
      const token = Symbol(manifest.id);
      if (
        commandDefs.length > 0 ||
        pageDefs.length > 0 ||
        sidebarDefs.length > 0 ||
        itemMenuDefs.length > 0 ||
        canvasSourceDefs.length > 0
      ) {
        setRegisteredContributions(manifest.id, {
          pluginId: manifest.id,
          displayName: localized.name,
          commands: commandDefs,
          pages: pageDefs,
          sidebarEntries: sidebarDefs,
          itemMenuEntries: itemMenuDefs,
          canvasReferenceSources: canvasSourceDefs,
          token,
        });
      } else if (previous !== undefined) {
        deleteRegisteredContributions(manifest.id);
      }
      next.push(() => {
        const current = getRegisteredContributions(manifest.id);
        if (current?.token !== token) return;
        deleteRegisteredContributions(manifest.id);
        notifyContributionsChange();
      });

      unregisters = next;
      notifyContributionsChange();
    } catch (error) {
      rollback();
      throw error;
    }
  };

  apply();
  const onLanguageChanged = () => {
    try {
      apply();
    } catch (error) {
      console.error(
        `Plugin ${manifest.id} contributions failed to re-register after a language change and were removed`,
        error
      );
    }
  };
  i18n.on("languageChanged", onLanguageChanged);
  return () => {
    i18n.off("languageChanged", onLanguageChanged);
    for (const unregister of unregisters.slice().reverse()) unregister();
    unregisters = [];
  };
}
