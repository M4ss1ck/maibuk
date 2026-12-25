import { createElement, type ComponentProps, type ReactNode } from "react";
import { Text, View, Image, Link } from "@react-pdf/renderer";
import type { PdfStyles } from "@/features/export/pdf-styles";
import { ENDNOTE_BACKLINK } from "@/features/export/html-sanitizer";
import { sanitizePdfText } from "@/features/export/pdf-text-support";
import { parseLinkUri } from "@/features/links/link-uri";
import {
  imageAlignment,
  imageWidthPercent,
  type ImageAlignment,
} from "@/components/editor/image-figure-box";

interface ParsedInlineStyles {
  color?: string;
  fontFamily?: string | string[];
  fontSize?: number;
  backgroundColor?: string;
}

export function mapCssFontToPdf(cssFontFamily: string): string {
  const lower = cssFontFamily.toLowerCase();

  if (lower.includes("mono") || lower.includes("courier") || lower.includes("consolas")) {
    return "Courier";
  }

  if (
    lower.includes("sans") ||
    lower.includes("inter") ||
    lower.includes("arial") ||
    lower.includes("verdana") ||
    lower.includes("ubuntu") ||
    lower.includes("trebuchet") ||
    lower.includes("dejavu") ||
    lower.includes("helvetica") ||
    lower.includes("tahoma") ||
    lower.includes("segoe")
  ) {
    return "Helvetica";
  }

  return "Times-Roman";
}

export function embeddedFontFamilies(styles: PdfStyles): string[] | undefined {
  const family = styles.paragraph.fontFamily;
  return Array.isArray(family) ? family : undefined;
}

function parseInlineStyles(el: Element, families: string[] | undefined): ParsedInlineStyles {
  const styleStr = el.getAttribute("style");
  if (!styleStr) return {};

  const result: ParsedInlineStyles = {};
  const props = styleStr
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const prop of props) {
    const colonIdx = prop.indexOf(":");
    if (colonIdx < 0) continue;

    const name = prop.substring(0, colonIdx).trim().toLowerCase();
    const value = prop.substring(colonIdx + 1).trim();

    switch (name) {
      case "color":
        result.color = value;
        break;
      case "font-family": {
        const mapped = mapCssFontToPdf(value);
        result.fontFamily = families ? [mapped, ...families] : mapped;
        break;
      }
      case "font-size": {
        const match = value.match(/^(\d+(?:\.\d+)?)\s*px$/);
        if (match) {
          result.fontSize = parseFloat(match[1]) * 0.75;
        }
        break;
      }
      case "background-color":
        result.backgroundColor = value;
        break;
    }
  }

  return result;
}

function blockLineHeight(el: Element): number | undefined {
  const value = inlineDeclaration(el, "line-height");
  if (value === undefined) return undefined;

  const percentMatch = value.match(/^(\d+(?:\.\d+)?)%$/);
  const numeric = percentMatch ? parseFloat(percentMatch[1]) / 100 : Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

function inlineDeclaration(el: Element, property: string): string | undefined {
  for (const prop of (el.getAttribute("style") ?? "").split(";")) {
    const colonIdx = prop.indexOf(":");
    if (colonIdx < 0) continue;
    if (prop.substring(0, colonIdx).trim().toLowerCase() === property) {
      return prop.substring(colonIdx + 1).trim();
    }
  }
  return undefined;
}

function toReactPdfStyle(parsed: ParsedInlineStyles): ComponentProps<typeof View>["style"] | null {
  if (!parsed.color && !parsed.fontFamily && !parsed.fontSize && !parsed.backgroundColor) {
    return null;
  }
  return {
    ...(parsed.color ? { color: parsed.color } : {}),
    ...(parsed.fontFamily ? { fontFamily: parsed.fontFamily } : {}),
    ...(parsed.fontSize ? { fontSize: parsed.fontSize } : {}),
    ...(parsed.backgroundColor ? { backgroundColor: parsed.backgroundColor } : {}),
  };
}

function sanitizeTextNodes(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    node.textContent = sanitizePdfText(node.textContent ?? "");
    return;
  }

  for (let i = 0; i < node.childNodes.length; i++) {
    sanitizeTextNodes(node.childNodes[i]);
  }
}

