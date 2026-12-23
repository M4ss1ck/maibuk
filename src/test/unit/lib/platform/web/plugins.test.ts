// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { zipSync } from "fflate";

const mockOpenWithData = vi.hoisted(() => vi.fn());
vi.mock("@/lib/platform/web/dialog", () => ({ webDialog: { openWithData: mockOpenWithData } }));

import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import { createWebPluginDirectory } from "@/lib/platform/web/plugins";

let failWrite: ((path: string) => void) | null = null;

beforeEach(() => {
  mockOpenWithData.mockReset();
  failWrite = null;
});

interface FakeEntry {
  kind: "file" | "directory";
  bytes?: Uint8Array;
  children?: Map<string, FakeEntry>;
}

function notFound(): DOMException {
  return new DOMException("not found", "NotFoundError");
}

function handleOf(name: string, entry: FakeEntry, path = name): unknown {
  const childPath = (child: string) => (path === "" ? child : `${path}/${child}`);
  return {
    name,
    kind: entry.kind,
    getDirectoryHandle: async (child: string, options?: { create?: boolean }) => {
      const childEntry = entry.children?.get(child);
      if (childEntry && childEntry.kind === "directory")
        return handleOf(child, childEntry, childPath(child));
      if (options?.create) {
        const created: FakeEntry = { kind: "directory", children: new Map() };
        entry.children?.set(child, created);
        return handleOf(child, created, childPath(child));
      }
      throw notFound();
    },
    getFileHandle: async (child: string, options?: { create?: boolean }) => {
      const childEntry = entry.children?.get(child);
      if (childEntry && childEntry.kind === "file")
        return handleOf(child, childEntry, childPath(child));
      if (options?.create) {
        const created: FakeEntry = { kind: "file", bytes: new Uint8Array() };
        entry.children?.set(child, created);
        return handleOf(child, created, childPath(child));
      }
      throw notFound();
    },
    removeEntry: async (child: string) => {
      if (!entry.children?.delete(child)) throw notFound();
    },
    createWritable: async () => ({
      write: async (data: Uint8Array | ArrayBuffer) => {
        failWrite?.(path);
        entry.bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      },
      close: async () => undefined,
    }),
    values: function* () {
      for (const [child, childEntry] of entry.children ?? []) {
        yield handleOf(child, childEntry, childPath(child));
      }
    },
    getFile: async () => {
      const bytes = entry.bytes ?? new Uint8Array();
      return { arrayBuffer: async () => bytes.slice().buffer };
    },
  };
}

function directory(entry: Omit<FakeEntry, "kind">): FakeEntry {
  return { kind: "directory", children: new Map(), ...entry };
}

function file(contents: string): FakeEntry {
  return { kind: "file", bytes: new TextEncoder().encode(contents) };
}

function seededRoot(): FileSystemDirectoryHandle {
  const tracer = directory({
    children: new Map([
      ["manifest.json", file("{}")],
      ["index.js", file("export {}")],
      ["lib", directory({ children: new Map([["util.js", file("export {}")]]) })],
    ]),
  });
  const plugins = directory({
    children: new Map([
      ["tracer", tracer],
      ["loose-file", file("not a folder")],
    ]),
  });
  return handleOf(
    "",
    directory({ children: new Map([["plugins", plugins]]) })
  ) as FileSystemDirectoryHandle;
}

