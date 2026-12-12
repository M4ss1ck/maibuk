// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ToBlobOptions = {
  pixelRatio?: number;
  backgroundColor?: string;
  filter?: (node: Node) => boolean;
};

const { mockToBlob } = vi.hoisted(() => ({ mockToBlob: vi.fn() }));

vi.mock("html-to-image", () => ({ toBlob: mockToBlob }));

import { elementToPngBytes } from "@/features/export/element-to-image";

const pngBytes = new Uint8Array([137, 80, 78, 71]);

let capturedNode: HTMLElement | undefined;
let capturedOptions: ToBlobOptions | undefined;
let capturedHost: HTMLElement | null | undefined;
let capturedHostParent: HTMLElement | null | undefined;
let capturedZoomSurface: Element | null | undefined;
let capturedContentSurface: Element | null | undefined;

function exportBlob(): Blob {
  return new Blob([pngBytes], { type: "image/png" });
}

function capture(node: HTMLElement, options: ToBlobOptions): void {
  capturedNode = node;
  capturedOptions = options;
  capturedHost = node.parentElement;
  capturedHostParent = node.parentElement?.parentElement ?? null;
  capturedZoomSurface = node.closest(".editor-zoom-surface");
  capturedContentSurface = node.closest(".editor-content-surface");
}

function captured(): { node: HTMLElement; options: ToBlobOptions; host: HTMLElement } {
  if (!capturedNode || !capturedOptions || !capturedHost) {
    throw new Error("toBlob was not called with a mounted node");
  }
  return { node: capturedNode, options: capturedOptions, host: capturedHost };
}

function buildEditor(): {
  surface: HTMLElement;
  zoom: HTMLElement;
  wrapper: HTMLElement;
  editor: HTMLElement;
} {
  const surface = document.createElement("div");
  surface.className = "editor-content-surface";
  const zoom = document.createElement("div");
  zoom.className = "editor-zoom-surface";
  const wrapper = document.createElement("div");
  const editor = document.createElement("div");
  editor.className = "editor-content ProseMirror";
  editor.innerHTML = `<p>Chapter text</p><div class="image-floating-toolbar"></div>`;
  wrapper.appendChild(editor);
  zoom.appendChild(wrapper);
  surface.appendChild(zoom);
  document.body.appendChild(surface);
  return { surface, zoom, wrapper, editor };
}

