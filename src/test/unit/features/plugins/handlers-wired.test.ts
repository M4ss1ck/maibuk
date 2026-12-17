// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import i18n from "@/i18n";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { registerPluginContributions } from "@/features/plugins/contributions";
import {
  resetPluginEditorHostForTests,
  registerPluginEditor,
} from "@/features/plugins/editor-host";
import { readPluginManifest } from "@/features/plugins/runtime";
import { PLUGIN_MANIFEST, pluginFolder } from "@/test/support/plugin-fixtures";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));
const { mockGetClipboard } = vi.hoisted(() => ({ mockGetClipboard: vi.fn() }));
const { mockGetPluginFetch } = vi.hoisted(() => ({ mockGetPluginFetch: vi.fn() }));

vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));
vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  getClipboard: mockGetClipboard,
  getPluginFetch: mockGetPluginFetch,
}));

const { createPluginHandlers } = await import("@/features/plugins/handlers");
const { setPluginNavigator, setShownPluginReturnTarget } = await import(
  "@/features/plugins/navigation"
);
const { createMemoryPluginSecretStore, registerPluginSecretStore } = await import(
  "@/features/plugins/secret-store"
);
const { createMemoryPluginFileGrantStore, registerPluginFileGrantStore } = await import(
  "@/features/plugins/file-grants"
);
const { createMemoryPluginFileSaver, registerPluginFileSaver } = await import(
  "@/features/plugins/file-save"
);

const context = { pluginId: "tracer" };

