import { imageAlignment, imageWidthPercent } from "@/components/editor/image-figure-box";

export const ENDNOTE_BACKLINK = '.endnote a[href^="#fnref-"]';

interface Footnote {
  id: string;
  content: string;
  number: number;
}

interface SanitizeResult {
  html: string;
  footnotes: Footnote[];
}

export interface SanitizeOptions {
  stripFontStyles?: boolean;
}

const EPUB_FONT_PROPERTIES = new Set(["font-family", "font-size"]);

function carryImageFigureLayout(html: string): string {
  if (!html.includes("<figure")) return html;

  return html.replace(
    /<figure([^>]*)>(\s*<img)([^>]*?)(\/?>)/gi,
    (
      match: string,
      figureAttrs: string,
      imgOpen: string,
      imgAttrs: string,
      imgClose: string
    ): string => {
      if (/\bclass="[^"]*\bscene-break\b[^"]*"/.test(figureAttrs)) return match;

      const alignment = imageAlignment((/\bdata-alignment="([^"]*)"/i.exec(figureAttrs) ?? [])[1]);
      const width = imageWidthPercent((/\bdata-width="([^"]*)"/i.exec(figureAttrs) ?? [])[1]);
      const classes = `image-figure align-${alignment}`;

      const nextFigureAttrs = /\bclass="/i.test(figureAttrs)
        ? figureAttrs.replace(/\bclass="([^"]*)"/i, (_match, existing: string) =>
            existing ? `class="${existing} ${classes}"` : `class="${classes}"`
          )
        : `${figureAttrs} class="${classes}"`;

      const nextImgAttrs =
        width === null
          ? imgAttrs
          : /\bstyle="/i.test(imgAttrs)
            ? imgAttrs.replace(/\bstyle="([^"]*)"/i, (_match, existing: string) =>
                existing ? `style="${existing}; width: ${width}%"` : `style="width: ${width}%"`
              )
            : `${imgAttrs} style="width: ${width}%"`;

      return `<figure${nextFigureAttrs}>${imgOpen}${nextImgAttrs}${imgClose}`;
    }
  );
}

function convertSceneBreaks(html: string): string {
  if (!html.includes("data-scene-break")) return html;

  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");

  doc.querySelectorAll("div[data-scene-break]").forEach((div) => {
    const kind = div.getAttribute("data-kind");
    const img = div.querySelector("img");

    if (kind === "image" && img) {
      const figure = doc.createElement("figure");
      figure.className = "scene-break";

      const newImg = doc.createElement("img");
      newImg.setAttribute("src", img.getAttribute("src") ?? "");
      newImg.setAttribute("alt", img.getAttribute("alt") ?? "");
      figure.appendChild(newImg);
      div.replaceWith(figure);
      return;
    }

    const symbols = div.querySelector(".scene-break-symbols")?.textContent?.trim() || "* * *";
    const paragraph = doc.createElement("p");
    paragraph.className = "scene-break";
    paragraph.textContent = symbols;
    div.replaceWith(paragraph);
  });

  return doc.body.innerHTML;
}