beforeEach(() => {
  capturedNode = undefined;
  capturedOptions = undefined;
  capturedHost = undefined;
  capturedHostParent = undefined;
  capturedZoomSurface = undefined;
  capturedContentSurface = undefined;
  document.body.innerHTML = "";
  document.body.removeAttribute("style");
  mockToBlob.mockReset();
  mockToBlob.mockImplementation((node: HTMLElement, options: ToBlobOptions) => {
    capture(node, options);
    return Promise.resolve(exportBlob());
  });
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("elementToPngBytes()", () => {
  it("returns the captured bytes", async () => {
    const { editor } = buildEditor();

    await expect(elementToPngBytes(editor)).resolves.toEqual(pngBytes);
  });

  it("leaves the original element's style attribute byte-for-byte unchanged", async () => {
    const { editor } = buildEditor();
    editor.setAttribute("style", "color: red; padding: 2px;");

    await elementToPngBytes(editor);

    expect(editor.getAttribute("style")).toBe("color: red; padding: 2px;");
  });

  it("does not mutate the original element while the capture is running", async () => {
    const { editor } = buildEditor();
    editor.setAttribute("style", "color: red;");
    let styleDuringCapture: string | null = null;
    mockToBlob.mockImplementation((node: HTMLElement, options: ToBlobOptions) => {
      styleDuringCapture = editor.getAttribute("style");
      capture(node, options);
      return Promise.resolve(exportBlob());
    });

    await elementToPngBytes(editor);

    expect(styleDuringCapture).toBe("color: red;");
    expect(editor.getAttribute("style")).toBe("color: red;");
  });

  it("captures an offscreen clone instead of the original element", async () => {
    const { editor } = buildEditor();
    editor.setAttribute("style", "color: red;");

    await elementToPngBytes(editor);

    const { node, host } = captured();
    expect(node).not.toBe(editor);
    expect(node.className).toBe(editor.className);
    expect(node.innerHTML).toBe(editor.innerHTML);
    expect(host.style.position).toBe("fixed");
    expect(parseFloat(host.style.top)).toBe(0);
    expect(host.style.left).toBe("-100000px");
    expect(host.style.pointerEvents).toBe("none");
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(host.hasAttribute("inert")).toBe(true);
  });

  it("applies the export box to the clone", async () => {
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    const { node } = captured();
    expect(node.style.boxSizing).toBe("content-box");
    expect(node.style.padding).toBe("48px");
    expect(parseFloat(node.style.minHeight)).toBe(0);
    expect(node.style.height).toBe("auto");
  });

  it("keeps the body background colour on the clone and the capture options", async () => {
    document.body.style.backgroundColor = "rgb(12, 34, 56)";
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    const { node, options } = captured();
    expect(node.style.backgroundColor).toBe("rgb(12, 34, 56)");
    expect(options.backgroundColor).toBe("rgb(12, 34, 56)");
  });

  it("falls back to white when the body reports no background colour", async () => {
    vi.spyOn(window, "getComputedStyle").mockReturnValueOnce({
      backgroundColor: "",
    } as CSSStyleDeclaration);
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    const { node, options } = captured();
    expect(node.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(options.backgroundColor).toBe("#ffffff");
  });

  it("mounts the clone inside the original element's ancestor styling context", async () => {
    const { surface, zoom, wrapper, editor } = buildEditor();

    await elementToPngBytes(editor);

    expect(capturedHostParent).toBe(wrapper);
    expect(capturedZoomSurface).toBe(zoom);
    expect(capturedContentSurface).toBe(surface);
  });

  it("keeps the element's layout width on the offscreen host", async () => {
    const { editor } = buildEditor();
    Object.defineProperty(editor, "offsetWidth", { configurable: true, value: 720 });

    await elementToPngBytes(editor);

    expect(captured().host.style.width).toBe("720px");
  });

  it("falls back to the viewport width when the element has no layout width", async () => {
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    expect(captured().host.style.width).toBe(`${window.innerWidth}px`);
  });

  it("passes pixel ratio 2 to the capture", async () => {
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    expect(captured().options.pixelRatio).toBe(2);
  });

  it("excludes the floating toolbar, resize handle, and copy button", async () => {
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    const filter = captured().options.filter;
    expect(filter).toBeDefined();
    for (const className of ["image-floating-toolbar", "image-resize-handle", "code-block-copy"]) {
      const excluded = document.createElement("div");
      excluded.className = className;
      expect(filter?.(excluded)).toBe(false);
    }
    const kept = document.createElement("div");
    kept.className = "paragraph";
    expect(filter?.(kept)).toBe(true);
    expect(filter?.(document.createTextNode("text"))).toBe(true);
  });

  it("removes the offscreen host after a successful capture", async () => {
    const { editor } = buildEditor();

    await elementToPngBytes(editor);

    expect(captured().host.isConnected).toBe(false);
    expect(document.querySelectorAll(".editor-content")).toHaveLength(1);
  });

  it("removes the offscreen host and rethrows when the capture rejects", async () => {
    const { editor } = buildEditor();
    editor.setAttribute("style", "color: red;");
    const failure = new Error("capture failed");
    mockToBlob.mockImplementation((node: HTMLElement, options: ToBlobOptions) => {
      capture(node, options);
      return Promise.reject(failure);
    });

    await expect(elementToPngBytes(editor)).rejects.toBe(failure);

    expect(capturedHost?.isConnected).toBe(false);
    expect(editor.getAttribute("style")).toBe("color: red;");
  });

  it("removes the offscreen host and throws when the capture produces no blob", async () => {
    const { editor } = buildEditor();
    mockToBlob.mockResolvedValue(null);

    await expect(elementToPngBytes(editor)).rejects.toThrow("Image export produced no data");

    expect(document.querySelectorAll(".editor-content")).toHaveLength(1);
  });

  it("mounts the offscreen host on the body when the element has no parent", async () => {
    const editor = document.createElement("div");
    editor.className = "editor-content";

    await elementToPngBytes(editor);

    expect(capturedHostParent).toBe(document.body);
  });
});
