import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { Node, NodeProps } from "@xyflow/react";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasFlowNodeData } from "@/features/canvas/reactFlowAdapter";
import type { WidgetCanvasNode } from "@/features/canvas/types";
import { widgetTitle } from "@/features/canvas/widget";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import { WIDGET_INIT_MESSAGE, WIDGET_THEME_MESSAGE } from "@/features/canvas/widgetShim";
import { CanvasNodeHandles } from "@/features/canvas/nodes/CanvasNodeHandles";
import { useCanvasNodeMenu } from "@/features/canvas/nodes/CanvasNodeMenu";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";

type WidgetFlowNode = Node<CanvasFlowNodeData, "widget">;

function closeChannel(ref: RefObject<MessageChannel | null>): void {
  const channel = ref.current;
  if (channel === null) return;
  channel.port1.close();
  channel.port2.close();
  ref.current = null;
}

/**
 * A Canvas Widget's inert frame. The author's document runs in an opaque-origin
 * sandbox and gets its theme through the one init handshake; this slice gives it
 * no activation path, and the frame's pointer events stay off.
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
  const nodeMenu = useCanvasNodeMenu(node.id, {
    isDisabled: editorReadOnly || interactivityLocked,
  });

  const tokens = useSandboxThemeTokens();
  // The document is built once per author markup/CSP change; a theme flip only
  // travels over the port, so it never reloads the frame and loses its state.
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const channelRef = useRef<MessageChannel | null>(null);

  const { sandbox, csp } = buildWidgetSandbox(node.permissions);
  const srcDoc = useMemo(
    () => buildWidgetDocument(node.html, csp, tokensRef.current),
    [node.html, csp]
  );

  const onLoad = useCallback(() => {
    closeChannel(channelRef);
    const channel = new MessageChannel();
    channelRef.current = channel;
    frameRef.current?.contentWindow?.postMessage({ kind: WIDGET_INIT_MESSAGE }, "*", [
      channel.port1,
    ]);
  }, []);

  useEffect(() => {
    channelRef.current?.port2.postMessage({ kind: WIDGET_THEME_MESSAGE, tokens });
  }, [tokens]);

  useEffect(() => () => closeChannel(channelRef), []);

  return (
    <div
      ref={nodeMenu.setOwnerRef}
      {...nodeMenu.itemProps}
      className={`group relative rounded-lg text-foreground pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${
        selected ? "ring-2 ring-primary/40" : ""
      }`}
      style={{ width: node.width, height: node.height }}
    >
      <CanvasNodeHandles connectedSides={data.connectedSides} variant="text" selected={selected} />
      {nodeMenu.menu}

      <iframe
        ref={frameRef}
        sandbox={sandbox}
        srcDoc={srcDoc}
        title={widgetTitle(node.html) || t("canvas.widget")}
        tabIndex={-1}
        onLoad={onLoad}
        className="pointer-events-none h-full w-full rounded-lg border border-border"
      />
    </div>
  );
}
