import type { PluginFileSaver } from "@/lib/platform/types";

export interface WebPluginFileSaveDeps {
  showSaveFilePicker?: typeof showSaveFilePicker;
  download?: (blob: Blob, name: string) => void;
}

function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error
    ? String((error as { name: unknown }).name)
    : "";
}

function windowPicker(): typeof showSaveFilePicker | null {
  const picker = globalThis.showSaveFilePicker;
  return typeof picker === "function" ? picker.bind(globalThis) : null;
}

function saveTypes(name: string, mimeType: string): FilePickerAcceptType[] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [];
  const extension = name.slice(dot);
  if (extension.includes("/")) return [];
  const mime = (mimeType.includes("/") ? mimeType : "application/octet-stream") as MIMEType;
  return [{ accept: { [mime]: [extension as FileExtension] } }];
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function createWebPluginFileSaver(deps: WebPluginFileSaveDeps = {}): PluginFileSaver {
  const download = deps.download ?? downloadBlob;

  return {
    async save(name, mimeType, blob): Promise<"saved" | "cancelled"> {
      const picker = deps.showSaveFilePicker ?? windowPicker();
      if (picker === null) {
        download(blob, name);
        return "saved";
      }

      let handle: FileSystemFileHandle;
      try {
        handle = await picker({ suggestedName: name, types: saveTypes(name, mimeType) });
      } catch (error) {
        const reason = errorName(error);
        if (reason === "AbortError") return "cancelled";
        if (reason === "SecurityError" || reason === "NotAllowedError") {
          download(blob, name);
          return "saved";
        }
        throw error;
      }

      const writable = await handle.createWritable();
      await blob.stream().pipeTo(writable);
      return "saved";
    },
  };
}
