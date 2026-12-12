// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";
import { mountedEditors, waitForMountedEditorsDestroyed } from "@/test/support/tiptap-destroy";

function fakeEditor() {
  const listeners = new Map<string, Set<() => void>>();
  const editor = {
    isDestroyed: false,
    on(event: string, handler: () => void) {
      const handlers = listeners.get(event) ?? new Set<() => void>();
      handlers.add(handler);
      listeners.set(event, handlers);
      return editor;
    },
    off(event: string, handler: () => void) {
      listeners.get(event)?.delete(handler);
      return editor;
    },
    destroy() {
      for (const handler of [...(listeners.get("destroy") ?? [])]) handler();
      editor.isDestroyed = true;
      listeners.clear();
    },
  };
  return editor;
}

type FakeEditor = ReturnType<typeof fakeEditor>;

function editorDom(editor: FakeEditor) {
  const dom = document.createElement("div");
  dom.className = "ProseMirror";
  (dom as Element & { editor?: unknown }).editor = editor;
  document.body.appendChild(dom);
  return dom;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("mountedEditors()", () => {
  it("finds the editor TipTap stored on each ProseMirror element, once per editor", () => {
    const editor = fakeEditor();
    editorDom(editor);
    editorDom(editor);
    document.body.appendChild(document.createElement("div"));

    const mounted = mountedEditors();

    expect(mounted).toHaveLength(1);
    expect(mounted[0].editor).toBe(editor as unknown as Editor);
  });

  it("skips ProseMirror elements with no editor stored on them", () => {
    const bare = document.createElement("div");
    bare.className = "ProseMirror";
    document.body.appendChild(bare);

    expect(mountedEditors()).toEqual([]);
  });
});

describe("waitForMountedEditorsDestroyed()", () => {
  it("resolves at once when no editor is mounted", async () => {
    await waitForMountedEditorsDestroyed([], 25);
  });

  it("does not resolve until a disconnected editor reports destroyed", async () => {
    const editor = fakeEditor();
    const dom = editorDom(editor);
    const mounted = mountedEditors();

    let settled = false;
    dom.remove();
    const waiting = waitForMountedEditorsDestroyed(mounted, 1000).then(() => {
      settled = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(settled).toBe(false);
    editor.destroy();
    await waiting;
    expect(settled).toBe(true);
    expect(editor.isDestroyed).toBe(true);
  });

  it("does not wait for an editor still connected to the document", async () => {
    const editor = fakeEditor();
    editorDom(editor);
    const mounted = mountedEditors();

    await waitForMountedEditorsDestroyed(mounted, 25);

    expect(editor.isDestroyed).toBe(false);
  });

  it("does not wait for an editor already destroyed", async () => {
    const editor = fakeEditor();
    const dom = editorDom(editor);
    const mounted = mountedEditors();
    editor.destroy();
    dom.remove();

    await waitForMountedEditorsDestroyed(mounted, 25);
  });

  it("fails by name when a disconnected editor never reports destroyed", async () => {
    const editor = fakeEditor();
    const dom = editorDom(editor);
    const mounted = mountedEditors();
    dom.remove();

    await expect(waitForMountedEditorsDestroyed(mounted, 25)).rejects.toThrow(
      /never reported destroyed.*25 ms/
    );
  });
});
