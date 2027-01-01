import { DOWNLOAD_PAGE } from "@/constants";
import { SAMPLE_IDS } from "@/features/tutorial/sample-ids";
import type {
  TutorialPosition,
  TutorialSection,
  TutorialSectionId,
  TutorialStep,
  TutorialStepId,
} from "@/features/tutorial/types";

const NOVEL_ROUTE = `/book/${SAMPLE_IDS.novel}`;
const NOTE_ROUTE = `/notes/${SAMPLE_IDS.noteResearch}`;

function step(
  id: TutorialStepId,
  terms: readonly string[],
  extra: Partial<Pick<TutorialStep, "route" | "image" | "illustration" | "link">> = {}
): TutorialStep {
  return {
    id,
    titleKey: `tutorial.steps.${id}.title`,
    bodyKey: `tutorial.steps.${id}.body`,
    terms,
    ...extra,
  };
}

export const TUTORIAL_SECTIONS: readonly TutorialSection[] = [
  {
    id: "books",
    route: "/",
    nameKey: "tutorial.sections.books",
    steps: [
      step("books.gallery", ["Library", "Gallery", "Book", "Last Edited", "Tutorial Library"]),
      step("books.new-book", ["Book", "Author Name", "Genre", "Target Word Count"]),
      step("books.import", ["Import", "Compatibility Report"]),
      step("books.status", ["Book Status", "Archived", "Unarchive"]),
      step("books.nav", ["Note", "Canvas", "Ephemeral"]),
      step("books.metrics", ["Writing Session", "Streak"]),
      step("books.settings", ["Sync"]),
      step("books.remember", ["Reading Position"]),
    ],
  },
  {
    id: "book-editor",
    route: NOVEL_ROUTE,
    nameKey: "tutorial.sections.book-editor",
    steps: [
      step("book-editor.chapters", [
        "Chapter",
        "Chapter Type",
        "Chapter Status",
        "Last Opened Chapter",
      ]),
      step("book-editor.text", ["Heading", "Scene Break", "Footnote"]),
      step("book-editor.outline", ["Outline"]),
      step("book-editor.toolbar", [
        "Editor Toolbar",
        "Toolbar Button",
        "Find and Replace",
        "Spell Check",
        "Word Lookup",
        "Writing Language",
        "Symbol",
        "Text Case",
      ]),
      step("book-editor.save-status", ["Save Status", "Edit Session", "Flush"]),
      step("book-editor.book-notes", ["Book Note"]),
      step("book-editor.history", [
        "Version",
        "Checkpoint",
        "Named Version",
        "Version Trigger",
        "Restore",
        "Compare",
      ]),
      step("book-editor.sync", ["Sync", "Push", "Pull", "Conflict", "Sync Log", "Synced Item"]),
      step("book-editor.export", ["Export", "Table of Contents"]),
      step("book-editor.focus", ["Focus Mode", "Bound Shortcut"]),
      step("book-editor.cover", ["Cover"]),
    ],
  },
  {
    id: "cover-designer",
    route: `${NOVEL_ROUTE}/cover`,
    nameKey: "tutorial.sections.cover-designer",
    steps: [
      step("cover-designer.templates", ["Cover Designer", "Cover Template"]),
      step("cover-designer.size", ["Cover Size Preset"]),
      step("cover-designer.layers", ["Cover Layer"]),
      step("cover-designer.labels", ["Cover Label"]),
      step("cover-designer.pictures", ["Cover Picture"]),
      step("cover-designer.export", ["Export"]),
    ],
  },
  {
    id: "notes",
    route: "/notes",
    nameKey: "tutorial.sections.notes",
    steps: [
      step("notes.gallery", ["Note", "Gallery"]),
      step("notes.card", ["Pinned", "Book Note", "Tag", "Item Menu"]),
      step("notes.filters", ["Tag", "Filter"]),
      step("notes.new", ["Unfiled Note"]),
      step("notes.tree", ["Book Note", "Unfiled Note", "Sort", "Custom Order"], {
        route: NOTE_ROUTE,
      }),
      step("notes.tags", ["Tag"], { route: NOTE_ROUTE }),
      step("notes.content", ["Heading", "Task List", "Link", "Link Preview"], {
        route: NOTE_ROUTE,
      }),
      step("notes.backlinks", ["Link", "Backlink"], { route: NOTE_ROUTE }),
    ],
  },
  {
    id: "canvas-gallery",
    route: "/canvas",
    nameKey: "tutorial.sections.canvas-gallery",
    steps: [
      step("canvas-gallery.canvas", ["Canvas", "Pinned"]),
      step("canvas-gallery.new", ["Canvas"]),
      step("canvas-gallery.import", ["Canvas File"]),
    ],
  },
  {
    id: "canvas",
    route: `/canvas/${SAMPLE_IDS.canvas}`,
    nameKey: "tutorial.sections.canvas",
    steps: [
      step("canvas.surface", ["Canvas", "Connection"]),
      step("canvas.text-node", ["Text Box"]),
      step("canvas.label", ["Canvas Label"]),
      step("canvas.note-ref", ["Canvas Reference", "Missing Canvas Reference"]),
      step("canvas.pen", ["Drawing"]),
    ],
  },
  {
    id: "ephemeral",
    route: "/ephemeral",
    nameKey: "tutorial.sections.ephemeral",
    steps: [step("ephemeral.editor", ["Ephemeral"]), step("ephemeral.to-note", ["Note"])],
  },
  {
    id: "dictation",
    route: "/settings",
    nameKey: "tutorial.sections.dictation",
    steps: [
      step(
        "dictation.overview",
        ["Dictation", "Dictation Session", "Dictation Command Interpreter", "Dictation Bar"],
        { illustration: "dictation" }
      ),
      step("dictation.models", ["Dictation Model"]),
      step("dictation.language", ["Dictation Language"]),
      step("dictation.punctuation", ["Spoken Punctuation"]),
      step("dictation.vocabulary", ["Dictation Vocabulary"]),
      step("dictation.voice-commands", ["Voice Command", "Click by Name", "Phrase Recording"]),
    ],
  },
  {
    id: "settings",
    route: "/settings",
    nameKey: "tutorial.sections.settings",
    steps: [
      step("settings.appearance", ["E-ink Mode"]),
      step("settings.window", []),
      step("settings.general", []),
      step("settings.shortcuts", [
        "Command",
        "Shortcut",
        "Custom Shortcut",
        "Shortcut Editor",
        "Single-key Shortcuts",
      ]),
      step(
        "settings.sync",
        [
          "Sync Account",
          "Passphrase",
          "Auto Sync",
          "Sync Scope",
          "Sync Direction",
          "Delete",
          "Deletion Review",
        ],
        { link: { href: DOWNLOAD_PAGE, labelKey: "tutorial.steps.settings.sync.link" } }
      ),
      step("settings.backups", [
        "Backup",
        "Backup Trigger",
        "Backup Retention",
        "Restore",
        "Backup Directory",
      ]),
      step("settings.metrics", ["Metrics Category", "Writing Session", "Streak"]),
      step("settings.editor", [
        "Spell Check",
        "Custom Dictionary",
        "Spell Check Dictionary",
        "Paste Cleanup",
        "Opening Marks",
      ]),
      step("settings.advanced", ["Database File", "Reset"]),
      step("settings.tutorial", ["Tutorial"]),
    ],
  },
];

