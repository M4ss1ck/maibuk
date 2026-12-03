// Fault injection at the browser-storage boundary only (decision 19). With
// storage.ts, the only code in the suite allowed to touch IndexedDB or the
// Library's OPFS files; specs call these helpers and never reach into storage
// themselves.

import type { Page } from "@playwright/test";
import { libraryWorker, requestLibraryWorker } from "./storage";

/**
 * A deliberate write to the author's Library, for proving the Tutorial's
 * Library comparison can fail. It goes through the Worker that owns the OPFS
 * file, so the change reaches the same bytes `readLibraryBytes` exports.
 */
export async function writeAuthorLibrary(page: Page): Promise<void> {
  await requestLibraryWorker(page, {
    op: "execute",
    sql: "UPDATE books SET title = title || ' (changed)'",
  });
}

/**
 * Makes every write to the Library's OPFS files fail with a quota error until
 * `allowLibraryWrites` is called. SQLite's VFS turns it into SQLITE_IOERR, so
 * the save fails the way a full disk would. Installed after the app has booted,
 * so the launch schema writes have already landed.
 */
export async function failLibraryWrites(page: Page): Promise<void> {
  const worker = await libraryWorker(page);
  await worker.evaluate(() => {
    const scope = self as unknown as { __e2eFailWrites?: boolean };
    scope.__e2eFailWrites = true;
    // The e2e project has no WebWorker types; the one method the VFS writes through.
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

/**
 * Makes writes to the web Backup store ("backups") reject with a quota error,
 * while the Library keeps saving: a Backup that cannot be written, and
 * nothing else. Installed after the app has booted.
 */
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

/** Lets Library writes through again, so the next save can succeed. */
export async function allowLibraryWrites(page: Page): Promise<void> {
  const worker = await libraryWorker(page);
  await worker.evaluate(() => {
    (self as unknown as { __e2eFailWrites?: boolean }).__e2eFailWrites = false;
  });
}

/**
 * Makes the web adapters' blob download fail (a browser-API boundary fault):
 * the anchor `downloadFile` builds cannot get an object URL, so the caller's
 * error path runs. Throws a non-Error on purpose, so the Export dialog shows
 * its localized failure message instead of a raw exception string.
 */
export async function failBlobDownloads(page: Page): Promise<void> {
  await page.evaluate(() => {
    URL.createObjectURL = () => {
      throw "blob download blocked by the e2e fault";
    };
  });
}

/**
 * Flips the stored checksum of every web Backup, so the next restore must
 * refuse it. Leaves the SQL bytes alone: only the verification fails, exactly
 * like a Backup whose file changed after it was written (decision 19).
 */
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

/**
 * Makes reading the saved Library from IndexedDB fail on every page load until
 * `allowLibraryReads` is called, like a storage error at launch. Installed
 * before navigation, so the app's first open hits it.
 */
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

/** Lets the saved Library be read again, so the next open succeeds. */
export async function allowLibraryReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __e2eFailLibraryReads?: boolean }).__e2eFailLibraryReads = false;
  });
}

type BlobReadHold = { held: boolean; waiting: (() => void)[] };

/**
 * Holds every `Blob.arrayBuffer()` read pending until `releaseBlobReads` is
 * called, like a slow disk under an export. Installed after the app has
 * booted and just before the export starts, so the Export dialog stays busy
 * for as long as the spec needs (issue #328).
 */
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

/** Lets held and future Blob reads through, so the export can finish. */
export async function releaseBlobReads(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hold = (window as unknown as { __e2eBlobReads?: BlobReadHold }).__e2eBlobReads;
    if (!hold) return;
    hold.held = false;
    for (const read of hold.waiting.splice(0)) read();
  });
}
