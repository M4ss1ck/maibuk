import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { NodeResizeControl, ResizeControlVariant, type Node, type NodeProps } from "@xyflow/react";
import Placeholder from "@tiptap/extension-placeholder";
import { Selection } from "@tiptap/pm/state";
import { EditorContent, useEditor } from "@tiptap/react";
import { CANVAS_TEXT_NODE_MIN_WIDTH } from "@/constants";
import { clearSnapGuides, useCanvasSnap } from "@/features/canvas/canvasSnap";
import { useCanvasStore } from "@/features/canvas/store";
import { useSettingsStore } from "@/features/settings/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { LightweightCanvasNode } from "@/features/canvas/types";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { SearchReplace } from "@/components/editor/extensions/SearchReplace";
import { keepCaretAfterFocus } from "@/components/editor/extensions/DomSelectionSync";
import { useEditorCommandSource } from "@/components/editor/editor-command-source";
import { LinkActivationDialog, useLinkActivation } from "@/components/editor/LinkClickHandler";
import { EditorContextMenu } from "@/components/editor/EditorContextMenu";
import { useEditorSurface } from "@/components/editor/EditorSurface";
import { MarkdownPasteDialog } from "@/components/editor/MarkdownPasteDialog";
import { FootnoteList } from "@/components/editor/FootnoteList";
import { ImageContextMenu } from "@/components/editor/ImageContextMenu";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { NodeFormatBubble } from "@/features/canvas/nodes/NodeFormatBubble";
import { useCanvasNodeMenu, type CanvasNodeLink } from "@/features/canvas/nodes/CanvasNodeMenu";
import {
  canvasLinkAnchors,
  isBlankTextBoxHtml,
  prepareStaticCanvasHtml,
} from "@/features/canvas/nodes/staticRichText";
import {
  useOpeningMarksLanguage,
  useWritingLanguageGetter,
} from "@/components/editor/opening-marks-language";
import { storedHtmlParseOptions } from "@/components/editor/stored-html";
import { resolveWritingLanguage } from "@/lib/writing-language";

type LightweightFlowNode = Node<CanvasFlowNodeData, "text">;

function useNodeColorPreview(nodeId: string) {
  return useCanvasStore((state) =>
    state.colorPreview?.nodeId === nodeId ? state.colorPreview : null
  );
}

function textColorStyle(color: string | undefined) {
  return color ? { color } : undefined;
}

function textBoxLinks(html: string | null): CanvasNodeLink[] {
  if (!html) return [];
  return canvasLinkAnchors(html).map(({ href, text }, index) => ({ href, text, index }));
}