export const TUTORIAL_OUT_OF_SCOPE_TERMS: Readonly<Record<string, string>> = {
  "Outline rail":
    "appears by itself beside the text once it has two headings; the Outline step already teaches heading jumps",
  "Default Shortcut":
    "shown only as a row's keys inside the Shortcut Editor, which the Tutorial does not open",
  "Fixed Shortcut":
    "shown only as a lock inside the Shortcut Editor, which the Tutorial does not open",
  "Sealed Command": "shown only inside the Shortcut Editor, which the Tutorial does not open",
  "Shared Command": "only a section label inside the Shortcut Editor",
  "Shortcut Context": "internal: it decides which Shortcuts conflict and has no control of its own",
  "Shortcut Conflict": "appears only while recording a Shortcut inside the Shortcut Editor",
  "Shortcut File": "its buttons are inside the Shortcut Editor, which the Tutorial does not open",
  "Node Colors": "set from a Text Box's Item Menu, which the Tutorial does not open",
  "Canvas Image":
    "placed from a Canvas tool the Tutorial does not demonstrate yet; the tool carries its data-tutorial hook",
  "Canvas Widget":
    "placed from a Canvas tool the Tutorial does not demonstrate yet, and its first use opens a risk notice, a dialog steps never open",
  "Widget Permissions": "set in a widget's Settings, which the Tutorial does not open",
  "Live Widget": "a switch in a widget's Settings, which the Tutorial does not open",
  Release: "app metadata, not part of writing: the badge in the sidebar and Settings names it",
  "Release Notes":
    "app metadata, not part of writing; it lives in a dialog, and steps never open dialogs",
  Update:
    "app metadata, not part of writing; it lives in the What's new dialog, and steps never open dialogs",
  "Download Page":
    "app metadata, not part of writing; a link in the What's new dialog, and steps never open dialogs",
  "Resource Usage":
    "desktop-only and off by default; the numbers live in the system tray, outside the app window no step can point at",
  "Sync Base": "internal state a sync compares against; nothing on screen shows it",
  "Version Retention":
    "runs on its own and has no control; the History size readout sits in the panel the History step already shows",
  Deferred: "only named in the Sync Log after an automatic run; no control to point at",
  Tombstone: "lives inside the Deletion Review dialog; steps never open dialogs",
  "Deleted Elsewhere": "lives inside the Deletion Review dialog; steps never open dialogs",
  Keep: "a choice inside the Sync Conflict dialog; steps never open dialogs",
  Change: "architecture vocabulary (ADR 0003); never shown to the author",
  Origin: "architecture vocabulary (ADR 0003); never shown to the author",
  "Change Kind": "architecture vocabulary (ADR 0003); never shown to the author",
  "Change Feed": "architecture vocabulary (ADR 0003); never shown to the author",
  "Entity Sync": "architecture vocabulary (ADR 0006); never shown to the author",
  "Plugin Platforms":
    "a manifest field the Plugin author writes, never shown on screen; Android Plugins are not shown to users yet (#516)",
  Plugin: "decided, not built (ADR 0019); there is no Plugin in the app to point at",
  "Built-in Plugin": "decided, not built (ADR 0019); there is no Plugin in the app to point at",
  "Plugin Directory": "decided, not built (ADR 0020); there is no Plugin in the app to point at",
  "Plugin Permission": "decided, not built (ADR 0019); there is no Plugin in the app to point at",
  "Plugin Command": "decided, not built (ADR 0022); there is no Plugin in the app to point at",
  "File Grant": "a Plugin capability; the Tutorial Library ships no Plugin that picks files",
  "Plugin Secret":
    "a Plugin capability; the Tutorial Library ships no Plugin that calls a web service",
  "System Notification":
    "a Plugin capability shown by the device, outside Maibuk's window; the Tutorial Library ships no Plugin that sends one",
  "PDF Font":
    "its settings row lives in Settings → Export, outside the Tutorial's sections, and the PDF export dialog it serves is a dialog, which steps never open",
  "Plugin Endpoint":
    "desktop-only plumbing for Agents, not an author workflow: the local address a serving Plugin answers on, and no step can point at a socket",
  "Toggle Button":
    "decided, not built: a Plugin toolbar button, and the Tutorial Library has no Plugin to point at",
  "Inactive Binding":
    "shown only as a badge inside the Shortcut Editor, which the Tutorial does not open",
  "Stopped Plugin":
    "a failure state of a Plugin, and the Tutorial Library has no Plugin to point at",
  "Out-of-Memory Restart":
    "an Android-only restart notice shown once at launch, before any step runs, and the Tutorial Library has no Plugin to point at",
  "Diagnostic Log": "a Settings section for fixing problems, not a step in learning to write",
  "Problem Report":
    "shared from the Settings Diagnostics section, which the Tutorial does not open",
  "Data Table":
    "decided, not built (#1494): a table of Backups or Plugin data in Settings and on Plugin pages, not a step in learning to write",
  "Table View":
    "decided, not built (#1494): the saved sort, filters, and columns of a Data Table, which the Tutorial does not show",
  "Retained Plugin Preference":
    "device-local settings inside the Shortcut Editor, which the Tutorial does not open",
  "Host-rendered UI":
    "decided, not built (ADR 0021); it draws inside a Plugin's own page, and there is no Plugin in the app to point at",
  "Plugin Item":
    "decided, not built (ADR 0090); it is a row inside a Plugin's own page, and the Tutorial Library has no Plugin to point at",
  "Plugin Tool":
    "decided, not built (ADR 0098); a manifest declaration one Plugin makes for others, and the Tutorial Library has no Plugin to point at",
  "Plugin Item Kind":
    "decided, not built (ADR 0090); a manifest declaration of a Plugin, and the Tutorial Library has no Plugin to point at",
  Pane: "a keyboard concept: F6 and the arrow keys move between Panes, and a Tutorial run keeps the app inert, so no step can show focus travelling",
  "Command Palette":
    "Opened from any screen with F1, Mod+Shift+P, or the Search Library Command; the Tutorial runs keep the app inert and the palette refuses to open during a run, so no step can show it.",
  "Commands mode":
    "One of the Command Palette's two modes: the Tutorial runs keep the app inert and the palette refuses to open during a run, so no step can show it.",
  "Library Search":
    "One of the Command Palette's two modes: the Tutorial runs keep the app inert and the palette refuses to open during a run, so no step can show it.",
  "Reset settings":
    "lives inside the Advanced settings section and runs a destructive confirm dialog; steps never open dialogs",
  Start:
    "a section of the Editor Toolbar the author arranges only inside Toolbar settings; steps never open dialogs",
  End: "a section of the Editor Toolbar the author arranges only inside Toolbar settings; steps never open dialogs",
  "Toolbar Divider":
    "added, moved, and removed only inside Toolbar settings; on the toolbar itself it is a thin line with no control, and steps never open dialogs",
  "Selection Toolbar":
    "appears only while text is selected, and a Tutorial run keeps the app inert, so no step can select text to show it",
  Watermark:
    "decorative: painted behind a Canvas and never an outcome the author acts on, so no step can point at it",
  Presentation: "Presentations have no Tutorial Section in v1",
  Slide: "Presentations have no Tutorial Section in v1",
  "Slide Layout": "Presentations have no Tutorial Section in v1",
  "Presentation Template": "Presentations have no Tutorial Section in v1",
  "Presentation Theme": "Presentations have no Tutorial Section in v1",
  "Speaker Notes": "Presentations have no Tutorial Section in v1",
  Build: "Presentations have no Tutorial Section in v1",
  Effect: "Presentations have no Tutorial Section in v1",
  "Media Layer": "Presentations have no Tutorial Section in v1",
  "Media File": "Presentations have no Tutorial Section in v1",
  "Speaker View": "Presentations have no Tutorial Section in v1",
};

