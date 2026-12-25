import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ItemActionsPopover, type ItemAction } from "@/components/ui/ItemActionsMenu";
import type { DesignEditor, DesignTool } from "@/features/design/editor/design-editor";
import type { DesignLayer } from "@/features/design/scene/model";
import { useItemContextMenu, type ItemMenuOpenSource } from "@/hooks/useItemContextMenu";

const DRAG_SLOP_PX = 8;

export interface StageMenuOptions {
  label: (layer: DesignLayer | null) => string;
  actions: (layer: DesignLayer | null) => ItemAction[];
  onOpenChange?: (open: boolean) => void;
}

interface StageMenuProps {
  editor: DesignEditor | null;
  tool: DesignTool;
  menu?: StageMenuOptions;
  children: ReactNode;
}

interface Press {
  x: number;
  y: number;
  layerId: string | null;
  strayed: boolean;
}

export function StageMenu({ editor, tool, menu, children }: StageMenuProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const press = useRef<Press | null>(null);
  const [open, setOpen] = useState<{ x: number; y: number; layerId: string | null } | null>(null);

  const openAt = (x: number, y: number, layerId: string | null) => {
    const frame = hostRef.current?.getBoundingClientRect();
    if (!frame) return;
    setOpen({ x: x - frame.left, y: y - frame.top, layerId });
    menu?.onOpenChange?.(true);
  };

  const onOpen = (source: ItemMenuOpenSource) => {
    const from = press.current;
    if (source === "keyboard") {
      const layerId = editor?.getSnapshot().selectedId ?? null;
      const target =
        [...(hostRef.current?.querySelectorAll("[data-layer-id]") ?? [])].find(
          (node) => node.getAttribute("data-layer-id") === layerId
        ) ?? hostRef.current;
      const box = target?.getBoundingClientRect();
      if (box) openAt(box.left + box.width / 2, box.top + box.height / 2, layerId);
      return;
    }
    if (from === null) return;
    if (source === "long-press" && (from.strayed || tool !== "select")) return;
    editor?.dispatch({ type: "select", id: from.layerId });
    openAt(from.x, from.y, from.layerId);
  };

  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen,
    isDisabled: menu === undefined,
    anchorRef: hostRef,
  });

  const onPointerDownCapture = (event: PointerEvent<HTMLElement>) => {
    itemProps.onPointerDownCapture(event);
    if (event.pointerType === "touch" && !event.isPrimary && press.current !== null) {
      press.current.strayed = true;
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const grip = target?.closest("[data-cover-handle-hit], [data-bend-handle]");
    press.current = {
      x: event.clientX,
      y: event.clientY,
      layerId: grip
        ? (editor?.getSnapshot().selectedId ?? null)
        : (target?.closest("[data-layer-id]")?.getAttribute("data-layer-id") ?? null),
      strayed: false,
    };
  };

  const layer =
    open === null
      ? null
      : (editor?.getSnapshot().scene.layers.find((entry) => entry.id === open.layerId) ?? null);

  return (
    <div
      ref={setOwnerRef}
      {...itemProps}
      onPointerDownCapture={onPointerDownCapture}
      onPointerMoveCapture={(event) => {
        const from = press.current;
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_SLOP_PX) {
          from.strayed = true;
        }
      }}
      className="relative h-full w-full pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
    >
      {children}
      <span
        ref={anchorRef}
        aria-hidden="true"
        className="pointer-events-none absolute size-px"
        style={{ left: open?.x ?? 0, top: open?.y ?? 0 }}
      />
      {menu && open && (
        <ItemActionsPopover
          triggerRef={anchorRef}
          label={menu.label(layer)}
          actions={menu.actions(layer)}
          isOpen
          onOpenChange={(next) => {
            if (next) return;
            setOpen(null);
            menu.onOpenChange?.(false);
          }}
        />
      )}
    </div>
  );
}
