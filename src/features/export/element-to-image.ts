import { toBlob } from "html-to-image";

const EXPORT_PADDING = 48;

export async function elementToPngBytes(element: HTMLElement): Promise<Uint8Array> {
  const backgroundColor = getComputedStyle(document.body).backgroundColor || "#ffffff";

  const previous = element.getAttribute("style");
  element.style.boxSizing = "content-box";
  element.style.padding = `${EXPORT_PADDING}px`;
  element.style.minHeight = "0";
  element.style.height = "auto";
  element.style.backgroundColor = backgroundColor;

  try {
    const blob = await toBlob(element, {
      pixelRatio: 2,
      backgroundColor,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return (
          !node.classList.contains("image-floating-toolbar") &&
          !node.classList.contains("image-resize-handle") &&
          !node.classList.contains("code-block-copy")
        );
      },
    });
    if (!blob) throw new Error("Image export produced no data");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    if (previous === null) {
      element.removeAttribute("style");
    } else {
      element.setAttribute("style", previous);
    }
  }
}