describe("createPluginHandlers(): the wired rows", () => {
  let testDb: DatabaseAdapter;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(testDb);
    await testDb.execute(
      `INSERT INTO books (id, title, subtitle, author_name, language, word_count, created_at, updated_at)
       VALUES ('b1', 'Dune', NULL, 'Frank', 'en', 10, 100, 1000)`
    );
    await testDb.execute(
      `INSERT INTO chapters (id, book_id, title, content, "order", parent_id, word_count, created_at, updated_at)
       VALUES ('c1', 'b1', 'One', '<p>Hello <script>x</script></p>', 0, NULL, 1, 100, 2000)`
    );
  });

  it("serves the Library through the real handlers", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const list = handlers["library.books.list"];
    const get = handlers["library.books.get"];
    const chapter = handlers["library.chapters.get"];
    if (!list || !get || !chapter) throw new Error("Library rows are not wired");

    await expect(list({}, context)).resolves.toMatchObject([{ id: "b1", updatedAt: 1_000_000 }]);
    await expect(get({ bookId: "b1" }, context)).resolves.toMatchObject({ id: "b1" });
    const stored = await chapter({ chapterId: "c1" }, context);
    expect(stored).toMatchObject({ id: "c1" });
    expect(stored?.content.html).not.toContain("<script");
  });

  it("keeps each Plugin's storage in its own namespace through the handlers", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const set = handlers["storage.set"];
    const get = handlers["storage.get"];
    const keys = handlers["storage.keys"];
    const del = handlers["storage.delete"];
    if (!set || !get || !keys || !del) throw new Error("storage rows are not wired");

    await expect(get({ key: "missing" }, context)).resolves.toBeNull();
    await expect(set({ key: "a", value: { n: 1 } }, context)).resolves.toBeNull();
    await expect(get({ key: "a" }, context)).resolves.toEqual({ n: 1 });
    await expect(keys({}, context)).resolves.toEqual(["a"]);
    await del({ key: "a" }, context);
    await expect(keys({}, context)).resolves.toEqual([]);

    const other = { pluginId: "other" };
    await set({ key: "a", value: "mine" }, other);
    await expect(get({ key: "a" }, context)).resolves.toBeNull();
  });

  it("opens an entity through the registered navigator", async () => {
    const editor = new Editor({ extensions: createRichTextExtensions(), content: "<p>Hello</p>" });
    document.body.appendChild(editor.view.dom);
    const unregisterEditor = registerPluginEditor({
      id: "nav-handler-editor",
      editor,
      entity: { kind: "chapter", id: "c1" },
      language: "en",
    });
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      const open = createPluginHandlers(PLUGIN_MANIFEST)["navigation.openEntity"];
      if (!open) throw new Error("navigation.openEntity is not wired");
      await expect(open({ entity: { kind: "chapter", id: "c1" } }, context)).resolves.toBeNull();
      expect(navigate).toHaveBeenCalledWith("/book/b1", {
        state: { openChapterId: "c1" },
      });
    } finally {
      unregister();
      unregisterEditor();
      editor.view.dom.remove();
      editor.destroy();
    }
  });

  it("opens a Plugin page, defaulting to the caller's own Plugin", async () => {
    const folder = pluginFolder(
      {},
      {
        id: "tracer",
        name: "Tracer",
        platforms: ["desktop"],
        contributes: {
          commands: [{ id: "open", label: "Open", contexts: ["global"], navigates: true }],
          pages: [{ id: "report", title: "Report", command: "open" }],
        },
      }
    );
    const parsed = readPluginManifest(folder);
    if (!parsed.ok) throw new Error("fixture manifest is invalid");
    const unregisterContrib = registerPluginContributions({ manifest: parsed.manifest, folder });
    const navigate = vi.fn();
    const unregisterNav = setPluginNavigator(navigate);
    try {
      const open = createPluginHandlers(PLUGIN_MANIFEST)["navigation.openPage"];
      if (!open) throw new Error("navigation.openPage is not wired");
      await expect(open({ pageId: "report" }, context)).resolves.toEqual({ status: "opened" });
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
      await expect(open({ pageId: "ghost" }, context)).resolves.toEqual({ status: "not-found" });
    } finally {
      unregisterNav();
      unregisterContrib();
      resetPluginContributionsForTests();
    }
  });

  it("returns from the caller's shown page through navigation.return", () => {
    const navigate = vi.fn();
    const unregisterNav = setPluginNavigator(navigate);
    try {
      const back = createPluginHandlers(PLUGIN_MANIFEST)["navigation.return"];
      if (!back) throw new Error("navigation.return is not wired");
      setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
      expect(back({}, context)).toEqual({ status: "returned" });
      expect(navigate).toHaveBeenCalledWith("/canvas/c1");
      setShownPluginReturnTarget("tracer", null);
      expect(back({}, context)).toEqual({ status: "none" });
    } finally {
      setShownPluginReturnTarget("tracer", null);
      unregisterNav();
    }
  });

  it("reads the app language through language.get", async () => {
    const read = createPluginHandlers(PLUGIN_MANIFEST)["language.get"];
    if (!read) throw new Error("language.get is not wired");
    await i18n.changeLanguage("es");
    try {
      await expect(read({}, context)).resolves.toEqual({ language: "es" });
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("reads the resolved color scheme and applied E-ink Mode through appearance.get", async () => {
    const root = document.documentElement;
    const read = createPluginHandlers(PLUGIN_MANIFEST)["appearance.get"];
    if (!read) throw new Error("appearance.get is not wired");
    const before = { dark: root.classList.contains("dark"), eink: root.classList.contains("eink") };
    try {
      root.classList.add("dark");
      root.classList.remove("eink");
      expect(read({}, context)).toEqual({ colorScheme: "dark", eink: false });

      root.classList.remove("dark");
      root.classList.add("eink");
      expect(read({}, context)).toEqual({ colorScheme: "light", eink: true });
    } finally {
      root.classList.toggle("dark", before.dark);
      root.classList.toggle("eink", before.eink);
    }
  });

  it("returns a typed no-target from the editor rows with no focused editor", async () => {
    resetPluginEditorHostForTests();
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    expect(handlers["editor.getContent"]?.({}, context)).toEqual({ status: "no-target" });
    expect(handlers["editor.getSelection"]?.({}, context)).toEqual({ status: "no-target" });
    expect(handlers["editor.reveal"]?.({ range: { from: 0, to: 1 } }, context)).toEqual({
      status: "no-target",
    });
    expect(handlers["editor.insert"]?.({ content: { text: "x" } }, context)).toEqual({
      status: "no-target",
    });
    expect(
      handlers["editor.replace"]?.({ range: { from: 0, to: 1 }, content: { text: "x" } }, context)
    ).toEqual({ status: "no-target" });
    expect(handlers["editor.setHighlights"]?.({ kind: "info", ranges: [] }, context)).toEqual({
      status: "no-target",
    });
  });

  it("serves the focused editor through the wired handlers", async () => {
    resetPluginEditorHostForTests();
    const editor = new Editor({ extensions: createRichTextExtensions(), content: "<p>Hello</p>" });
    document.body.appendChild(editor.view.dom);
    editor.view.dom.focus();
    const unregister = registerPluginEditor({
      id: "handler-editor",
      editor,
      entity: { kind: "chapter", id: "c1" },
      language: "en",
    });
    try {
      const handlers = createPluginHandlers(PLUGIN_MANIFEST);
      expect(handlers["editor.getContent"]?.({}, context)).toMatchObject({
        status: "ok",
        entity: { kind: "chapter", id: "c1" },
        content: { text: "Hello" },
      });
      expect(
        handlers["editor.setHighlights"]?.(
          { kind: "info", ranges: [{ from: 0, to: 5 }] },
          { pluginId: "tracer" }
        )
      ).toEqual({ status: "applied" });
      expect(editor.view.dom.querySelectorAll(".plugin-highlight--info")).toHaveLength(1);
    } finally {
      unregister();
      editor.view.dom.remove();
      editor.destroy();
    }
  });
});

describe("createPluginHandlers(): secrets", () => {
  let store: ReturnType<typeof createMemoryPluginSecretStore>;

  beforeEach(() => {
    store = createMemoryPluginSecretStore();
    registerPluginSecretStore(store);
  });

  afterEach(() => {
    registerPluginSecretStore(null);
  });

  it("stores a secret and lists only its name, never its value", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const set = handlers["secrets.set"];
    const list = handlers["secrets.listNames"];
    const del = handlers["secrets.delete"];
    if (!set || !list || !del) throw new Error("secrets rows are not wired");
    const value = "hunter2-not-a-real-token";

    const results: unknown[] = [];
    results.push(await set({ name: "token", value }, context));
    await expect(store.read("tracer", "token")).resolves.toBe(value);
    results.push(await list({}, context));
    results.push(await del({ name: "token" }, context));
    results.push(await list({}, context));

    expect(results[1]).toEqual(["token"]);
    expect(results[3]).toEqual([]);
    for (const result of results) {
      expect(JSON.stringify(result) ?? "").not.toContain(value);
    }
  });

  it("keeps each Plugin's secrets out of another Plugin's reach", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const set = handlers["secrets.set"];
    const list = handlers["secrets.listNames"];
    const del = handlers["secrets.delete"];
    if (!set || !list || !del) throw new Error("secrets rows are not wired");
    const other = { pluginId: "other" };

    await set({ name: "token", value: "other-value" }, other);
    await expect(list({}, context)).resolves.toEqual([]);
    await del({ name: "token" }, context);
    await expect(list({}, other)).resolves.toEqual(["token"]);
  });

  it("refuses with internal-error when no secret store is registered", async () => {
    registerPluginSecretStore(null);
    const list = createPluginHandlers(PLUGIN_MANIFEST)["secrets.listNames"];
    if (!list) throw new Error("secrets.listNames is not wired");

    await expect(list({}, context)).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
    });
  });
});

