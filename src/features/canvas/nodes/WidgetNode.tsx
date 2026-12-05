import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { GripHorizontal, Play } from "lucide-react";
import type { Node, NodeProps } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import {
  WIDGET_ALT_MESSAGE,
  WIDGET_ESCAPE_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_THEME_MESSAGE,
  WIDGET_WHEEL_MESSAGE,
} from "@/features/canvas/widgetShim";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { useCanvasNodeMenu } from "@/features/canvas/nodes/CanvasNodeMenu";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";
import type { ItemAction } from "@/components/ui";

type WidgetFlowNode = Node<CanvasFlowNodeData, "widget">;

type WidgetWheel = {
  kind: typeof WIDGET_WHEEL_MESSAGE;
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  clientX: number;
  clientY: number;
};

function closeChannel(ref: RefObject<MessageChannel | null>): void {
  const channel = ref.current;
  if (channel === null) return;
  channel.port1.close();
  channel.port2.close();
  ref.current = null;
}

/**
 * A Canvas Widget's frame. The author's document runs in an opaque-origin
 * sandbox and gets its theme through the one init handshake. A not-Live Widget
 * starts inert: double-click, touch tap or its Activate Command moves focus into
 * the frame and lets pointers through. Escape, a pointerdown outside the node,
 * or Escape relayed over the Widget port gives focus back to the Canvas node.
 * A Live Widget is always active.
 */
export function WidgetNode(props: NodeProps<WidgetFlowNode>) {
  if (props.data.node.kind !== "widget") return null;
  return <WidgetFrame {...props} node={props.data.node} />;
}

function WidgetFrame({
  data,
  selected,
  node,
}: NodeProps<WidgetFlowNode> & { node: WidgetCanvasNode }) {
  const { t } = useTranslation();
  const editorReadOnly = useCanvasStore((state) => state.editorReadOnly);
  const interactivityLocked = useCanvasStore((state) => state.interactivityLocked);
  const [active, setActive] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const activate = useCallback(() => setActive(true), []);
  const deactivate = useCallback(() => {
    setActive(false);
    rootRef.current?.closest<HTMLElement>(".react-flow__node")?.focus();
  }, []);

  // A Live Widget has no inert state to leave; only a not-Live one can activate.
  const extraActions: ItemAction[] = node.live
    ? []
    : [
        {
          id: "activate-widget",
          label: t("canvas.activateWidget"),
          icon: Play,
          commandId: "canvasNode.activateWidget",
          onAction: activate,
        },
      ];
  const nodeMenu = useCanvasNodeMenu(node.id, {
    isDisabled: editorReadOnly || interactivityLocked,
    extraActions,
  });
  const setRootRef = useCallback(
    (element: HTMLDivElement | null) => {
      rootRef.current = element;
      nodeMenu.setOwnerRef(element);
    },
    [nodeMenu.setOwnerRef]
  );

  const interactive = node.live || active;
  const tokens = useSandboxThemeTokens();
  // The document is built once per author markup/CSP change; a theme flip only
  // travels over the port, so it never reloads the frame and loses its state.
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const channelRef = useRef<MessageChannel | null>(null);

  // The Widget document's wheel is untrusted DOM input: replay it on the frame
  // so it bubbles into React Flow's zoom pane at the frame's place on screen.
  const relayWheel = useCallback((wheel: WidgetWheel) => {
    const frame = frameRef.current;
    if (frame === null) return;
    const rect = frame.getBoundingClientRect();
    const scale = rect.width / (frame.offsetWidth || rect.width);
    frame.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX: wheel.deltaX,
        deltaY: wheel.deltaY,
        deltaMode: wheel.deltaMode,
        ctrlKey: wheel.ctrlKey,
        clientX: rect.left + wheel.clientX * scale,
        clientY: rect.top + wheel.clientY * scale,
      })
    );
  }, []);

  const { sandbox, csp } = buildWidgetSandbox(node.permissions);
  const srcDoc = useMemo(
    () => buildWidgetDocument(node.html, csp, tokensRef.current),
    [node.html, csp]
  );

  const onLoad = useCallback(() => {
    closeChannel(channelRef);
    const channel = new MessageChannel();
    channelRef.current = channel;
    channel.port2.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data;
      if (data === null || typeof data !== "object" || !("kind" in data)) return;
      if (data.kind === WIDGET_ESCAPE_MESSAGE) deactivate();
      else if (data.kind === WIDGET_ALT_MESSAGE && "down" in data) setAltHeld(data.down === true);
      else if (data.kind === WIDGET_WHEEL_MESSAGE) relayWheel(data as WidgetWheel);
    };
    frameRef.current?.contentWindow?.postMessage({ kind: WIDGET_INIT_MESSAGE }, "*", [
      channel.port1,
    ]);
  }, [deactivate, relayWheel]);

  useEffect(() => {
    channelRef.current?.port2.postMessage({ kind: WIDGET_THEME_MESSAGE, tokens });
  }, [tokens]);

  useEffect(() => {
    if (active) frameRef.current?.focus();
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onOutsidePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (root !== null && event.target instanceof Node && !root.contains(event.target))
        deactivate();
    };
    document.addEventListener("pointerdown", onOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", onOutsidePointerDown, true);
  }, [active, deactivate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Alt") setAltHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Alt") setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Alt can go down in the frame and come up elsewhere (focus leaves the frame
  // on the Alt-drag itself), so the pointer, not the keys, says when it is over.
  useEffect(() => {
    if (!altHeld) return;
    const onPointer = (event: PointerEvent) => {
      if (!event.altKey) setAltHeld(false);
    };
    document.addEventListener("pointermove", onPointer, true);
    document.addEventListener("pointerup", onPointer, true);
    return () => {
      document.removeEventListener("pointermove", onPointer, true);
      document.removeEventListener("pointerup", onPointer, true);
    };
  }, [altHeld]);

  useEffect(() => () => closeChannel(channelRef), []);

  return (
    <div
      ref={setRootRef}
      {...nodeMenu.itemProps}
      className={`group relative flex flex-col rounded-lg text-foreground pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${
        selected ? "ring-2 ring-primary/40" : ""
      }`}
      style={{ width: node.width, height: node.height }}
      onDoubleClick={(event) => {
        if (interactive) return;
        event.stopPropagation();
        activate();
      }}
      onClick={(event) => {
        if (interactive) return;
        if ((event.nativeEvent as PointerEvent).pointerType === "touch") activate();
      }}
      onKeyDown={(event) => {
        if (!active || event.key !== "Escape") return;
        event.stopPropagation();
        deactivate();
      }}
    >
      <CanvasNodeHandles connectedSides={data.connectedSides} variant="text" selected={selected} />
      {nodeMenu.menu}

      {/* No nodrag: React Flow drags the node from this strip, above the frame. */}
      <div
        aria-hidden="true"
        data-widget-drag-strip=""
        className={`flex h-3 w-full shrink-0 cursor-grab items-center justify-center rounded-t-lg bg-muted active:cursor-grabbing ${
          selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        } pointer-coarse:opacity-100`}
      >
        <GripHorizontal className="size-3" aria-hidden="true" />
      </div>

      <iframe
        ref={frameRef}
        sandbox={sandbox}
        srcDoc={srcDoc}
        title={widgetTitle(node.html) || t("canvas.widget")}
        tabIndex={-1}
        onLoad={onLoad}
        className={`${
          interactive && !altHeld ? "pointer-events-auto" : "pointer-events-none"
        } in-data-canvas-moving:pointer-events-none min-h-0 w-full flex-1 rounded-b-lg border border-border`}
      />
    </div>
  );
}
