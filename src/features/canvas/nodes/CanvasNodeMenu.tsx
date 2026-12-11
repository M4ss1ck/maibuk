import { useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  Copy,
  ExternalLink,
  Lock,
  LockOpen,
  SendToBack,
  Spline,
  Trash2,
} from "lucide-react";
import { ItemActionsPopover } from "@/components/ui";
import type { ItemAction } from "@/components/ui";
import { copyLinkToClipboard } from "@/components/editor/LinkClickHandler";
import { useItemContextMenu } from "@/hooks/useItemContextMenu";
import { useItemCommands } from "@/hooks/useItemCommands";
import { usePluginItemMenuActions } from "@/hooks/usePluginItemMenuActions";
import { useCanvasStore } from "@/features/canvas/store";
import type { CanvasNode } from "@/features/canvas/types";
import { COMMANDS, isCoreCommandId, type CommandDef } from "@/lib/shortcut-registry";

export interface CanvasNodeLink {
  href: string;
  text: string;
  index: number;
}

interface CanvasNodeMenuOptions {
  isDisabled: boolean;
  links?: CanvasNodeLink[];
  contextLinkRef?: RefObject<CanvasNodeLink | null>;
  onOpenLink?: (link: CanvasNodeLink) => void;
  extraActions?: ItemAction[];
}

function linkActions(
  t: TFunction,
  links: CanvasNodeLink[],
  contextLink: CanvasNodeLink | null,
  onOpenLink: NonNullable<CanvasNodeMenuOptions["onOpenLink"]>
): ItemAction[] {
  if (contextLink) {
    return [
      // command-exempt: opening a Link is a navigation, not a bindable Command.
      {
        id: "link-open",
        label: t("editor.openLink"),
        icon: ExternalLink,
        onAction: () => onOpenLink(contextLink),
      },
      // command-exempt: copying a Link's URL is a navigation aid, not a Command.
      {
        id: "link-copy",
        label: t("editor.copyUrl"),
        icon: Copy,
        onAction: () => void copyLinkToClipboard(contextLink.href, t),
      },
    ];
  }

  if (links.length === 1) {
    return [
      // command-exempt: opening a Link is a navigation, not a bindable Command.
      {
        id: "link-open-0",
        label: t("editor.openLink"),
        icon: ExternalLink,
        onAction: () => onOpenLink(links[0]),
      },
    ];
  }

  // command-exempt: opening a Link is a navigation, not a bindable Command.
  return links.map((link, position) => ({
    id: `link-open-${position}`,
    label: t("canvas.openLinkNamed", { text: link.text }),
    icon: ExternalLink,
    onAction: () => onOpenLink(link),
  }));
}

