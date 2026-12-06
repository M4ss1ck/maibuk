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

/** A Link in a Text Box, offered by its Item Menu. */
export interface CanvasNodeLink {
  href: string;
  text: string;
  /** Its position among the Links the node shows, in document order. */
  index: number;
}

interface CanvasNodeMenuOptions {
  /** Disables the node's own actions; Link entries still reach the author. */
  isDisabled: boolean;
  links?: CanvasNodeLink[];
  /**
   * The Link under the pointer at the context-menu gesture, set by the node
   * before it opens the menu. Read only for a pointer open: a keyboard or
   * long-press gesture never landed on a Link.
   */
  contextLinkRef?: RefObject<CanvasNodeLink | null>;
  /** Follows a Link from the menu: internal targets navigate, external ones confirm. */
  onOpenLink?: (link: CanvasNodeLink) => void;
  /** A node kind's own actions, listed between Connect and Delete. */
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

/**
 * Long-press (touch) or right click on a Canvas node opens its Item Menu: a
 * right click opens it at the cursor, while a keyboard or touch gesture keeps
 * the node as its anchor. No ⋯ button on every node. A Text Box also lists
 * its Links, the keyboard and touch route to a Link that has no pointer.
 */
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
  // React Flow puts keyboard focus on the `.react-flow__node` wrapper, an
  // ancestor of the element this menu is anchored to. Resolving to that
  // wrapper is what lets the focused node's Commands fire from the keyboard;
  // another node's wrapper never contains the focused element.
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
  // The Link the open gesture pointed at. Cleared for any open that did not
  // come from the pointer, and when the menu closes.
  const [contextLink, setContextLink] = useState<CanvasNodeLink | null>(null);
  // A pointer open replaces the node anchor with a zero-size anchor at the
  // cursor; keyboard and touch keep the node itself.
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
  // Every node kind lists the four stacking actions in its Item Menu. A
  // stacking Command that yields its Default to a Command this node's own
  // actions already carry stays in the menu but gives up its key here: the
  // action in extraActions owns that key. The yield is read from the registry,
  // so the menu never hard-codes the winning Command's id.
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
    // Without an action there is nothing to show: a read-only Text Box with no
    // Links still swallows the browser menu, but opens none of its own.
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

  /** For a gesture the node cannot see itself, such as a right-click inside a Widget frame. */
  const openAt = (point: { x: number; y: number }) => {
    if (actions.length === 0) return;
    // The gesture cannot land on a Link, so no stale Link action carries over.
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
