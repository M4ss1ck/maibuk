import type { TFunction } from "i18next";
import type { LocaleArrayKey, LocaleStringKey } from "@/lib/locale-keys";
import type { DictationLanguage } from "@/features/dictation/types";
import type { VoiceCommandSpec } from "@/features/dictation/voice-commands";
import { collapseContributionRenames } from "@/features/plugins/ids";
import { isRecordableStep, normalizeShortcut, shortcutKey } from "@/lib/shortcut-keys";

export type Step = string;
export type Shortcut = readonly Step[];

export const CORE_CONTEXTS = [
  "global",
  "bookList",
  "bookEditor",
  "coverDesigner",
  "export",
  "notes",
  "canvas",
  "presentations",
  "galleryLayout",
  "presentationEditor",
  "presenting",
  "ephemeral",
  "editor",
  "noteItem",
  "chapterItem",
  "canvasNode",
  "canvasItem",
  "presentationItem",
  "image",
  "footnoteItem",
  "symbolItem",
  "dataTable",
  "commandPalette",
  "settings",
  "pluginPage",
] as const;

export type CoreShortcutContext = (typeof CORE_CONTEXTS)[number];

export const PLUGIN_CONTEXT_NAME = "plugin";

export const PLUGIN_COMMAND_PREFIX = "plugin.";

export type PluginContext = `${typeof PLUGIN_COMMAND_PREFIX}${string}`;

export type ShortcutContext = CoreShortcutContext | PluginContext;

export type ShortcutSource = "editor-keymap";

export interface CommandDef {
  labelKey: LocaleStringKey;
  contexts: readonly ShortcutContext[];
  yieldsTo?: readonly string[];
  defaults: readonly Shortcut[];
  fixed?: readonly Shortcut[];
  fixedReasonKey?: LocaleStringKey;
  sealed?: true;
  keywordsKey?: LocaleArrayKey;
  web?: readonly Shortcut[];
  source?: ShortcutSource;
  voice?: VoiceCommandSpec;
  navigates?: true;
  opensDialog?: true;
}

export interface PluginCommandDef {
  id: PluginCommandId;
  pluginId: string;
  localId: string;
  label: string;
  labels: Readonly<Partial<Record<DictationLanguage, string>>>;
  defaultLanguage: DictationLanguage;
  keywords?: readonly string[];
  contexts: readonly ShortcutContext[];
  defaults: readonly Shortcut[];
  fixed?: readonly Shortcut[];
  web?: readonly Shortcut[];
  voice?: VoiceCommandSpec;
  navigates?: true;
  opensDialog?: true;
}

export type CommandDefinition = CommandDef | PluginCommandDef;

export function isPluginCommandDef(definition: CommandDefinition): definition is PluginCommandDef {
  return "pluginId" in definition;
}

export interface PluginCommandDeclaration {
  id: string;
  label: string;
  labels?: Readonly<Partial<Record<DictationLanguage, string>>>;
  keywords?: readonly string[];
  contexts: readonly string[];
  defaults?: readonly Shortcut[];
  web?: readonly Shortcut[];
  voice?: VoiceCommandSpec;
  navigates?: true;
  opensDialog?: true;
}

export interface PluginRegistration {
  commands: readonly PluginCommandDeclaration[];
  defaultLanguage: DictationLanguage;
  pages?: readonly string[];
  itemKinds?: readonly string[];
  commandRenames?: Readonly<Record<string, string>>;
}

const FIXED_UNDO = "shortcuts.fixed.undo";
const FIXED_NAVIGATION = "shortcuts.fixed.navigation";
const FIXED_ESCAPE = "shortcuts.fixed.escape";
const FIXED_FIELD = "shortcuts.fixed.findField";
const FIXED_TAB = "shortcuts.fixed.tab";
const FIXED_FAMILY = "shortcuts.fixed.family";
const FIXED_ACTIVATE = "shortcuts.fixed.activate";
const FIXED_FOCUS_KEY = "shortcuts.fixed.focusKey";

