import { useEffect, useState } from "react";
import { deliverPluginFileDrop, getPluginFileGrantStore } from "@/features/plugins/file-grants";
import type { PluginLifecycle } from "@/features/plugins/types";
import type { PluginDroppedFile } from "@/lib/platform/types";
import { IS_TAURI } from "@/lib/platform";

export function usePluginFileDrop(
  lifecycle: PluginLifecycle | null,
  pluginId: string,
  pageId: string,
  element: HTMLElement | null
): boolean {
  const [draggingFile, setDraggingFile] = useState(false);

  useEffect(() => {
    if (element === null) return;
    if (IS_TAURI) {
      let unlisten: (() => void) | undefined;
      let cancelled = false;
      void (async () => {
        let dispose: (() => void) | undefined;
        try {
          const { getCurrentWebview } = await import("@tauri-apps/api/webview");
          dispose = await getCurrentWebview().onDragDropEvent((event) => {
            const payload = event.payload;
            if (payload.type !== "drop") return;
            const broker = lifecycle?.runtime(pluginId)?.broker;
            const store = getPluginFileGrantStore();
            if (!broker?.accepts("files.dropped") || !store) return;
            const dpr = window.devicePixelRatio || 1;
            const hit = document.elementFromPoint(
              payload.position.x / dpr,
              payload.position.y / dpr
            );
            if (hit === null || !element.contains(hit)) return;
            void deliverPluginFileDrop(
              { pluginId, page: pageId, broker, store },
              payload.paths.map((path) => ({ path }))
            );
          });
        } catch {
          return;
        }
        if (cancelled) dispose();
        else unlisten = dispose;
      })();

      return () => {
        cancelled = true;
        unlisten?.();
      };
    }

    const hasFiles = (event: DragEvent) => {
      const transfer = event.dataTransfer;
      return transfer !== null && Array.from(transfer.types).includes("Files");
    };
    const accepts = () => lifecycle?.runtime(pluginId)?.broker.accepts("files.dropped") === true;

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event) || !accepts()) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDrop = (event: DragEvent) => {
      const broker = lifecycle?.runtime(pluginId)?.broker;
      const store = getPluginFileGrantStore();
      if (!broker?.accepts("files.dropped") || store === null) return;
      event.preventDefault();
      event.stopPropagation();
      const files: PluginDroppedFile[] = [];
      const items = event.dataTransfer ? Array.from(event.dataTransfer.items) : [];
      for (const item of items) {
        if (item.kind !== "file") continue;
        const file = item.getAsFile();
        if (file === null) continue;
        const readHandle = (
          item as DataTransferItem & {
            getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
          }
        ).getAsFileSystemHandle;
        files.push({
          file,
          handle: typeof readHandle === "function" ? readHandle.call(item) : null,
        });
      }
      void deliverPluginFileDrop({ pluginId, page: pageId, broker, store }, files);
    };
    const onDragEnter = (event: DragEvent) => {
      if (hasFiles(event) && accepts()) setDraggingFile(true);
    };
    const endDrag = () => setDraggingFile(false);
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) endDrag();
    };

    element.addEventListener("dragover", onDragOver);
    element.addEventListener("drop", onDrop);
    document.addEventListener("dragenter", onDragEnter, true);
    document.addEventListener("drop", endDrag, true);
    document.addEventListener("dragend", endDrag, true);
    document.addEventListener("dragleave", onDragLeave, true);
    return () => {
      element.removeEventListener("dragover", onDragOver);
      element.removeEventListener("drop", onDrop);
      document.removeEventListener("dragenter", onDragEnter, true);
      document.removeEventListener("drop", endDrag, true);
      document.removeEventListener("dragend", endDrag, true);
      document.removeEventListener("dragleave", onDragLeave, true);
    };
  }, [element, lifecycle, pluginId, pageId]);

  return draggingFile;
}
