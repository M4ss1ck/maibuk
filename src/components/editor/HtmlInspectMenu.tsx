import { useState, useEffect, useCallback, useRef } from "react";
import type { Editor } from "@tiptap/react";
import { useTranslation } from "react-i18next";

interface HtmlInspectMenuProps {
  editor: Editor;
  onInspect: (blockIndex: number) => void;
}

export function HtmlInspectMenu({ editor, onInspect }: HtmlInspectMenuProps) {
  const { t } = useTranslation();
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [blockIndex, setBlockIndex] = useState<number>(-1);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleContextMenu = useCallback(
    (event: MouseEvent) => {
      if (event.defaultPrevented) return;

      const pos = editor.view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      });
      if (!pos) return;

      const resolved = editor.state.doc.resolve(pos.pos);
      let blockNode = resolved;

      for (let depth = resolved.depth; depth > 0; depth--) {
        const node = resolved.node(depth);
        if (node.isBlock) {
          blockNode = editor.state.doc.resolve(resolved.before(depth));
          break;
        }
      }

      let count = 0;
      let found = false;
      editor.state.doc.descendants((node, nodePos) => {
        if (found) return false;
        if (node.isBlock && node.isLeaf === false && node.childCount >= 0) {
          if (nodePos <= blockNode.pos) {
            count++;
          }
          if (nodePos === blockNode.pos) {
            found = true;
            return false;
          }
        }
      });

      setBlockIndex(count);
      event.preventDefault();
      setMenuPos({ x: event.clientX, y: event.clientY });
    },
    [editor]
  );

  useEffect(() => {
    const dom = editor.view.dom;
    dom.addEventListener("contextmenu", handleContextMenu);
    return () => dom.removeEventListener("contextmenu", handleContextMenu);
  }, [editor, handleContextMenu]);

  useEffect(() => {
    if (!menuPos) return;
    const handleClick = () => setMenuPos(null);
    const handleScroll = () => setMenuPos(null);
    document.addEventListener("click", handleClick);
    document.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("click", handleClick);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [menuPos]);

  if (!menuPos) return null;

  return (
    <div
      ref={menuRef}
      className="fixed z-50 bg-card border border-border rounded-md shadow-md py-1 min-w-40"
      style={{ left: menuPos.x, top: menuPos.y }}
    >
      <button
        type="button"
        className="w-full text-left px-3 py-1.5 text-sm hover:bg-muted transition-colors flex items-center justify-between gap-4"
        onClick={() => {
          onInspect(blockIndex);
          setMenuPos(null);
        }}
      >
        <span>{t("editor.inspectInHtml")}</span>
        <span className="text-xs text-muted-foreground">Ctrl+Shift+U</span>
      </button>
    </div>
  );
}

export function findBlockOffsetInHtml(
  html: string,
  blockIndex: number
): { from: number; to: number } | null {
  const blockTags = new Set([
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "blockquote",
    "table",
    "tr",
    "td",
    "th",
    "thead",
    "tbody",
    "tfoot",
    "div",
    "section",
    "article",
    "pre",
    "figure",
    "figcaption",
    "details",
    "summary",
    "dl",
    "dt",
    "dd",
    "nav",
    "aside",
    "main",
    "header",
    "footer",
  ]);

  const tagRegex = /<([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g;
  let match = tagRegex.exec(html);
  let count = 0;

  while (match !== null) {
    const tagName = match[1].toLowerCase();
    if (blockTags.has(tagName)) {
      count++;
      if (count === blockIndex) {
        const closeTag = `</${tagName}>`;
        const closeIdx = html.indexOf(closeTag, match.index);
        const to = closeIdx !== -1 ? closeIdx + closeTag.length : match.index + match[0].length;
        return { from: match.index, to };
      }
    }
    match = tagRegex.exec(html);
  }

  return null;
}
