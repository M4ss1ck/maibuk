import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PDF_CORE_INLINE_FLAG,
  classicPdfCoreSource,
  foliateSource,
  pdfCoreInlineRequested,
  pdfDisplaySource,
  pdfViewerCss,
  purifySource,
  startPdfCore,
  withPdfPolyfills,
} from "./loaders";
import pdfWorkerSource from "./vendor/pdfjs/pdf.worker.min.mjs?raw";
import pdfPolyfillSource from "./vendor/pdfjs/polyfills.min.js?raw";

const PDFJS_VERSION = "6.5.438";

const PDFJS_BANNER = "/**\n * @licstart";

function expectPolyfilledPdfjs(source: string): void {
  expect(source.startsWith(`${pdfPolyfillSource}\n${PDFJS_BANNER}`)).toBe(true);
}

class RecordedBlob {
  constructor(
    readonly parts: string[],
    readonly options?: BlobPropertyBag
  ) {}
}

class RecordedWorker {
  readonly terminate = vi.fn();
  constructor(
    readonly url: string,
    readonly options?: WorkerOptions
  ) {
    workers.push(this);
  }
}

const workers: RecordedWorker[] = [];
const blobs: RecordedBlob[] = [];

const CORE_URL = "blob:pdfjs-core";
const BOOTSTRAP_URL = "blob:pdfjs-bootstrap";

function stubWorkerGlobals(): {
  createObjectURL: ReturnType<typeof vi.fn>;
  revokeObjectURL: ReturnType<typeof vi.fn>;
} {
  workers.length = 0;
  blobs.length = 0;
  const createObjectURL = vi.fn((blob: RecordedBlob) => {
    blobs.push(blob);
    return blobs.length === 1 ? CORE_URL : BOOTSTRAP_URL;
  });
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("Blob", RecordedBlob);
  vi.stubGlobal("Worker", RecordedWorker);
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  return { createObjectURL, revokeObjectURL };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vendored source strings", () => {
  it("carries the pdf.js display module, banner and version intact", () => {
    const source = pdfDisplaySource();
    expect(source.length).toBeGreaterThan(100_000);
    expectPolyfilledPdfjs(source);
    expect(source).toContain(PDFJS_VERSION);
  });

  it("carries the pdf.js core worker, banner and version intact", () => {
    const { createObjectURL } = stubWorkerGlobals();
    const core = startPdfCore();
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    const [coreBlob] = blobs;
    expect(coreBlob.options?.type).toBe("text/javascript");
    const [source] = coreBlob.parts;
    expect(source.length).toBeGreaterThan(1_000_000);
    expectPolyfilledPdfjs(source);
    expect(source).toContain(PDFJS_VERSION);
    expect(source).not.toMatch(/\bexport\s*\{/);
    expect(source).not.toContain("import.meta");
    core.dispose();
  });

  it("starts the core from a classic bootstrap that importScripts it by blob: URL", () => {
    stubWorkerGlobals();
    const core = startPdfCore();
    const [, bootstrapBlob] = blobs;
    expect(bootstrapBlob.options?.type).toBe("text/javascript");
    const [bootstrap] = bootstrapBlob.parts;
    expect(bootstrap).toContain(`importScripts(${JSON.stringify(CORE_URL)});`);
    expect(bootstrap).toContain("self.pdfjsWorker.WorkerMessageHandler.initializeFromPort(port)");
    expect(bootstrap).toContain("port.start()");
    core.dispose();
  });

  it("carries pdf.js's viewer CSS, text layer rules included", () => {
    const css = pdfViewerCss();
    expect(css.startsWith("/* Copyright 2014 Mozilla Foundation")).toBe(true);
    expect(css).toContain(".textLayer");
  });

  it("carries the foliate parsers as code, not as a comment", () => {
    const source = foliateSource();
    expect(source.length).toBeGreaterThan(10_000);
    expect(source).toMatch(/^[\w$]/);
  });

  it("carries DOMPurify's browser build as code", () => {
    const source = purifySource();
    expect(source.length).toBeGreaterThan(50_000);
    expect(source.replace(/^\s*\/\*[\s\S]*?\*\//, "").trim()).toMatch(/^[\w$]/);
    expect(source).toContain("DOMPurify");
  });
});

describe("startPdfCore", () => {
  it("starts a classic Worker from the bootstrap's blob: URL", () => {
    stubWorkerGlobals();
    const core = startPdfCore();
    expect(workers).toHaveLength(1);
    expect(core.worker).toBe(workers[0]);
    expect(workers[0].url).toBe(BOOTSTRAP_URL);
    expect(workers[0].options).toBeUndefined();
    core.dispose();
  });

  it("terminates the Worker and releases both blob: URLs on dispose", () => {
    const { revokeObjectURL } = stubWorkerGlobals();
    const core = startPdfCore();
    expect(workers[0].terminate).not.toHaveBeenCalled();
    core.dispose();
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith(CORE_URL);
    expect(revokeObjectURL).toHaveBeenCalledWith(BOOTSTRAP_URL);
  });

  it("is nested by default: no flag and no option starts a Worker", () => {
    stubWorkerGlobals();
    expect(pdfCoreInlineRequested()).toBe(false);
    const core = startPdfCore();
    expect(workers).toHaveLength(1);
    core.dispose();
  });

  it("runs inline only when the spike flag is set, and then starts no Worker", () => {
    const { revokeObjectURL } = stubWorkerGlobals();
    (globalThis as Record<string, unknown>)[PDF_CORE_INLINE_FLAG] = true;
    try {
      expect(pdfCoreInlineRequested()).toBe(true);
      const core = startPdfCore();
      expect(workers).toHaveLength(0);
      expect(blobs).toHaveLength(1);
      expect(blobs[0].parts).toEqual([withPdfPolyfills(classicPdfCoreSource(pdfWorkerSource))]);
      core.dispose();
      expect(revokeObjectURL).toHaveBeenCalledWith(CORE_URL);
    } finally {
      delete (globalThis as Record<string, unknown>)[PDF_CORE_INLINE_FLAG];
    }
  });

  it("an explicit inline option overrides the flag's default", () => {
    stubWorkerGlobals();
    const core = startPdfCore({ inline: true });
    expect(workers).toHaveLength(0);
    core.dispose();
  });
});

describe("the foliate bundle", () => {
  it("exports the parser surface Reader needs from one self-contained module", async () => {
    const source = foliateSource();
    const url = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
    const module = (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
    expect(Object.keys(module).sort()).toEqual([
      "CFI",
      "EPUB",
      "MOBI",
      "isMOBI",
      "makeComicBook",
      "makeFB2",
      "search",
      "unzlibSync",
    ]);
    expect(typeof module.EPUB).toBe("function");
    expect(typeof module.MOBI).toBe("function");
    expect(typeof module.isMOBI).toBe("function");
    expect(typeof module.makeFB2).toBe("function");
    expect(typeof module.makeComicBook).toBe("function");
    expect(typeof module.search).toBe("function");
    expect(typeof module.unzlibSync).toBe("function");
    expect(module.CFI).toBeTypeOf("object");
  });
});

describe("the Plugin entry", () => {
  it("starts no Worker when the entry and its loaders load", async () => {
    const WorkerSpy = vi.fn();
    vi.stubGlobal("Worker", WorkerSpy);
    await import("./loaders");
    await import("./index");
    expect(WorkerSpy).not.toHaveBeenCalled();
  });
});