export function renderHtmlContent(html: string, styles: PdfStyles): ReactNode[] {
  if (!html) return [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${sanitizePdfText(html)}</div>`, "text/html");
  const container = doc.body.firstElementChild;

  if (!container) return [];

  sanitizeTextNodes(container);

  return renderBlockChildren(container, styles);
}

function renderBlockChildren(node: Element, styles: PdfStyles, keyPrefix = "b"): ReactNode[] {
  const result: ReactNode[] = [];

  for (let i = 0; i < node.childNodes.length; i++) {
    const child = node.childNodes[i];
    const rendered = renderBlockNode(child, styles, `${keyPrefix}-${i}`);
    if (rendered !== null) {
      result.push(rendered);
    }
  }

  return result;
}

function renderBlockNode(node: Node, styles: PdfStyles, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim();
    if (text) {
      return createElement(Text, { key, style: styles.paragraph }, text);
    }
    return null;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  switch (tag) {
    case "p":
      if (el.classList.contains("scene-break")) {
        return renderSceneBreak(el, styles, key);
      }
      return renderParagraph(el, styles, key);
    case "h1":
      return renderHeading(el, styles, "heading1", key);
    case "h2":
      return renderHeading(el, styles, "heading2", key);
    case "h3":
      return renderHeading(el, styles, "heading3", key);
    case "h4":
      return renderHeading(el, styles, "heading4", key);
    case "h5":
      return renderHeading(el, styles, "heading5", key);
    case "h6":
      return renderHeading(el, styles, "heading6", key);
    case "ul":
      return renderList(el, styles, "unordered", key);
    case "ol":
      return renderList(el, styles, "ordered", key);
    case "blockquote":
      return renderBlockquote(el, styles, key);
    case "hr":
      return createElement(View, { key, style: styles.sceneBreak });
    case "img":
      return renderImage(el, styles, key);
    case "figure":
      if (el.classList.contains("scene-break")) {
        return renderSceneBreak(el, styles, key);
      }
      if (el.classList.contains("image-figure")) {
        return createElement(
          View,
          { key, style: { alignItems: FIGURE_ALIGN_ITEMS[figureAlignment(el)] } },
          ...renderBlockChildren(el, styles, key)
        );
      }
      return createElement(View, { key }, ...renderBlockChildren(el, styles, key));
    case "pre":
      return renderCodeBlock(el, styles, key);
    case "table":
      return renderTable(el, styles, key);
    case "section":
      if (el.classList.contains("endnotes")) {
        return renderEndnotes(el, styles, key);
      }
      return createElement(View, { key }, ...renderBlockChildren(el, styles, key));
    case "div":
      return createElement(View, { key }, ...renderBlockChildren(el, styles, key));
    case "br":
      return createElement(Text, { key }, "\n");
    default:
      return createElement(View, { key }, ...renderBlockChildren(el, styles, key));
  }
}

const FIGURE_ALIGN_ITEMS: Record<ImageAlignment, "flex-start" | "center" | "flex-end"> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

function figureAlignment(el: Element): ImageAlignment {
  const alignClass = Array.from(el.classList).find((name) => name.startsWith("align-"));
  return imageAlignment(alignClass?.slice("align-".length));
}

function renderParagraph(el: Element, styles: PdfStyles, key: string): ReactNode {
  const lineHeight = blockLineHeight(el);
  const style = lineHeight !== undefined ? [styles.paragraph, { lineHeight }] : styles.paragraph;
  return createElement(Text, { key, style }, ...renderInlineChildren(el, styles));
}

function renderHeading(
  el: Element,
  styles: PdfStyles,
  level: "heading1" | "heading2" | "heading3" | "heading4" | "heading5" | "heading6",
  key: string
): ReactNode {
  const headingId = el.getAttribute("id");
  const lineHeight = blockLineHeight(el);
  const style = lineHeight !== undefined ? [styles[level], { lineHeight }] : styles[level];
  return createElement(
    Text,
    { key, id: headingId ?? undefined, style },
    ...renderInlineChildren(el, styles)
  );
}

function renderList(
  el: Element,
  styles: PdfStyles,
  type: "ordered" | "unordered",
  key: string
): ReactNode {
  const items: ReactNode[] = [];
  let counter = 0;

  for (let i = 0; i < el.children.length; i++) {
    const li = el.children[i];
    if (li.tagName.toLowerCase() === "li") {
      counter++;
      const marker = type === "unordered" ? "•  " : `${counter}.  `;
      const childParagraph = Array.from(li.children).find(
        (child) => child.tagName.toLowerCase() === "p"
      );
      const lineHeight =
        blockLineHeight(li) ?? (childParagraph ? blockLineHeight(childParagraph) : undefined);
      const contentStyle =
        lineHeight !== undefined
          ? [styles.listItemContent, { lineHeight }]
          : styles.listItemContent;
      items.push(
        createElement(
          View,
          { key: `li-${i}`, style: styles.listItem },
          createElement(Text, { key: "marker", style: styles.bullet }, marker),
          createElement(
            Text,
            { key: "text", style: contentStyle },
            ...renderInlineChildren(el.children[i], styles)
          )
        )
      );
    }
  }

  return createElement(View, { key, style: styles.list }, ...items);
}

function renderBlockquote(el: Element, styles: PdfStyles, key: string): ReactNode {
  const children = el.querySelectorAll("p");
  if (children.length > 0) {
    const paragraphs: ReactNode[] = [];
    for (let i = 0; i < children.length; i++) {
      paragraphs.push(
        createElement(
          Text,
          { key: `bq-p-${i}`, style: styles.blockquoteText },
          ...renderInlineChildren(children[i], styles)
        )
      );
    }
    return createElement(View, { key, style: styles.blockquote }, ...paragraphs);
  }

  return createElement(
    View,
    { key, style: styles.blockquote },
    createElement(Text, { style: styles.blockquoteText }, ...renderInlineChildren(el, styles))
  );
}

function renderSceneBreak(el: Element, styles: PdfStyles, key: string): ReactNode {
  const img = el.querySelector("img");
  if (img) {
    const src = img.getAttribute("src");
    if (src) {
      return createElement(
        View,
        { key, style: styles.sceneBreak },
        createElement(Image, { src, style: styles.image })
      );
    }
  }

  const symbols = el.textContent?.trim() || "* * *";
  return createElement(
    View,
    { key, style: styles.sceneBreak },
    createElement(Text, { style: styles.sceneBreakText }, symbols)
  );
}

function renderCodeBlock(el: Element, styles: PdfStyles, key: string): ReactNode {
  const code = el.textContent ?? "";
  return createElement(
    View,
    { key, style: styles.codeBlock },
    createElement(Text, { style: styles.codeBlockText }, code)
  );
}

function renderImage(el: Element, styles: PdfStyles, key: string): ReactNode {
  const src = el.getAttribute("src");
  if (!src) return null;

  const widthPercent = imageWidthPercent(inlineDeclaration(el, "width"));
  const style =
    widthPercent === null ? styles.image : [styles.image, { width: `${widthPercent}%` }];

  return createElement(Image, { key, src, style });
}

function renderTable(el: Element, styles: PdfStyles, key: string): ReactNode {
  const rows: ReactNode[] = [];

  const allRows = el.querySelectorAll("tr");

  for (let r = 0; r < allRows.length; r++) {
    const tr = allRows[r];
    const cells: ReactNode[] = [];

    for (let c = 0; c < tr.children.length; c++) {
      const cell = tr.children[c];
      const isHeader = cell.tagName.toLowerCase() === "th";
      const cellStyle = isHeader ? styles.tableCellHeader : styles.tableCell;
      const textStyle = isHeader ? [styles.tableCellText, styles.bold] : styles.tableCellText;

      cells.push(
        createElement(
          View,
          { key: `c-${c}`, style: cellStyle },
          createElement(Text, { style: textStyle }, ...renderInlineChildren(cell, styles))
        )
      );
    }

    rows.push(createElement(View, { key: `r-${r}`, style: styles.tableRow }, ...cells));
  }

  return createElement(View, { key, style: styles.table }, ...rows);
}

function renderEndnotes(el: Element, styles: PdfStyles, key: string): ReactNode {
  const children: ReactNode[] = [];

  for (const backlink of el.querySelectorAll(ENDNOTE_BACKLINK)) backlink.remove();

  const h2 = el.querySelector("h2");
  if (h2) {
    children.push(
      createElement(
        Text,
        { key: "endnotes-title", style: styles.endnotesTitle },
        h2.textContent || "Notes"
      )
    );
  }

  const notes = el.querySelectorAll(".endnote");
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    children.push(
      createElement(
        Text,
        { key: `endnote-${i}`, style: styles.endnote },
        ...renderInlineChildren(note, styles)
      )
    );
  }

  return createElement(View, { key, style: styles.endnotes }, ...children);
}

function renderInlineChildren(node: Element, styles: PdfStyles): ReactNode[] {
  const result: ReactNode[] = [];
  let keyCounter = 0;

  function nextKey() {
    return `i-${keyCounter++}`;
  }

  function processNode(n: Node) {
    if (n.nodeType === Node.TEXT_NODE) {
      const text = n.textContent || "";
      if (text) result.push(text);
      return;
    }

    if (n.nodeType !== Node.ELEMENT_NODE) return;

    const el = n as Element;
    const tag = el.tagName.toLowerCase();

    switch (tag) {
      case "strong":
      case "b":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.bold },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "em":
      case "i":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.italic },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "u":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.underline },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "s":
      case "del":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.strikethrough },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "a": {
        const rawHref = el.getAttribute("href") || "";
        const parsed = parseLinkUri(rawHref);
        let src = rawHref;
        if (parsed?.targetType === "heading") {
          src = `#${parsed.headingId}`;
        } else if (parsed?.targetType === "chapter") {
          src = `#chapter-${parsed.targetId}`;
        } else if (
          parsed &&
          (parsed.targetType === "note" ||
            parsed.targetType === "noteHeading" ||
            parsed.targetType === "presentation" ||
            parsed.targetType === "book")
        ) {
          result.push(
            createElement(
              Text,
              { key: nextKey(), style: styles.link },
              ...renderInlineChildren(el, styles)
            )
          );
          break;
        }
        result.push(
          createElement(
            Link,
            { key: nextKey(), src, style: styles.link },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      }
      case "sup":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.footnoteRef },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "sub":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: { fontSize: 8 } },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "mark": {
        const parsed = parseInlineStyles(el, embeddedFontFamilies(styles));
        const bgColor = parsed.backgroundColor || "#ffff00";
        result.push(
          createElement(
            Text,
            {
              key: nextKey(),
              style: {
                backgroundColor: bgColor,
                ...(parsed.color ? { color: parsed.color } : {}),
                ...(parsed.fontFamily ? { fontFamily: parsed.fontFamily } : {}),
                ...(parsed.fontSize ? { fontSize: parsed.fontSize } : {}),
              },
            },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      }
      case "span": {
        const spanStyle = toReactPdfStyle(parseInlineStyles(el, embeddedFontFamilies(styles)));
        if (spanStyle) {
          result.push(
            createElement(
              Text,
              { key: nextKey(), style: spanStyle },
              ...renderInlineChildren(el, styles)
            )
          );
        } else {
          for (let c = 0; c < el.childNodes.length; c++) {
            processNode(el.childNodes[c]);
          }
        }
        break;
      }
      case "code":
        result.push(
          createElement(
            Text,
            { key: nextKey(), style: styles.codeInline },
            ...renderInlineChildren(el, styles)
          )
        );
        break;
      case "br":
        result.push("\n");
        break;
      default:
        for (let c = 0; c < el.childNodes.length; c++) {
          processNode(el.childNodes[c]);
        }
        break;
    }
  }

  for (let i = 0; i < node.childNodes.length; i++) {
    processNode(node.childNodes[i]);
  }

  return result;
}
