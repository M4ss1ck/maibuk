// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import {
  PLUGIN_EDITOR_READY_TIMEOUT_MS,
  commitPluginEditorTarget,
  insertInFocusedEditor,
  registerPluginEditor,
  resetPluginEditorHostForTests,
} from "@/features/plugins/editor-host";
import type { PluginEditorEntity } from "@/features/plugins/types";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { readPluginManifest } from "@/features/plugins/runtime";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { pluginFolder } from "@/test/support/plugin-fixtures";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));

vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));

const {
  onShownPluginReturnTargetChange,
  openPluginEntity,
  openPluginPage,
  resolvePluginEntityRoute,
  returnFromPluginPage,
  setPluginNavigator,
  setShownPluginReturnTarget,
  shownPluginReturnLabel,
  withPluginReturnTarget,
} = await import("@/features/plugins/navigation");

describe("Plugin entity navigation", () => {
  let testDb: DatabaseAdapter;
  const mountedEditors: Editor[] = [];

  function mountRegisteredEditor(entity: PluginEditorEntity): void {
    const editor = new Editor({ extensions: createRichTextExtensions(), content: "<p>Hello</p>" });
    document.body.appendChild(editor.view.dom);
    mountedEditors.push(editor);
    registerPluginEditor({
      id: `nav-editor-${entity.kind}-${entity.id}`,
      editor,
      entity,
      language: "en",
    });
    commitPluginEditorTarget();
  }

  afterEach(() => {
    resetPluginEditorHostForTests();
    for (const editor of mountedEditors.splice(0)) {
      editor.view.dom.remove();
      editor.destroy();
    }
    vi.useRealTimers();
  });

  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(testDb);
    await testDb.execute(
      `INSERT INTO books (id, title, author_name, created_at, updated_at) VALUES ('b1', 'Dune', 'Frank', 1, 1)`
    );
    await testDb.execute(
      `INSERT INTO chapters (id, book_id, title, "order", word_count, created_at, updated_at)
       VALUES ('c1', 'b1', 'One', 0, 0, 1, 1)`
    );
    await testDb.execute(
      `INSERT INTO notes (id, title, "order", created_at, updated_at) VALUES ('n1', 'Note', 0, 1, 1)`
    );
    await testDb.execute(
      `INSERT INTO canvases (id, title, doc, "order", created_at, updated_at, content_updated_at)
       VALUES ('cv1', 'Board', '{}', 0, 1, 1, 1)`
    );
  });

  it("resolves each entity to its route, a Chapter through its Book", async () => {
    await expect(resolvePluginEntityRoute({ kind: "book", id: "b1" })).resolves.toEqual({
      to: "/book/b1",
    });
    await expect(resolvePluginEntityRoute({ kind: "chapter", id: "c1" })).resolves.toEqual({
      to: "/book/b1",
      state: { openChapterId: "c1" },
    });
    await expect(resolvePluginEntityRoute({ kind: "note", id: "n1" })).resolves.toEqual({
      to: "/notes/n1",
    });
    await expect(resolvePluginEntityRoute({ kind: "canvas", id: "cv1" })).resolves.toEqual({
      to: "/canvas/cv1",
    });
    await expect(resolvePluginEntityRoute({ kind: "note", id: "absent" })).resolves.toBeNull();
  });

  it("opens an entity through the registered navigator and carries a reveal range", async () => {
    mountRegisteredEditor({ kind: "chapter", id: "c1" });
    const navigate = vi.fn();
    const unregister = setPluginNavigator((to, options) => navigate(to, options));
    try {
      await openPluginEntity({ kind: "chapter", id: "c1" }, { from: 3, to: 9 });
      expect(navigate).toHaveBeenCalledWith("/book/b1", {
        state: { openChapterId: "c1", reveal: { from: 3, to: 9 } },
      });
    } finally {
      unregister();
    }
  });

  it("carries the caller's return target on an entity it opens inside the window", async () => {
    mountRegisteredEditor({ kind: "note", id: "n1" });
    const navigate = vi.fn();
    const unregister = setPluginNavigator((to, options) => navigate(to, options));
    try {
      await withPluginReturnTarget("tracer", { to: "/canvas/cv1", label: "Board" }, async () => {
        await openPluginEntity({ kind: "note", id: "n1" }, { from: 3, to: 9 }, "tracer");
      });
      expect(navigate).toHaveBeenCalledWith("/notes/n1", {
        state: { returnTo: "/canvas/cv1", returnLabel: "Board", reveal: { from: 3, to: 9 } },
      });
      navigate.mockClear();
      await openPluginEntity({ kind: "note", id: "n1" }, undefined, "other");
      expect(navigate).toHaveBeenCalledWith("/notes/n1", undefined);
    } finally {
      unregister();
    }
  });

  it("is a no-op when no navigator is registered or the entity is gone", async () => {
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await openPluginEntity({ kind: "book", id: "absent" });
      expect(navigate).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
    await expect(openPluginEntity({ kind: "book", id: "b1" })).resolves.toBeUndefined();
  });

  it("does not resolve a Note opening until its editor mounts, then an insert applies", async () => {
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      let settled = false;
      const opened = openPluginEntity({ kind: "note", id: "n1" }).then(() => {
        settled = true;
      });
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/notes/n1", undefined));
      expect(settled).toBe(false);

      mountRegisteredEditor({ kind: "note", id: "n1" });
      await opened;

      expect(settled).toBe(true);
      expect(insertInFocusedEditor({ text: "!" })).toEqual({ status: "applied" });
    } finally {
      unregister();
    }
  });

  it("does not resolve a Chapter opening until its editor mounts, then an insert applies", async () => {
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      let settled = false;
      const opened = openPluginEntity({ kind: "chapter", id: "c1" }).then(() => {
        settled = true;
      });
      await vi.waitFor(() =>
        expect(navigate).toHaveBeenCalledWith("/book/b1", { state: { openChapterId: "c1" } })
      );
      expect(settled).toBe(false);

      mountRegisteredEditor({ kind: "chapter", id: "c1" });
      await opened;

      expect(settled).toBe(true);
      expect(insertInFocusedEditor({ text: "!" })).toEqual({ status: "applied" });
    } finally {
      unregister();
    }
  });

  it("does not resolve a Book opening until a Chapter editor mounts, then an insert applies", async () => {
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      let settled = false;
      const opened = openPluginEntity({ kind: "book", id: "b1" }).then(() => {
        settled = true;
      });
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("/book/b1", undefined));
      expect(settled).toBe(false);

      mountRegisteredEditor({ kind: "chapter", id: "c1" });
      await opened;

      expect(settled).toBe(true);
      expect(insertInFocusedEditor({ text: "!" })).toEqual({ status: "applied" });
    } finally {
      unregister();
    }
  });

  it("resolves without rejecting when no editor mounts within the bound", async () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      const opened = openPluginEntity({ kind: "chapter", id: "c1" });
      await vi.advanceTimersByTimeAsync(PLUGIN_EDITOR_READY_TIMEOUT_MS);

      await expect(opened).resolves.toBeUndefined();
      expect(navigate).toHaveBeenCalledWith("/book/b1", { state: { openChapterId: "c1" } });
    } finally {
      unregister();
    }
  });

  it("resolves at once for a Canvas, which has no rich-text editor", async () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      let settled = false;
      const opened = openPluginEntity({ kind: "canvas", id: "cv1" }).then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(0);

      expect(settled).toBe(true);
      expect(navigate).toHaveBeenCalledWith("/canvas/cv1", undefined);
      await expect(opened).resolves.toBeUndefined();
    } finally {
      unregister();
    }
  });
});

