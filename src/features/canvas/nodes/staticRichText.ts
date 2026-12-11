import DOMPurify from "dompurify";
import { imageFigureBox } from "@/components/editor/image-figure-box";

const CANVAS_LINK_URI =
  /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|maibuk):|[^a-z]|[-a-z+.]+(?:[^-a-z+.:]|$))/i;

const BLANK_TEXT_TAGS = new Set(
  "P BR DIV SPAN H1 H2 H3 H4 H5 H6 UL OL LI BLOCKQUOTE STRONG B EM I U S CODE PRE MARK A".split(" ")
);

export function isBlankTextBoxHtml(html: string): boolean {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  if (body.textContent?.trim()) return false;
  return Array.from(body.querySelectorAll("*")).every((element) =>
    BLANK_TEXT_TAGS.has(element.tagName)
  );
}

function sanitizeNodeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ["class"],
    ALLOWED_URI_REGEXP: CANVAS_LINK_URI,
  });
}

function sanitizedAnchor(anchor: HTMLAnchorElement): HTMLAnchorElement | null {
  const doc = new DOMParser().parseFromString(sanitizeNodeHtml(anchor.outerHTML), "text/html");
  return doc.querySelector<HTMLAnchorElement>("a[href]");
}

export interface CanvasLinkAnchor {
  anchor: HTMLAnchorElement;
  href: string;
  text: string;
}

export function canvasLinkAnchors(html: string): CanvasLinkAnchor[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]")).flatMap((anchor) => {
    const kept = sanitizedAnchor(anchor);
    const href = kept?.getAttribute("href");
    return href ? [{ anchor, href, text: kept?.textContent ?? "" }] : [];
  });
}

export function prepareStaticCanvasHtml(html: string): string {
  const doc = new DOMParser().parseFromString(sanitizeNodeHtml(html), "text/html");
  const body = doc.body;

  body.querySelectorAll("a[href]").forEach((anchor) => {
    anchor.setAttribute("tabindex", "-1");
  });

  body.querySelectorAll<HTMLElement>("figure[data-image]").forEach((figure) => {
    const box = imageFigureBox({
      alignment: figure.getAttribute("data-alignment"),
      width: figure.getAttribute("data-width"),
    });
    figure.className = box.className;
    figure.style.width = box.width ?? "";
    figure.querySelectorAll("figcaption").forEach((caption) => {
      if (caption.textContent?.trim()) caption.className = "image-caption";
      else caption.remove();
    });
  });

  body.querySelectorAll("p").forEach((paragraph) => {
    if (paragraph.childNodes.length === 0) {
      paragraph.appendChild(doc.createElement("br"));
    }
  });

  const refs = Array.from(body.querySelectorAll("sup[data-footnote]"));
  if (refs.length > 0) {
    const section = doc.createElement("div");
    section.className = "footnote-section";
    const divider = doc.createElement("hr");
    divider.className = "footnote-divider";
    section.appendChild(divider);

    const list = doc.createElement("ol");
    list.className = "footnote-list";

    refs.forEach((ref, index) => {
      ref.textContent = String(index + 1);
      ref.classList.add("footnote-ref");

      const item = doc.createElement("li");
      item.className = "footnote-item";
      const content = doc.createElement("span");
      content.className = "footnote-content";
      content.textContent = ref.getAttribute("data-footnote-content") ?? "";
      item.appendChild(content);
      list.appendChild(item);
    });

    section.appendChild(list);
    body.appendChild(section);
  }

  return body.innerHTML;
}
