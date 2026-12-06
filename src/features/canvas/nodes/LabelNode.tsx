import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useTranslation } from "react-i18next";
import { Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { LabelCanvasNode } from "@/features/canvas/types";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { LabelTransformHandles } from "@/features/canvas/nodes/LabelTransformHandles";
import { useCanvasNodeMenu } from "@/features/canvas/nodes/CanvasNodeMenu";
import type { ItemAction } from "@/components/ui";
import {
  browserLabelMeasure,
  labelBendPath,
  layoutLabel,
  LABEL_LINE_HEIGHT,
} from "@/lib/label-layout";
import { SCALE_STEP, TURN_FINE_STEP_DEGREES, TURN_STEP_DEGREES } from "@/lib/label-transform";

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
  const transformLabel = useCanvasStore((state) => state.transformLabel);
  const updateNodeInternals = useUpdateNodeInternals();
  // The node menu is a hook, so it is set up before the guard below narrows the
  // node: a Canvas Label lists these between Connect and Delete. The four turns
  // share a submenu; `useItemCommands` binds the children's Commands too.
  const extraActions: ItemAction[] = label
    ? [
        {
          id: "turn",
          label: t("canvas.turn"),
          icon: RotateCw,
          children: [
            {
              id: "turn-clockwise",
              label: t("canvas.labelTurnClockwise"),
              icon: RotateCw,
              commandId: "canvasNode.labelTurnClockwise",
              onAction: () =>
                transformLabel(label.id, { rotation: label.rotation + TURN_STEP_DEGREES }),
            },
            {
              id: "turn-counter-clockwise",
              label: t("canvas.labelTurnCounterClockwise"),
              icon: RotateCcw,
              commandId: "canvasNode.labelTurnCounterClockwise",
              onAction: () =>
                transformLabel(label.id, { rotation: label.rotation - TURN_STEP_DEGREES }),
            },
            {
              id: "turn-clockwise-fine",
              label: t("canvas.labelTurnClockwiseFine"),
              icon: RotateCw,
              commandId: "canvasNode.labelTurnClockwiseFine",
              onAction: () =>
                transformLabel(label.id, { rotation: label.rotation + TURN_FINE_STEP_DEGREES }),
            },
            {
              id: "turn-counter-clockwise-fine",
              label: t("canvas.labelTurnCounterClockwiseFine"),
              icon: RotateCcw,
              commandId: "canvasNode.labelTurnCounterClockwiseFine",
              onAction: () =>
                transformLabel(label.id, { rotation: label.rotation - TURN_FINE_STEP_DEGREES }),
            },
          ],
        },
        {
          id: "label-larger",
          label: t("canvas.labelLarger"),
          icon: Plus,
          commandId: "canvasNode.labelLarger",
          onAction: () =>
            transformLabel(label.id, {
              size: label.size * (1 + SCALE_STEP),
              ...(label.sizing === "fixed" ? { width: label.width * (1 + SCALE_STEP) } : {}),
            }),
        },
        {
          id: "label-smaller",
          label: t("canvas.labelSmaller"),
          icon: Minus,
          commandId: "canvasNode.labelSmaller",
          onAction: () =>
            transformLabel(label.id, {
              size: label.size / (1 + SCALE_STEP),
              ...(label.sizing === "fixed" ? { width: label.width / (1 + SCALE_STEP) } : {}),
            }),
        },
      ]
    : [];
  const nodeMenu = useCanvasNodeMenu(node, {
    isDisabled: editorReadOnly || interactivityLocked,
    extraActions,
  });

  const pathId = useId();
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

  // A CSS turn does not change the box React Flow measures. Remeasure after
  // each turn or size change so Connections leave the drawn edges.
  useEffect(() => {
    updateNodeInternals(node.id);
  }, [node.id, updateNodeInternals, label?.rotation, layout.width, layout.height]);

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

  const lineWidth = Math.min(measure(layout.lines[0]), layout.width);
  // The arc spans the laid-out line, which alignment places inside the box;
  // only one line has a single chord to bend.
  const lineLeft =
    label.align === "left"
      ? 0
      : label.align === "center"
        ? (layout.width - lineWidth) / 2
        : layout.width - lineWidth;
  const bendX = layout.lines.length === 1 ? lineLeft + lineWidth / 2 : null;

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
      style={{
        width: layout.width,
        ...(label.rotation === 0
          ? {}
          : { transform: `rotate(${label.rotation}deg)`, transformOrigin: "center" }),
      }}
      onDoubleClick={() => !editorReadOnly && beginNodeEdit(label.id)}
    >
      <CanvasNodeHandles
        connectedSides={data.connectedSides}
        variant="text"
        selected={selected}
        locked={label.locked === true}
      />
      {selected && !editing && !label.locked && !editorReadOnly && !interactivityLocked && (
        <LabelTransformHandles
          label={label}
          width={layout.width}
          height={layout.height}
          bendX={bendX}
        />
      )}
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
      ) : layout.lines.length === 1 && label.bend !== 0 ? (
        // Only a one-line Label bends; several lines draw straight and keep the bend.
        // The arc spans the line itself, centered on it, and the box alignment
        // places it left, center or right.
        <div style={{ ...textStyle(label), height: layout.lineHeight }}>
          <svg
            width={lineWidth}
            height={layout.lineHeight}
            style={{ display: "inline-block", verticalAlign: "top", overflow: "visible" }}
            role="img"
            aria-label={layout.lines[0]}
          >
            <path
              id={pathId}
              d={labelBendPath(lineWidth, label.bend, layout.lineHeight / 2)}
              fill="none"
            />
            <text fill="currentColor" dominantBaseline="central" textAnchor="middle">
              <textPath href={`#${pathId}`} startOffset="50%">
                {layout.lines[0]}
              </textPath>
            </text>
          </svg>
        </div>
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