export const TUTORIAL_SETTINGS_ROW_STEP = "settings.tutorial";

export function getSection(id: TutorialSectionId): TutorialSection {
  const section = TUTORIAL_SECTIONS.find((candidate) => candidate.id === id);
  if (!section) throw new Error(`Unknown Tutorial section: ${id}`);
  return section;
}

export function stepRoute(section: TutorialSection, stepIndex: number): string {
  return section.steps[stepIndex]?.route ?? section.route;
}

export function sectionsForRun(only: TutorialSectionId | null): readonly TutorialSection[] {
  return only ? [getSection(only)] : TUTORIAL_SECTIONS;
}

export function nextPosition(
  position: TutorialPosition,
  only: TutorialSectionId | null
): TutorialPosition | null {
  const sections = sectionsForRun(only);
  const sectionIndex = sections.findIndex((section) => section.id === position.section);
  const section = sections[sectionIndex];
  if (!section) return null;
  if (position.step + 1 < section.steps.length) {
    return { section: section.id, step: position.step + 1 };
  }
  const following = sections[sectionIndex + 1];
  return following ? { section: following.id, step: 0 } : null;
}

export function previousPosition(
  position: TutorialPosition,
  only: TutorialSectionId | null
): TutorialPosition | null {
  const sections = sectionsForRun(only);
  const sectionIndex = sections.findIndex((section) => section.id === position.section);
  if (sectionIndex < 0) return null;
  if (position.step > 0) return { section: position.section, step: position.step - 1 };
  const preceding = sections[sectionIndex - 1];
  return preceding ? { section: preceding.id, step: preceding.steps.length - 1 } : null;
}

export function sectionForPath(pathname: string): TutorialSectionId {
  if (pathname === "/notes" || pathname.startsWith("/notes/")) return "notes";
  if (pathname === "/canvas") return "canvas-gallery";
  if (pathname.startsWith("/canvas/")) return "canvas";
  if (/^\/book\/[^/]+\/cover$/.test(pathname)) return "cover-designer";
  if (pathname.startsWith("/book/")) return "book-editor";
  if (pathname === "/ephemeral") return "ephemeral";
  if (pathname === "/settings") return "settings";
  return "books";
}

export function totalStepCount(): number {
  return TUTORIAL_SECTIONS.reduce((total, section) => total + section.steps.length, 0);
}
