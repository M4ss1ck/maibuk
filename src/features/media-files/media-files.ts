import { createMediaFiles, type MediaFileAdapter } from "@/lib/platform";

export const MAX_SYNCED_MEDIA_BYTES = 50 * 1024 * 1024 - 1024;

let adapter: Promise<MediaFileAdapter> | null = null;
let sizes: Promise<Map<string, number>> | null = null;
const usedThisSession = new Set<string>();

export function mediaFiles(): Promise<MediaFileAdapter> {
  adapter ??= createMediaFiles().catch((error: unknown) => {
    adapter = null;
    throw error;
  });
  return adapter;
}

function knownSizes(): Promise<Map<string, number>> {
  sizes ??= mediaFiles()
    .then((files) => files.list())
    .then((list) => new Map(list.map(({ id, size }) => [id, size])))
    .catch((error: unknown) => {
      sizes = null;
      throw error;
    });
  return sizes;
}

export async function saveMediaFile(id: string, file: Blob): Promise<void> {
  const known = await knownSizes();
  usedThisSession.add(id);
  await (await mediaFiles()).save(id, file);
  known.set(id, file.size);
}

export async function addMediaFile(file: Blob): Promise<string> {
  const id = crypto.randomUUID();
  await saveMediaFile(id, file);
  return id;
}

export async function readMediaFile(id: string): Promise<Blob | null> {
  if (!(await knownSizes()).has(id)) return null;
  usedThisSession.add(id);
  return (await mediaFiles()).read(id);
}

export async function mediaFileSize(id: string): Promise<number | null> {
  return (await knownSizes()).get(id) ?? null;
}

export async function storedMediaFileIds(): Promise<string[]> {
  return [...(await knownSizes()).keys()];
}

export async function removeMediaFile(id: string): Promise<void> {
  if (usedThisSession.has(id)) return;
  await (await mediaFiles()).remove(id);
  (await knownSizes()).delete(id);
}

export function resetMediaFilesForTests(): void {
  adapter = null;
  sizes = null;
  usedThisSession.clear();
}