function ActiveNodeEditor({
  node,
  onDone,
  onExit,
}: {
  node: LightweightCanvasNode;
  onDone: () => void;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const updateTextBox = useCanvasStore((state) => state.updateTextBox);
  const colorPreview = useNodeColorPreview(node.id);
  const spellCheckEnabled = useSettingsStore((state) => state.spellCheckEnabled);
  const language = useSettingsStore((state) => state.language);
  const editorAutoClose = useSettingsStore((state) => state.editorAutoClose);
  const writingLanguage = resolveWritingLanguage({ app: language });
  const openingMarksLanguage = useOpeningMarksLanguage(writingLanguage);
  const writingLanguageGetter = useWritingLanguageGetter(writingLanguage);
  const overlayOpen = useRef(false);
  const surfaceOverlayOpen = useRef(false);
  const menuOpen = useRef(false);
  const menuWasOpen = useRef(false);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const menusRef = useRef<HTMLDivElement>(null);
  const [pendingMarkdownPaste, setPendingMarkdownPaste] = useState<string | null>(null);
  const hadText = useRef(false);

  const save = (html: string) => {
    const pristine = useCanvasStore.getState().pristineTextBox?.id === node.id;
    if (!pristine || hadText.current || !isBlankTextBoxHtml(html)) {
      updateTextBox(node.id, { html });
    }
  };

  const editor = useEditor({
    extensions: [
      ...createRichTextExtensions({
        onMarkdownPaste: setPendingMarkdownPaste,
        footnoteStartIndex: 1,
        spellCheck: { enabled: spellCheckEnabled, language: writingLanguage },
        autoClose: editorAutoClose,
        openingMarksLanguage,
        writingLanguage: writingLanguageGetter,
        nameHeadingsOnOpen: false,
      }),
      Placeholder.configure({
        placeholder: t("canvas.textBoxPlaceholder"),
        emptyEditorClass: "is-editor-empty",
      }),
      SearchReplace,
    ],
    content: node.html,
    parseOptions: storedHtmlParseOptions(node.html),
    onUpdate: ({ editor: updated }) => {
      if (updated.getText().trim()) hadText.current = true;
      if (surfaceOverlayOpen.current) save(updated.getHTML());
    },
    editable: true,
    autofocus: false,
    editorProps: {
      attributes: { class: "outline-none", lang: writingLanguage },
    },
  });
  useEditorCommandSource(editor);

  useLayoutEffect(() => {
    if (!editor?.view) return;
    const { state, view } = editor;
    view.dispatch(state.tr.setSelection(Selection.atEnd(state.doc)).scrollIntoView());
    view.focus();
    keepCaretAfterFocus(view);
  }, [editor]);

  const [findContainer, setFindContainer] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!editor?.view?.dom) return;
    setFindContainer(document.querySelector<HTMLElement>("[data-canvas-find-slot]"));
  }, [editor]);

  const {
    surface,
    isOverlayOpen,
    isFindReplaceOpen,
    closeFindReplace,
    lookupWord,
    openLinkDialog,
  } = useEditorSurface(editor, { spellCheckLanguage: writingLanguage, findContainer });
  surfaceOverlayOpen.current = isOverlayOpen;

  const commit = (leave: () => void = onDone) => {
    if (!editor) return;
    save(editor.getHTML());
    leave();
  };

  const commitAfterMenu = () => {
    requestAnimationFrame(() => {
      if (!editor || editor.isDestroyed || editor.isFocused) return;
      if (
        overlayOpen.current ||
        menuOpen.current ||
        surfaceOverlayOpen.current ||
        pendingMarkdownPaste !== null
      ) {
        return;
      }
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        menusRef.current?.contains(active) ||
        (active instanceof Element && active.closest("[data-editor-context-menu-trigger]"))
      ) {
        return;
      }
      commit();
    });
  };

  const wasOverlayOpen = useRef(false);
  useEffect(() => {
    if (wasOverlayOpen.current && !isOverlayOpen) commitAfterMenu();
    wasOverlayOpen.current = isOverlayOpen;
  }, [isOverlayOpen]);

  if (!editor) return null;

  return (
    <>
      <div
        className="canvas-node-content max-w-none"
        style={textColorStyle(colorPreview?.textColor ?? node.textColor)}
        onContextMenuCapture={(event) => {
          if (event.target instanceof Element && editor.view.dom.contains(event.target)) {
            menuOpen.current = true;
          }
        }}
        onKeyDownCapture={(event) => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            menuOpen.current = true;
          }
        }}
      >
        <EditorContent
          editor={editor}
          className="nodrag nopan max-w-none"
          onFocus={() => {
            menuOpen.current = false;
          }}
          onBlur={(event) => {
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            ) {
              return;
            }
            if (
              event.relatedTarget instanceof Node &&
              bubbleRef.current?.contains(event.relatedTarget)
            ) {
              return;
            }
            if (
              event.relatedTarget instanceof Element &&
              event.relatedTarget.closest('[role="listbox"]')
            ) {
              return;
            }
            if (surfaceOverlayOpen.current) {
              save(editor.getHTML());
              return;
            }
            if (overlayOpen.current || menuOpen.current || pendingMarkdownPaste !== null) return;
            commit();
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape") {
              event.preventDefault();
              if (isFindReplaceOpen) {
                closeFindReplace();
                editor.commands.focus();
                return;
              }
              commit(onExit);
            }
          }}
        />
        <FootnoteList editor={editor} startIndex={1} readOnly />
      </div>
      <NodeFormatBubble
        editor={editor}
        bubbleRef={bubbleRef}
        onOverlayOpenChange={(open) => {
          overlayOpen.current = open;
        }}
        onToolbarLeave={() => {
          if (editor.isDestroyed || menuOpen.current || pendingMarkdownPaste !== null) return;
          commit();
        }}
      />
      <ImageContextMenu editor={editor} />
      <div
        className="nodrag nopan nowheel"
        onKeyDown={(event) => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.stopPropagation();
          }
        }}
      >
        {surface}
      </div>
      <div ref={menusRef}>
        <EditorContextMenu
          editor={editor}
          onLookup={lookupWord}
          onEditLink={openLinkDialog}
          onOpenChange={(open) => {
            menuOpen.current = open;
            if (open) {
              menuWasOpen.current = true;
              return;
            }
            if (!menuWasOpen.current) return;
            menuWasOpen.current = false;
            commitAfterMenu();
          }}
        />
      </div>
      <MarkdownPasteDialog
        editor={editor}
        markdown={pendingMarkdownPaste}
        onClose={() => setPendingMarkdownPaste(null)}
      />
    </>
  );
}