export const COMMANDS = {
  "global.gotoProjects": {
    labelKey: "shortcuts.gotoProjects",
    contexts: ["global"],
    defaults: [["g", "b"]],
    navigates: true,
  },
  "global.gotoNotes": {
    labelKey: "shortcuts.gotoNotes",
    contexts: ["global"],
    defaults: [["g", "n"]],
    navigates: true,
  },
  "global.gotoCanvas": {
    labelKey: "shortcuts.gotoCanvas",
    contexts: ["global"],
    defaults: [["g", "c"]],
    navigates: true,
  },
  "global.gotoPresentations": {
    labelKey: "shortcuts.gotoPresentations",
    contexts: ["global"],
    defaults: [["g", "p"]],
    navigates: true,
  },
  "global.gotoEphemeral": {
    labelKey: "shortcuts.gotoEphemeral",
    contexts: ["global"],
    defaults: [["g", "e"]],
    navigates: true,
    voice: {
      phrases: {
        en: ["go to ephemeral"],
      },
    },
  },
  "global.toggleMainSidebar": {
    labelKey: "shortcuts.toggleMainSidebar",
    contexts: ["global"],
    defaults: [["Mod+Shift+\\"]],
  },
  "global.setMainSidebarFull": {
    labelKey: "shortcuts.setMainSidebarFull",
    contexts: ["global"],
    defaults: [],
  },
  "global.setMainSidebarCompact": {
    labelKey: "shortcuts.setMainSidebarCompact",
    contexts: ["global"],
    defaults: [],
  },
  "global.setMainSidebarHidden": {
    labelKey: "shortcuts.setMainSidebarHidden",
    contexts: ["global"],
    defaults: [],
  },
  "global.gotoMetrics": {
    labelKey: "shortcuts.gotoMetrics",
    contexts: ["global"],
    defaults: [["g", "m"]],
    navigates: true,
  },
  "global.gotoSettings": {
    labelKey: "shortcuts.gotoSettings",
    contexts: ["global"],
    defaults: [["g", "s"]],
    navigates: true,
    keywordsKey: "shortcuts.keywords.gotoSettings",
  },
  "global.toggleTheme": {
    labelKey: "shortcuts.toggleTheme",
    contexts: ["global"],
    defaults: [["g", "t"]],
    keywordsKey: "shortcuts.keywords.toggleTheme",
  },
  "global.themeLight": {
    labelKey: "settings.light",
    contexts: ["global"],
    defaults: [],
    voice: { phrases: { en: ["light theme"], es: ["tema claro"] } },
  },
  "global.themeDark": {
    labelKey: "settings.dark",
    contexts: ["global"],
    defaults: [],
    voice: { phrases: { en: ["dark theme"], es: ["tema oscuro"] } },
  },
  "global.toggleEinkMode": {
    labelKey: "shortcuts.toggleEinkMode",
    contexts: ["global"],
    defaults: [],
    keywordsKey: "shortcuts.keywords.toggleEinkMode",
  },
  "global.themeSystem": {
    labelKey: "settings.system",
    contexts: ["global"],
    defaults: [],
    voice: { phrases: { en: ["system theme"], es: ["tema del sistema"] } },
  },
  "global.toggleShortcutHints": {
    labelKey: "shortcuts.toggleShortcutHints",
    contexts: ["global"],
    defaults: [["g", "h"]],
  },
  "global.syncNow": {
    labelKey: "shortcuts.syncNow",
    contexts: ["global"],
    defaults: [["Mod+Shift+y"]],
    keywordsKey: "shortcuts.keywords.syncNow",
  },
  "global.showHelp": {
    labelKey: "shortcuts.showHelp",
    contexts: ["global"],
    defaults: [["?"]],
    keywordsKey: "shortcuts.keywords.showHelp",
    voice: {
      phrases: {
        en: ["show shortcuts help", "show voice commands"],
        es: ["mostrar ayuda de atajos", "mostrar comandos de voz"],
      },
    },
  },
  "global.toggleAlwaysOnTop": {
    labelKey: "shortcuts.toggleAlwaysOnTop",
    contexts: ["global"],
    defaults: [["Mod+Alt+t"]],
    keywordsKey: "shortcuts.keywords.toggleAlwaysOnTop",
  },
  "global.openCommandPalette": {
    labelKey: "shortcuts.openCommandPalette",
    contexts: ["global"],
    defaults: [["F1"], ["Mod+Shift+p"]],
    web: [["F1"]],
  },
  "global.searchLibrary": {
    labelKey: "shortcuts.searchLibrary",
    contexts: ["global"],
    defaults: [["Mod+Alt+p"]],
  },
  "commandPalette.removeRecent": {
    labelKey: "commandPalette.removeFromRecent",
    contexts: ["commandPalette"],
    defaults: [["Shift+Delete"]],
  },
  "global.cyclePanesForward": {
    labelKey: "shortcuts.cyclePanesForward",
    contexts: ["global"],
    defaults: [["F6"]],
  },
  "global.cyclePanesBackward": {
    labelKey: "shortcuts.cyclePanesBackward",
    contexts: ["global"],
    defaults: [["Shift+F6"]],
  },
  "global.startTutorial": {
    labelKey: "shortcuts.startTutorial",
    contexts: ["global"],
    defaults: [["g", "u"]],
  },
  "global.openReleaseNotes": {
    labelKey: "shortcuts.openReleaseNotes",
    contexts: ["global"],
    defaults: [],
    keywordsKey: "shortcuts.keywords.openReleaseNotes",
  },
  "global.updateMaibuk": {
    labelKey: "update.command",
    contexts: ["global"],
    defaults: [],
  },
  "global.openPluginsSettings": {
    labelKey: "plugins.openSettings",
    contexts: ["global"],
    defaults: [],
    navigates: true,
  },
  "settings.reviewPlugin": {
    labelKey: "plugins.reviewEnable",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.togglePlugin": {
    labelKey: "plugins.management.commands.togglePlugin",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.keepMyCopy": {
    labelKey: "plugins.keep",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.replaceBuiltIn": {
    labelKey: "plugins.replace",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.removePlugin": {
    labelKey: "plugins.management.commands.removePlugin",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.reinstallBuiltIn": {
    labelKey: "plugins.management.commands.reinstallBuiltIn",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.deletePluginData": {
    labelKey: "plugins.management.commands.deletePluginData",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.restartPlugin": {
    labelKey: "plugins.management.commands.restartPlugin",
    contexts: ["settings"],
    defaults: [],
  },
  "pluginPage.tryAgain": {
    labelKey: "plugins.stoppedPanel.commands.tryAgain",
    contexts: ["pluginPage"],
    defaults: [],
  },
  "pluginPage.openSettings": {
    labelKey: "plugins.stoppedPanel.commands.openSettings",
    contexts: ["pluginPage"],
    defaults: [],
    navigates: true,
  },
  "pluginPage.back": {
    labelKey: "common.back",
    contexts: ["pluginPage"],
    defaults: [],
    navigates: true,
    voice: { phrases: { en: ["go back"], es: ["volver atrás"] } },
  },
  "settings.addPlugin": {
    labelKey: "plugins.management.commands.addPlugin",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.openPluginDirectory": {
    labelKey: "plugins.management.commands.openDirectory",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.changePluginDirectory": {
    labelKey: "plugins.management.commands.changeDirectory",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.resetSettings": {
    labelKey: "settings.resetSettings",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsPreview": {
    labelKey: "settings.diagnostics.previewLabel",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsCopy": {
    labelKey: "settings.diagnostics.copyLabel",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsSave": {
    labelKey: "settings.diagnostics.saveLabel",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsReport": {
    labelKey: "settings.diagnostics.reportLabel",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsClear": {
    labelKey: "settings.diagnostics.clearLabel",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.diagnosticsWebViewDebugging": {
    labelKey: "settings.diagnostics.webViewDebuggingLabel",
    contexts: ["settings"],
    defaults: [],
  },

  "dictation.toggle": {
    labelKey: "dictation.toggle",
    contexts: ["global"],
    defaults: [["Mod+Shift+Space"]],
    keywordsKey: "shortcuts.keywords.dictationToggle",
  },
  "dictation.toggleBar": {
    labelKey: "dictation.bar.toggle",
    contexts: ["global"],
    defaults: [],
  },
  "dictation.cycleLanguage": {
    labelKey: "dictation.cycleLanguage",
    contexts: ["global"],
    defaults: [],
  },
  "dictation.recordPhrase": {
    labelKey: "dictation.recordPhrase",
    contexts: ["global"],
    defaults: [],
  },
  "dictation.stop": {
    labelKey: "dictation.stop",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
    sealed: true,
    voice: { verbs: ["dictation"], targets: { en: ["dictation"], es: ["dictado"] } },
  },

  "tutorial.skip": {
    labelKey: "shortcuts.skipTutorial",
    contexts: ["global"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
  },

  "common.save": {
    labelKey: "shortcuts.save",
    contexts: ["bookEditor", "notes", "coverDesigner", "canvas", "presentationEditor"],
    defaults: [["Mod+s"]],
    voice: { phrases: { en: ["save now"], es: ["guardar ahora"] } },
  },
  "common.undo": {
    labelKey: "editor.undo",
    contexts: ["editor", "coverDesigner", "canvas", "presentationEditor"],
    source: "editor-keymap",
    defaults: [],
    fixed: [["Mod+z"]],
    fixedReasonKey: FIXED_UNDO,
    voice: { verbs: ["undo"], targets: { en: ["that"], es: ["eso"] } },
  },
  "common.redo": {
    labelKey: "editor.redo",
    contexts: ["editor", "coverDesigner", "canvas", "presentationEditor"],
    source: "editor-keymap",
    defaults: [["Mod+y"]],
    fixed: [["Mod+Shift+z"]],
    fixedReasonKey: FIXED_UNDO,
    voice: { verbs: ["redo"], targets: { en: ["that"], es: ["eso"] } },
  },
  "common.zoomIn": {
    labelKey: "shortcuts.zoomIn",
    contexts: ["editor", "coverDesigner", "canvas", "presentationEditor", "galleryLayout"],
    defaults: [["Mod++"], ["Mod+="]],
    voice: { phrases: { en: ["zoom in"], es: ["acercar vista"] } },
  },
  "common.zoomOut": {
    labelKey: "shortcuts.zoomOut",
    contexts: ["editor", "coverDesigner", "canvas", "presentationEditor", "galleryLayout"],
    defaults: [["Mod+-"]],
    voice: { phrases: { en: ["zoom out"], es: ["alejar vista"] } },
  },
  "common.delete": {
    labelKey: "shortcuts.deleteSelection",
    contexts: ["coverDesigner", "canvas", "presentationEditor"],
    defaults: [["Delete"], ["Backspace"]],
  },
  "common.back": {
    labelKey: "shortcuts.backFromEditor",
    contexts: ["bookEditor", "notes"],
    defaults: [["Backspace"]],
    navigates: true,
  },
  "common.find": {
    labelKey: "shortcuts.find",
    contexts: ["editor", "notes", "canvas"],
    defaults: [["Mod+f"]],
    voice: { phrases: { en: ["find text"], es: ["buscar texto"] } },
  },
  "common.matchCase": {
    labelKey: "editor.matchCase",
    contexts: ["commandPalette", "editor", "notes"],
    defaults: [["Alt+c"]],
  },
  "common.wholeWord": {
    labelKey: "editor.matchWholeWord",
    contexts: ["commandPalette", "editor", "notes"],
    defaults: [["Alt+w"]],
  },
  "common.useRegex": {
    labelKey: "editor.useRegex",
    contexts: ["commandPalette", "editor", "notes"],
    defaults: [["Alt+r"]],
  },

  "bookList.newBook": {
    labelKey: "shortcuts.newBook",
    contexts: ["bookList"],
    defaults: [["Mod+n"]],
    web: [["Alt+n"]],
    opensDialog: true,
  },
  "bookList.importEpub": { labelKey: "books.importEpub", contexts: ["bookList"], defaults: [] },
  "bookList.downloadApp": { labelKey: "nav.downloadApp", contexts: ["bookList"], defaults: [] },
  "bookList.jumpBooks": {
    labelKey: "shortcuts.jumpBooks",
    contexts: ["bookList"],
    defaults: [],
    fixed: [["1"], ["2"], ["3"], ["4"], ["5"], ["6"], ["7"], ["8"], ["9"]],
    fixedReasonKey: FIXED_FAMILY,
    sealed: true,
  },
  "bookList.moveSelectionNext": {
    labelKey: "shortcuts.moveSelectionNext",
    contexts: ["bookList"],
    defaults: [["j"]],
  },
  "bookList.moveSelectionPrevious": {
    labelKey: "shortcuts.moveSelectionPrevious",
    contexts: ["bookList"],
    defaults: [["k"]],
  },
  "bookList.openSelected": {
    labelKey: "shortcuts.openSelected",
    contexts: ["bookList"],
    defaults: [],
    fixed: [["Enter"]],
    fixedReasonKey: FIXED_ACTIVATE,
    sealed: true,
  },

  "bookEditor.saveVersion": {
    labelKey: "shortcuts.saveVersion",
    contexts: ["bookEditor"],
    defaults: [["Mod+Alt+s"]],
  },
  "bookEditor.versionHistory": {
    labelKey: "shortcuts.versionHistory",
    contexts: ["bookEditor"],
    defaults: [["g", "v"]],
  },
  "bookEditor.focusMode": {
    labelKey: "shortcuts.toggleFocusMode",
    contexts: ["bookEditor"],
    defaults: [["F11"], ["Mod+Shift+f"]],
  },
  "bookEditor.toggleSidebar": {
    labelKey: "shortcuts.toggleSidebar",
    contexts: ["bookEditor"],
    defaults: [["Mod+\\"]],
  },
  "bookEditor.leavePanel": {
    labelKey: "shortcuts.leavePanel",
    contexts: ["bookEditor"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
    sealed: true,
  },
  "bookEditor.bookNotes": { labelKey: "nav.bookNotes", contexts: ["bookEditor"], defaults: [] },
  "bookEditor.exportBook": { labelKey: "nav.exportBook", contexts: ["bookEditor"], defaults: [] },
  "bookEditor.designCover": {
    labelKey: "nav.designCover",
    contexts: ["bookEditor"],
    defaults: [],
    navigates: true,
  },
  "bookEditor.bookSettings": {
    labelKey: "bookSettings.title",
    contexts: ["bookEditor"],
    defaults: [],
  },
  "bookEditor.addChapter": {
    labelKey: "chapters.addChapter",
    contexts: ["bookEditor"],
    defaults: [],
    voice: { phrases: { en: ["add chapter"], es: ["añadir capítulo"] } },
  },
  "bookEditor.importFiles": {
    labelKey: "chapters.importFiles",
    contexts: ["bookEditor"],
    defaults: [],
  },
  "bookEditor.toggleCompactView": {
    labelKey: "commands.bookEditor.toggleCompactView",
    contexts: ["bookEditor"],
    defaults: [],
  },
  "bookEditor.toggleOutline": {
    labelKey: "commands.bookEditor.toggleOutline",
    contexts: ["bookEditor"],
    defaults: [],
  },

  "editor.zoomReset": {
    labelKey: "shortcuts.zoomReset",
    contexts: ["editor"],
    defaults: [["Mod+0"]],
  },
  "editor.toggleOutlineRail": {
    labelKey: "commands.editor.toggleOutlineRail",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["toggle outline rail"], es: ["alternar barra del esquema"] } },
  },
  "editor.uppercase": {
    labelKey: "editor.uppercase",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["uppercase text"], es: ["poner en mayúsculas"] } },
  },
  "editor.lowercase": {
    labelKey: "editor.lowercase",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["lowercase text"], es: ["poner en minúsculas"] } },
  },
  "editor.alternatingCase": {
    labelKey: "editor.alternatingCase",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["alternating case"], es: ["mayúsculas alternas"] } },
  },
  "editor.sentenceCase": {
    labelKey: "editor.sentenceCase",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["sentence case"], es: ["tipo oración"] } },
  },
  "editor.titleCase": {
    labelKey: "editor.titleCase",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["title case"], es: ["tipo título"] } },
  },
  "editor.horizontalMirror": {
    labelKey: "editor.horizontalMirror",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.upsideDown": { labelKey: "editor.upsideDown", contexts: ["editor"], defaults: [] },
  "editor.reverseText": { labelKey: "editor.reverseText", contexts: ["editor"], defaults: [] },
  "editor.leetspeak": {
    labelKey: "editor.leetspeak",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["leetspeak text"], es: ["texto leetspeak"] } },
  },
  "editor.textColor": { labelKey: "editor.textColor", contexts: ["editor"], defaults: [] },
  "editor.pasteWithoutFormatting": {
    labelKey: "editor.pasteWithoutFormatting",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.formatAsMarkdown": {
    labelKey: "editor.formatAsMarkdown",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.inspectInHtml": {
    labelKey: "editor.inspectInHtml",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["inspect html"], es: ["ver código"] } },
  },
  "editor.addToDictionary": {
    labelKey: "editor.addToDictionary",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.lookUp": {
    labelKey: "editor.lookUp",
    contexts: ["editor"],
    defaults: [],
    voice: { phrases: { en: ["look up word"], es: ["buscar palabra"] } },
  },
  "editor.increaseFirstLineIndent": {
    labelKey: "editor.increaseFirstLineIndent",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.decreaseFirstLineIndent": {
    labelKey: "editor.decreaseFirstLineIndent",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.removeFormatting": {
    labelKey: "editor.removeFormatting",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.insertImage": { labelKey: "editor.insertImage", contexts: ["editor"], defaults: [] },
  "editor.footnote": { labelKey: "editor.footnote", contexts: ["editor"], defaults: [] },
  "editor.horizontalRule": {
    labelKey: "editor.horizontalRule",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.spellCheck": { labelKey: "editor.spellCheck", contexts: ["editor"], defaults: [] },
  "editor.downloadSpellCheckDictionary": {
    labelKey: "editor.downloadSpellCheckDictionary",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.viewHtml": { labelKey: "editor.viewHtml", contexts: ["editor"], defaults: [] },
  "editor.exportMarkdown": {
    labelKey: "editor.exportMarkdown",
    contexts: ["editor"],
    defaults: [],
  },
  "editor.exportPdf": { labelKey: "editor.exportPdf", contexts: ["editor"], defaults: [] },
  "export.downloadPdfFontLatin": {
    labelKey: "export.downloadPdfFontLatin",
    contexts: ["export"],
    defaults: [],
  },
  "export.downloadPdfFontCjk": {
    labelKey: "export.downloadPdfFontCjk",
    contexts: ["export"],
    defaults: [],
  },
  "editor.exportImage": { labelKey: "editor.exportImage", contexts: ["editor"], defaults: [] },
  "editor.bold": {
    labelKey: "editor.bold",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+b"]],
    voice: {
      verbs: ["formatOn", "formatOff"],
      targets: { en: ["bold", "boldface"], es: ["negrita", "negritas"] },
    },
  },
  "editor.italic": {
    labelKey: "editor.italic",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+i"]],
    voice: {
      verbs: ["formatOn", "formatOff"],
      targets: { en: ["italic", "italics"], es: ["cursiva", "cursivas"] },
    },
  },
  "editor.underline": {
    labelKey: "editor.underline",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+u"]],
    voice: {
      verbs: ["formatOn", "formatOff"],
      targets: { en: ["underline"], es: ["subrayado", "subrayada"] },
    },
  },
  "editor.strikethrough": {
    labelKey: "editor.strikethrough",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+s"]],
    voice: {
      verbs: ["formatOn", "formatOff"],
      targets: { en: ["strike", "strikethrough"], es: ["tachado", "tachada"] },
    },
  },
  "editor.highlight": {
    labelKey: "editor.highlight",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+h"]],
    voice: { phrases: { en: ["highlight text"], es: ["resaltar texto"] } },
  },
  "editor.subscript": {
    labelKey: "editor.subscript",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+,"]],
    voice: { phrases: { en: ["subscript text"], es: ["texto subíndice"] } },
  },
  "editor.superscript": {
    labelKey: "editor.superscript",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+."]],
    voice: { phrases: { en: ["superscript text"], es: ["texto superíndice"] } },
  },
  "editor.code": {
    labelKey: "editor.code",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+e"]],
    voice: {
      verbs: ["formatOn", "formatOff"],
      targets: { en: ["code", "inline code"], es: ["código", "código en línea"] },
    },
  },
  "editor.codeBlock": {
    labelKey: "editor.codeBlock",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Alt+c"]],
  },
  "editor.heading1": {
    labelKey: "editor.heading1",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Alt+1"]],
    voice: {
      verbs: ["block"],
      targets: { en: ["heading one", "heading 1"], es: ["título uno", "título 1"] },
    },
  },
  "editor.heading2": {
    labelKey: "editor.heading2",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Alt+2"]],
    voice: {
      verbs: ["block"],
      targets: { en: ["heading two", "heading 2"], es: ["título dos", "título 2"] },
    },
  },
  "editor.heading3": {
    labelKey: "editor.heading3",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Alt+3"]],
    voice: {
      verbs: ["block"],
      targets: { en: ["heading three", "heading 3"], es: ["título tres", "título 3"] },
    },
  },
  "editor.bulletList": {
    labelKey: "editor.bulletList",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+8"]],
    voice: {
      verbs: ["listOn", "listOff"],
      targets: {
        en: ["bullet list", "bulleted list", "bullets", "list"],
        es: ["lista", "lista con viñetas", "viñetas"],
      },
    },
  },
  "editor.numberedList": {
    labelKey: "editor.numberedList",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+7"]],
    voice: {
      verbs: ["listOn", "listOff"],
      targets: {
        en: ["numbered list", "number list", "ordered list"],
        es: ["lista numerada", "lista ordenada"],
      },
    },
  },
  "editor.taskList": {
    labelKey: "editor.taskList",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+9"]],
  },
  "editor.moveCheckedToTop": {
    labelKey: "editor.moveCheckedToTop",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [],
  },
  "editor.moveCheckedToBottom": {
    labelKey: "editor.moveCheckedToBottom",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [],
  },
  "editor.quote": {
    labelKey: "editor.quote",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+b"]],
    voice: {
      verbs: ["block"],
      targets: { en: ["quote", "block quote"], es: ["cita", "cita textual"] },
    },
  },
  "editor.alignLeft": {
    labelKey: "editor.alignLeft",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+l"]],
    voice: { verbs: ["align"], targets: { en: ["left"], es: ["izquierda"] } },
  },
  "editor.alignCenter": {
    labelKey: "editor.alignCenter",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+e"]],
    voice: { verbs: ["align"], targets: { en: ["center", "text"], es: ["centro", "texto"] } },
  },
  "editor.alignRight": {
    labelKey: "editor.alignRight",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+r"]],
    voice: { verbs: ["align"], targets: { en: ["right"], es: ["derecha"] } },
  },
  "editor.alignJustify": {
    labelKey: "editor.alignJustify",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Shift+j"]],
    voice: {
      verbs: ["align"],
      targets: { en: ["justify", "justified"], es: ["justificado", "justificada"] },
    },
  },
  "editor.toggleHeadingCollapse": {
    labelKey: "editor.toggleHeadingCollapse",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [["Mod+Alt+h"]],
  },
  "editor.increaseIndent": {
    labelKey: "editor.increaseIndent",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [],
    fixed: [["Tab"]],
    fixedReasonKey: FIXED_TAB,
  },
  "editor.decreaseIndent": {
    labelKey: "editor.decreaseIndent",
    contexts: ["editor"],
    source: "editor-keymap",
    defaults: [],
    fixed: [["Shift+Tab"]],
    fixedReasonKey: FIXED_TAB,
  },
  "editor.insertLink": {
    labelKey: "editor.insertLink",
    contexts: ["editor"],
    defaults: [["Mod+k"]],
  },
  "editor.followLink": {
    labelKey: "editor.followLink",
    contexts: ["editor"],
    defaults: [["Mod+Enter"]],
  },
  "editor.dictionary": {
    labelKey: "editor.dictionary",
    contexts: ["editor"],
    defaults: [["Mod+Shift+d"]],
    voice: { phrases: { en: ["open dictionary"], es: ["abrir diccionario"] } },
  },
  "editor.insertSymbol": {
    labelKey: "shortcuts.insertSymbol",
    contexts: ["editor"],
    defaults: [["Mod+Shift+o"]],
  },
  "editor.toolbarSettings": {
    labelKey: "toolbar.settings.open",
    contexts: ["editor"],
    defaults: [["Mod+Shift+,"]],
  },
  "editor.focusSelectionToolbar": {
    labelKey: "editor.focusSelectionToolbar",
    contexts: ["editor"],
    defaults: [["Alt+F10"]],
  },
  "editor.findNext": {
    labelKey: "editor.findNext",
    contexts: ["editor"],
    defaults: [],
    fixed: [["Enter"]],
    fixedReasonKey: FIXED_FIELD,
  },
  "editor.findPrevious": {
    labelKey: "editor.findPrevious",
    contexts: ["editor"],
    defaults: [],
    fixed: [["Shift+Enter"]],
    fixedReasonKey: FIXED_FIELD,
  },
  "editor.closeFindReplace": {
    labelKey: "editor.closeFindReplace",
    contexts: ["editor"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_FIELD,
    voice: { phrases: { en: ["close find"], es: ["cerrar búsqueda"] } },
  },
  "editor.toggleReplace": {
    labelKey: "editor.toggleReplace",
    contexts: ["editor"],
    defaults: [],
  },

  "image.editAlt": { labelKey: "editor.imageEditAlt", contexts: ["image"], defaults: [] },
  "image.copy": { labelKey: "editor.imageCopy", contexts: ["image"], defaults: [] },
  "image.save": { labelKey: "editor.imageSave", contexts: ["image"], defaults: [] },
  "image.alignLeft": {
    labelKey: "editor.alignLeft",
    contexts: ["image"],
    defaults: [],
    voice: { phrases: { en: ["align image left"], es: ["alinear imagen a la izquierda"] } },
  },
  "image.alignCenter": {
    labelKey: "editor.alignCenter",
    contexts: ["image"],
    defaults: [],
    voice: { phrases: { en: ["center image"], es: ["centrar imagen"] } },
  },
  "image.alignRight": {
    labelKey: "editor.alignRight",
    contexts: ["image"],
    defaults: [],
    voice: { phrases: { en: ["align image right"], es: ["alinear imagen a la derecha"] } },
  },
  "image.delete": {
    labelKey: "common.delete",
    contexts: ["image"],
    defaults: [],
    voice: { phrases: { en: ["delete image"], es: ["eliminar imagen"] } },
  },

  "noteItem.rename": {
    labelKey: "common.rename",
    contexts: ["noteItem"],
    defaults: [],
    voice: { phrases: { en: ["rename note"], es: ["renombrar nota"] } },
  },
  "noteItem.togglePinned": {
    labelKey: "commands.noteItem.togglePinned",
    contexts: ["noteItem"],
    defaults: [],
  },
  "noteItem.duplicate": { labelKey: "notes.duplicate", contexts: ["noteItem"], defaults: [] },
  "noteItem.delete": {
    labelKey: "common.delete",
    contexts: ["noteItem"],
    defaults: [],
    voice: { phrases: { en: ["delete note"], es: ["eliminar nota"] } },
  },

  "canvasItem.rename": {
    labelKey: "common.rename",
    contexts: ["canvasItem"],
    defaults: [],
    voice: { phrases: { en: ["rename canvas"], es: ["renombrar lienzo"] } },
  },
  "canvasItem.togglePinned": {
    labelKey: "commands.canvasItem.togglePinned",
    contexts: ["canvasItem"],
    defaults: [],
  },
  "canvasItem.export": {
    labelKey: "canvas.exportCanvas",
    contexts: ["canvasItem"],
    defaults: [],
    voice: { phrases: { en: ["export this canvas"], es: ["exportar este lienzo"] } },
  },
  "canvasItem.delete": { labelKey: "canvas.deleteCanvas", contexts: ["canvasItem"], defaults: [] },

  "presentationItem.rename": {
    labelKey: "presentations.rename",
    contexts: ["presentationItem"],
    defaults: [],
    voice: { phrases: { en: ["rename presentation"], es: ["renombrar presentación"] } },
  },
  "presentationItem.togglePinned": {
    labelKey: "commands.presentationItem.togglePinned",
    contexts: ["presentationItem"],
    defaults: [],
  },
  "presentationItem.duplicate": {
    labelKey: "presentations.duplicate",
    contexts: ["presentationItem"],
    defaults: [],
    voice: { phrases: { en: ["duplicate presentation"], es: ["duplicar presentación"] } },
  },
  "presentationItem.delete": {
    labelKey: "presentations.delete",
    contexts: ["presentationItem"],
    defaults: [],
  },

  "chapterItem.edit": { labelKey: "chapters.editChapter", contexts: ["chapterItem"], defaults: [] },
  "chapterItem.delete": {
    labelKey: "chapters.deleteChapter",
    contexts: ["chapterItem"],
    defaults: [],
  },
  "chapterItem.setStatusDraft": {
    labelKey: "commands.chapterItem.setStatusDraft",
    contexts: ["chapterItem"],
    defaults: [],
  },
  "chapterItem.setStatusRevised": {
    labelKey: "commands.chapterItem.setStatusRevised",
    contexts: ["chapterItem"],
    defaults: [],
  },
  "chapterItem.setStatusFinal": {
    labelKey: "commands.chapterItem.setStatusFinal",
    contexts: ["chapterItem"],
    defaults: [],
  },

  "footnoteItem.edit": {
    labelKey: "editor.editFootnote",
    contexts: ["footnoteItem"],
    defaults: [],
  },
  "footnoteItem.delete": {
    labelKey: "editor.deleteFootnote",
    contexts: ["footnoteItem"],
    defaults: [],
  },

  "symbolItem.insert": {
    labelKey: "commands.symbolItem.insert",
    contexts: ["symbolItem"],
    defaults: [],
  },
  "symbolItem.copy": {
    labelKey: "commands.symbolItem.copy",
    contexts: ["symbolItem"],
    defaults: [["Mod+c"]],
  },

  "dataTable.focusFilter": {
    labelKey: "commands.dataTable.focusFilter",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.selectAll": {
    labelKey: "commands.dataTable.selectAll",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.clearSelection": {
    labelKey: "commands.dataTable.clearSelection",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.toggleDensity": {
    labelKey: "commands.dataTable.toggleDensity",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.export": {
    labelKey: "commands.dataTable.export",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.resetView": {
    labelKey: "commands.dataTable.resetView",
    contexts: ["dataTable"],
    defaults: [],
  },
  "dataTable.openColumnMenu": {
    labelKey: "commands.dataTable.openColumnMenu",
    contexts: ["dataTable"],
    defaults: [],
  },
  "settings.restoreBackup": {
    labelKey: "commands.settingsBackup.restore",
    contexts: ["settings"],
    defaults: [],
  },
  "settings.deleteBackup": {
    labelKey: "commands.settingsBackup.delete",
    contexts: ["settings"],
    defaults: [],
  },

  "canvasNode.connect": { labelKey: "canvas.connectTo", contexts: ["canvasNode"], defaults: [] },
  "canvasNode.toggleLock": {
    labelKey: "canvas.toggleItemLock",
    contexts: ["canvasNode"],
    defaults: [],
    voice: {
      phrases: {
        en: ["lock item", "unlock item"],
        es: ["bloquear elemento", "desbloquear elemento"],
      },
    },
  },
  "canvasNode.duplicate": {
    labelKey: "canvas.duplicateItem",
    contexts: ["canvasNode"],
    defaults: [["Mod+d"]],
    voice: { phrases: { en: ["duplicate item"], es: ["duplicar elemento"] } },
  },
  "canvasNode.bringForward": {
    labelKey: "canvas.bringForward",
    contexts: ["canvasNode"],
    yieldsTo: ["canvasNode.labelLarger"],
    defaults: [["]"]],
    voice: { phrases: { en: ["bring item forward"], es: ["traer elemento adelante"] } },
  },
  "canvasNode.sendBackward": {
    labelKey: "canvas.sendBackward",
    contexts: ["canvasNode"],
    yieldsTo: ["canvasNode.labelSmaller"],
    defaults: [["["]],
    voice: { phrases: { en: ["send item backward"], es: ["enviar elemento atrás"] } },
  },
  "canvasNode.bringToFront": {
    labelKey: "canvas.bringToFront",
    contexts: ["canvasNode"],
    defaults: [["Mod+]"]],
    voice: { phrases: { en: ["bring item to front"], es: ["traer elemento al frente"] } },
  },
  "canvasNode.sendToBack": {
    labelKey: "canvas.sendToBack",
    contexts: ["canvasNode"],
    defaults: [["Mod+["]],
    voice: { phrases: { en: ["send item to back"], es: ["enviar elemento al fondo"] } },
  },
  "canvasNode.activateWidget": {
    labelKey: "canvas.activateWidget",
    contexts: ["canvasNode"],
    defaults: [],
    fixed: [["Enter"]],
    fixedReasonKey: FIXED_ACTIVATE,
    voice: { phrases: { en: ["activate widget"], es: ["activar widget"] } },
  },
  "canvasNode.editWidgetCode": {
    labelKey: "canvas.editWidgetCode",
    contexts: ["canvasNode"],
    defaults: [],
  },
  "canvasNode.fullscreenWidget": {
    labelKey: "canvas.fullscreenWidget",
    contexts: ["canvasNode"],
    defaults: [],
    voice: {
      phrases: {
        en: ["fullscreen widget", "maximize widget"],
        es: ["pantalla completa widget", "maximizar widget"],
      },
    },
  },
  "canvasNode.widgetSettings": {
    labelKey: "canvas.widgetCodeSettings",
    contexts: ["canvasNode"],
    defaults: [],
    voice: { phrases: { en: ["widget settings"], es: ["ajustes del widget"] } },
  },
  "canvasNode.replaceImage": {
    labelKey: "canvas.replaceImage",
    contexts: ["canvasNode"],
    defaults: [],
  },
  "canvasNode.editAltText": {
    labelKey: "canvas.editAltText",
    contexts: ["canvasNode"],
    defaults: [],
    voice: {
      phrases: {
        en: ["edit canvas image alt text"],
        es: ["editar texto alternativo de la imagen del lienzo"],
      },
    },
  },
  "canvasNode.imageLarger": {
    labelKey: "canvas.imageLarger",
    contexts: ["canvasNode"],
    defaults: [["="]],
    voice: { phrases: { en: ["make image larger"], es: ["agrandar imagen"] } },
  },
  "canvasNode.imageSmaller": {
    labelKey: "canvas.imageSmaller",
    contexts: ["canvasNode"],
    defaults: [["-"]],
    voice: { phrases: { en: ["make image smaller"], es: ["achicar imagen"] } },
  },
  "canvasNode.labelTurnClockwise": {
    labelKey: "canvas.labelTurnClockwise",
    contexts: ["canvasNode"],
    defaults: [["."]],
    voice: { phrases: { en: ["turn label clockwise"], es: ["girar etiqueta en sentido horario"] } },
  },
  "canvasNode.labelTurnCounterClockwise": {
    labelKey: "canvas.labelTurnCounterClockwise",
    contexts: ["canvasNode"],
    defaults: [[","]],
    voice: {
      phrases: {
        en: ["turn label counter-clockwise"],
        es: ["girar etiqueta en sentido antihorario"],
      },
    },
  },
  "canvasNode.labelTurnClockwiseFine": {
    labelKey: "canvas.labelTurnClockwiseFine",
    contexts: ["canvasNode"],
    defaults: [["Shift+."]],
    voice: {
      phrases: {
        en: ["turn label clockwise one degree"],
        es: ["girar etiqueta un grado en sentido horario"],
      },
    },
  },
  "canvasNode.labelTurnCounterClockwiseFine": {
    labelKey: "canvas.labelTurnCounterClockwiseFine",
    contexts: ["canvasNode"],
    defaults: [["Shift+,"]],
    voice: {
      phrases: {
        en: ["turn label counter-clockwise one degree"],
        es: ["girar etiqueta un grado en sentido antihorario"],
      },
    },
  },
  "canvasNode.labelLarger": {
    labelKey: "canvas.labelLarger",
    contexts: ["canvasNode"],
    defaults: [["]"]],
    voice: { phrases: { en: ["make label larger"], es: ["agrandar etiqueta"] } },
  },
  "canvasNode.labelSmaller": {
    labelKey: "canvas.labelSmaller",
    contexts: ["canvasNode"],
    defaults: [["["]],
    voice: { phrases: { en: ["make label smaller"], es: ["achicar etiqueta"] } },
  },
  "canvasNode.delete": {
    labelKey: "common.delete",
    contexts: ["canvasNode"],
    defaults: [],
    voice: { phrases: { en: ["delete from canvas"], es: ["eliminar del lienzo"] } },
  },

  "notes.advancedFilters": {
    labelKey: "notes.advancedFilters",
    contexts: ["notes"],
    defaults: [["Mod+Shift+f"]],
    voice: { phrases: { en: ["advanced filters"], es: ["filtros avanzados"] } },
  },
  "notes.newNote": {
    labelKey: "notes.newNote",
    contexts: ["notes"],
    defaults: [],
    navigates: true,
  },
  "notes.addNoteToBook": { labelKey: "notes.addNoteToBook", contexts: ["notes"], defaults: [] },
  "notes.clearFilters": { labelKey: "notes.clearFilters", contexts: ["notes"], defaults: [] },
  "notes.sortCustom": { labelKey: "notes.sortCommandCustom", contexts: ["notes"], defaults: [] },
  "notes.sortTitleAsc": {
    labelKey: "notes.sortCommandTitleAsc",
    contexts: ["notes"],
    defaults: [],
  },
  "notes.sortTitleDesc": {
    labelKey: "notes.sortCommandTitleDesc",
    contexts: ["notes"],
    defaults: [],
  },
  "notes.sortDateNewest": {
    labelKey: "notes.sortCommandDateNewest",
    contexts: ["notes"],
    defaults: [],
  },
  "notes.sortDateOldest": {
    labelKey: "notes.sortCommandDateOldest",
    contexts: ["notes"],
    defaults: [],
  },

  "canvas.toolSelect": {
    labelKey: "canvas.toolSelect",
    contexts: ["canvas"],
    defaults: [["v"]],
    voice: { phrases: { en: ["select tool"], es: ["herramienta de selección"] } },
  },
  "canvas.toolPen": {
    labelKey: "canvas.toolPen",
    contexts: ["canvas"],
    defaults: [["p"]],
    voice: { phrases: { en: ["pen tool"], es: ["herramienta de lápiz"] } },
  },
  "canvas.toolEraser": {
    labelKey: "canvas.toolEraser",
    contexts: ["canvas"],
    defaults: [["e"]],
    voice: { phrases: { en: ["eraser tool"], es: ["herramienta de borrador"] } },
  },
  "canvas.addTextNode": { labelKey: "canvas.addTextBox", contexts: ["canvas"], defaults: [["t"]] },
  "canvas.addLabel": {
    labelKey: "canvas.addLabel",
    contexts: ["canvas"],
    defaults: [],
    voice: { phrases: { en: ["add label to canvas"], es: ["añadir etiqueta al lienzo"] } },
  },
  "canvas.addReference": {
    labelKey: "canvas.addReference",
    contexts: ["canvas"],
    defaults: [["n"]],
  },
  "canvas.addImage": {
    labelKey: "canvas.addImage",
    contexts: ["canvas"],
    defaults: [["i"]],
    voice: { phrases: { en: ["add image to canvas"], es: ["añadir imagen al lienzo"] } },
  },
  "canvas.addWidget": {
    labelKey: "canvas.addWidget",
    contexts: ["canvas"],
    defaults: [],
    voice: { phrases: { en: ["add widget to canvas"], es: ["añadir widget al lienzo"] } },
  },
  "canvas.placeArmedTool": {
    labelKey: "canvas.placeArmedTool",
    contexts: ["canvas"],
    defaults: [],
    fixed: [["Enter"]],
    fixedReasonKey: FIXED_ACTIVATE,
    sealed: true,
  },
  "canvas.editTextNode": {
    labelKey: "canvas.editTextBox",
    contexts: ["canvas"],
    defaults: [["F2"]],
  },
  "canvas.runWidgetCode": { labelKey: "canvas.runWidgetCode", contexts: ["canvas"], defaults: [] },
  "canvas.fitView": { labelKey: "canvas.fitView", contexts: ["canvas"], defaults: [["Shift+1"]] },
  "canvas.lock": { labelKey: "canvas.lockInteractivity", contexts: ["canvas"], defaults: [["l"]] },
  "canvas.clearSelection": {
    labelKey: "shortcuts.clearSelection",
    contexts: ["canvas"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
    voice: { phrases: { en: ["clear canvas selection"], es: ["quitar selección del lienzo"] } },
  },
  "canvas.backToGallery": {
    labelKey: "shortcuts.backToCanvasGallery",
    contexts: ["canvas"],
    defaults: [["Alt+ArrowLeft"]],
    navigates: true,
  },
  "galleryLayout.zoomReset": {
    labelKey: "gallery.layoutCommand.reset",
    contexts: ["galleryLayout"],
    defaults: [["Mod+0"]],
  },
  "galleryLayout.cards": {
    labelKey: "gallery.layoutCommand.cards",
    contexts: ["galleryLayout"],
    defaults: [],
  },
  "galleryLayout.small": {
    labelKey: "gallery.layoutCommand.small",
    contexts: ["galleryLayout"],
    defaults: [],
  },
  "galleryLayout.list": {
    labelKey: "gallery.layoutCommand.list",
    contexts: ["galleryLayout"],
    defaults: [],
  },
  "presentations.newPresentation": {
    labelKey: "presentations.newPresentation",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentationEditor.addSlide": {
    labelKey: "presentations.editor.addSlide",
    contexts: ["presentationEditor"],
    defaults: [["Mod+m"]],
  },
  "presentationEditor.duplicateSlide": {
    labelKey: "presentations.editor.duplicateSlide",
    contexts: ["presentationEditor"],
    defaults: [["Mod+Shift+d"]],
  },
  "presentationEditor.deleteSlide": {
    labelKey: "presentations.editor.deleteSlide",
    contexts: ["presentationEditor"],
    defaults: [],
  },
  "presentationEditor.moveSlideUp": {
    labelKey: "presentations.editor.moveSlideUp",
    contexts: ["presentationEditor"],
    defaults: [["Alt+PageUp"]],
  },
  "presentationEditor.moveSlideDown": {
    labelKey: "presentations.editor.moveSlideDown",
    contexts: ["presentationEditor"],
    defaults: [["Alt+PageDown"]],
  },
  "presentationEditor.previousSlide": {
    labelKey: "presentations.editor.previousSlide",
    contexts: ["presentationEditor"],
    defaults: [["PageUp"]],
  },
  "presentationEditor.nextSlide": {
    labelKey: "presentations.editor.nextSlide",
    contexts: ["presentationEditor"],
    defaults: [["PageDown"]],
  },
  "presentationEditor.present": {
    labelKey: "presentations.editor.present",
    contexts: ["presentationEditor"],
    defaults: [["Mod+Enter"]],
    voice: { phrases: { en: ["start presenting"], es: ["iniciar presentación"] } },
  },
  "presentationEditor.setTransition": {
    labelKey: "presentations.effectPicker.slide",
    contexts: ["presentationEditor"],
    defaults: [["Alt+Shift+t"]],
  },
  "presentationEditor.setEntrance": {
    labelKey: "presentations.effectPicker.entrance",
    contexts: ["presentationEditor"],
    defaults: [["Alt+Shift+e"]],
  },
  "presentationEditor.setExit": {
    labelKey: "presentations.effectPicker.exit",
    contexts: ["presentationEditor"],
    defaults: [["Alt+Shift+x"]],
  },
  "presentationEditor.preview": {
    labelKey: "presentations.editor.preview",
    contexts: ["presentationEditor"],
    defaults: [["Alt+Shift+p"]],
  },
  "presentationEditor.export": {
    labelKey: "presentations.editor.export",
    contexts: ["presentationEditor"],
    defaults: [["Mod+Shift+e"]],
  },
  "presenting.next": {
    labelKey: "presentations.presenting.next",
    contexts: ["presenting"],
    defaults: [["PageDown"]],
    fixed: [["ArrowRight"], ["Space"], ["ArrowDown"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "presenting.previous": {
    labelKey: "presentations.presenting.previous",
    contexts: ["presenting"],
    defaults: [["PageUp"], ["Backspace"]],
    fixed: [["ArrowLeft"], ["ArrowUp"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "presenting.first": {
    labelKey: "presentations.presenting.first",
    contexts: ["presenting"],
    defaults: [],
    fixed: [["Home"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "presenting.last": {
    labelKey: "presentations.presenting.last",
    contexts: ["presenting"],
    defaults: [],
    fixed: [["End"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "presenting.speakerView": {
    labelKey: "presentations.presenting.speakerView",
    contexts: ["presenting"],
    defaults: [["s"]],
  },
  "presenting.notes": {
    labelKey: "presentations.presenting.notes",
    contexts: ["presenting"],
    defaults: [["n"]],
  },
  "presenting.fullscreen": {
    labelKey: "presentations.presenting.fullscreen",
    contexts: ["presenting"],
    defaults: [["f"]],
  },
  "presenting.exit": {
    labelKey: "presentations.presenting.exit",
    contexts: ["presenting"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
  },
  "canvas.newCanvas": {
    labelKey: "canvas.newCanvas",
    contexts: ["canvas"],
    defaults: [],
    navigates: true,
  },
  "canvas.importCanvas": {
    labelKey: "canvas.importCanvas",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.exportCanvas": {
    labelKey: "canvas.exportCanvas",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.advancedFilters": {
    labelKey: "canvas.filtersCommand",
    contexts: ["canvas"],
    defaults: [["Mod+Shift+f"]],
  },
  "canvas.clearFilters": {
    labelKey: "canvas.clearFiltersCommand",
    contexts: ["canvas"],
    defaults: [],
  },
  "bookList.sortOpened": {
    labelKey: "gallery.sortCommand.books.opened-desc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortTitleAsc": {
    labelKey: "gallery.sortCommand.books.title-asc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortTitleDesc": {
    labelKey: "gallery.sortCommand.books.title-desc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortDateNewest": {
    labelKey: "gallery.sortCommand.books.date-desc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortDateOldest": {
    labelKey: "gallery.sortCommand.books.date-asc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortWordsDesc": {
    labelKey: "gallery.sortCommand.books.words-desc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortWordsAsc": {
    labelKey: "gallery.sortCommand.books.words-asc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortStatusAsc": {
    labelKey: "gallery.sortCommand.books.status-asc",
    contexts: ["bookList"],
    defaults: [],
  },
  "bookList.sortStatusDesc": {
    labelKey: "gallery.sortCommand.books.status-desc",
    contexts: ["bookList"],
    defaults: [],
  },
  "notes.sortBookAsc": {
    labelKey: "gallery.sortCommand.notes.book-asc",
    contexts: ["notes"],
    defaults: [],
  },
  "notes.sortBookDesc": {
    labelKey: "gallery.sortCommand.notes.book-desc",
    contexts: ["notes"],
    defaults: [],
  },
  "canvas.sortNodesDesc": {
    labelKey: "gallery.sortCommand.canvas.nodes-desc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortNodesAsc": {
    labelKey: "gallery.sortCommand.canvas.nodes-asc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortEdgesDesc": {
    labelKey: "gallery.sortCommand.canvas.edges-desc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortEdgesAsc": {
    labelKey: "gallery.sortCommand.canvas.edges-asc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortSizeDesc": {
    labelKey: "gallery.sortCommand.canvas.size-desc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortSizeAsc": {
    labelKey: "gallery.sortCommand.canvas.size-asc",
    contexts: ["canvas"],
    defaults: [],
  },
  "presentations.sortTitleAsc": {
    labelKey: "gallery.sortCommand.presentations.title-asc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortTitleDesc": {
    labelKey: "gallery.sortCommand.presentations.title-desc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortDateNewest": {
    labelKey: "gallery.sortCommand.presentations.date-desc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortDateOldest": {
    labelKey: "gallery.sortCommand.presentations.date-asc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortSlidesDesc": {
    labelKey: "gallery.sortCommand.presentations.slides-desc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortSlidesAsc": {
    labelKey: "gallery.sortCommand.presentations.slides-asc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortBookAsc": {
    labelKey: "gallery.sortCommand.presentations.book-asc",
    contexts: ["presentations"],
    defaults: [],
  },
  "presentations.sortBookDesc": {
    labelKey: "gallery.sortCommand.presentations.book-desc",
    contexts: ["presentations"],
    defaults: [],
  },
  "canvas.sortTitleAsc": {
    labelKey: "canvas.sortCommandTitleAsc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortTitleDesc": {
    labelKey: "canvas.sortCommandTitleDesc",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortDateNewest": {
    labelKey: "canvas.sortCommandDateNewest",
    contexts: ["canvas"],
    defaults: [],
  },
  "canvas.sortDateOldest": {
    labelKey: "canvas.sortCommandDateOldest",
    contexts: ["canvas"],
    defaults: [],
  },

  "ephemeral.clear": {
    labelKey: "ephemeral.clear",
    contexts: ["ephemeral"],
    defaults: [],
    voice: { phrases: { en: ["clear ephemeral"], es: ["vaciar efímero"] } },
  },
  "ephemeral.createNote": {
    labelKey: "ephemeral.createNote",
    contexts: ["ephemeral"],
    defaults: [],
    navigates: true,
  },

  "coverDesigner.templates": {
    labelKey: "cover.svg.openTemplates",
    contexts: ["coverDesigner"],
    defaults: [],
  },
  "coverDesigner.duplicate": {
    labelKey: "cover.duplicate",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Mod+d"]],
    voice: { phrases: { en: ["duplicate object"], es: ["duplicar objeto"] } },
  },
  "coverDesigner.sendBackward": {
    labelKey: "shortcuts.sendBackward",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["["]],
  },
  "coverDesigner.bringForward": {
    labelKey: "shortcuts.bringForward",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["]"]],
  },
  "coverDesigner.clearSelection": {
    labelKey: "shortcuts.clearSelection",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_ESCAPE,
    voice: { phrases: { en: ["clear cover selection"], es: ["quitar selección de la portada"] } },
  },
  "coverDesigner.nudgeUp": {
    labelKey: "shortcuts.nudgeUp",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["ArrowUp"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeDown": {
    labelKey: "shortcuts.nudgeDown",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["ArrowDown"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeLeft": {
    labelKey: "shortcuts.nudgeLeft",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["ArrowLeft"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeRight": {
    labelKey: "shortcuts.nudgeRight",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["ArrowRight"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeUpFar": {
    labelKey: "shortcuts.nudgeUpFar",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["Shift+ArrowUp"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeDownFar": {
    labelKey: "shortcuts.nudgeDownFar",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["Shift+ArrowDown"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeLeftFar": {
    labelKey: "shortcuts.nudgeLeftFar",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["Shift+ArrowLeft"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },
  "coverDesigner.nudgeRightFar": {
    labelKey: "shortcuts.nudgeRightFar",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    fixed: [["Shift+ArrowRight"]],
    fixedReasonKey: FIXED_NAVIGATION,
  },

  "coverDesigner.zoomFit": {
    labelKey: "cover.zoomFit",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Mod+0"]],
    voice: { phrases: { en: ["fit cover in view"], es: ["ajustar portada a la vista"] } },
  },
  "coverDesigner.panLeft": {
    labelKey: "cover.panLeft",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Alt+ArrowLeft"]],
    voice: {
      phrases: {
        en: ["pan cover left"],
        es: ["desplazar portada a la izquierda"],
      },
    },
  },
  "coverDesigner.panRight": {
    labelKey: "cover.panRight",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Alt+ArrowRight"]],
    voice: {
      phrases: {
        en: ["pan cover right"],
        es: ["desplazar portada a la derecha"],
      },
    },
  },
  "coverDesigner.panUp": {
    labelKey: "cover.panUp",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Alt+ArrowUp"]],
    voice: { phrases: { en: ["pan cover up"], es: ["desplazar portada arriba"] } },
  },
  "coverDesigner.panDown": {
    labelKey: "cover.panDown",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["Alt+ArrowDown"]],
    voice: { phrases: { en: ["pan cover down"], es: ["desplazar portada abajo"] } },
  },
  "coverDesigner.turnLeft": {
    labelKey: "cover.turnLeft",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [[","]],
    voice: {
      phrases: {
        en: ["turn layer counter-clockwise"],
        es: ["girar capa en sentido antihorario"],
      },
    },
  },
  "coverDesigner.turnRight": {
    labelKey: "cover.turnRight",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["."]],
    voice: {
      phrases: {
        en: ["turn layer clockwise"],
        es: ["girar capa en sentido horario"],
      },
    },
  },
  "coverDesigner.toolSelect": {
    labelKey: "cover.toolSelect",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["v"]],
    voice: {
      phrases: { en: ["cover select tool"], es: ["herramienta de selección de portada"] },
    },
  },
  "coverDesigner.toolHand": {
    labelKey: "cover.toolHand",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["h"]],
    voice: { phrases: { en: ["hand tool"], es: ["herramienta de mano"] } },
  },
  "coverDesigner.toolText": {
    labelKey: "cover.toolText",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["t"]],
    voice: {
      phrases: { en: ["cover text tool"], es: ["herramienta de texto de portada"] },
    },
  },
  "coverDesigner.toolPencil": {
    labelKey: "cover.toolPencil",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["p"]],
    voice: {
      phrases: { en: ["cover pencil tool"], es: ["herramienta de lápiz de portada"] },
    },
  },
  "coverDesigner.toolPen": {
    labelKey: "cover.toolPen",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["n"]],
    voice: {
      phrases: { en: ["cover pen tool"], es: ["herramienta de pluma de portada"] },
    },
  },
  "coverDesigner.toolEllipse": {
    labelKey: "cover.toolEllipse",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["o"]],
    voice: {
      phrases: { en: ["cover ellipse tool"], es: ["herramienta de elipse de portada"] },
    },
  },
  "coverDesigner.toolRectangle": {
    labelKey: "cover.toolRectangle",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["r"]],
    voice: {
      phrases: { en: ["cover rectangle tool"], es: ["herramienta de rectángulo de portada"] },
    },
  },
  "coverDesigner.toolPolygon": {
    labelKey: "cover.toolPolygon",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["s"]],
    voice: {
      phrases: { en: ["cover polygon tool"], es: ["herramienta de polígono de portada"] },
    },
  },
  "coverDesigner.toolEraser": {
    labelKey: "cover.toolEraser",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["e"]],
    voice: {
      phrases: { en: ["cover eraser tool"], es: ["herramienta de borrador de portada"] },
    },
  },
  "coverDesigner.toolBucket": {
    labelKey: "cover.toolBucket",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["b"]],
    voice: {
      phrases: { en: ["cover bucket tool"], es: ["herramienta de cubo de portada"] },
    },
  },
  "coverDesigner.toolInsert": {
    labelKey: "cover.toolInsert",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [["i"]],
    voice: {
      phrases: { en: ["cover insert tool"], es: ["herramienta de insertar de portada"] },
    },
  },

  "coverDesigner.alignLeft": {
    labelKey: "cover.align.left",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    voice: { phrases: { en: ["align object left"], es: ["alinear objeto a la izquierda"] } },
  },
  "coverDesigner.alignHCenter": {
    labelKey: "cover.align.hcenter",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
  },
  "coverDesigner.alignRight": {
    labelKey: "cover.align.right",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
    voice: { phrases: { en: ["align object right"], es: ["alinear objeto a la derecha"] } },
  },
  "coverDesigner.alignTop": {
    labelKey: "cover.align.top",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
  },
  "coverDesigner.alignVCenter": {
    labelKey: "cover.align.vcenter",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
  },
  "coverDesigner.alignBottom": {
    labelKey: "cover.align.bottom",
    contexts: ["coverDesigner", "presentationEditor"],
    defaults: [],
  },
  "coverDesigner.export": {
    labelKey: "cover.svg.exportCover",
    contexts: ["coverDesigner"],
    defaults: [],
  },

  "focus.next": {
    labelKey: "shortcuts.focus.next",
    contexts: ["global"],
    defaults: [],
    fixed: [["Tab"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
    voice: {
      phrases: {
        en: ["press tab"],
        es: ["pulsar tab", "pulsar la tecla tab"],
      },
    },
  },
  "focus.previous": {
    labelKey: "shortcuts.focus.previous",
    contexts: ["global"],
    defaults: [],
    fixed: [["Shift+Tab"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
    voice: {
      phrases: {
        en: ["press shift tab"],
        es: ["pulsar mayús tab", "pulsar mayús y tab"],
      },
    },
  },
  "focus.up": {
    labelKey: "shortcuts.focus.up",
    contexts: ["global"],
    defaults: [],
    fixed: [["ArrowUp"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.down": {
    labelKey: "shortcuts.focus.down",
    contexts: ["global"],
    defaults: [],
    fixed: [["ArrowDown"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.left": {
    labelKey: "shortcuts.focus.left",
    contexts: ["global"],
    defaults: [],
    fixed: [["ArrowLeft"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.right": {
    labelKey: "shortcuts.focus.right",
    contexts: ["global"],
    defaults: [],
    fixed: [["ArrowRight"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.first": {
    labelKey: "shortcuts.focus.first",
    contexts: ["global"],
    defaults: [],
    fixed: [["Home"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.last": {
    labelKey: "shortcuts.focus.last",
    contexts: ["global"],
    defaults: [],
    fixed: [["End"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.activate": {
    labelKey: "shortcuts.focus.activate",
    contexts: ["global"],
    defaults: [],
    fixed: [["Enter"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
    voice: {
      phrases: {
        en: ["press enter"],
        es: ["pulsar intro", "pulsar la tecla intro"],
      },
    },
  },
  "focus.toggle": {
    labelKey: "shortcuts.focus.toggle",
    contexts: ["global"],
    defaults: [],
    fixed: [["Space"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
  "focus.escape": {
    labelKey: "shortcuts.focus.escape",
    contexts: ["global"],
    defaults: [],
    fixed: [["Escape"]],
    fixedReasonKey: FIXED_FOCUS_KEY,
    sealed: true,
  },
} as const satisfies Record<string, CommandDef>;

export type CoreCommandId = keyof typeof COMMANDS;
export type PluginCommandId = `plugin.${string}.${string}`;
export type CommandId = CoreCommandId | PluginCommandId;

export const COMMAND_IDS = Object.keys(COMMANDS) as CoreCommandId[];

const PLUGIN_ID_SOURCE = "[a-z0-9-]{3,64}";
const LOCAL_ID_SOURCE = "[a-z][a-zA-Z0-9]{0,47}";
const PLUGIN_ID_PATTERN = new RegExp(`^${PLUGIN_ID_SOURCE}$`);
const LOCAL_ID_PATTERN = new RegExp(`^${LOCAL_ID_SOURCE}$`);
const PLUGIN_COMMAND_ID_PATTERN = new RegExp(
  `^plugin\\.(${PLUGIN_ID_SOURCE})\\.(${LOCAL_ID_SOURCE})$`
);

const CORE_CONTEXT_NAMES: ReadonlySet<string> = new Set(CORE_CONTEXTS);

export function isCoreContextName(value: string): value is CoreShortcutContext {
  return CORE_CONTEXT_NAMES.has(value);
}

export function isReservedContextName(value: string): boolean {
  return CORE_CONTEXT_NAMES.has(value) || value === PLUGIN_CONTEXT_NAME;
}

export function isCoreCommandId(value: string): value is CoreCommandId {
  return Object.getOwnPropertyDescriptor(COMMANDS, value) !== undefined;
}

export function isPluginCommandId(value: string): value is PluginCommandId {
  return PLUGIN_COMMAND_ID_PATTERN.test(value);
}

export function pluginIdOfCommand(value: string): string | null {
  return PLUGIN_COMMAND_ID_PATTERN.exec(value)?.[1] ?? null;
}

export function localIdOfCommand(value: string): string | null {
  return PLUGIN_COMMAND_ID_PATTERN.exec(value)?.[2] ?? null;
}

interface RegisteredPlugin {
  pluginId: string;
  order: number;
  renames: Readonly<Record<string, string>>;
  defs: readonly PluginCommandDef[];
  byId: ReadonlyMap<PluginCommandId, PluginCommandDef>;
  commandRanks: ReadonlyMap<string, number>;
  bindingRanks: ReadonlyMap<string, number>;
  token: symbol;
}

const plugins = new Map<string, RegisteredPlugin>();
let registrationOrder = 0;
let nextBindingRank = 0;
let registryRevision = 0;
const registryListeners = new Set<() => void>();

function notifyRegistryChange(): void {
  registryRevision += 1;
  for (const listener of [...registryListeners]) listener();
}

export function commandRegistryRevision(): number {
  return registryRevision;
}

export function onCommandRegistryChange(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

function validateShortcuts(
  localId: string,
  shortcuts: readonly Shortcut[] | undefined
): Shortcut[] {
  return (shortcuts ?? []).map((shortcut) => {
    const normalized =
      Array.isArray(shortcut) && shortcut.length >= 1 && shortcut.length <= 2
        ? normalizeShortcut(shortcut)
        : null;
    if (normalized === null || !normalized.every((step) => isRecordableStep(step))) {
      throw new Error(`Plugin Command "${localId}" declares an invalid Shortcut`);
    }
    return normalized;
  });
}

const NAVIGATION_ARROWS: ReadonlySet<Step> = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

function isBareArrowShortcut(shortcut: Shortcut): boolean {
  return shortcut.length === 1 && NAVIGATION_ARROWS.has(shortcut[0]);
}

function bindingRanksFor(
  previous: RegisteredPlugin | undefined,
  defs: readonly PluginCommandDef[],
  renames: Readonly<Record<string, string>>
): { commandRanks: Map<string, number>; bindingRanks: Map<string, number> } {
  const renamedFrom = new Map<string, string[]>();
  for (const [from, to] of Object.entries(renames)) {
    renamedFrom.set(to, [...(renamedFrom.get(to) ?? []), from]);
  }
  const commandRanks = new Map<string, number>();
  const bindingRanks = new Map<string, number>();
  for (const definition of defs) {
    const previousLocalIds = [definition.localId, ...(renamedFrom.get(definition.localId) ?? [])];
    let base: number | undefined;
    for (const localId of previousLocalIds) {
      const rank = previous?.commandRanks.get(localId);
      if (rank !== undefined && (base === undefined || rank < base)) base = rank;
    }
    commandRanks.set(definition.localId, base ?? nextBindingRank++);

    const keys = new Set(
      [...definition.defaults, ...(definition.web ?? [])].map((shortcut) => shortcutKey(shortcut))
    );
    for (const key of keys) {
      let rank: number | undefined;
      for (const localId of previousLocalIds) {
        const kept = previous?.bindingRanks.get(`${localId}\u0000${key}`);
        if (kept !== undefined && (rank === undefined || kept < rank)) rank = kept;
      }
      bindingRanks.set(`${definition.localId}\u0000${key}`, rank ?? nextBindingRank++);
    }
  }
  return { commandRanks, bindingRanks };
}

export function registerPluginCommands(
  pluginId: string,
  registration: PluginRegistration
): () => void {
  if (!PLUGIN_ID_PATTERN.test(pluginId)) {
    throw new Error(`Invalid Plugin id "${pluginId}"`);
  }

  const pageSet = new Set<string>();
  for (const page of registration.pages ?? []) {
    if (!LOCAL_ID_PATTERN.test(page)) throw new Error(`Invalid Plugin page id "${page}"`);
    if (isReservedContextName(page)) {
      throw new Error(`Plugin page id "${page}" is a reserved Shortcut Context name`);
    }
    if (pageSet.has(page)) throw new Error(`Duplicate Plugin page id "${page}"`);
    pageSet.add(page);
  }

  const itemKindContexts = new Set<string>();
  for (const kind of registration.itemKinds ?? []) {
    if (!LOCAL_ID_PATTERN.test(kind)) throw new Error(`Invalid Plugin item kind id "${kind}"`);
    const context = `${PLUGIN_COMMAND_PREFIX}${pluginId}.${kind}`;
    if (itemKindContexts.has(context)) throw new Error(`Duplicate Plugin item kind id "${kind}"`);
    itemKindContexts.add(context);
  }

  const declared = new Set<string>();
  const liftedArrows = new Map<string, Set<string>>();
  const defs: PluginCommandDef[] = [];
  for (const declaration of registration.commands) {
    const raw = declaration as unknown as Record<string, unknown>;
    for (const refused of ["fixed", "sealed", "fixedReasonKey", "source"] as const) {
      if (raw[refused] !== undefined) {
        throw new Error(`Plugin Command "${declaration.id}" cannot declare ${refused}`);
      }
    }
    if (!LOCAL_ID_PATTERN.test(declaration.id)) {
      throw new Error(`Plugin Command id "${declaration.id}" is outside this Plugin's namespace`);
    }
    if (declared.has(declaration.id)) {
      throw new Error(`Duplicate Plugin Command id "${declaration.id}"`);
    }
    declared.add(declaration.id);

    const contexts = declaration.contexts.map((context): ShortcutContext => {
      if (isCoreContextName(context)) return context;
      if (pageSet.has(context)) {
        return `${PLUGIN_COMMAND_PREFIX}${pluginId}.${context}` as PluginContext;
      }
      if (itemKindContexts.has(context)) return context as PluginContext;
      throw new Error(`Plugin Command "${declaration.id}" declares unknown Context "${context}"`);
    });

    const pageOnly = contexts.every((context) => !isCoreContextName(context));
    const fixed: Shortcut[] = [];
    const defaults: Shortcut[] = [];
    for (const shortcut of validateShortcuts(declaration.id, declaration.defaults)) {
      const key = shortcutKey(shortcut);
      const claimed = contexts.some((context) => liftedArrows.get(context)?.has(key) === true);
      if (pageOnly && isBareArrowShortcut(shortcut) && !claimed) {
        fixed.push(shortcut);
      } else {
        defaults.push(shortcut);
      }
    }
    for (const shortcut of fixed) {
      const key = shortcutKey(shortcut);
      for (const context of contexts) {
        const claimed = liftedArrows.get(context) ?? new Set<string>();
        claimed.add(key);
        liftedArrows.set(context, claimed);
      }
    }

    defs.push({
      id: `${PLUGIN_COMMAND_PREFIX}${pluginId}.${declaration.id}` as PluginCommandId,
      pluginId,
      localId: declaration.id,
      label: declaration.label,
      labels: declaration.labels ?? {},
      defaultLanguage: registration.defaultLanguage,
      contexts,
      defaults,
      ...(fixed.length > 0 ? { fixed } : {}),
      ...(declaration.keywords !== undefined ? { keywords: declaration.keywords } : {}),
      ...(declaration.web !== undefined
        ? { web: validateShortcuts(declaration.id, declaration.web) }
        : {}),
      ...(declaration.voice !== undefined ? { voice: declaration.voice } : {}),
      ...(declaration.navigates ? { navigates: declaration.navigates } : {}),
      ...(declaration.opensDialog ? { opensDialog: declaration.opensDialog } : {}),
    });
  }

  const token = Symbol(pluginId);
  const byId = new Map(defs.map((definition) => [definition.id, definition]));
  const previous = plugins.get(pluginId);
  const renames = collapseContributionRenames(
    registration.commandRenames ?? {},
    declared,
    "Command"
  );
  const { commandRanks, bindingRanks } = bindingRanksFor(previous, defs, renames);
  plugins.set(pluginId, {
    pluginId,
    order: previous?.order ?? registrationOrder++,
    renames,
    defs,
    byId,
    commandRanks,
    bindingRanks,
    token,
  });
  notifyRegistryChange();

  return () => {
    const current = plugins.get(pluginId);
    if (current?.token !== token) return;
    plugins.delete(pluginId);
    notifyRegistryChange();
  };
}

function registeredPlugins(): RegisteredPlugin[] {
  return [...plugins.values()].sort((a, b) => a.order - b.order);
}

export function commandIds(): CommandId[] {
  const ids: CommandId[] = [...COMMAND_IDS];
  for (const plugin of registeredPlugins()) {
    for (const definition of plugin.defs) ids.push(definition.id);
  }
  return ids;
}

export function getCoreCommand(id: CoreCommandId): CommandDef {
  return COMMANDS[id];
}

export function getCommand(id: CommandId): CommandDefinition {
  if (isCoreCommandId(id)) return COMMANDS[id];
  const pluginId = pluginIdOfCommand(id);
  const definition = pluginId === null ? undefined : plugins.get(pluginId)?.byId.get(id);
  if (definition === undefined) throw new Error(`Unknown Command "${id}"`);
  return definition;
}

export function isCommandId(value: string): value is CommandId {
  if (isCoreCommandId(value)) return true;
  const pluginId = pluginIdOfCommand(value);
  return pluginId !== null && plugins.get(pluginId)?.byId.has(value as PluginCommandId) === true;
}

export function resolvePluginCommandRename(value: string): string {
  const pluginId = pluginIdOfCommand(value);
  if (pluginId === null) return value;
  const localId = localIdOfCommand(value);
  const renamed = localId === null ? undefined : plugins.get(pluginId)?.renames[localId];
  return renamed === undefined ? value : `${PLUGIN_COMMAND_PREFIX}${pluginId}.${renamed}`;
}

export function pluginCommandRenames(): ReadonlyMap<string, Readonly<Record<string, string>>> {
  return new Map(registeredPlugins().map((plugin) => [plugin.pluginId, plugin.renames]));
}

export function pluginBindingRank(id: PluginCommandId, shortcut: Shortcut): number {
  const pluginId = pluginIdOfCommand(id);
  const localId = localIdOfCommand(id);
  const plugin = pluginId === null ? undefined : plugins.get(pluginId);
  if (plugin === undefined || localId === null) return Number.MAX_SAFE_INTEGER;
  const declared = plugin.bindingRanks.get(`${localId}\u0000${shortcutKey(shortcut)}`);
  return declared ?? plugin.commandRanks.get(localId) ?? Number.MAX_SAFE_INTEGER;
}

export function resolveStoredCommandId(rawId: string): CommandId | null {
  const renamed = resolvePluginCommandRename(COMMAND_RENAMES[rawId] ?? rawId);
  if (isCommandId(renamed)) return renamed;
  return isPluginCommandId(renamed) ? renamed : null;
}

export function commandLabel(
  id: CommandId,
  translate:
    | TFunction
    | ((key: LocaleStringKey, options?: Record<string, unknown>) => string | readonly string[]),
  language?: DictationLanguage
): string {
  const definition = getCommand(id);
  if (!isPluginCommandDef(definition)) {
    const label = translate(definition.labelKey);
    return typeof label === "string" ? label : definition.labelKey;
  }
  if (language !== undefined && definition.labels[language] !== undefined) {
    return definition.labels[language];
  }
  return definition.label;
}

export function fixedShortcuts(id: CommandId): readonly Shortcut[] {
  return getCommand(id).fixed ?? [];
}

export function fixedReasonKey(id: CommandId): LocaleStringKey | null {
  const definition = getCommand(id);
  if (!isPluginCommandDef(definition)) return definition.fixedReasonKey ?? null;
  return definition.fixed !== undefined && definition.fixed.length > 0 ? FIXED_NAVIGATION : null;
}

export function isSealedCommand(id: CommandId): boolean {
  if (isPluginCommandId(id) && !isCommandId(id)) return false;
  const definition = getCommand(id);
  return !isPluginCommandDef(definition) && definition.sealed === true;
}

export function isEditorKeymapCommand(id: CommandId): boolean {
  const definition = getCommand(id);
  return !isPluginCommandDef(definition) && definition.source === "editor-keymap";
}

export function isNavigatingCommand(id: CommandId): boolean {
  const definition = getCommand(id);
  return definition.navigates === true || definition.opensDialog === true;
}

export const ROUTE_CONTEXTS: Readonly<Record<string, readonly ShortcutContext[]>> = {
  "/": ["bookList", "galleryLayout", "dataTable", "commandPalette"],
  "/notes": ["notes", "galleryLayout", "noteItem", "dataTable", "commandPalette"],
  "/notes/:noteId": [
    "notes",
    "noteItem",
    "export",
    "editor",
    "image",
    "footnoteItem",
    "symbolItem",
    "commandPalette",
  ],
  "/canvas": ["canvas", "galleryLayout", "canvasItem", "dataTable", "commandPalette"],
  "/canvas/:canvasId": ["canvas", "canvasNode", "editor", "symbolItem", "commandPalette"],
  "/ephemeral": ["ephemeral", "editor", "image", "footnoteItem", "symbolItem", "commandPalette"],
  "/metrics": ["commandPalette"],
  "/settings": ["settings", "dataTable", "commandPalette"],
  "/plugin/:pluginId/:pageId": ["pluginPage", "commandPalette"],
  "/embed": [],
  "/book/:bookId": [
    "bookEditor",
    "export",
    "chapterItem",
    "noteItem",
    "editor",
    "image",
    "footnoteItem",
    "symbolItem",
    "commandPalette",
  ],
  "/book/:bookId/cover": ["coverDesigner", "commandPalette"],
  "/presentations": [
    "presentations",
    "galleryLayout",
    "presentationItem",
    "dataTable",
    "commandPalette",
  ],
  "/presentations/:presentationId": ["presentationEditor", "commandPalette"],
  "/presentations/:presentationId/present": ["presenting", "commandPalette"],
};

export const SHORTCUT_SECTIONS = [
  { id: "common", labelKey: "shortcuts.sections.common", contexts: [] },
  { id: "global", labelKey: "shortcuts.sections.global", contexts: ["global"] },
  { id: "bookList", labelKey: "shortcuts.sections.bookList", contexts: ["bookList"] },
  {
    id: "bookEditor",
    labelKey: "shortcuts.sections.bookEditor",
    contexts: ["bookEditor", "chapterItem"],
  },
  {
    id: "coverDesigner",
    labelKey: "shortcuts.sections.coverDesigner",
    contexts: ["coverDesigner", "presentationEditor"],
  },
  {
    id: "presentations",
    labelKey: "shortcuts.sections.presentations",
    contexts: ["presentations", "presentationItem", "presentationEditor", "presenting"],
  },
  { id: "gallery", labelKey: "shortcuts.sections.gallery", contexts: ["galleryLayout"] },
  { id: "export", labelKey: "shortcuts.sections.export", contexts: ["export"] },
  { id: "notes", labelKey: "shortcuts.sections.notes", contexts: ["notes", "noteItem"] },
  {
    id: "canvas",
    labelKey: "shortcuts.sections.canvas",
    contexts: ["canvas", "canvasNode", "canvasItem"],
  },
  { id: "ephemeral", labelKey: "shortcuts.sections.ephemeral", contexts: ["ephemeral"] },
  {
    id: "editor",
    labelKey: "shortcuts.sections.editor",
    contexts: ["editor", "image", "footnoteItem", "symbolItem"],
  },
  {
    id: "commandPalette",
    labelKey: "shortcuts.sections.commandPalette",
    contexts: ["commandPalette"],
  },
  { id: "settings", labelKey: "shortcuts.sections.settings", contexts: ["settings"] },
  { id: "dataTable", labelKey: "shortcuts.sections.dataTable", contexts: ["dataTable"] },
  { id: "focus", labelKey: "shortcuts.sections.focus", contexts: [] },
  { id: "plugins", labelKey: "shortcuts.sections.plugins", contexts: ["pluginPage"] },
] as const satisfies readonly {
  id: string;
  labelKey: LocaleStringKey;
  contexts: readonly ShortcutContext[];
}[];

export type ShortcutSectionId = (typeof SHORTCUT_SECTIONS)[number]["id"];

export function commandSection(id: CommandId): ShortcutSectionId {
  if (isPluginCommandId(id)) return "plugins";
  if (id.startsWith("focus.")) return "focus";
  const contexts: readonly ShortcutContext[] = COMMANDS[id].contexts;
  const section = SHORTCUT_SECTIONS.find((candidate) =>
    contexts.every((context) =>
      (candidate.contexts as readonly ShortcutContext[]).includes(context)
    )
  );
  if (section) return section.id;
  if (contexts.length > 1) return "common";
  throw new Error(`No shortcut section shows context ${contexts[0]}`);
}

export const COMMAND_RENAMES: Readonly<Record<string, CommandId>> = {
  "canvas.addNoteRef": "canvas.addReference",
};