describe("createPluginHandlers(): network", () => {
  let store: ReturnType<typeof createMemoryPluginSecretStore>;

  beforeEach(() => {
    store = createMemoryPluginSecretStore();
    registerPluginSecretStore(store);
    mockGetPluginFetch.mockReset();
  });

  afterEach(() => {
    registerPluginSecretStore(null);
  });

  it("fetches through the platform adapter, injecting a declared secret header", async () => {
    let received: Headers | undefined;
    mockGetPluginFetch.mockResolvedValue(async (_url: string, init: RequestInit) => {
      received = new Headers(init.headers);
      return new Response("data: a\n\n", { status: 200, statusText: "OK" });
    });
    await store.set("tracer", "token", "sk-handler-secret");

    const fetch = createPluginHandlers(PLUGIN_MANIFEST)["network.fetch"];
    if (!fetch) throw new Error("network.fetch is not wired");
    const stream = await fetch(
      { url: "https://api.example.com/sse", secretHeaders: { authorization: "token" } },
      context
    );
    if (!("body" in stream)) throw new Error("network.fetch did not stream");

    expect(received?.get("authorization")).toBe("sk-handler-secret");
    expect(stream.result).toMatchObject({ status: 200 });
    const chunks: string[] = [];
    for await (const chunk of stream.body) {
      if (!("text" in chunk)) throw new Error("expected a text chunk");
      chunks.push(chunk.text);
    }
    expect(chunks.join("")).toBe("data: a\n\n");
    expect(JSON.stringify(stream.result)).not.toContain("sk-handler-secret");
    expect(chunks.join("")).not.toContain("sk-handler-secret");
  });

  it("refuses with internal-error when no secret store is registered", async () => {
    registerPluginSecretStore(null);
    const fetch = createPluginHandlers(PLUGIN_MANIFEST)["network.fetch"];
    if (!fetch) throw new Error("network.fetch is not wired");
    await expect(fetch({ url: "https://api.example.com/" }, context)).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
    });
    expect(mockGetPluginFetch).not.toHaveBeenCalled();
  });
});