export function sanitizeHtmlForEpub(html: string, options: SanitizeOptions = {}): SanitizeResult {
  if (!html) {
    return { html: "", footnotes: [] };
  }

  let sanitized = html;
  const footnotes: Footnote[] = [];
  let footnoteCounter = 0;

  sanitized = sanitized.replace(
    /<sup[^>]*data-footnote(?:="")?[^>]*data-footnote-content="([^"]*)"[^>]*data-footnote-id="([^"]*)"[^>]*>(?:.*?)<\/sup>/gi,
    (_match, content, id) => {
      footnoteCounter++;
      footnotes.push({
        id: id || `fn-${footnoteCounter}`,
        content: decodeHtmlEntities(content),
        number: footnoteCounter,
      });
      return `<sup class="footnote-ref"><a href="#fn-${footnoteCounter}" id="fnref-${footnoteCounter}">[${footnoteCounter}]</a></sup>`;
    }
  );

  sanitized = sanitized.replace(
    /<sup[^>]*data-footnote-id="([^"]*)"[^>]*data-footnote-content="([^"]*)"[^>]*data-footnote(?:="")?[^>]*>(?:.*?)<\/sup>/gi,
    (_match, id, content) => {
      footnoteCounter++;
      footnotes.push({
        id: id || `fn-${footnoteCounter}`,
        content: decodeHtmlEntities(content),
        number: footnoteCounter,
      });
      return `<sup class="footnote-ref"><a href="#fn-${footnoteCounter}" id="fnref-${footnoteCounter}">[${footnoteCounter}]</a></sup>`;
    }
  );

  sanitized = sanitized.replace(
    /<span[^>]*data-footnote[^>]*data-footnote-content="([^"]*)"[^>]*data-footnote-id="([^"]*)"[^>]*>(.*?)<\/span>/gi,
    (_match, content, id, text) => {
      footnoteCounter++;
      footnotes.push({
        id: id || `fn-${footnoteCounter}`,
        content: decodeHtmlEntities(content),
        number: footnoteCounter,
      });
      return `${text}<sup class="footnote-ref"><a href="#fn-${footnoteCounter}" id="fnref-${footnoteCounter}">[${footnoteCounter}]</a></sup>`;
    }
  );

  sanitized = convertSceneBreaks(sanitized);

  sanitized = sanitized.replace(/class="[^"]*editor-[^"]*"/gi, "");
  sanitized = sanitized.replace(/class="[^"]*ProseMirror[^"]*"/gi, "");

  sanitized = sanitized.replace(/class=""/g, "");
  sanitized = sanitized.replace(/class="\s+"/g, "");

  sanitized = carryImageFigureLayout(sanitized);

  sanitized = sanitized.replace(/\s+data-[^=]+="[^"]*"/gi, (match) => {
    if (match.includes("scene-break")) return "";
    return "";
  });

  sanitized = sanitized.replace(
    /(\s*style\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi,
    (
      _match: string,
      open: string,
      doubleQuoted: string | undefined,
      singleQuoted: string | undefined,
      unquoted: string | undefined
    ) => {
      const quote = singleQuoted !== undefined ? "'" : '"';
      const declarations = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
      const kept = declarations
        .split(";")
        .map((declaration) => declaration.trim())
        .filter(Boolean)
        .filter((declaration) => {
          const colonIdx = declaration.indexOf(":");
          if (colonIdx < 0) return true;
          const property = declaration.substring(0, colonIdx).trim();
          if (property.startsWith("--")) return false;
          return !(options.stripFontStyles && EPUB_FONT_PROPERTIES.has(property.toLowerCase()));
        });

      if (kept.length === 0) return "";
      return `${open}${quote}${kept.join("; ")}${quote}`;
    }
  );

  sanitized = sanitized.replace(
    /<mark[^>]*data-color="([^"]*)"[^>]*>(.*?)<\/mark>/gi,
    '<mark style="background-color: $1">$2</mark>'
  );

  return { html: sanitized, footnotes };
}

export function generateEndnotesHtml(footnotes: Footnote[]): string {
  if (footnotes.length === 0) {
    return "";
  }

  const endnoteItems = footnotes
    .map(
      (fn) =>
        `<p class="endnote" id="fn-${fn.number}"><span class="endnote-number">${fn.number}.</span> ${fn.content} <a href="#fnref-${fn.number}">↩</a></p>`
    )
    .join("\n");

  return `
<section class="endnotes">
  <h2>Notes</h2>
  ${endnoteItems}
</section>`;
}

function decodeHtmlEntities(text: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = text;
  return textarea.value;
}

export function processChapterHtml(html: string, options: SanitizeOptions = {}): string {
  const { html: sanitizedHtml, footnotes } = sanitizeHtmlForEpub(html, options);
  const endnotesHtml = generateEndnotesHtml(footnotes);
  return cleanupListHtml(sanitizedHtml + endnotesHtml);
}

function cleanupListHtml(html: string): string {
  if (!html) return html;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const container = doc.body.firstElementChild;

  if (!container) return html;

  const allLis = container.querySelectorAll("li");
  allLis.forEach((li) => {
    const parent = li.parentElement;
    if (parent && parent.tagName !== "UL" && parent.tagName !== "OL") {
      const ul = doc.createElement("ul");
      li.parentNode?.insertBefore(ul, li);
      ul.appendChild(li);
    }
  });

  return container.innerHTML;
}