describe("Plugin page navigation", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
    resetPluginContributionsForTests();
  });

  function installPlugin(id: string, pageId: string): void {
    const folder = pluginFolder(
      {},
      {
        id,
        name: id,
        platforms: ["desktop"],
        contributes: {
          commands: [{ id: "open", label: "Open", contexts: ["global"], navigates: true }],
          pages: [{ id: pageId, title: pageId, command: "open" }],
        },
      }
    );
    const parsed = readPluginManifest(folder);
    if (!parsed.ok)
      throw new Error(`fixture manifest is invalid: ${JSON.stringify(parsed.problems)}`);
    cleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
  }

  it("opens the caller's own page through the registered navigator", async () => {
    installPlugin("tracer", "report");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await expect(openPluginPage("tracer", "report")).resolves.toEqual({ status: "opened" });
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
    } finally {
      unregister();
    }
  });

  it("opens another installed Plugin's page", async () => {
    installPlugin("tracer", "report");
    installPlugin("other", "panel");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await expect(openPluginPage("other", "panel")).resolves.toEqual({ status: "opened" });
      expect(navigate).toHaveBeenCalledWith("/plugin/other/panel");
    } finally {
      unregister();
    }
  });

  it("reports not-found for an unknown Plugin and for an unknown page, without navigating", async () => {
    installPlugin("tracer", "report");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await expect(openPluginPage("ghost", "report")).resolves.toEqual({ status: "not-found" });
      await expect(openPluginPage("tracer", "ghost")).resolves.toEqual({ status: "not-found" });
      expect(navigate).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });

  it("is a no-op with no registered navigator, still reporting the page as opened", async () => {
    installPlugin("tracer", "report");
    await expect(openPluginPage("tracer", "report")).resolves.toEqual({ status: "opened" });
  });

  it("carries the return target on every page the caller opens inside its window", async () => {
    installPlugin("tracer", "report");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await withPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" }, async () => {
        await openPluginPage("tracer", "report", "tracer");
        await openPluginPage("tracer", "report", "tracer");
      });
      expect(navigate).toHaveBeenNthCalledWith(1, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/c1", returnLabel: "Plot" },
      });
      expect(navigate).toHaveBeenNthCalledWith(2, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/c1", returnLabel: "Plot" },
      });

      navigate.mockClear();
      await openPluginPage("tracer", "report", "tracer");
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
    } finally {
      unregister();
    }
  });

  it("keys the target to the calling Plugin, not to the opened page's owner", async () => {
    installPlugin("tracer", "report");
    installPlugin("other", "panel");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await withPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" }, async () => {
        await openPluginPage("tracer", "report", "other");
        await openPluginPage("other", "panel", "tracer");
      });
      expect(navigate).toHaveBeenNthCalledWith(1, "/plugin/tracer/report");
      expect(navigate).toHaveBeenNthCalledWith(2, "/plugin/other/panel", {
        state: { returnTo: "/canvas/c1", returnLabel: "Plot" },
      });
    } finally {
      unregister();
    }
  });

  it("carries nothing once the run settles, and lets a rejection through", async () => {
    installPlugin("tracer", "report");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await withPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" }, async () => {
        await openPluginPage("tracer", "report", "tracer");
      });
      navigate.mockClear();
      await openPluginPage("tracer", "report", "tracer");
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");

      await expect(
        withPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" }, async () => {
          throw new Error("run failed");
        })
      ).rejects.toThrow("run failed");
      navigate.mockClear();
      await openPluginPage("tracer", "report", "tracer");
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
    } finally {
      unregister();
    }
  });

  it("nests windows for the same caller, the inner one winning until it settles", async () => {
    installPlugin("tracer", "report");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      await withPluginReturnTarget("tracer", { to: "/canvas/outer", label: "Outer" }, async () => {
        await openPluginPage("tracer", "report", "tracer");
        await withPluginReturnTarget(
          "tracer",
          { to: "/canvas/inner", label: "Inner" },
          async () => {
            await openPluginPage("tracer", "report", "tracer");
          }
        );
        await openPluginPage("tracer", "report", "tracer");
      });
      expect(navigate).toHaveBeenNthCalledWith(1, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/outer", returnLabel: "Outer" },
      });
      expect(navigate).toHaveBeenNthCalledWith(2, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/inner", returnLabel: "Inner" },
      });
      expect(navigate).toHaveBeenNthCalledWith(3, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/outer", returnLabel: "Outer" },
      });

      navigate.mockClear();
      await openPluginPage("tracer", "report", "tracer");
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
    } finally {
      unregister();
    }
  });

  it("keeps concurrent windows for different callers apart", async () => {
    installPlugin("tracer", "report");
    installPlugin("other", "panel");
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    let releaseA: () => void = () => {};
    let releaseB: () => void = () => {};
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const gateB = new Promise<void>((resolve) => {
      releaseB = resolve;
    });
    try {
      const windowA = withPluginReturnTarget(
        "tracer",
        { to: "/canvas/a", label: "A" },
        async () => {
          await openPluginPage("tracer", "report", "tracer");
          await gateA;
        }
      );
      const windowB = withPluginReturnTarget("other", { to: "/canvas/b", label: "B" }, async () => {
        await openPluginPage("other", "panel", "other");
        await gateB;
      });

      releaseA();
      releaseB();
      await Promise.all([windowA, windowB]);

      expect(navigate).toHaveBeenNthCalledWith(1, "/plugin/tracer/report", {
        state: { returnTo: "/canvas/a", returnLabel: "A" },
      });
      expect(navigate).toHaveBeenNthCalledWith(2, "/plugin/other/panel", {
        state: { returnTo: "/canvas/b", returnLabel: "B" },
      });
      navigate.mockClear();
      await openPluginPage("tracer", "report", "tracer");
      expect(navigate).toHaveBeenCalledWith("/plugin/tracer/report");
    } finally {
      unregister();
    }
  });
});

