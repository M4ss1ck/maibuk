import type { Page } from "@playwright/test";
import { libraryWorker, requestLibraryWorker } from "./storage";

export async function writeAuthorLibrary(page: Page): Promise<void> {
  await requestLibraryWorker(page, {
    op: "execute",
    sql: "UPDATE books SET title = title || ' (changed)'",
  });
}

export async function failLibraryWrites(page: Page): Promise<void> {
  const worker = await libraryWorker(page);
  await worker.evaluate(() => {
    const scope = self as unknown as { __e2eFailWrites?: boolean };
    scope.__e2eFailWrites = true;
    type SyncAccessHandle = { write(...args: unknown[]): number; __e2ePatched?: boolean };
    const proto = (
      self as unknown as { FileSystemSyncAccessHandle: { prototype: SyncAccessHandle } }
    ).FileSystemSyncAccessHandle.prototype;
    if (proto.__e2ePatched) return;
    proto.__e2ePatched = true;
    const original = proto.write;
    proto.write = function (this: SyncAccessHandle, ...args: unknown[]) {
      if (scope.__e2eFailWrites) {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      return original.apply(this, args);
    };
  });
}

export async function failBackupWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype as IDBObjectStore & { __e2eBackupsPatched?: boolean };
    if (proto.__e2eBackupsPatched) return;
    proto.__e2eBackupsPatched = true;
    for (const method of ["put", "add"] as const) {
      const original = proto[method];
      proto[method] = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
        if (this.name === "backups") {
          throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        }
        return original.apply(this, args);
      };
    }
  });
}

export async function allowLibraryWrites(page: Page): Promise<void> {
  const worker = await libraryWorker(page);
  await worker.evaluate(() => {
    (self as unknown as { __e2eFailWrites?: boolean }).__e2eFailWrites = false;
  });
}

export async function failBlobDownloads(page: Page): Promise<void> {
  await page.evaluate(() => {
    URL.createObjectURL = () => {
      throw "blob download blocked by the e2e fault";
    };
  });
}

export async function tamperBackupChecksums(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("maibuk-backups", 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("backups", "readwrite");
          const store = tx.objectStore("backups");
          const request = store.getAll();
          request.onsuccess = () => {
            for (const entry of request.result as { filename: string; checksum: string }[]) {
              store.put({ ...entry, checksum: `tampered-${entry.checksum}` });
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );
}

export async function failLibraryReads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = window as unknown as { __e2eFailLibraryReads?: boolean };
    state.__e2eFailLibraryReads = true;
    const original = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (
      this: IDBObjectStore,
      ...args: Parameters<typeof original>
    ) {
      if (state.__e2eFailLibraryReads && this.name === "database") {
        throw new DOMException("The e2e fault blocked this read.", "UnknownError");
      }
      return original.apply(this, args);
    };
  });
}

export async function allowLibraryReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __e2eFailLibraryReads?: boolean }).__e2eFailLibraryReads = false;
  });
}

type BlobReadHold = { held: boolean; waiting: (() => void)[] };

export async function holdBlobReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window as unknown as { __e2eBlobReads?: BlobReadHold };
    if (state.__e2eBlobReads) {
      state.__e2eBlobReads.held = true;
      return;
    }
    const hold: BlobReadHold = { held: true, waiting: [] };
    state.__e2eBlobReads = hold;
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function (this: Blob) {
      if (!hold.held) return original.call(this);
      return new Promise<ArrayBuffer>((resolve, reject) => {
        hold.waiting.push(() => original.call(this).then(resolve, reject));
      });
    };
  });
}

export async function releaseBlobReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hold = (window as unknown as { __e2eBlobReads?: BlobReadHold }).__e2eBlobReads;
    if (!hold) return;
    hold.held = false;
    for (const read of hold.waiting.splice(0)) read();
  });
}