describe("createWebPluginDirectory()", () => {
  it("lists the Plugin folders in OPFS, not loose files", async () => {
    const adapter = createWebPluginDirectory(seededRoot());
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
  });

  it("reads a folder's files with POSIX-relative paths and their bytes", async () => {
    const adapter = createWebPluginDirectory(seededRoot());
    const folder = await adapter.readFolder("tracer");
    expect(folder?.name).toBe("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual([
      "index.js",
      "lib/util.js",
      "manifest.json",
    ]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export {}");
  });

  it("returns null for a folder that is not there", async () => {
    const adapter = createWebPluginDirectory(seededRoot());
    await expect(adapter.readFolder("absent")).resolves.toBeNull();
  });

  it("lists nothing when the Plugin Directory was never created", async () => {
    const adapter = createWebPluginDirectory(
      handleOf("", directory({})) as FileSystemDirectoryHandle
    );
    await expect(adapter.listFolders()).resolves.toEqual([]);
  });

  it("lists nothing when the browser has no OPFS", async () => {
    const adapter = createWebPluginDirectory();
    await expect(adapter.listFolders()).resolves.toEqual([]);
    await expect(adapter.readFolder("tracer")).resolves.toBeNull();
  });

  it("replaces a folder's files, dropping the ones the new copy does not carry", async () => {
    const adapter = createWebPluginDirectory(seededRoot());
    const encoder = new TextEncoder();

    const replaced = await adapter.replaceFolder?.("tracer", [
      { path: "manifest.json", bytes: encoder.encode("{}") },
      { path: "extra/new.js", bytes: encoder.encode("export {}") },
    ]);

    expect(replaced).toBe(true);
    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual(["extra/new.js", "manifest.json"]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export {}");
  });

  it("creates the folder when replacing one that is not there yet", async () => {
    const adapter = createWebPluginDirectory(seededRoot());

    const replaced = await adapter.replaceFolder?.("fresh", [
      { path: "manifest.json", bytes: new TextEncoder().encode("{}") },
    ]);

    expect(replaced).toBe(true);
    const folder = await adapter.readFolder("fresh");
    expect(folder?.files.map((entry) => entry.path)).toEqual(["manifest.json"]);
  });

  it("refuses to replace when the browser has no OPFS", async () => {
    const adapter = createWebPluginDirectory();
    await expect(adapter.replaceFolder?.("tracer", [])).resolves.toBe(false);
  });

  it("fires watch once a folder write completes, and stops after unsubscribe", async () => {
    const adapter = createWebPluginDirectory(seededRoot());
    const seen: string[] = [];
    const stop = adapter.watch?.((id) => seen.push(id));
    const files = [{ path: "manifest.json", bytes: new TextEncoder().encode("{}") }];

    await adapter.replaceFolder?.("tracer", files);

    expect(seen).toEqual(["tracer"]);

    stop?.();
    await adapter.replaceFolder?.("tracer", files);

    expect(seen).toEqual(["tracer"]);
  });
});

const encoder = new TextEncoder();

function zip(files: Record<string, string>): Uint8Array {
  const data: Record<string, Uint8Array> = {};
  for (const [name, contents] of Object.entries(files)) data[name] = encoder.encode(contents);
  return zipSync(data);
}

const MAX_FILE_BYTES = 64 * 1024 * 1024;

function centralDirectoryOffsets(data: Uint8Array): number[] {
  const offsets: number[] = [];
  for (let index = 0; index + 4 <= data.length; index++) {
    if (
      data[index] === 0x50 &&
      data[index + 1] === 0x4b &&
      data[index + 2] === 0x01 &&
      data[index + 3] === 0x02
    ) {
      offsets.push(index);
    }
  }
  return offsets;
}

function setDeclaredUncompressedSize(data: Uint8Array, offset: number, size: number): void {
  new DataView(data.buffer, data.byteOffset + offset + 24, 4).setUint32(0, size, true);
}

function incompressible(): string {
  let state = 1;
  return Array.from({ length: 100_000 }, () => {
    state = (state * 48271) % 2147483647;
    return String.fromCharCode(48 + (state % 64));
  }).join("");
}

describe("createWebPluginDirectory(): install and remove (#443)", () => {
  afterEach(() => {
    delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });

  it("reports the web platform with no folder picker without showDirectoryPicker", () => {
    const adapter = createWebPluginDirectory(seededRoot());
    expect(adapter.kind).toBe("web");
    expect(adapter.supportsFolderPicker).toBe(false);
    expect(adapter.addFromFolder).toBeUndefined();
  });

  it("installs a zip whose manifest is at the root, replacing the folder with that id", async () => {
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({ "manifest.json": '{"id":"tracer"}', "index.js": "export const a = 1;" }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).resolves.toBe("tracer");

    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((file) => file.path)).toEqual(["index.js", "manifest.json"]);
    expect(new TextDecoder().decode(folder?.files[1].bytes)).toBe('{"id":"tracer"}');
  });

  it("installs a zip wrapped in one top-level folder, stripping the folder name", async () => {
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({
        "tracer/manifest.json": '{"id":"tracer"}',
        "tracer/index.js": "export {}",
      }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).resolves.toBe("tracer");

    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((file) => file.path)).toEqual(["index.js", "manifest.json"]);
  });

  it("resolves null when the file picker is cancelled", async () => {
    mockOpenWithData.mockResolvedValue(null);
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).resolves.toBeNull();
  });

  it("refuses a zip entry that leaves the Plugin folder", async () => {
    mockOpenWithData.mockResolvedValue({
      name: "evil.zip",
      data: zip({ "manifest.json": '{"id":"tracer"}', "../evil.txt": "evil" }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow();
    await expect(adapter.readFolder("tracer")).resolves.not.toBeNull();
  });

  it("refuses a zip over the entry cap", async () => {
    const files: Record<string, string> = {};
    for (let index = 0; index < 4097; index++) files[`f${index}.js`] = "x";
    mockOpenWithData.mockResolvedValue({ name: "many.zip", data: zip(files) });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow(/too many/i);
  });

  it("refuses a zip whose declared uncompressed size exceeds the per-file cap", async () => {
    const data = zip({ "manifest.json": '{"id":"tracer"}', "big.bin": incompressible() });
    const [, big] = centralDirectoryOffsets(data);
    setDeclaredUncompressedSize(data, big, MAX_FILE_BYTES + 1);
    mockOpenWithData.mockResolvedValue({ name: "bomb.zip", data });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow(/too large/i);
  });

  it("refuses a zip that declares more than its compressed data can hold", async () => {
    const data = zip({ "manifest.json": '{"id":"tracer"}', "bomb.bin": "x" });
    const [, bomb] = centralDirectoryOffsets(data);
    setDeclaredUncompressedSize(data, bomb, MAX_FILE_BYTES - 1);
    mockOpenWithData.mockResolvedValue({ name: "bomb.zip", data });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow(/could not be read/i);
  });

  it("refuses a zip whose declared total exceeds the total cap", async () => {
    const files: Record<string, string> = { "manifest.json": '{"id":"tracer"}' };
    for (let index = 0; index < 5; index++) files[`f${index}.bin`] = incompressible();
    const data = zip(files);
    for (const offset of centralDirectoryOffsets(data).slice(1)) {
      setDeclaredUncompressedSize(data, offset, 60 * 1024 * 1024);
    }
    mockOpenWithData.mockResolvedValue({ name: "bomb.zip", data });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow(/too large/i);
  });

  it("refuses a manifest without a usable id", async () => {
    mockOpenWithData.mockResolvedValue({
      name: "bad.zip",
      data: zip({ "manifest.json": '{"id":"Tracer"}' }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow();
  });

  it("removes a Plugin folder and reports whether it was there", async () => {
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.removeFolder?.("tracer")).resolves.toBe(true);
    await expect(adapter.readFolder("tracer")).resolves.toBeNull();
    await expect(adapter.removeFolder?.("tracer")).resolves.toBe(false);
    await expect(adapter.removeFolder?.("absent")).resolves.toBe(false);
  });

  it("skips OS litter and refuses manifests it cannot use", async () => {
    const littered = createWebPluginDirectory(seededRoot());
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({ "manifest.json": '{"id":"tracer"}', ".DS_Store": "junk" }),
    });
    await littered.addFromZip?.();
    expect((await littered.readFolder("tracer"))?.files.map((file) => file.path)).toEqual([
      "manifest.json",
    ]);

    for (const data of [
      zip({ "index.js": "x" }),
      zip({ "one/manifest.json": '{"id":"one"}', "two/manifest.json": '{"id":"two"}' }),
      zip({ "tracer/manifest.json": '{"id":"tracer"}', "README.md": "stray" }),
      zip({ "manifest.json": "not json" }),
    ]) {
      mockOpenWithData.mockResolvedValue({ name: "bad.zip", data });
      await expect(createWebPluginDirectory(seededRoot()).addFromZip?.()).rejects.toThrow();
    }
  });

  it("refuses two entries that differ only by case", async () => {
    mockOpenWithData.mockResolvedValue({
      name: "case.zip",
      data: zip({ "manifest.json": '{"id":"tracer"}', "Index.js": "a", "index.js": "b" }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow(/same path/i);
  });

  it("throws when the browser has no Plugin storage", async () => {
    const adapter = createWebPluginDirectory();
    await expect(adapter.addFromZip?.()).rejects.toThrow();
  });

  it("installs a picked folder when the browser can pick one", async () => {
    const picked = handleOf(
      "",
      directory({
        children: new Map([
          ["manifest.json", file('{"id":"picked"}')],
          ["index.js", file("export {}")],
        ]),
      })
    ) as FileSystemDirectoryHandle;
    const showDirectoryPicker = vi.fn().mockResolvedValue(picked);
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker =
      showDirectoryPicker;
    const adapter = createWebPluginDirectory(seededRoot());

    expect(adapter.supportsFolderPicker).toBe(true);
    await expect(adapter.addFromFolder?.()).resolves.toBe("picked");

    const folder = await adapter.readFolder("picked");
    expect(folder?.files.map((entry) => entry.path)).toEqual(["index.js", "manifest.json"]);
    expect(showDirectoryPicker).toHaveBeenCalled();
  });

  it("resolves null when the folder picker is cancelled", async () => {
    const showDirectoryPicker = vi
      .fn()
      .mockRejectedValue(new DOMException("aborted", "AbortError"));
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker =
      showDirectoryPicker;
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromFolder?.()).resolves.toBeNull();
  });
});

describe("createWebPluginDirectory(): atomic install (#1134)", () => {
  function failWriteOnceAt(target: string): void {
    let failuresLeft = 1;
    failWrite = (path) => {
      if (path === target && failuresLeft > 0) {
        failuresLeft -= 1;
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
    };
  }

  function rootWith(plugins: Map<string, FakeEntry>): FileSystemDirectoryHandle {
    return handleOf(
      "",
      directory({
        children: new Map([["plugins", directory({ children: plugins })]]),
      })
    ) as FileSystemDirectoryHandle;
  }

  function oldTracer(): FakeEntry {
    return directory({
      children: new Map([
        ["manifest.json", file("{}")],
        ["index.js", file("export const old = 1;")],
      ]),
    });
  }

  async function newTracerHash(): Promise<string> {
    return hashPluginDirectory([
      { path: "index.js", bytes: encoder.encode("export const v2 = 1;") },
      { path: "manifest.json", bytes: encoder.encode('{"id":"tracer"}') },
    ]);
  }

  function completeNextTracer(): FakeEntry {
    return directory({
      children: new Map([
        ["manifest.json", file('{"id":"tracer"}')],
        ["index.js", file("export const v2 = 1;")],
      ]),
    });
  }

  it("keeps the previous install when a write fails while staging the replacement", async () => {
    failWriteOnceAt("plugins/tracer.next/index.js");
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({
        "manifest.json": '{"id":"tracer"}',
        "index.js": "export const v2 = 1;",
        "extra.js": "export {}",
      }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow();

    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual([
      "index.js",
      "lib/util.js",
      "manifest.json",
    ]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export {}");
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
    await expect(adapter.readFolder("tracer.next")).resolves.toBeNull();
  });

  it("keeps the previous install when a write fails while copying the staged folder into place", async () => {
    failWriteOnceAt("plugins/tracer/index.js");
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({
        "manifest.json": '{"id":"tracer"}',
        "index.js": "export const v2 = 1;",
        "extra.js": "export {}",
      }),
    });
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(adapter.addFromZip?.()).rejects.toThrow();

    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual([
      "index.js",
      "lib/util.js",
      "manifest.json",
    ]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export {}");
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
    await expect(adapter.readFolder("tracer.next")).resolves.toBeNull();
  });

  it("keeps the previous folder when a write fails while replacing it", async () => {
    failWriteOnceAt("plugins/tracer.next/index.js");
    const adapter = createWebPluginDirectory(seededRoot());

    await expect(
      adapter.replaceFolder?.("tracer", [
        { path: "manifest.json", bytes: encoder.encode('{"id":"tracer"}') },
        { path: "index.js", bytes: encoder.encode("export const v2 = 1;") },
      ])
    ).rejects.toThrow();

    const folder = await adapter.readFolder("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual([
      "index.js",
      "lib/util.js",
      "manifest.json",
    ]);
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
  });

  it("promotes a verified staged folder left behind by an interrupted install", async () => {
    const partial = directory({
      children: new Map([
        ["manifest.json", file("{}")],
        ["index.js", file("partial export const v2")],
      ]),
    });
    const root = rootWith(
      new Map([
        ["tracer", partial],
        ["tracer.next", completeNextTracer()],
        ["tracer.next.hash", file(await newTracerHash())],
      ])
    );
    const adapter = createWebPluginDirectory(root);

    const folder = await adapter.readFolder("tracer");

    expect(folder?.files.map((entry) => entry.path)).toEqual(["index.js", "manifest.json"]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export const v2 = 1;");
    expect(new TextDecoder().decode(folder?.files[1].bytes)).toBe('{"id":"tracer"}');
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
  });

  it("discards a staged folder that was never verified and keeps the installed copy", async () => {
    const stale = directory({
      children: new Map([["index.js", file("export const stale = 1;")]]),
    });
    const root = rootWith(
      new Map([
        ["tracer", oldTracer()],
        ["tracer.next", stale],
      ])
    );
    const adapter = createWebPluginDirectory(root);

    const folder = await adapter.readFolder("tracer");

    expect(folder?.files.map((entry) => entry.path)).toEqual(["index.js", "manifest.json"]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export const old = 1;");
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
  });

  it("discards a staged folder whose hash does not match the verified hash", async () => {
    const root = rootWith(
      new Map([
        ["tracer", oldTracer()],
        ["tracer.next", completeNextTracer()],
        ["tracer.next.hash", file("h1:not-the-staged-hash")],
      ])
    );
    const adapter = createWebPluginDirectory(root);

    const folder = await adapter.readFolder("tracer");

    expect(folder?.files.map((entry) => entry.path)).toEqual(["index.js", "manifest.json"]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export const old = 1;");
    await expect(adapter.listFolders()).resolves.toEqual(["tracer"]);
  });

  it("leaves no folder when a first install fails while copying the staged folder into place", async () => {
    failWriteOnceAt("plugins/tracer/index.js");
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({
        "manifest.json": '{"id":"tracer"}',
        "index.js": "export const v2 = 1;",
      }),
    });
    const adapter = createWebPluginDirectory(rootWith(new Map()));

    await expect(adapter.addFromZip?.()).rejects.toThrow();

    await expect(adapter.readFolder("tracer")).resolves.toBeNull();
    await expect(adapter.readFolder("tracer.next")).resolves.toBeNull();
    await expect(adapter.listFolders()).resolves.toEqual([]);
  });

  it("restores the previous install on restart when copying into place and rolling back both fail", async () => {
    failWrite = (path) => {
      if (path === "plugins/tracer/index.js") {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
    };
    mockOpenWithData.mockResolvedValue({
      name: "tracer.zip",
      data: zip({
        "manifest.json": '{"id":"tracer"}',
        "index.js": "export const v2 = 1;",
      }),
    });
    const root = seededRoot();
    const adapter = createWebPluginDirectory(root);

    await expect(adapter.addFromZip?.()).rejects.toThrow();
    await expect(adapter.readFolder("tracer")).resolves.toBeNull();

    failWrite = null;
    const restarted = createWebPluginDirectory(root);
    const folder = await restarted.readFolder("tracer");
    expect(folder?.files.map((entry) => entry.path)).toEqual([
      "index.js",
      "lib/util.js",
      "manifest.json",
    ]);
    expect(new TextDecoder().decode(folder?.files[0].bytes)).toBe("export {}");
    await expect(restarted.listFolders()).resolves.toEqual(["tracer"]);
    await expect(restarted.readFolder("tracer.next")).resolves.toBeNull();
  });

  it("does not resurrect a removed Plugin from a staged folder", async () => {
    const root = rootWith(
      new Map([
        ["tracer", oldTracer()],
        ["tracer.next", completeNextTracer()],
        ["tracer.next.hash", file(await newTracerHash())],
      ])
    );
    const adapter = createWebPluginDirectory(root);

    await expect(adapter.removeFolder?.("tracer")).resolves.toBe(true);

    const restarted = createWebPluginDirectory(root);
    await expect(restarted.listFolders()).resolves.toEqual([]);
    await expect(restarted.readFolder("tracer")).resolves.toBeNull();
  });
});
