import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RUNTIMES,
  TINYASR_WASM,
  crc32cBase64,
  fetchTestAssets,
  fetchTinyAsrWasm,
  postinstall,
  runtimesFor,
  tarExtractArgs,
} from "../../../../scripts/fetch-dictation-runtime.mjs";
import { crc32cBase64 as appCrc32cBase64 } from "@/features/dictation/crc32c";

describe("fetch-dictation-runtime pins", () => {
  it("pins both Moonshine v0.1.5 tarballs by SHA-256", () => {
    expect(RUNTIMES).toEqual([
      {
        name: "wasm",
        url: "https://github.com/moonshine-ai/moonshine/releases/download/v0.1.5/moonshine-voice-wasm.tar.gz",
        sha256: "c515bf7691e12048f70a92cc82b3b0894c16c3773ffcacb7d48944fb150e4837",
        stripComponents: 0,
      },
      {
        name: "linux-x86_64",
        url: "https://github.com/moonshine-ai/moonshine/releases/download/v0.1.5/moonshine-voice-linux-x86_64.tar.gz",
        sha256: "9c3a87fea93ff2ad957938868f95a0a366dce9ff8ad86bde6cdcf5a4cadb51df",
        stripComponents: 1,
      },
    ]);
  });

  it("fetches only the WASM runtime for the web build", () => {
    expect(runtimesFor(["node", "script", "--web"]).map((r) => r.name)).toEqual(["wasm"]);
  });

  it("fetches every runtime without --web", () => {
    expect(runtimesFor(["node", "script"])).toEqual(RUNTIMES);
    expect(runtimesFor(["node", "script", "--test-assets"])).toEqual(RUNTIMES);
  });
});

