import { toast } from "@/components/ui/Toast";
import { getPluginApproval, runtimeNetworkHosts } from "@/features/plugins/approvals";
import {
  getPluginEditorContent,
  getPluginEditorSelection,
  insertInFocusedEditor,
  replaceInFocusedEditor,
  revealInFocusedEditor,
  setPluginEditorHighlights,
} from "@/features/plugins/editor-host";
import { getPluginPages, getPluginTools } from "@/features/plugins/contributions-registry";
import { endpointUrlFor } from "@/features/plugins/endpoint";
import { getPluginFileSaver, savePluginFile } from "@/features/plugins/file-save";
import {
  getPluginFileGrantStore,
  type PluginFileGrantStore,
  pickPluginFiles,
  readPluginGrantBytes,
} from "@/features/plugins/file-grants";
import { listPluginPdfFonts, readPluginPdfFont } from "@/features/plugins/fonts";
import { currentPluginAppearance } from "@/features/plugins/appearance";
import { currentPluginLanguage } from "@/features/plugins/language";
import { requestNetworkHostConsent } from "@/features/plugins/host-consent";
import { hostMatches, isPluginPermissionId } from "@/features/plugins/manifest-constants";
import {
  addPluginCanvasEdge,
  addPluginCanvasNode,
  checkpointPluginBook,
  createPluginBook,
  createPluginCanvas,
  createPluginChapter,
  createPluginNote,
  deletePluginCanvas,
  deletePluginChapter,
  deletePluginNote,
  getPluginBook,
  getPluginCanvas,
  getPluginChapter,
  getPluginNote,
  importPluginEpub,
  listPluginBooks,
  listPluginCanvases,
  listPluginChapters,
  listPluginNotes,
  removePluginCanvasEdge,
  removePluginCanvasNode,
  reorderPluginChapters,
  searchPluginLibrary,
  updatePluginBook,
  updatePluginCanvas,
  updatePluginCanvasEdge,
  updatePluginCanvasNode,
  updatePluginChapter,
  updatePluginChapterContent,
  updatePluginNote,
} from "@/features/plugins/library";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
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
import { callPluginTool, describePluginTools, startOwnerWith } from "@/features/plugins/tools";
import type { PluginApiHandlers, PluginManifest } from "@/features/plugins/types";
import { claimVolumeKeys, releaseVolumeKeys } from "@/features/plugins/volume-keys";
import { lookupWord, wiktionaryPageUrl } from "@/lib/dictionary";
import { getClipboard, getPluginFetch, getSystemNotifications, openExternal } from "@/lib/platform";
import type { ClipboardAdapter } from "@/lib/platform/types";
import { PluginApiError } from "@/plugin-sdk/protocol";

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

let pluginSystemNotifications: Promise<ReturnType<typeof createPluginSystemNotifications>> | null =
  null;

function systemNotifications(): Promise<ReturnType<typeof createPluginSystemNotifications>> {
  pluginSystemNotifications ??= getSystemNotifications().then((adapter) => {
    const service = createPluginSystemNotifications({
      adapter,
      fallback: (text) => toast.info(text),
    });
    service.onClick((pluginId) => {
      const page = getPluginPages().find((entry) => entry.pluginId === pluginId);
      if (page !== undefined) void openPluginPage(pluginId, page.localId);
    });
    return service;
  });
  return pluginSystemNotifications;
}

export async function cancelPluginSystemNotifications(pluginId: string): Promise<void> {
  try {
    await (await systemNotifications()).cancelPlugin(pluginId);
  } catch {}
}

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

export type PluginHandlersManifest = Pick<PluginManifest, "id" | "name" | "contributes"> &
  Partial<Pick<PluginManifest, "permissions">>;

export function assertDeclaredCommand(
  manifest: Pick<PluginManifest, "contributes">,
  command: string
): void {
  if (manifest.contributes?.commands?.some((entry) => entry.id === command) !== true) {
    throw new PluginApiError({ code: "invalid-params", message: `No Command ${command}` });
  }
}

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

function canSetWidgetNetwork(pluginId: string): boolean {
  return (getPluginApproval(pluginId)?.granted ?? []).some((permission) =>
    permission.startsWith("network:")
  );
}