describe("createPluginHandlers(): clipboard", () => {
  beforeEach(() => {
    mockGetClipboard.mockReset();
  });

  it("reads and writes through the platform adapter", async () => {
    const writeText = vi.fn(async () => {});
    mockGetClipboard.mockResolvedValue({
      readText: async () => "from the clipboard",
      writeText,
    });
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const read = handlers["clipboard.readText"];
    const write = handlers["clipboard.writeText"];
    if (!read || !write) throw new Error("clipboard rows are not wired");

    await expect(read({}, context)).resolves.toBe("from the clipboard");
    await expect(write({ text: "to the clipboard" }, context)).resolves.toBeNull();
    expect(writeText).toHaveBeenCalledWith("to the clipboard");
  });

  it("refuses with internal-error when the browser clipboard rejects", async () => {
    const denied = () => {
      throw new DOMException("not focused", "NotAllowedError");
    };
    mockGetClipboard.mockResolvedValue({
      readText: async () => denied(),
      writeText: async () => denied(),
    });
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const read = handlers["clipboard.readText"];
    const write = handlers["clipboard.writeText"];
    if (!read || !write) throw new Error("clipboard rows are not wired");

    await expect(read({}, context)).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
    });
    await expect(write({ text: "x" }, context)).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
    });
  });
});

describe("createPluginHandlers(): File Grants", () => {
  const BYTES = new Uint8Array([1, 2, 3, 4, 5]);
  let store: ReturnType<typeof createMemoryPluginFileGrantStore>;

  beforeEach(() => {
    store = createMemoryPluginFileGrantStore([{ pluginId: "tracer", name: "a.pdf", bytes: BYTES }]);
    registerPluginFileGrantStore(store);
  });

  afterEach(() => {
    registerPluginFileGrantStore(null);
  });

  it("delegates every files.* row to the registered store, scoped to the caller", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const pick = handlers["files.pick"];
    const read = handlers["files.read"];
    const stat = handlers["files.stat"];
    const requestAccess = handlers["files.requestAccess"];
    const release = handlers["files.release"];
    const list = handlers["files.list"];
    if (!pick || !read || !stat || !requestAccess || !release || !list) {
      throw new Error("files rows are not wired");
    }

    await expect(list({}, context)).resolves.toMatchObject([{ name: "a.pdf", size: 5 }]);
    const [grant] = await store.list("tracer");
    await expect(stat({ grant: grant.grant }, context)).resolves.toMatchObject({ name: "a.pdf" });
    await expect(requestAccess({ grant: grant.grant }, context)).resolves.toBe(true);
    const bytes = await read({ grant: grant.grant, offset: 1, length: 3 }, context);
    expect(bytes).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(bytes)]).toEqual([2, 3, 4]);

    store.queuePick("tracer", null);
    await expect(pick({ extensions: ["pdf"] }, context)).resolves.toBeNull();
    store.queueFolderPick("tracer", {
      name: "Books",
      files: [{ name: "b.PDF", bytes: new Uint8Array([7]) }],
    });
    await expect(pick({ extensions: ["pdf"], folder: true }, context)).resolves.toMatchObject({
      folder: "Books",
      grants: [{ name: "b.PDF", size: 1 }],
    });
    store.queueFilesPick("tracer", [{ name: "c.pdf", bytes: new Uint8Array([8, 9]) }]);
    await expect(pick({ extensions: ["pdf"], multiple: true }, context)).resolves.toMatchObject({
      grants: [{ name: "c.pdf", size: 2 }],
    });

    await expect(release({ grant: grant.grant }, context)).resolves.toBeNull();
    await expect(list({}, context)).resolves.toMatchObject([{ name: "b.PDF" }, { name: "c.pdf" }]);
  });

  it("keeps each Plugin's grants out of another Plugin's reach", async () => {
    const handlers = createPluginHandlers(PLUGIN_MANIFEST);
    const read = handlers["files.read"];
    const list = handlers["files.list"];
    if (!read || !list) throw new Error("files rows are not wired");
    const [grant] = await store.list("tracer");

    await expect(
      read({ grant: grant.grant, offset: 0, length: 1 }, { pluginId: "other" })
    ).rejects.toMatchObject({ name: "PluginApiError", code: "file-missing" });
    await expect(list({}, { pluginId: "other" })).resolves.toEqual([]);
  });

  it("refuses with internal-error when no File Grant store is registered", async () => {
    registerPluginFileGrantStore(null);
    const list = createPluginHandlers(PLUGIN_MANIFEST)["files.list"];
    if (!list) throw new Error("files.list is not wired");

    await expect(list({}, context)).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
    });
  });
});

