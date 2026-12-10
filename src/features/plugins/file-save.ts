import type { PluginFileSaveRecord } from "@/features/plugins/types";
import type { PluginFileSaver } from "@/lib/platform/types";
import { PluginApiError, utf8ByteLength } from "@/plugin-sdk/protocol";

export type { PluginFileSaver } from "@/lib/platform/types";

export const MAX_SAVE_NAME_BYTES = 255;

export const SAVE_EXTENSION_BLOCKLIST: ReadonlySet<string> = new Set([
  "exe",
  "msi",
  "bat",
  "cmd",
  "com",
  "scr",
  "ps1",
  "sh",
  "app",
  "dmg",
  "pkg",
  "deb",
  "rpm",
  "appimage",
  "desktop",
  "jar",
  "lnk",
]);

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

let installedSaver: PluginFileSaver | null = null;

export function registerPluginFileSaver(saver: PluginFileSaver | null): void {
  installedSaver = saver;
}

export function getPluginFileSaver(): PluginFileSaver | null {
  return installedSaver;
}

export interface MemoryPluginFileSaver extends PluginFileSaver {
  readonly saves: ReadonlyArray<PluginFileSaveRecord>;
  queueCancel(): void;
}

export function createMemoryPluginFileSaver(): MemoryPluginFileSaver {
  const saves: PluginFileSaveRecord[] = [];
  const cancels: boolean[] = [];

  return {
    saves,
    queueCancel(): void {
      cancels.push(true);
    },
    async save(name, mimeType, blob): Promise<"saved" | "cancelled"> {
      if (cancels.shift() === true) return "cancelled";
      saves.push({ name, mimeType, bytes: new Uint8Array(await blob.arrayBuffer()) });
      return "saved";
    },
  };
}

function cutToBytes(text: string, bytes: number): string {
  let out = "";
  let used = 0;
  for (const character of text) {
    const size = utf8ByteLength(character);
    if (used + size > bytes) break;
    out += character;
    used += size;
  }
  return out;
}

export function cleanSaveName(name: string): string {
  const base = name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
  const withoutControls = base.replace(CONTROL_CHARACTERS, "").trim();
  const visible = withoutControls.replace(/^\.+/, "").trim();
  if (utf8ByteLength(visible) <= MAX_SAVE_NAME_BYTES) return visible;

  const dot = visible.lastIndexOf(".");
  const extension = dot > 0 ? visible.slice(dot) : "";
  const stem = extension === "" ? visible : visible.slice(0, dot);
  const extensionBytes = utf8ByteLength(extension);
  if (extensionBytes >= MAX_SAVE_NAME_BYTES) return cutToBytes(visible, MAX_SAVE_NAME_BYTES);
  return `${cutToBytes(stem, MAX_SAVE_NAME_BYTES - extensionBytes)}${extension}`;
}

export function saveNameError(cleaned: string): string | null {
  const dot = cleaned.lastIndexOf(".");
  if (dot <= 0 || dot === cleaned.length - 1) {
    return `The file name ${JSON.stringify(cleaned)} has no extension`;
  }
  const extension = cleaned.slice(dot + 1).toLowerCase();
  if (SAVE_EXTENSION_BLOCKLIST.has(extension)) {
    return `Maibuk refuses to save an executable file (${JSON.stringify(extension)})`;
  }
  return null;
}

export async function savePluginFile(
  saver: PluginFileSaver | null,
  request: { name: string; mimeType: string; blob: Blob | undefined }
): Promise<"saved" | "cancelled"> {
  if (saver === null) {
    throw new PluginApiError({
      code: "not-implemented",
      message: "Saving a file is not available on this device yet",
    });
  }
  const cleaned = cleanSaveName(request.name);
  const problem = saveNameError(cleaned);
  if (problem !== null) throw new PluginApiError({ code: "invalid-params", message: problem });
  if (request.blob === undefined) {
    throw new PluginApiError({
      code: "invalid-params",
      message: "files.save needs the file's bytes in the blob message",
    });
  }
  try {
    return await saver.save(cleaned, request.mimeType, request.blob);
  } catch (error) {
    if (error instanceof PluginApiError) throw error;
    throw new PluginApiError({
      code: "internal-error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
