import { mkdir, readDir, readFile, remove, rename, stat, writeFile } from "@tauri-apps/plugin-fs";
import { appConfigDir, join } from "@tauri-apps/api/path";
import { isMediaFileId } from "@/lib/media-file-id";
import type { MediaFileAdapter, MediaFileInfo } from "@/lib/platform/types";

const WRITE_CHUNK_BYTES = 4 * 1024 * 1024;
const PARTIAL = ".part";

function fileName(id: string, type: string): string {
  return `${id}.${type.replace("/", "_") || "application_octet-stream"}`;
}

function parseFileName(name: string): { id: string; type: string } | null {
  const dot = name.indexOf(".");
  const id = name.slice(0, dot);
  if (dot < 0 || name.endsWith(PARTIAL) || !isMediaFileId(id)) return null;
  return { id, type: name.slice(dot + 1).replace("_", "/") };
}

class TauriMediaFiles implements MediaFileAdapter {
  constructor(private dir: string) {}

  private async names(): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for (const entry of await readDir(this.dir)) {
      const parsed = parseFileName(entry.name);
      if (parsed) found.set(parsed.id, entry.name);
    }
    return found;
  }

  async save(id: string, file: Blob): Promise<void> {
    if (!isMediaFileId(id)) throw new Error(`Invalid Media File id: ${id}`);
    const path = await join(this.dir, fileName(id, file.type));
    const partial = `${path}${PARTIAL}`;
    let offset = 0;
    do {
      const chunk = await file.slice(offset, offset + WRITE_CHUNK_BYTES).arrayBuffer();
      await writeFile(partial, new Uint8Array(chunk), { append: offset > 0 });
      offset += WRITE_CHUNK_BYTES;
    } while (offset < file.size);
    await rename(partial, path);
  }

  async read(id: string): Promise<Blob | null> {
    const name = (await this.names()).get(id);
    if (!name) return null;
    const bytes = await readFile(await join(this.dir, name));
    return new Blob([bytes], { type: parseFileName(name)?.type });
  }

  async list(): Promise<MediaFileInfo[]> {
    return Promise.all(
      [...(await this.names())].map(async ([id, name]) => ({
        id,
        size: (await stat(await join(this.dir, name))).size,
      }))
    );
  }

  async remove(id: string): Promise<void> {
    const name = (await this.names()).get(id);
    if (name) await remove(await join(this.dir, name));
  }
}

export async function createTauriMediaFiles(): Promise<MediaFileAdapter> {
  const dir = await join(await appConfigDir(), "media");
  await mkdir(dir, { recursive: true });
  return new TauriMediaFiles(dir);
}
