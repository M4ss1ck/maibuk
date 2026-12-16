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
import { FocusScope } from "react-aria";
import {
  AppWindow,
  Code,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Play,
  Settings,
} from "lucide-react";
import type { Node, NodeProps } from "@xyflow/react";
import { Button } from "@/components/ui/Button";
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
import { registerBackDismiss } from "@/lib/platform/backDismiss";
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
  const fullscreen = useCanvasStore((state) => state.widgetFullscreenNodeId === node.id);
  const [active, setActive] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const frameMounted = useWidgetFrameMounted(
    {
      x: node.position.x,
      y: node.position.y,
      width: node.width,
      height: node.height,
    },
    fullscreen
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const activate = useCallback(() => {
    if (useCanvasStore.getState().toolMode === "select") setActive(true);
  }, []);
  const deactivate = useCallback(() => {
    setActive(false);
    rootRef.current?.closest<HTMLElement>(".react-flow__node")?.focus();
  }, []);

  const editCodeAction: ItemAction = {
    id: "edit-widget-code",
    label: t("canvas.editWidgetCode"),
    icon: Code,
    commandId: "canvasNode.editWidgetCode",
    onAction: () => {
      useCanvasStore.getState().closeWidgetFullscreen();
      useCanvasStore.getState().openWidgetCode(node.id);
    },
  };
  const settingsAction: ItemAction = {
    id: "widget-settings",
    label: t("canvas.widgetCodeSettings"),
    icon: Settings,
    commandId: "canvasNode.widgetSettings",
    onAction: () => {
      useCanvasStore.getState().closeWidgetFullscreen();
      useCanvasStore.getState().openWidgetCode(node.id, "settings");
    },
  };
  const fullscreenAction: ItemAction = {
    id: "widget-fullscreen",
    label: t(fullscreen ? "canvas.exitWidgetFullscreen" : "canvas.fullscreenWidget"),
    icon: fullscreen ? Minimize2 : Maximize2,
    commandId: "canvasNode.fullscreenWidget",
    onAction: () => {
      const store = useCanvasStore.getState();
      if (store.widgetFullscreenNodeId === node.id) store.closeWidgetFullscreen();
      else store.openWidgetFullscreen(node.id);
    },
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
    fullscreenAction,
    ...(node.live || fullscreen ? [] : [activateAction]),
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

  const interactive = node.live || active || fullscreen;
  const title = widgetTitle(node.html) || t("canvas.widget");
  const tokens = useSandboxThemeTokens();
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const storageRef = useRef(node.storage);
  storageRef.current = node.storage;
  const pendingStorageRef = useRef<Record<string, string> | null>(null);
  const flushStorage = useCallback(() => {
    const bag = pendingStorageRef.current;
    if (bag === null) return;
    useCanvasStore.getState().saveWidgetStorage(node.id, bag);
    pendingStorageRef.current = null;
  }, [node.id]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const channelRef = useRef<MessageChannel | null>(null);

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
  const previewHtml = useCanvasStore((state) =>
    state.widgetHtmlPreview?.nodeId === node.id ? state.widgetHtmlPreview.html : null
  );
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
      const frameFocused = document.activeElement === frameRef.current;
      if (message.kind === WIDGET_ESCAPE_MESSAGE) {
        if (frameFocused) {
          if (useCanvasStore.getState().widgetFullscreenNodeId === node.id)
            useCanvasStore.getState().closeWidgetFullscreen();
          else deactivate();
        }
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

  useEffect(() => {
    if (!active) flushStorage();
  }, [active, flushStorage]);

  const wasFullscreenRef = useRef(fullscreen);
  useEffect(() => {
    const wasFullscreen = wasFullscreenRef.current;
    wasFullscreenRef.current = fullscreen;
    if (fullscreen) {
      setActive(true);
      frameRef.current?.focus();
      return;
    }
    if (wasFullscreen) {
      setActive(false);
      frameRef.current?.blur();
      flushStorage();
      rootRef.current?.closest<HTMLElement>(".react-flow__node")?.focus();
    }
  }, [fullscreen, flushStorage]);

  useEffect(() => {
    if (!fullscreen) return;
    return registerBackDismiss(() => {
      useCanvasStore.getState().closeWidgetFullscreen();
      return true;
    });
  }, [fullscreen]);

  useEffect(() => {
    if (!active || fullscreen) return;
    const onOutsidePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (root !== null && event.target instanceof Node && !root.contains(event.target))
        deactivate();
    };
    document.addEventListener("pointerdown", onOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", onOutsidePointerDown, true);
  }, [active, deactivate, fullscreen]);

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

  useLayoutEffect(() => {
    if (frameMounted) return;
    flushStorage();
    closeChannel(channelRef);
    setActive(false);
  }, [frameMounted, flushStorage]);

  useLayoutEffect(() => () => flushStorage(), [flushStorage]);

  return (
    <FocusScope contain={fullscreen}>
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: role is resolved by the same condition as aria-modal, which Biome cannot infer */}
      <div
        ref={setRootRef}
        {...nodeMenu.itemProps}
        role={fullscreen ? "dialog" : undefined}
        aria-modal={fullscreen ? true : undefined}
        aria-label={fullscreen ? title : undefined}
        data-widget-fullscreen={fullscreen ? "" : undefined}
        className={`group relative flex flex-col text-foreground pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${
          fullscreen ? "" : `rounded-lg ${selected ? "ring-2 ring-primary/40" : ""}`
        }`}
        style={
          fullscreen
            ? { width: "100%", height: "100%" }
            : { width: node.width, height: node.height }
        }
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
          if ((!active && !fullscreen) || event.key !== "Escape") return;
          event.stopPropagation();
          if (useCanvasStore.getState().widgetFullscreenNodeId === node.id)
            useCanvasStore.getState().closeWidgetFullscreen();
          else deactivate();
        }}
      >
        {!fullscreen && (
          <CanvasNodeHandles
            connectedSides={data.connectedSides}
            variant="text"
            selected={selected}
            locked={node.locked === true}
          />
        )}
        {nodeMenu.menu}

        {!interactivityLocked && !fullscreen && (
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
            title={title}
            tabIndex={fullscreen ? 0 : -1}
            onLoad={onLoad}
            onBlur={flushStorage}
            className={`${
              fullscreen || (interactive && !altHeld)
                ? "pointer-events-auto"
                : "pointer-events-none"
            } in-data-canvas-moving:pointer-events-none min-h-0 w-full flex-1 ${
              fullscreen ? "rounded-none border-0 bg-background" : "rounded-lg border border-border"
            }`}
          />
        ) : (
          <div
            role="img"
            aria-label={title}
            className={`flex min-h-0 w-full flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-muted`}
          >
            <AppWindow aria-hidden="true" className="size-4 shrink-0" />
            <span aria-hidden="true" className="truncate">
              {title}
            </span>
          </div>
        )}

        {fullscreen && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] pr-[calc(env(safe-area-inset-right)+0.75rem)] pl-[calc(env(safe-area-inset-left)+0.75rem)]">
            <span className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card/90 px-2.5 py-1 text-sm font-medium text-foreground shadow-sm backdrop-blur-sm">
              <AppWindow className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{title}</span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => useCanvasStore.getState().closeWidgetFullscreen()}
              aria-label={t("canvas.exitWidgetFullscreen")}
              data-command="canvasNode.fullscreenWidget"
              className="pointer-events-auto shrink-0 border border-border bg-card/90 shadow-sm backdrop-blur-sm"
            >
              <Minimize2 className="size-4" aria-hidden="true" />
              <span className="hidden @sm:inline">{t("canvas.exitWidgetFullscreen")}</span>
            </Button>
          </div>
        )}

        {!fullscreen && hasUnseenErrors && (
          <div
            role="img"
            aria-label={t("canvas.widgetHasErrors")}
            className="pointer-events-none absolute -right-1 -top-1 z-10 size-3 rounded-full bg-destructive ring-2 ring-background"
          />
        )}
      </div>
    </FocusScope>
  );
}