describe("fetchTinyAsrWasm()", () => {
  let root: string;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it("pins the relaxed-SIMD build and its fallback to one library commit", () => {
    expect(TINYASR_WASM.map(({ name }) => name)).toEqual(["tinyasr-relaxed.wasm", "tinyasr.wasm"]);
    for (const { name, url, sha256 } of TINYASR_WASM) {
      expect(url).toBe(
        `https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/web/${name}`
      );
      expect(sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("refuses a file that does not match its pin and writes nothing", async () => {
    root = mkdtempSync(join(tmpdir(), "maibuk-tinyasr-"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not the pinned build"))
    );

    await expect(fetchTinyAsrWasm(root)).rejects.toThrow(/tinyasr-relaxed\.wasm: sha256/);
    expect(existsSync(join(root, "vendor/tinyasr/wasm/tinyasr-relaxed.wasm"))).toBe(false);
  });
});

describe("tarExtractArgs()", () => {
  it("omits --warning=no-unknown-keyword on win32 and darwin, whose bsdtar rejects it", () => {
    for (const platform of ["win32", "darwin"]) {
      expect(
        tarExtractArgs({
          archive: "/vendor/runtime.tar.gz",
          destDir: "/vendor/wasm",
          stripComponents: 1,
          platform,
        })
      ).toEqual([
        "xzf",
        "/vendor/runtime.tar.gz",
        "-C",
        "/vendor/wasm",
        "--strip-components=1",
        "--exclude=._*",
      ]);
    }
  });

  it("keeps --warning=no-unknown-keyword once after --exclude=._* on linux", () => {
    expect(
      tarExtractArgs({
        archive: "/vendor/runtime.tar.gz",
        destDir: "/vendor/wasm",
        stripComponents: 0,
        platform: "linux",
      })
    ).toEqual([
      "xzf",
      "/vendor/runtime.tar.gz",
      "-C",
      "/vendor/wasm",
      "--strip-components=0",
      "--exclude=._*",
      "--warning=no-unknown-keyword",
    ]);
  });

  it("defaults platform to process.platform", () => {
    const args = tarExtractArgs({
      archive: "/vendor/runtime.tar.gz",
      destDir: "/vendor/wasm",
      stripComponents: 0,
    });
    expect(args.includes("--warning=no-unknown-keyword")).toBe(process.platform === "linux");
  });
});

function streamedResponse(chunks: Uint8Array[]) {
  let index = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () =>
          index < chunks.length
            ? { done: false, value: chunks[index++] }
            : { done: true, value: undefined },
      }),
    },
  };
}

describe("fetch-dictation-runtime crc32c", () => {
  it("matches the app implementation for a few byte arrays", () => {
    const samples = [
      new Uint8Array(0),
      new Uint8Array([0]),
      new Uint8Array([0, 1, 2, 3, 4]),
      new Uint8Array([0xff, 0x00, 0xaa, 0x55, 0x10, 0x20, 0x30]),
    ];
    for (const sample of samples) {
      expect(crc32cBase64(sample)).toBe(appCrc32cBase64(sample));
    }
  });

  it("computes the canonical Castagnoli check vector", () => {
    expect(crc32cBase64(new TextEncoder().encode("123456789"))).toBe("4waSgw==");
    expect(crc32cBase64(new Uint8Array(0))).toBe("AAAAAA==");
  });
});

describe("fetchTestAssets()", () => {
  let root: string;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function makeRoot(files: unknown[]) {
    root = mkdtempSync(join(tmpdir(), "maibuk-fetch-"));
    const catalogDir = join(root, "src/features/dictation");
    mkdirSync(catalogDir, { recursive: true });
    writeFileSync(join(catalogDir, "catalog.json"), JSON.stringify([{ id: "test-model", files }]));
  }

  it("throws naming the file when a download's size does not match", async () => {
    makeRoot([
      {
        name: "adapter.ort",
        url: "https://example.test/adapter.ort",
        bytes: 3,
        checksum: { algo: "crc32c", value: "kwQ+Bw==" },
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => streamedResponse([new Uint8Array([1, 2])]))
    );

    await expect(fetchTestAssets(root)).rejects.toThrow(/adapter\.ort/);
  });

  it("throws naming the file when a download's CRC32C does not match", async () => {
    const content = new Uint8Array([1, 2, 3]);
    const wrongValue = crc32cBase64(new Uint8Array([9, 9, 9]));
    if (wrongValue === crc32cBase64(content)) throw new Error("bad fixture");
    makeRoot([
      {
        name: "encoder.ort",
        url: "https://example.test/encoder.ort",
        bytes: content.length,
        checksum: { algo: "crc32c", value: wrongValue },
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => streamedResponse([content]))
    );

    await expect(fetchTestAssets(root)).rejects.toThrow(/encoder\.ort/);
  });

  it("streams a matching file into vendor/moonshine/models/<id>/", async () => {
    const content = new Uint8Array([1, 2, 3, 4, 5]);
    makeRoot([
      {
        name: "tokenizer.bin",
        url: "https://example.test/tokenizer.bin",
        bytes: content.length,
        checksum: { algo: "crc32c", value: crc32cBase64(content) },
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => streamedResponse([content]))
    );

    await fetchTestAssets(root, { run: () => undefined });

    const written = readFileSync(join(root, "vendor/moonshine/models/test-model/tokenizer.bin"));
    expect(new Uint8Array(written)).toEqual(content);
  });
});

describe("postinstall()", () => {
  let root: string;
  const wasm = RUNTIMES.find((runtime) => runtime.name === "wasm");

  afterEach(() => {
    vi.unstubAllGlobals();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  it("skips the download when the pinned WASM runtimes are already in place", async () => {
    root = mkdtempSync(join(tmpdir(), "maibuk-postinstall-"));
    mkdirSync(join(root, "vendor/moonshine/wasm"), { recursive: true });
    writeFileSync(join(root, "vendor/moonshine/wasm/.sha256"), wasm?.sha256 ?? "");
    mkdirSync(join(root, "vendor/tinyasr/wasm"), { recursive: true });
    for (const { name } of TINYASR_WASM) {
      copyFileSync(
        join(import.meta.dirname, "../../../../vendor/tinyasr/wasm", name),
        join(root, "vendor/tinyasr/wasm", name)
      );
    }
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await postinstall(root, vi.fn());

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("downloads the WASM runtimes first and never the native one", async () => {
    root = mkdtempSync(join(tmpdir(), "maibuk-postinstall-"));
    const fetchSpy = vi.fn(async (_url: string): Promise<Response> => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchSpy);

    await postinstall(root, vi.fn());

    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([wasm?.url]);
  });

  it("warns and lets the install finish when the download fails", async () => {
    root = mkdtempSync(join(tmpdir(), "maibuk-postinstall-"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("getaddrinfo ENOTFOUND github.com");
      })
    );
    const warn = vi.fn();

    await expect(postinstall(root, warn)).resolves.toBeUndefined();

    const message = warn.mock.calls.flat().join("\n");
    expect(message).toContain("ENOTFOUND");
    expect(message).toContain("pnpm fetch:dictation --web");
  });
});
