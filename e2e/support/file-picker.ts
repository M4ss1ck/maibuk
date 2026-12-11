import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { REPO_ROOT } from "./seed/seeds";

export interface PickerFile {
  name: string;
  path: string;
  type?: string;
  absolute?: boolean;
  served?: boolean;
}

interface PickerPayload {
  files: { name: string; base64?: string; url?: string; type: string }[];
}

interface FilePickerGlobal {
  files: Map<string, { base64?: string; url?: string; type: string; blob?: Promise<Blob> }>;
  missing: Set<string>;
  next: string | string[] | null;
}

const PICKER_GLOBAL = "__maibukE2EFilePicker";

const servedPath = (index: number) => `/__e2e-picker/${index}`;

export async function installFilePicker(page: Page, files: PickerFile[]): Promise<void> {
  const payload: PickerPayload = {
    files: files.map((file, index) => {
      const type = file.type ?? "application/octet-stream";
      if (file.served) {
        return { name: file.name, url: servedPath(index), type };
      }
      return {
        name: file.name,
        base64: readFileSync(file.absolute ? file.path : resolve(REPO_ROOT, file.path)).toString(
          "base64"
        ),
        type,
      };
    }),
  };
  for (const [index, file] of files.entries()) {
    if (!file.served) continue;
    const path = file.absolute || file.served ? file.path : resolve(REPO_ROOT, file.path);
    await page.route(`**${servedPath(index)}`, (route) =>
      route.fulfill({ path, contentType: file.type ?? "application/octet-stream" })
    );
  }
  await page.addInitScript(
    ({ globalName, files: seeded }: { globalName: string; files: PickerPayload["files"] }) => {
      const state: FilePickerGlobal = {
        files: new Map(
          seeded.map((file) => [file.name, { base64: file.base64, url: file.url, type: file.type }])
        ),
        missing: new Set<string>(),
        next: null,
      };
      (window as unknown as Record<string, unknown>)[globalName] = state;

      const bytesOf = (base64: string): Uint8Array => {
        const binary = atob(base64);
        return Uint8Array.from(binary, (char) => char.charCodeAt(0));
      };

      const LAST_MODIFIED = 1_700_000_000_000;
      const fileFor = async (name: string): Promise<File> => {
        const entry = state.files.get(name);
        if (entry === undefined) throw new Error(`E2E picker has no file named ${name}`);
        if (entry.url !== undefined) {
          entry.blob ??= fetch(entry.url).then((response) => response.blob());
          const blob = await entry.blob;
          return new File([blob], name, { type: entry.type, lastModified: LAST_MODIFIED });
        }
        return new File([bytesOf(entry.base64 ?? "").buffer as ArrayBuffer], name, {
          type: entry.type,
          lastModified: LAST_MODIFIED,
        });
      };

      type HandleFile = File & {
        getFile?: () => Promise<File>;
        queryPermission?: (descriptor: { mode: "read" }) => Promise<string>;
        requestPermission?: (descriptor: { mode: "read" }) => Promise<string>;
        isSameEntry?: (other: HandleFile) => Promise<boolean>;
      };

      const prototype = File.prototype as HandleFile;
      if (prototype.getFile === undefined) {
        Object.defineProperties(prototype, {
          getFile: {
            configurable: true,
            writable: true,
            value: async function (this: File) {
              if (state.missing.has(this.name)) {
                throw new DOMException("The file is gone", "NotFoundError");
              }
              return this;
            },
          },
          queryPermission: {
            configurable: true,
            writable: true,
            value: async function (this: File) {
              return "granted";
            },
          },
          requestPermission: {
            configurable: true,
            writable: true,
            value: async () => "granted",
          },
          isSameEntry: {
            configurable: true,
            writable: true,
            value: async function (this: File, other: HandleFile) {
              return (
                other instanceof File &&
                other.name === this.name &&
                other.size === this.size &&
                other.lastModified === this.lastModified
              );
            },
          },
        });
      }

      const picker = async (): Promise<HandleFile[]> => {
        const next = state.next ?? state.files.keys().next().value;
        state.next = null;
        const names = Array.isArray(next) ? next : typeof next === "string" ? [next] : [];
        return (await Promise.all(names.map(fileFor))) as HandleFile[];
      };
      (window as unknown as Record<string, unknown>).showOpenFilePicker = picker;
    },
    { globalName: PICKER_GLOBAL, files: payload.files }
  );
}

export async function chooseNextFile(page: Page, name: string): Promise<void> {
  await page.evaluate(
    ({ globalName, name: next }) => {
      const state = (window as unknown as Record<string, unknown>)[globalName] as
        | FilePickerGlobal
        | undefined;
      if (state === undefined) throw new Error("the E2E file picker is not installed");
      state.next = next;
    },
    { globalName: PICKER_GLOBAL, name }
  );
}

export async function chooseNextFiles(page: Page, names: string[]): Promise<void> {
  await page.evaluate(
    ({ globalName, names: next }) => {
      const state = (window as unknown as Record<string, unknown>)[globalName] as
        | FilePickerGlobal
        | undefined;
      if (state === undefined) throw new Error("the E2E file picker is not installed");
      state.next = next;
    },
    { globalName: PICKER_GLOBAL, names }
  );
}

export async function setFileMissing(page: Page, name: string, missing: boolean): Promise<void> {
  await page.evaluate(
    ({ globalName, name: file, missing: gone }) => {
      const state = (window as unknown as Record<string, unknown>)[globalName] as
        | FilePickerGlobal
        | undefined;
      if (state === undefined) throw new Error("the E2E file picker is not installed");
      if (gone) state.missing.add(file);
      else state.missing.delete(file);
    },
    { globalName: PICKER_GLOBAL, name, missing }
  );
}

export async function useFolderInput(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: undefined,
    });
  });
}
