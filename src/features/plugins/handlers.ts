/**
 * The host-side Plugin API handlers this app wires (ADR 0022, #440):
 * `notifications.show` renders a toast naming the Plugin; the Library reads
 * serve Books, Chapters, Notes, Canvas metadata, and Library Search (#641); the Library writes
 * (#452, #588) update a Book's details or take a Checkpoint, create, delete,
 * reorder, or update a Chapter, and create, update, or delete a Note through
 * the entity's own write path; the editor writes (`editor.insert` /
 * `editor.replace`, #452) edit the focused editor as one undoable step;
 * `storage.*` reads and writes the Plugin's own
 * Library namespace; `navigation.openEntity` opens an entity through the app
 * shell;
 * `navigation.openPage` opens a Plugin page;
 * `language.get` reads the app language; `lookup.word` looks a word up through
 * Word Lookup and its cache, and `lookup.openPage` opens the word's Wiktionary
 * page; `appearance.get` reads the resolved
 * color scheme and the applied E-ink Mode; `fonts.*` lists and reads the PDF
 * Fonts installed on this device; `endpoint.address` reads this Plugin's
 * Plugin Endpoint address; `permissions.granted` lists the calling Plugin's own
 * Plugin Permissions; `secrets.*` writes the calling
 * Plugin's credentials through the registered store; `network.fetch` fetches
 * on a granted host and streams the body, injecting a named secret into a
 * declared header; `clipboard.*` reads and writes the platform clipboard;
 * `files.*` picks, reads, and releases File Grants through the registered
 * store (ADR 0036), and saves a file the Plugin hands over as one `Blob`
 * (ADR 0040); and
 * `toolbar.setPressed` sets one of the Plugin's Toggle Buttons on or off;
 * `keys.claimVolume` and `keys.releaseVolume` hold the volume keys (#952).
 * `notifications.system` and its neighbours show, withdraw, and ask about a
 * System Notification (ADR 0042).
 * The broker already enforces each row's Plugin Permission, input schema,
 * Library availability, user action, and rate limit, so a handler only does its work.
 */

import { toast } from "@/components/ui/Toast";
import { getPluginApproval } from "@/features/plugins/approvals";
import {
  getPluginEditorContent,
  getPluginEditorSelection,
  insertInFocusedEditor,
  replaceInFocusedEditor,
  revealInFocusedEditor,
  setPluginEditorHighlights,
} from "@/features/plugins/editor-host";
import { getPluginPages } from "@/features/plugins/contributions-registry";
import { endpointUrlFor } from "@/features/plugins/endpoint";
import { getPluginFileSaver, savePluginFile } from "@/features/plugins/file-save";
import { getPluginFileGrantStore, type PluginFileGrantStore } from "@/features/plugins/file-grants";
import { listPluginPdfFonts, readPluginPdfFont } from "@/features/plugins/fonts";
import { currentPluginAppearance } from "@/features/plugins/appearance";
import { currentPluginLanguage } from "@/features/plugins/language";
import {
  checkpointPluginBook,
  createPluginChapter,
  createPluginNote,
  deletePluginChapter,
  deletePluginNote,
  getPluginBook,
  getPluginCanvas,
  getPluginChapter,
  getPluginNote,
  listPluginBooks,
  listPluginCanvases,
  listPluginChapters,
  listPluginNotes,
  reorderPluginChapters,
  searchPluginLibrary,
  updatePluginBook,
  updatePluginChapter,
  updatePluginChapterContent,
  updatePluginNote,
} from "@/features/plugins/library";
import { usePluginManagementStore } from "@/features/plugins/management";
import {
  openPluginEntity,
  openPluginPage,
  returnFromPluginPage,
} from "@/features/plugins/navigation";
import { pluginFetch } from "@/features/plugins/network";
import { getPluginSecretStore, type PluginSecretStore } from "@/features/plugins/secret-store";
import {
  deletePluginStorageValue,
  getPluginStorageValue,
  listPluginStorageKeys,
  setPluginStorageValue,
} from "@/features/plugins/storage";
import { createPluginSystemNotifications } from "@/features/plugins/system-notifications";
import { setToolbarPressed } from "@/features/plugins/toolbar-pressed";
import type { PluginApiHandlers, PluginManifest } from "@/features/plugins/types";
import { claimVolumeKeys, releaseVolumeKeys } from "@/features/plugins/volume-keys";
import { lookupWord, wiktionaryPageUrl } from "@/lib/dictionary";
import {
  getClipboard,
  getPluginFetch,
  getSystemNotifications,
  openExternal,
} from "@/lib/platform";
import type { ClipboardAdapter } from "@/lib/platform/types";
import { PluginApiError } from "@/plugin-sdk/protocol";

