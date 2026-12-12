import type { Editor } from "@tiptap/react";

export interface MountedEditor {
  editor: Editor;
  dom: Element;
  destroyed: Promise<void>;
}

function destroyPromise(editor: Editor): Promise<void> {
  if (editor.isDestroyed) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const onDestroy = () => {
      editor.off("destroy", onDestroy);
      resolve();
    };
    editor.on("destroy", onDestroy);
  });
}

export function mountedEditors(): MountedEditor[] {
  const byEditor = new Map<Editor, MountedEditor>();
  for (const dom of document.querySelectorAll(".ProseMirror")) {
    const editor = (dom as Element & { editor?: Editor }).editor;
    if (!editor || byEditor.has(editor)) continue;
    byEditor.set(editor, { editor, dom, destroyed: destroyPromise(editor) });
  }
  return [...byEditor.values()];
}

export async function waitForMountedEditorsDestroyed(
  mounted: MountedEditor[],
  timeoutMs: number
): Promise<void> {
  const pending = mounted.filter(({ editor, dom }) => !editor.isDestroyed && !dom.isConnected);
  if (pending.length === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(pending.map(({ destroyed }) => destroyed)),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                `A TipTap editor unmounted by cleanup never reported destroyed within ${timeoutMs} ms. Destroy it in the test (unmount it and await its destroy event, or call editor.destroy() in an afterEach); see src/test/support/tiptap-destroy.ts.`
              )
            ),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