export function useCanvasNodeMenu(
  node: CanvasNode,
  {
    isDisabled,
    links = [],
    contextLinkRef,
    onOpenLink = () => undefined,
    extraActions = [],
  }: CanvasNodeMenuOptions
) {
  const { t } = useTranslation();
  const nodeId = node.id;
  const locked = node.locked === true;
  const anchorRef = useRef<HTMLDivElement>(null);
  const commandFocusRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        const anchor = anchorRef.current;
        return anchor?.closest<HTMLElement>(".react-flow__node") ?? anchor;
      },
    }),
    []
  );
  const [isOpen, setIsOpen] = useState(false);
  const [contextLink, setContextLink] = useState<CanvasNodeLink | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const cursorAnchorRef = useRef<HTMLSpanElement>(null);
  const selectNode = useCanvasStore((state) => state.selectNode);
  const removeNode = useCanvasStore((state) => state.removeNode);
  const toggleNodeLock = useCanvasStore((state) => state.toggleNodeLock);
  const duplicateNode = useCanvasStore((state) => state.duplicateNode);
  const reorderNode = useCanvasStore((state) => state.reorderNode);
  const openConnectPicker = useCanvasStore((state) => state.openConnectPicker);
  const buildPluginActions = usePluginItemMenuActions("canvasNode");
  const openMenu = (link: CanvasNodeLink | null, at: { x: number; y: number } | null) => {
    setContextLink(link);
    setCursor(at);
    selectNode(nodeId);
    setIsOpen(true);
  };
  const stackingDefaults: ItemAction[] = [
    {
      id: "bring-forward",
      label: t("canvas.bringForward"),
      icon: ArrowUp,
      commandId: "canvasNode.bringForward",
      onAction: () => reorderNode(nodeId, "forward"),
    },
    {
      id: "send-backward",
      label: t("canvas.sendBackward"),
      icon: ArrowDown,
      commandId: "canvasNode.sendBackward",
      onAction: () => reorderNode(nodeId, "backward"),
    },
    {
      id: "bring-to-front",
      label: t("canvas.bringToFront"),
      icon: BringToFront,
      commandId: "canvasNode.bringToFront",
      onAction: () => reorderNode(nodeId, "front"),
    },
    {
      id: "send-to-back",
      label: t("canvas.sendToBack"),
      icon: SendToBack,
      commandId: "canvasNode.sendToBack",
      onAction: () => reorderNode(nodeId, "back"),
    },
  ];
  const stackingActions = stackingDefaults.map((action) => {
    const commandId = action.commandId;
    if (!commandId || !isCoreCommandId(commandId)) return action;
    const definition: CommandDef = COMMANDS[commandId];
    const yieldsTo = definition.yieldsTo ?? [];
    return extraActions.some(
      (candidate) => candidate.commandId && yieldsTo.includes(candidate.commandId)
    )
      ? { ...action, commandId: undefined }
      : action;
  });
  const nodeActions: ItemAction[] = [
    {
      id: "connect",
      label: t("canvas.connectTo"),
      icon: Spline,
      commandId: "canvasNode.connect",
      onAction: () => openConnectPicker(nodeId),
    },
    ...extraActions,
    {
      id: "lock",
      label: t(locked ? "canvas.unlockItem" : "canvas.lockItem"),
      icon: locked ? LockOpen : Lock,
      commandId: "canvasNode.toggleLock",
      onAction: () => toggleNodeLock(nodeId),
    },
    {
      id: "duplicate",
      label: t("canvas.duplicateItem"),
      icon: Copy,
      commandId: "canvasNode.duplicate",
      onAction: () => duplicateNode(nodeId),
    },
    ...stackingActions,
    ...(locked
      ? []
      : [
          {
            id: "delete",
            label: t("common.delete"),
            icon: Trash2,
            isDestructive: true,
            commandId: "canvasNode.delete" as const,
            onAction: () => removeNode(nodeId),
          },
        ]),
    ...buildPluginActions({ kind: "canvasNode", id: nodeId }),
  ];
  const actions = [
    ...linkActions(t, links, contextLink, onOpenLink),
    ...(isDisabled ? [] : nodeActions),
  ];
  const { itemProps, setOwnerRef } = useItemContextMenu({
    isDisabled: actions.length === 0,
    anchorRef,
    onOpen: (source, at) => {
      openMenu(
        source === "pointer" ? (contextLinkRef?.current ?? null) : null,
        source === "pointer" ? (at ?? null) : null
      );
    },
  });
  useItemCommands(commandFocusRef, actions, { enabled: !isDisabled });

  const openAt = (point: { x: number; y: number }) => {
    if (actions.length === 0) return;
    openMenu(null, point);
  };

  const menu = (
    <>
      {cursor &&
        createPortal(
          <span
            ref={cursorAnchorRef}
            aria-hidden="true"
            style={{
              position: "fixed",
              left: cursor.x,
              top: cursor.y,
              width: 0,
              height: 0,
              pointerEvents: "none",
            }}
          />,
          document.body
        )}
      <ItemActionsPopover
        triggerRef={cursor ? cursorAnchorRef : anchorRef}
        label={t("canvas.nodeActions")}
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            setContextLink(null);
            setCursor(null);
          }
        }}
        actions={actions}
      />
    </>
  );

  return { anchorRef, setOwnerRef, itemProps, menu, openAt };
}