/**
 * The registered credential store. Reset settings and removal delete through
 * the same seam, so a running app always has one; without it a `secrets.*`
 * call is a host failure, not a call the Plugin can retry.
 */
function pluginSecretStore(): PluginSecretStore {
  const store = getPluginSecretStore();
  if (!store) {
    throw new PluginApiError({
      code: "internal-error",
      message: "No Plugin secret store is registered in Maibuk",
    });
  }
  return store;
}

/**
 * The registered File Grant store. The app always registers one, so without it
 * a `files.*` call is a host failure, not a call the Plugin can retry.
 */
function pluginFileGrantStore(): PluginFileGrantStore {
  const store = getPluginFileGrantStore();
  if (!store) {
    throw new PluginApiError({
      code: "internal-error",
      message: "No Plugin File Grant store is registered in Maibuk",
    });
  }
  return store;
}

/**
 * The System Notification service (ADR 0042). Built once on first use, because
 * the platform adapter is async, and kept so one Plugin's queue and rate limit
 * survive across calls.
 */
let pluginSystemNotifications: Promise<ReturnType<typeof createPluginSystemNotifications>> | null =
  null;

function systemNotifications(): Promise<ReturnType<typeof createPluginSystemNotifications>> {
  pluginSystemNotifications ??= getSystemNotifications().then((adapter) => {
    const service = createPluginSystemNotifications({
      adapter,
      fallback: (text) => toast.info(text),
    });
    // A click can arrive after a restart, so opening the page here means the
    // Plugin hears it even before its own notification code runs.
    service.onClick((pluginId) => {
      const page = getPluginPages().find((entry) => entry.pluginId === pluginId);
      if (page !== undefined) void openPluginPage(pluginId, page.localId);
    });
    return service;
  });
  return pluginSystemNotifications;
}

/**
 * Withdraws every System Notification a Plugin holds, for the management
 * actions that end its access. A device that refuses is not an error for the
 * caller: the Plugin is disabled, removed, or revoked either way.
 */
export async function cancelPluginSystemNotifications(pluginId: string): Promise<void> {
  try {
    await (await systemNotifications()).cancelPlugin(pluginId);
  } catch {
    // The Platform refused to build or withdraw; the Plugin is gone regardless.
  }
}

/**
 * Runs one clipboard operation through the platform adapter. A browser
 * clipboard call rejects when the page lacks permission or focus; the Plugin
 * sees one typed refusal rather than the platform's own error.
 */
async function runClipboard<T>(
  action: "read" | "written",
  run: (clipboard: ClipboardAdapter) => Promise<T>
): Promise<T> {
  try {
    return await run(await getClipboard());
  } catch (error) {
    if (error instanceof PluginApiError) throw error;
    throw new PluginApiError({
      code: "internal-error",
      message: `The clipboard could not be ${action}.`,
    });
  }
}

/**
 * What the handlers read from a manifest: the Plugin's id, its name for a
 * Toast, and its declared contributions for `toolbar.setPressed`.
 */
export type PluginHandlersManifest = Pick<PluginManifest, "id" | "name" | "contributes">;

/** Refuses a `keys.claimVolume` naming a Command the manifest does not declare. */
export function assertDeclaredCommand(
  manifest: Pick<PluginManifest, "contributes">,
  command: string
): void {
  if (manifest.contributes?.commands?.some((entry) => entry.id === command) !== true) {
    throw new PluginApiError({ code: "invalid-params", message: `No Command ${command}` });
  }
}

/**
 * Refuses a `toolbar.setPressed` the manifest cannot back: the Plugin must
 * declare a toolbar button with that id, and the button must be a Toggle Button.
 */
