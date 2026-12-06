import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useTranslation } from "react-i18next";
import type { Node, NodeProps } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { LabelCanvasNode } from "@/features/canvas/types";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { useCanvasNodeMenu } from "@/features/canvas/nodes/CanvasNodeMenu";
import { browserLabelMeasure, layoutLabel, LABEL_LINE_HEIGHT } from "@/lib/label-layout";

type LabelFlowNode = Node<CanvasFlowNodeData, "label">;

function textStyle(node: LabelCanvasNode): CSSProperties {
  return {
    fontFamily: node.font,
    fontSize: node.size,
    fontWeight: node.weight,
    textAlign: node.align,
    color: node.color ?? "currentColor",
    lineHeight: LABEL_LINE_HEIGHT,
  };
}

export function LabelNode({ data, selected }: NodeProps<LabelFlowNode>) {
  const { t } = useTranslation();
  const node = data.node;
  const label = node.kind === "label" ? node : null;
  const editingNodeId = useCanvasStore((state) => state.editingNodeId);
  const editorReadOnly = useCanvasStore((state) => state.editorReadOnly);
  const interactivityLocked = useCanvasStore((state) => state.interactivityLocked);
  const beginNodeEdit = useCanvasStore((state) => state.beginNodeEdit);
  const endNodeEdit = useCanvasStore((state) => state.endNodeEdit);
  const commitLabelText = useCanvasStore((state) => state.commitLabelText);
  const nodeMenu = useCanvasNodeMenu(node.id, {
    isDisabled: editorReadOnly || interactivityLocked,
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const setRootRef = useCallback(
    (element: HTMLDivElement | null) => {
      rootRef.current = element;
      nodeMenu.setOwnerRef(element);
    },
    [nodeMenu.setOwnerRef]
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editSession = useRef<string | null>(null);
  const [draft, setDraft] = useState(label?.text ?? "");
  const editing = label !== null && editingNodeId === label.id;
  const measure = browserLabelMeasure({
    font: label?.font ?? "sans-serif",
    size: label?.size ?? 0,
    weight: label?.weight ?? "normal",
  });
  const placeholder = t("canvas.labelPlaceholder");
  const layout = layoutLabel(
    {
      text: editing ? draft : (label?.text ?? ""),
      size: label?.size ?? 0,
      width: label?.width ?? 0,
      sizing: label?.sizing ?? "auto",
    },
    measure,
    editing ? placeholder : undefined
  );

  // React Flow puts keyboard focus on its node wrapper, an ancestor of this
  // div. Listen there so Enter and F2 reach a keyboard-focused Label.
  useEffect(() => {
    const root = rootRef.current?.closest<HTMLElement>(".react-flow__node") ?? rootRef.current;
    if (!root || !label) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (editing) return;
      if (event.target instanceof Element && event.target.closest("textarea")) return;
      if (event.key !== "F2" && event.key !== "Enter") return;
      event.preventDefault();
      beginNodeEdit(label.id);
    };
    root.addEventListener("keydown", onKeyDown);
    return () => root.removeEventListener("keydown", onKeyDown);
  }, [editing, label?.id, beginNodeEdit]);

  // Each opening starts from the stored text, including a Label reopened after
  // its text changed elsewhere. Focus and caret are set in the same frame, so
  // the first keystroke lands in the textarea rather than on the Canvas.
  useLayoutEffect(() => {
    if (!editing || !label) {
      editSession.current = null;
      return;
    }
    if (editSession.current === label.id) return;
    editSession.current = label.id;
    setDraft(label.text);
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.value = label.text;
    textarea.focus();
    const end = label.text.length;
    textarea.setSelectionRange(end, end);
  }, [editing, label?.id]);

  if (!label) return null;

  const onEscape = (text: string) => {
    commitLabelText(label.id, text);
    endNodeEdit();
    // The wrapper may have unmounted when a blank pristine Label was removed.
    const root = rootRef.current?.closest<HTMLElement>(".react-flow__node") ?? rootRef.current;
    root?.focus();
  };

  return (
    <div
      ref={setRootRef}
      {...nodeMenu.itemProps}
      className={`group relative text-foreground pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${
        selected ? "ring-2 ring-primary/40" : ""
      }`}
      style={{ width: layout.width }}
      onDoubleClick={() => !editorReadOnly && beginNodeEdit(label.id)}
    >
      <CanvasNodeHandles connectedSides={data.connectedSides} variant="text" selected={selected} />
      {nodeMenu.menu}
      {editing ? (
        <>
          {layout.placeholder && (
            // The textarea carries the same placeholder for assistive tech; its
            // text is transparent so only this muted drawing is visible.
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 text-muted-foreground"
              style={textStyle(label)}
            >
              {layout.lines.map((line, index) => (
                <div key={index} style={{ minHeight: layout.lineHeight }}>
                  {line}
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={textareaRef}
            aria-label={t("canvas.labelText")}
            className="relative nodrag nopan nowheel outline-none placeholder:text-transparent"
            placeholder={placeholder}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => commitLabelText(label.id, draft)}
            onKeyDown={(event) => {
              // A Canvas shortcut must never act on a key aimed at this text.
              event.stopPropagation();
              if (event.key === "Escape") {
                event.preventDefault();
                onEscape(draft);
              }
            }}
            style={{
              ...textStyle(label),
              // A hair wider than the text so the caret after the longest line
              // stays visible, and one full line height per line so the last
              // line's descenders are not clipped.
              width: layout.width + 2,
              height: layout.lines.length * layout.lineHeight,
              whiteSpace: label.sizing === "auto" ? "pre" : "pre-wrap",
              background: "transparent",
              border: 0,
              resize: "none",
              overflow: "hidden",
            }}
          />
        </>
      ) : (
        <div style={textStyle(label)}>
          {layout.lines.map((line, index) => (
            <div key={index} style={{ minHeight: layout.lineHeight }}>
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
