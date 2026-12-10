import { pickFilesWithFileInput } from "@/lib/platform/web/file-picker";
import type {
  WebDialogAdapter,
  SaveDialogOptions,
  OpenDialogOptions,
  FileWithData,
} from "@/lib/platform/types";

function getAcceptString(filters?: { name: string; extensions: string[] }[]): string {
  if (!filters) return "*";
  return filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(",");
}

export const webDialog: WebDialogAdapter = {
  async save(options: SaveDialogOptions): Promise<string | null> {
    const filename = options.defaultPath || "download";
    return filename;
  },

  async open(options: OpenDialogOptions): Promise<string | null> {
    if (options.directory) {
      console.warn("[DialogAdapter] Directory picker is not supported on the web platform.");
      return null;
    }

    const files = await pickFilesWithFileInput({ accept: getAcceptString(options.filters) });
    return files?.[0]?.name ?? null;
  },

  async openMany(): Promise<string[]> {
    console.warn("[DialogAdapter] openMany is not supported on the web platform; use openFiles.");
    return [];
  },

  async openFiles(options: OpenDialogOptions): Promise<File[]> {
    const files = await pickFilesWithFileInput({
      accept: getAcceptString(options.filters),
      multiple: true,
    });
    return files ?? [];
  },

  async openWithData(options: OpenDialogOptions): Promise<FileWithData | null> {
    const files = await pickFilesWithFileInput({ accept: getAcceptString(options.filters) });
    const file = files?.[0];
    if (!file) return null;

    try {
      const buffer = await file.arrayBuffer();
      return {
        name: file.name,
        data: new Uint8Array(buffer),
      };
    } catch (error) {
      console.error("Failed to read file:", error);
      return null;
    }
  },
};
