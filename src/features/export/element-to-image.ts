import { toBlob } from "html-to-image";

const EXPORT_PADDING = 48;
const EXPORT_PIXEL_RATIO = 2;
const OFFSCREEN_LEFT = "-100000px";
const FALLBACK_BACKGROUND = "#ffffff";
const EXCLUDED_CLASSES = ["image-floating-toolbar", "image-resize-handle", "code-block-copy"];

function shouldExportNode(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return true;
  return !EXCLUDED_CLASSES.some((className) => node.classList.contains(className));
}

function measureExportWidth(element: HTMLElement): number {
  const layoutWidth = element.offsetWidth || Math.round(element.getBoundingClientRect().width);
  return layoutWidth || window.innerWidth;
}

function mountExportClone(
  element: HTMLElement,
  backgroundColor: string
): { host: HTMLElement; clone: HTMLElement } {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("inert", "");
  host.style.position = "fixed";
  host.style.top = "0";
  host.style.left = OFFSCREEN_LEFT;
  host.style.width = `${measureExportWidth(element)}px`;
  host.style.pointerEvents = "none";

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.boxSizing = "content-box";
  clone.style.padding = `${EXPORT_PADDING}px`;
  clone.style.minHeight = "0";
  clone.style.height = "auto";
  clone.style.backgroundColor = backgroundColor;

  host.appendChild(clone);
  (element.parentElement ?? document.body).appendChild(host);
  return { host, clone };
}

export async function elementToPngBytes(element: HTMLElement): Promise<Uint8Array> {
  const backgroundColor = getComputedStyle(document.body).backgroundColor || FALLBACK_BACKGROUND;
  const { host, clone } = mountExportClone(element, backgroundColor);

  try {
    const blob = await toBlob(clone, {
      pixelRatio: EXPORT_PIXEL_RATIO,
      backgroundColor,
      filter: shouldExportNode,
    });
    if (!blob) throw new Error("Image export produced no data");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    host.remove();
  }
}