export function createPluginHandlers(manifest: PluginHandlersManifest): PluginApiHandlers {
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
    "library.books.create": ({ title, authorName, genre, language }) =>
      createPluginBook({ title, authorName, genre, language }),
    "library.books.importEpub": async ({ grant, acknowledgeWarnings }, { pluginId }) =>
      importPluginEpub(
        await readPluginGrantBytes(pluginFileGrantStore(), pluginId, grant),
        acknowledgeWarnings === true
      ),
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
    "library.canvases.get": ({ canvasId, includeImageSrc }) =>
      getPluginCanvas(canvasId, { includeImageSrc }),
    "library.canvases.create": ({ title }) => createPluginCanvas({ title }),
    "library.canvases.update": ({ canvasId, expectedUpdatedAt, title }) =>
      updatePluginCanvas({ canvasId, expectedUpdatedAt, title }),
    "library.canvases.delete": ({ canvasId, expectedUpdatedAt }) =>
      deletePluginCanvas({ canvasId, expectedUpdatedAt }),
    "library.canvases.nodes.add": (params, { pluginId }) =>
      addPluginCanvasNode(params, canSetWidgetNetwork(pluginId)),
    "library.canvases.nodes.update": (params, { pluginId }) =>
      updatePluginCanvasNode(params, canSetWidgetNetwork(pluginId)),
    "library.canvases.nodes.remove": (params) => removePluginCanvasNode(params),
    "library.canvases.edges.add": (params) => addPluginCanvasEdge(params),
    "library.canvases.edges.update": (params) => updatePluginCanvasEdge(params),
    "library.canvases.edges.remove": (params) => removePluginCanvasEdge(params),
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
    "secrets.listNames": async (_params, { pluginId }) => pluginSecretStore().listNames(pluginId),
    "network.fetch": async (params, { pluginId }) =>
      pluginFetch(params, {
        pluginId,
        store: pluginSecretStore(),
        fetch: await getPluginFetch(),
      }),
    "network.requestHost": async ({ host }, { pluginId }) => {
      const h = host.toLowerCase();
      if (!isPluginPermissionId(`network:${h}`) || h.startsWith("*.")) {
        throw new PluginApiError({
          code: "invalid-params",
          message: "host: must be one hostname, without a scheme, port, path, or wildcard",
        });
      }
      const approval = getPluginApproval(pluginId);
      if (!approval) {
        throw new PluginApiError({
          code: "internal-error",
          message: `No Plugin approval for ${pluginId}`,
        });
      }
      const held = approval.granted.some(
        (permission) => permission.startsWith("network:") && hostMatches(h, permission.slice(8))
      );
      if (held) return { approved: true };
      const permissions = manifest.permissions ?? { required: [], optional: [] };
      const declared = [...permissions.required, ...permissions.optional].filter((permission) =>
        permission.startsWith("network:")
      );
      if (declared.some((permission) => hostMatches(h, permission.slice(8)))) {
        return { approved: false };
      }
      if (runtimeNetworkHosts(approval, { permissions }).length >= 20) {
        throw new PluginApiError({
          code: "conflict",
          message: "A Plugin holds at most 20 runtime hosts",
        });
      }
      const approved = await requestNetworkHostConsent({
        pluginId,
        pluginName: manifest.name,
        host: h,
      });
      if (approved) await usePluginManagementStore.getState().grantRuntimeHost(pluginId, h);
      return { approved };
    },
    "toolbar.setPressed": ({ button, pressed }) => {
      assertToggleButton(manifest, button);
      setToolbarPressed(manifest.id, button, pressed);
      return null;
    },
    "keys.claimVolume": ({ up, down }, { pluginId }) => {
      assertDeclaredCommand(manifest, up);
      assertDeclaredCommand(manifest, down);
      return claimVolumeKeys(pluginId, up, down);
    },
    "keys.releaseVolume": (_params, { pluginId }) => {
      releaseVolumeKeys(pluginId);
      return null;
    },
    "clipboard.readText": () => runClipboard("read", (clipboard) => clipboard.readText()),
    "clipboard.writeText": ({ text }) =>
      runClipboard("written", (clipboard) => clipboard.writeText(text)).then(() => null),
    "files.pick": async (params, { pluginId }) =>
      pickPluginFiles(pluginFileGrantStore(), pluginId, params),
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
    "tools.list": () => describePluginTools(getPluginTools()),
    "tools.call": (call) =>
      callPluginTool(getPluginTools(), startOwnerWith(getPluginLifecycle()), call),
  };
}