describe("shown Plugin page return target", () => {
  afterEach(() => {
    setShownPluginReturnTarget("tracer", null);
    setShownPluginReturnTarget("other", null);
  });

  it("stores and reads the target shown for a Plugin's page", () => {
    expect(shownPluginReturnLabel("tracer")).toBeNull();
    setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
    expect(shownPluginReturnLabel("tracer")).toBe("Plot");
    setShownPluginReturnTarget("tracer", { to: "/notes/n1", label: "Note" });
    expect(shownPluginReturnLabel("tracer")).toBe("Note");
  });

  it("notifies on a change, not on an identical set, and reports null on clear", () => {
    const listener = vi.fn();
    const unsubscribe = onShownPluginReturnTargetChange(listener);
    try {
      setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith("tracer", "Plot");

      setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
      expect(listener).toHaveBeenCalledTimes(1);

      setShownPluginReturnTarget("tracer", null);
      expect(listener).toHaveBeenLastCalledWith("tracer", null);
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
    }
  });

  it("stops notifying after unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = onShownPluginReturnTargetChange(listener);
    unsubscribe();
    setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
    expect(listener).not.toHaveBeenCalled();
  });

  it("returns to the shown target through the registered navigator", () => {
    const navigate = vi.fn();
    const unregister = setPluginNavigator(navigate);
    try {
      expect(returnFromPluginPage("tracer")).toEqual({ status: "none" });
      setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
      expect(returnFromPluginPage("tracer")).toEqual({ status: "returned" });
      expect(navigate).toHaveBeenCalledWith("/canvas/c1");
    } finally {
      unregister();
    }
  });

  it("reports none when no navigator is registered", () => {
    setShownPluginReturnTarget("tracer", { to: "/canvas/c1", label: "Plot" });
    expect(returnFromPluginPage("tracer")).toEqual({ status: "none" });
  });
});