export function LightweightNode({ data, selected }: NodeProps<LightweightFlowNode>) {
  const { t } = useTranslation();
  const node = data.node;
  const language = useSettingsStore((state) => state.language);
  const writingLanguage = resolveWritingLanguage({ app: language });
  const colorPreview = useNodeColorPreview(node.id);
  const editorReadOnly = useCanvasStore((state) => state.editorReadOnly);
  const interactivityLocked = useCanvasStore((state) => state.interactivityLocked);
  const beginLiveChange = useCanvasStore((state) => state.beginLiveChange);
  const resizeNodeLive = useCanvasStore((state) => state.resizeNodeLive);
  const endLiveChange = useCanvasStore((state) => state.endLiveChange);
  const { snapResize } = useCanvasSnap();
  const editingNodeId = useCanvasStore((state) => state.editingNodeId);
  const beginNodeEdit = useCanvasStore((state) => state.beginNodeEdit);
  const endNodeEdit = useCanvasStore((state) => state.endNodeEdit);
  const updateTextBox = useCanvasStore((state) => state.updateTextBox);
  const editing = editingNodeId === node.id;
  const pristine = useCanvasStore((state) => state.pristineTextBox?.id === node.id);
  const activateLink = useLinkActivation();
  const [openLink, setOpenLink] = useState<{ href: string; index: number } | null>(null);
  const contextLinkRef = useRef<CanvasNodeLink | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const linkPointerStart = useRef<{ x: number; y: number } | null>(null);
  const html = node.kind === "text" ? node.html : null;
  const links = useMemo(() => textBoxLinks(html), [html]);
  const nodeMenu = useCanvasNodeMenu(node, {
    isDisabled: editorReadOnly || interactivityLocked || editing,
    links: editing ? [] : links,
    contextLinkRef,
    onOpenLink: (link) => {
      const external = activateLink(link.href);
      if (external) setOpenLink({ href: external, index: link.index });
    },
  });
  const staticContent = useMemo(
    () => ({ __html: html === null ? "" : prepareStaticCanvasHtml(html) }),
    [html]
  );
  const blank = useMemo(() => html !== null && isBlankTextBoxHtml(html), [html]);

  if (node.kind !== "text") return null;

  const resizable = !editorReadOnly && !interactivityLocked && !editing && !node.locked;
  const backgroundColor = colorPreview?.backgroundColor ?? node.backgroundColor;

  const handleStaticContentClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    event.preventDefault();
    if (!(document.getSelection()?.isCollapsed ?? true)) return;
    const start = linkPointerStart.current;
    linkPointerStart.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    openStaticLink(anchor);
  };

  const openStaticLink = (anchor: Element) => {
    const href = anchor.getAttribute("href");
    if (!href) return;
    const anchors = Array.from(contentRef.current?.querySelectorAll("a[href]") ?? []);
    const external = activateLink(href);
    if (external) setOpenLink({ href: external, index: anchors.indexOf(anchor) });
  };

  const handleStaticPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    linkPointerStart.current = { x: event.clientX, y: event.clientY };
  };

  const removeOpenLink = () => {
    if (!openLink) return;
    const link = canvasLinkAnchors(node.html)[openLink.index];
    if (link) {
      const { anchor } = link;
      const body = anchor.ownerDocument.body;
      anchor.replaceWith(...Array.from(anchor.childNodes));
      updateTextBox(node.id, { html: body.innerHTML });
    }
    setOpenLink(null);
  };

  return (
    <div
      ref={nodeMenu.setOwnerRef}
      {...nodeMenu.itemProps}
      className={`group relative min-h-24 ${blank ? "min-w-40" : "min-w-24"} transform-gpu ${node.width ? "w-full" : "max-w-72"} ${pristine ? "nodrag nopan" : ""} rounded-lg px-3 py-2 text-sm text-foreground ${
        editing ? "" : "pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      } ${selected ? "ring-1 ring-primary/40" : ""}`}
      style={backgroundColor ? { backgroundColor } : undefined}
      onDoubleClick={() => !editorReadOnly && beginNodeEdit(node.id)}
      onMouseDown={pristine ? (event) => event.preventDefault() : undefined}
      onContextMenu={(event) => {
        const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
        const anchors = Array.from(contentRef.current?.querySelectorAll("a[href]") ?? []);
        const index = anchor ? anchors.indexOf(anchor) : -1;
        contextLinkRef.current =
          anchor && index >= 0
            ? { href: anchor.getAttribute("href") ?? "", text: anchor.textContent ?? "", index }
            : null;
        nodeMenu.itemProps.onContextMenu?.(event);
        event.preventDefault();
      }}
    >
      <CanvasNodeHandles
        connectedSides={data.connectedSides}
        variant="text"
        selected={selected}
        locked={node.locked === true}
      />
      {nodeMenu.menu}
      {resizable &&
        (["left", "right"] as const).map((side) => (
          <NodeResizeControl
            key={side}
            position={side}
            variant={ResizeControlVariant.Line}
            resizeDirection="horizontal"
            minWidth={CANVAS_TEXT_NODE_MIN_WIDTH}
            className={`nodrag z-0! w-1! rounded-full! border-0! bg-primary! transition-opacity ${
              selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
            onResizeStart={beginLiveChange}
            onResize={(_event, params) => {
              const box = snapResize(
                node.id,
                { x: params.x, y: params.y, width: params.width, height: params.height },
                { edgesX: [side === "left" ? "start" : "end"] }
              );
              resizeNodeLive(node.id, {
                position: { x: box.x, y: box.y },
                width: box.width,
              });
            }}
            onResizeEnd={() => {
              clearSnapGuides();
              endLiveChange();
            }}
          />
        ))}
      {editing ? (
        <ActiveNodeEditor
          node={node}
          onDone={endNodeEdit}
          onExit={() => {
            flushSync(endNodeEdit);
            nodeMenu.anchorRef.current?.focus();
          }}
        />
      ) : blank ? (
        <div className="canvas-node-content max-w-none text-muted-foreground">
          {t("canvas.textBoxPlaceholder")}
        </div>
      ) : (
        // biome-ignore lint/a11y/useKeyWithClickEvents: a Link at rest follows a pointer click; its keyboard route is the node's Shift+F10 menu, which lists the Links.
        <div
          ref={contentRef}
          className="canvas-node-content max-w-none"
          lang={writingLanguage}
          style={textColorStyle(colorPreview?.textColor ?? node.textColor)}
          onClick={handleStaticContentClick}
          onPointerDown={handleStaticPointerDown}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: canvas node HTML is sanitized with DOMPurify above
          dangerouslySetInnerHTML={staticContent}
        />
      )}
      {openLink && (
        <LinkActivationDialog
          url={openLink.href}
          onClose={() => setOpenLink(null)}
          onRemove={editorReadOnly || interactivityLocked ? undefined : removeOpenLink}
        />
      )}
    </div>
  );
}
