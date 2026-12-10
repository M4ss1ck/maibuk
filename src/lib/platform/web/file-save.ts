import type { PluginFileSaver } from "@/lib/platform/types";

interface SaveFilePickerOptions {
  suggestedName: string;
  types: { accept: Record<string, string[]> }[];
}

interface WritableFileHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>;
}

type ShowSaveFilePicker = (options: SaveFilePickerOptions) => Promise<WritableFileHandle>;

export interface WebPluginFileSaveDeps {
  showSaveFilePicker?: ShowSaveFilePicker;
  download?: (blob: Blob, name: string) => void;
}

function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error
    ? String((error as { name: unknown }).name)
    : "";
}

function windowPicker(): ShowSaveFilePicker | null {
  const picker = (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  return typeof picker === "function" ? (picker as ShowSaveFilePicker).bind(globalThis) : null;
}

function saveTypes(name: string, mimeType: string): SaveFilePickerOptions["types"] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [];
  return [{ accept: { [mimeType || "application/octet-stream"]: [name.slice(dot)] } }];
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

      let handle: WritableFileHandle;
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
