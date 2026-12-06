import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { AppWindow, Code, GripHorizontal, Play, Settings } from "lucide-react";
import type { Node, NodeProps } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { WidgetCanvasNode } from "@/features/canvas/types";
import { parseWidgetStorage, widgetTitle } from "@/features/canvas/widget";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import { useWidgetFrameMounted } from "@/features/canvas/widgetCulling";
import {
  parseWidgetConsoleMessage,
  WIDGET_ALT_MESSAGE,
  WIDGET_BLUR_MESSAGE,
  WIDGET_CONSOLE_LOG_MESSAGE,
  WIDGET_CONTEXT_MENU_MESSAGE,
  WIDGET_ESCAPE_MESSAGE,
  WIDGET_INIT_MESSAGE,
  WIDGET_STORAGE_MESSAGE,
  WIDGET_THEME_MESSAGE,
  WIDGET_WHEEL_MESSAGE,
} from "@/features/canvas/widgetShim";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { useCanvasNodeMenu } from "@/features/canvas/nodes/CanvasNodeMenu";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";
import type { ItemAction } from "@/components/ui";

type WidgetFlowNode = Node<CanvasFlowNodeData, "widget">;

type WidgetWheel = {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  clientX: number;
  clientY: number;
};

/** The wheel a Widget document relayed, or null when any field is not a finite number. */
function parseWidgetWheel(data: Record<string, unknown>): WidgetWheel | null {
  const { deltaX, deltaY, deltaMode, ctrlKey, clientX, clientY } = data;
  const numbers = [deltaX, deltaY, deltaMode, clientX, clientY];
  if (!numbers.every((value) => typeof value === "number" && Number.isFinite(value))) return null;
  if (typeof ctrlKey !== "boolean") return null;
  return {
    deltaX: deltaX as number,
    deltaY: deltaY as number,
    deltaMode: deltaMode as number,
    ctrlKey,
    clientX: clientX as number,
    clientY: clientY as number,
  };
}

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
  const widgetConsoleLog = useCanvasStore((state) => state.widgetConsoleLog);
  const hasUnseenErrors = useCanvasStore((state) => state.widgetConsole[node.id]?.unseen === true);
  const [active, setActive] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const frameMounted = useWidgetFrameMounted({
    x: node.position.x,
    y: node.position.y,
    width: node.width,
    height: node.height,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  // An armed placement tool keeps Enter: it places, and the Widget stays inert.
  const activate = useCallback(() => {
    if (useCanvasStore.getState().toolMode === "select") setActive(true);
  }, []);
  const deactivate = useCallback(() => {
    setActive(false);
    rootRef.current?.closest<HTMLElement>(".react-flow__node")?.focus();
  }, []);

  // Only a not-Live Widget has an inert state to leave. Code editing is for both.
  const editCodeAction: ItemAction = {
    id: "edit-widget-code",
    label: t("canvas.editWidgetCode"),
    icon: Code,
    commandId: "canvasNode.editWidgetCode",
    onAction: () => useCanvasStore.getState().openWidgetCode(node.id),
  };
  const settingsAction: ItemAction = {
    id: "widget-settings",
    label: t("canvas.widgetCodeSettings"),
    icon: Settings,
    commandId: "canvasNode.widgetSettings",
    onAction: () => useCanvasStore.getState().openWidgetCode(node.id, "settings"),
  };
  const activateAction: ItemAction = {
    id: "activate-widget",
    label: t("canvas.activateWidget"),
    icon: Play,
    commandId: "canvasNode.activateWidget",
    onAction: activate,
  };
  const extraActions: ItemAction[] = [
    editCodeAction,
    settingsAction,
    ...(node.live ? [] : [activateAction]),
  ];
  const nodeMenu = useCanvasNodeMenu(node, {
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
  const storageRef = useRef(node.storage);
  storageRef.current = node.storage;
  // The frame's localStorage bag is buffered here, never written per message.
  const pendingStorageRef = useRef<Record<string, string> | null>(null);
  const flushStorage = useCallback(() => {
    const bag = pendingStorageRef.current;
    if (bag === null) return;
    useCanvasStore.getState().saveWidgetStorage(node.id, bag);
    pendingStorageRef.current = null;
  }, [node.id]);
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

  // A right-click in the Widget frame is untrusted DOM input: map its frame
  // coordinates the same way as the wheel and open the node's Item Menu there.
  const openMenuAt = useCallback(
    (data: Record<string, unknown>) => {
      const { clientX, clientY } = data;
      if (
        typeof clientX !== "number" ||
        !Number.isFinite(clientX) ||
        typeof clientY !== "number" ||
        !Number.isFinite(clientY)
      )
        return;
      const frame = frameRef.current;
      if (frame === null) return;
      const rect = frame.getBoundingClientRect();
      const scale = rect.width / (frame.offsetWidth || rect.width);
      nodeMenu.openAt({
        x: rect.left + clientX * scale,
        y: rect.top + clientY * scale,
      });
    },
    [nodeMenu.openAt]
  );

  const { sandbox, csp } = buildWidgetSandbox(node.permissions);
  // Only this node's draft is read, so another Widget's preview cannot re-render this frame.
  const previewHtml = useCanvasStore((state) =>
    state.widgetHtmlPreview?.nodeId === node.id ? state.widgetHtmlPreview.html : null
  );
  // frameMounted is a remount signal: rebuilding the document picks up storage flushed by a cull.
  const srcDoc = useMemo(
    () =>
      buildWidgetDocument(
        previewHtml ?? node.html,
        csp,
        tokensRef.current,
        pendingStorageRef.current ?? storageRef.current
      ),
    [previewHtml, node.html, csp, frameMounted]
  );

  const onLoad = useCallback(() => {
    closeChannel(channelRef);
    const channel = new MessageChannel();
    channelRef.current = channel;
    channel.port2.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data;
      if (data === null || typeof data !== "object") return;
      const message = data as Record<string, unknown>;
      const entry = parseWidgetConsoleMessage(data);
      if (entry) {
        useCanvasStore.getState().logWidgetConsole(node.id, "node", entry);
        return;
      }
      // The Widget document is untrusted and can post at will. Its keys only
      // count while the frame holds focus, which is when a real key reaches it.
      const frameFocused = document.activeElement === frameRef.current;
      if (message.kind === WIDGET_ESCAPE_MESSAGE) {
        if (frameFocused) deactivate();
      } else if (message.kind === WIDGET_ALT_MESSAGE) {
        if (frameFocused) setAltHeld(message.down === true);
      } else if (message.kind === WIDGET_WHEEL_MESSAGE) {
        const wheel = parseWidgetWheel(message);
        if (wheel !== null) relayWheel(wheel);
      } else if (message.kind === WIDGET_CONTEXT_MENU_MESSAGE) {
        openMenuAt(message);
      } else if (message.kind === WIDGET_STORAGE_MESSAGE) {
        const bag = parseWidgetStorage(message.storage);
        if (bag !== null) pendingStorageRef.current = bag;
      } else if (message.kind === WIDGET_BLUR_MESSAGE) {
        flushStorage();
      }
    };
    frameRef.current?.contentWindow?.postMessage(
      {
        kind: WIDGET_INIT_MESSAGE,
        consoleLog: useCanvasStore.getState().widgetConsoleLog,
      },
      "*",
      [channel.port1]
    );
  }, [deactivate, relayWheel, openMenuAt, node.id, flushStorage]);

  useEffect(() => {
    channelRef.current?.port2.postMessage({ kind: WIDGET_THEME_MESSAGE, tokens });
  }, [tokens]);

  useEffect(() => {
    channelRef.current?.port2.postMessage({
      kind: WIDGET_CONSOLE_LOG_MESSAGE,
      on: widgetConsoleLog,
    });
  }, [widgetConsoleLog]);

  useEffect(() => {
    if (active) frameRef.current?.focus();
  }, [active]);

  // Leaving interact mode writes the bag; with nothing pending it is a no-op.
  useEffect(() => {
    if (!active) flushStorage();
  }, [active, flushStorage]);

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

  // A cull writes the bag and drops the channel before passive effects can flush or post to it.
  useLayoutEffect(() => {
    if (frameMounted) return;
    flushStorage();
    closeChannel(channelRef);
    setActive(false);
  }, [frameMounted, flushStorage]);

  // Layout cleanup runs before Canvas.tsx's passive session Flush, so the bag lands in the doc first.
  useLayoutEffect(() => () => flushStorage(), [flushStorage]);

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
      <CanvasNodeHandles
        connectedSides={data.connectedSides}
        variant="text"
        selected={selected}
        locked={node.locked === true}
      />
      {nodeMenu.menu}

      {/* No nodrag: React Flow drags the node from this strip. It overlays the
          card's top edge, inside the border, so the node box is the visible
          card and snapping lines up with what the author sees. A locked
          Canvas cannot drag nodes, so the strip would only mislead. */}
      {!interactivityLocked && (
        <div
          aria-hidden="true"
          data-widget-drag-strip=""
          className={`absolute inset-x-px top-px z-10 flex h-3 cursor-grab items-center justify-center rounded-t-lg bg-muted/90 active:cursor-grabbing ${
            selected
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100"
          }`}
        >
          <GripHorizontal className="size-3" aria-hidden="true" />
        </div>
      )}

      {frameMounted ? (
        <iframe
          ref={frameRef}
          key={sandbox}
          sandbox={sandbox}
          srcDoc={srcDoc}
          title={widgetTitle(node.html) || t("canvas.widget")}
          tabIndex={-1}
          onLoad={onLoad}
          onBlur={flushStorage}
          className={`${
            interactive && !altHeld ? "pointer-events-auto" : "pointer-events-none"
          } in-data-canvas-moving:pointer-events-none min-h-0 w-full flex-1 rounded-lg border border-border`}
        />
      ) : (
        <div
          role="img"
          aria-label={widgetTitle(node.html) || t("canvas.widget")}
          className={`flex min-h-0 w-full flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-muted`}
        >
          <AppWindow aria-hidden="true" className="size-4 shrink-0" />
          <span aria-hidden="true" className="truncate">
            {widgetTitle(node.html) || t("canvas.widget")}
          </span>
        </div>
      )}

      {hasUnseenErrors && (
        <div
          role="img"
          aria-label={t("canvas.widgetHasErrors")}
          className="pointer-events-none absolute -right-1 -top-1 z-10 size-3 rounded-full bg-destructive ring-2 ring-background"
        />
      )}
    </div>
  );
}