describe("createPluginHandlers(): files.save (ADR 0040)", () => {
  const BYTES = new Uint8Array([1, 2, 3, 4, 5]);
  let saver: ReturnType<typeof createMemoryPluginFileSaver>;

  beforeEach(() => {
    saver = createMemoryPluginFileSaver();
    registerPluginFileSaver(saver);
  });

  afterEach(() => {
    registerPluginFileSaver(null);
  });

  function saveHandler() {
    const save = createPluginHandlers(PLUGIN_MANIFEST)["files.save"];
    if (!save) throw new Error("files.save is not wired");
    return save;
  }

  it("cleans the name and hands the saver the MIME type and the caller's bytes", async () => {
    const save = saveHandler();

    await expect(
      save(
        { name: "../../maps/export.png", mimeType: "image/png" },
        { pluginId: "tracer", blob: new Blob([BYTES]) }
      )
    ).resolves.toEqual({ status: "saved" });

    expect(saver.saves).toEqual([{ name: "export.png", mimeType: "image/png", bytes: BYTES }]);
  });

  it("reports cancelled when the author cancels the save dialog", async () => {
    const save = saveHandler();
    saver.queueCancel();

    await expect(
      save(
        { name: "export.png", mimeType: "image/png" },
        { pluginId: "tracer", blob: new Blob([BYTES]) }
      )
    ).resolves.toEqual({ status: "cancelled" });
    expect(saver.saves).toEqual([]);
  });

  it("refuses a name with no extension and one on the executable blocklist", async () => {
    const save = saveHandler();

    for (const name of ["README", "payload", "setup.exe", "installer.MSI", "app.jar"]) {
      await expect(
        save({ name, mimeType: "text/plain" }, { pluginId: "tracer", blob: new Blob([BYTES]) })
      ).rejects.toMatchObject({ name: "PluginApiError", code: "invalid-params" });
    }
    expect(saver.saves).toEqual([]);
  });

  it("refuses not-implemented while no platform saver is registered", async () => {
    registerPluginFileSaver(null);
    const save = saveHandler();

    await expect(
      save(
        { name: "export.png", mimeType: "image/png" },
        { pluginId: "tracer", blob: new Blob([BYTES]) }
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "not-implemented" });
  });

  it("reports a saver failure as internal-error carrying its message", async () => {
    registerPluginFileSaver({
      save: async () => {
        throw new Error("the disk is full");
      },
    });
    const save = saveHandler();

    await expect(
      save(
        { name: "export.png", mimeType: "image/png" },
        { pluginId: "tracer", blob: new Blob([BYTES]) }
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "internal-error",
      message: "the disk is full",
    });
  });
});
