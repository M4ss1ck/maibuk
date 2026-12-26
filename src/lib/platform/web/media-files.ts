import { isMediaFileId } from "@/lib/media-file-id";
import type { MediaFileAdapter, MediaFileInfo } from "@/lib/platform/types";

const DB_NAME = "maibuk-media";
const STORE = "files";

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  task: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  const open = indexedDB.open(DB_NAME, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await settled(open);
  try {
    const tx = db.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    const [result] = await Promise.all([task(tx.objectStore(STORE)), done]);
    return result;
  } finally {
    db.close();
  }
}

class WebMediaFiles implements MediaFileAdapter {
  async save(id: string, file: Blob): Promise<void> {
    if (!isMediaFileId(id)) throw new Error(`Invalid Media File id: ${id}`);
    await withStore("readwrite", (store) => settled(store.put(file, id)));
  }

  async read(id: string): Promise<Blob | null> {
    const file = await withStore("readonly", (store) =>
      settled<Blob | undefined>(store.get(id) as IDBRequest<Blob | undefined>)
    );
    return file ?? null;
  }

  async list(): Promise<MediaFileInfo[]> {
    return withStore("readonly", async (store) => {
      const [ids, files] = await Promise.all([
        settled(store.getAllKeys()),
        settled<Blob[]>(store.getAll()),
      ]);
      return ids.map((id, index) => ({ id: String(id), size: files[index].size }));
    });
  }

  async remove(id: string): Promise<void> {
    await withStore("readwrite", (store) => settled(store.delete(id)));
  }
}

export function createWebMediaFiles(): MediaFileAdapter {
  return new WebMediaFiles();
}