export function assertToggleButton(
  manifest: Pick<PluginManifest, "contributes">,
  button: string
): void {
  const declared = manifest.contributes?.toolbarButtons?.find((entry) => entry.id === button);
  if (declared === undefined) {
    throw new PluginApiError({ code: "invalid-params", message: `No toolbar button ${button}` });
  }
  if (declared.toggle !== true) {
    throw new PluginApiError({
      code: "invalid-params",
      message: `Toolbar button ${button} is not a Toggle Button`,
    });
  }
}

export function createPluginHandlers(manifest: PluginHandlersManifest): PluginApiHandlers {
  // Starts the service so a click on a notification the OS held across a
  // restart is heard as soon as any Plugin starts; the build is a singleton.
  void systemNotifications().catch(() => undefined);
  return {
    "notifications.show": ({ variant, message }) => {
      const text = `${manifest.name}: ${message}`;
      if (variant === "error") toast.error(text);
      else if (variant === "success") toast.success(text);
      else toast.info(text);
      return null;
    },
    "notifications.system": async (params) =>
      (await systemNotifications()).send({ id: manifest.id, name: manifest.name }, params),
    "notifications.cancel": async ({ id }, { pluginId }) =>
      (await systemNotifications()).cancel(pluginId, id),
    "notifications.systemStatus": async () => (await systemNotifications()).status(),
    "notifications.requestSystemPermission": async () =>
      (await systemNotifications()).requestPermission(),
    "library.books.list": () => listPluginBooks(),
    "library.books.get": ({ bookId }) => getPluginBook(bookId),
    "library.books.update": ({ bookId, title, authorName, genre, status, targetWordCount }) =>
      updatePluginBook({ bookId, title, authorName, genre, status, targetWordCount }),
    "library.books.checkpoint": ({ bookId, label }) => checkpointPluginBook({ bookId, label }),
    "library.chapters.list": ({ bookId }) => listPluginChapters(bookId),
    "library.chapters.get": ({ chapterId }) => getPluginChapter(chapterId),
    "library.notes.list": ({ bookId }) => listPluginNotes(bookId),
    "library.notes.get": ({ noteId }) => getPluginNote(noteId),
    "library.chapters.updateContent": ({ chapterId, content, expectedUpdatedAt }) =>
      updatePluginChapterContent(chapterId, content, expectedUpdatedAt),
    "library.chapters.create": ({ bookId, title, position, content }) =>
      createPluginChapter({ bookId, title, position, content }),
    "library.chapters.delete": ({ chapterId }) => deletePluginChapter(chapterId),
    "library.chapters.reorder": ({ bookId, chapterIds }) =>
      reorderPluginChapters({ bookId, chapterIds }),
    "library.chapters.update": ({ chapterId, title, chapterType, status }) =>
      updatePluginChapter({ chapterId, title, chapterType, status }),
    "library.notes.create": ({ title, bookId, content, tags }) =>
      createPluginNote({ title, bookId, content, tags }),
    "library.notes.update": ({ noteId, title, content, tags, bookId, expectedUpdatedAt }) =>
      updatePluginNote({ noteId, title, content, tags, bookId, expectedUpdatedAt }),
    "library.notes.delete": ({ noteId }) => deletePluginNote(noteId),
    "library.canvases.list": ({ bookId }) => listPluginCanvases(bookId),
    "library.canvases.get": ({ canvasId }) => getPluginCanvas(canvasId),
    "library.search": (params) => searchPluginLibrary(params),
    "editor.getContent": () => getPluginEditorContent(),
    "editor.getSelection": () => getPluginEditorSelection(),
    "editor.reveal": ({ range }) => revealInFocusedEditor(range),
    "editor.insert": ({ content }) => insertInFocusedEditor(content),
    "editor.replace": ({ range, content }) => replaceInFocusedEditor(range, content),
    "editor.setHighlights": ({ kind, ranges }, { pluginId }) =>
      setPluginEditorHighlights(pluginId, { kind, ranges }),
    "storage.get": async ({ key }, { pluginId }) => {
      const value = await getPluginStorageValue(pluginId, key);
      return value === undefined ? null : value;
    },
    "storage.set": async ({ key, value }, { pluginId }) => {
      await setPluginStorageValue(pluginId, key, value);
      return null;
    },
    "storage.delete": async ({ key }, { pluginId }) => {
      await deletePluginStorageValue(pluginId, key);
      return null;
    },
    "storage.keys": (_params, context) => listPluginStorageKeys(context.pluginId),
    "navigation.openEntity": ({ entity, reveal }, context) =>
      openPluginEntity(entity, reveal, context.pluginId).then(() => null),
    "navigation.openPage": ({ pageId, pluginId }, context) =>
      openPluginPage(pluginId ?? context.pluginId, pageId, context.pluginId),
    "navigation.return": (_params, { pluginId }) => returnFromPluginPage(pluginId),
    "language.get": async () => ({ language: currentPluginLanguage() }),
    "lookup.word": async ({ word, language }) => ({
      definition: await lookupWord(word, language),
      url: wiktionaryPageUrl(word.trim(), language),
    }),
    "lookup.openPage": async ({ word, language }) => {
      await openExternal(wiktionaryPageUrl(word.trim(), language));
      return null;
    },
    "appearance.get": () => currentPluginAppearance(),
    "fonts.list": () => listPluginPdfFonts(),
    "fonts.read": ({ id }) => readPluginPdfFont(id),
    "endpoint.address": (_params, { pluginId }) => ({
      url: endpointUrlFor(usePluginManagementStore.getState().endpoint, pluginId),
    }),
    "permissions.granted": (_params, { pluginId }) => ({
      permissions: [...(getPluginApproval(pluginId)?.granted ?? [])],
    }),
    "secrets.set": async ({ name, value }, { pluginId }) => {
      await pluginSecretStore().set(pluginId, name, value);
      return null;
    },
    "secrets.delete": async ({ name }, { pluginId }) => {
      await pluginSecretStore().delete(pluginId, name);
      return null;
    },
    // Names only: no handler in this app ever returns a secret value to a Plugin.
    "secrets.listNames": async (_params, { pluginId }) => pluginSecretStore().listNames(pluginId),
    "network.fetch": async (params, { pluginId }) =>
      pluginFetch(params, {
        pluginId,
        store: pluginSecretStore(),
        fetch: await getPluginFetch(),
      }),
    "toolbar.setPressed": ({ button, pressed }) => {
      assertToggleButton(manifest, button);
      setToolbarPressed(manifest.id, button, pressed);
      return null;
    },
    "keys.claimVolume": ({ up, down }, { pluginId }) => {
      assertDeclaredCommand(manifest, up);
      assertDeclaredCommand(manifest, down);
      return { claimed: claimVolumeKeys(pluginId, up, down) };
    },
    "keys.releaseVolume": (_params, { pluginId }) => {
      releaseVolumeKeys(pluginId);
      return null;
    },
    "clipboard.readText": () => runClipboard("read", (clipboard) => clipboard.readText()),
    "clipboard.writeText": ({ text }) =>
      runClipboard("written", (clipboard) => clipboard.writeText(text)).then(() => null),
    // File Grant rows resolve through the store; `async` also makes a missing
    // store a rejected promise, the way every other host failure arrives.
    // `folder` wins over `multiple`: a call with both is a folder pick.
    "files.pick": async ({ extensions, folder, multiple }, { pluginId }) =>
      folder
        ? pluginFileGrantStore().pickFolder(pluginId, extensions)
        : multiple
          ? pluginFileGrantStore()
              .pickMany(pluginId, extensions)
              .then((grants) => (grants === null ? null : { grants }))
          : pluginFileGrantStore().pick(pluginId, extensions),
    // The bytes arrived as one `blob` message the broker checked; the name the
    // author sees is the cleaned one, never the Plugin's path or dots.
    "files.save": async ({ name, mimeType }, { blob }) => ({
      status: await savePluginFile(getPluginFileSaver(), { name, mimeType, blob }),
    }),
    "files.read": async ({ grant, offset, length }, { pluginId }) =>
      pluginFileGrantStore().read(pluginId, grant, offset, length),
    "files.stat": async ({ grant }, { pluginId }) => pluginFileGrantStore().stat(pluginId, grant),
    "files.requestAccess": async ({ grant }, { pluginId }) =>
      pluginFileGrantStore().requestAccess(pluginId, grant),
    "files.release": async ({ grant }, { pluginId }) => {
      await pluginFileGrantStore().release(pluginId, grant);
      return null;
    },
    "files.list": async (_params, { pluginId }) => pluginFileGrantStore().list(pluginId),
  };
}
