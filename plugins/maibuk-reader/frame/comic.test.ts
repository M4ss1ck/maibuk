// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createComic, type FrameComicDeps } from "./comic";

interface Harness {
  comic: ReturnType<typeof createComic>;
  errors: Map<string, Error>;
  failing: Set<string>;
  reports: Array<{ error: unknown; index: number }>;
  failures: unknown[];
  bytesCalls: string[];
  lastImageAlt(): string | null;
  setPage(index: number): void;
}

function fakeContainer() {
  const children: Node[] = [];
  let text = "";
  return {
    hidden: true,
    clientWidth: 0,
    clientHeight: 0,
    style: { width: "", height: "" },
    append(node: Node) {
      children.push(node);
    },
    get textContent() {
      return text;
    },
    set textContent(value: string | null) {
      text = value ?? "";
      if (value === "") children.length = 0;
    },
    children,
  };
}

function harness(pageCount: number, omitReporter = false): Harness {
  const names = Array.from({ length: pageCount }, (_, index) => `page-${index}.jpg`);
  const errors = new Map(names.map((name) => [name, new Error(`cannot read ${name}`)]));
  const failing = new Set<string>();
  const reports: Harness["reports"] = [];
  const failures: unknown[] = [];
  const bytesCalls: string[] = [];
  const stage = fakeContainer();
  const viewer = fakeContainer();
  let pageIndex = 0;
  let generation = 0;
  const deps: FrameComicDeps = {
    archive: {
      entries: () => names.map((name) => ({ name, size: 1 })),
      bytes: async (name: string) => {
        bytesCalls.push(name);
        const error = errors.get(name);
        if (failing.has(name) && error) throw error;
        return new Uint8Array([1, 2, 3]);
      },
    },
    mediaTypeFor: () => "image/jpeg",
    title: () => "Comic",
    documentOpen: () => true,
    destroyed: () => false,
    generation: () => generation,
    beginGeneration: () => ++generation,
    pageIndex: () => pageIndex,
    zoom: () => "width",
    stage: () => stage,
    viewer: () => viewer,
    setScale: () => {},
    updateIndicator: () => {},
    schedulePosition: () => {},
    showZoom: () => {},
    fail: (error: unknown) => {
      failures.push(error);
    },
    maxCachedPages: 10,
    ...(omitReporter
      ? {}
      : {
          reportPrefetchFailure: (error: unknown, index: number) => {
            reports.push({ error, index });
          },
        }),
  };
  const comic = createComic(deps);
  comic.load();
  return {
    comic,
    errors,
    failing,
    reports,
    failures,
    bytesCalls,
    lastImageAlt: () => {
      const last = stage.children[stage.children.length - 1];
      return last instanceof HTMLElement ? last.getAttribute("alt") : null;
    },
    setPage: (index: number) => {
      pageIndex = index;
    },
  };
}

describe("createComic() prefetch failures", () => {
  let objectUrls = 0;

  beforeEach(() => {
    objectUrls = 0;
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => `blob:comic-${++objectUrls}`),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    vi.restoreAllMocks();
  });

  it("reports a failing neighbour prefetch with its error and index, without failing the page", async () => {
    const h = harness(3);
    h.failing.add("page-1.jpg");
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(1));
    expect(h.reports[0]?.error).toBe(h.errors.get("page-1.jpg"));
    expect(h.reports[0]?.index).toBe(1);
    expect(h.failures).toEqual([]);
    expect(h.lastImageAlt()).toBe("page-0.jpg");
  });

  it("stops reporting after three failures in one Document and reports again after reset()", async () => {
    const h = harness(3);
    h.failing.add("page-1.jpg");
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(1));
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(2));
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(3));
    await h.comic.render();
    await vi.waitFor(() =>
      expect(h.bytesCalls.filter((name) => name === "page-1.jpg")).toHaveLength(4)
    );
    await h.comic.render();
    await vi.waitFor(() =>
      expect(h.bytesCalls.filter((name) => name === "page-1.jpg")).toHaveLength(5)
    );
    h.comic.reset();
    h.comic.load();
    h.setPage(0);
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(4));
    expect(h.reports.map((report) => report.index)).toEqual([1, 1, 1, 1]);
    expect(h.failures).toEqual([]);
  });

  it("fails from render() when the opened page fails again and renders it when the fetch succeeds", async () => {
    const h = harness(3);
    h.failing.add("page-1.jpg");
    await h.comic.render();
    await vi.waitFor(() => expect(h.reports).toHaveLength(1));
    h.setPage(1);
    await h.comic.render();
    expect(h.failures).toEqual([h.errors.get("page-1.jpg")]);
    expect(h.reports).toHaveLength(1);
    h.failing.delete("page-1.jpg");
    await h.comic.render();
    expect(h.failures).toEqual([h.errors.get("page-1.jpg")]);
    expect(h.lastImageAlt()).toBe("page-1.jpg");
  });

  it("prefetches silently when reportPrefetchFailure is omitted", async () => {
    const h = harness(3, true);
    h.failing.add("page-1.jpg");
    await h.comic.render();
    await vi.waitFor(() => expect(h.bytesCalls).toContain("page-1.jpg"));
    expect(h.failures).toEqual([]);
    expect(h.lastImageAlt()).toBe("page-0.jpg");
    h.setPage(1);
    await h.comic.render();
    expect(h.failures).toEqual([h.errors.get("page-1.jpg")]);
  });
});
