import {
  useEffect,
  useId,
  useRef,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react";
import { useInteractOutside } from "react-aria";
import {
  Button,
  Keyboard,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  SubmenuTrigger,
} from "react-aria-components";
import { Check, ChevronRight, MoreHorizontal } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { KeyboardShortcut } from "@/components/ui/KeyboardShortcut";
import { useCommandHint } from "@/lib/command-keys";
import type { CommandId } from "@/lib/shortcut-registry";

export interface ItemAction {
  id: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  isDestructive?: boolean;
  isDisabled?: boolean;
  isCurrent?: boolean;
  swatch?: string;
  onAction?: () => void;
  children?: ItemAction[];
  commandId?: CommandId;
}

interface ItemActionsMenuProps {
  label: string;
  actions: ItemAction[];
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  className?: string;
  anchorRef?: RefObject<Element | null>;
  placement?: "bottom end" | "right top";
}

const POPOVER_CLASS =
  "z-50 min-w-44 max-w-72 overflow-auto rounded-lg border border-border bg-card py-1 shadow-lg focus:outline-none";

function belongsToItemMenu(target: EventTarget | null, ownerId: string) {
  return (
    target instanceof Element &&
    target.closest("[data-item-menu-owner]")?.getAttribute("data-item-menu-owner") === ownerId
  );
}

function useItemMenuDismissal(isOpen: boolean, onOpenChange: (isOpen: boolean) => void) {
  const menuRef = useRef<HTMLDivElement>(null);
  const ownerId = useId();
  const onCloseRef = useRef(onOpenChange);
  onCloseRef.current = onOpenChange;

  useInteractOutside({
    ref: menuRef,
    isDisabled: !isOpen,
    onInteractOutside: (event) => {
      if (!belongsToItemMenu(event.target, ownerId)) onCloseRef.current(false);
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    const document = menuRef.current?.ownerDocument;
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 2) return;
      if (belongsToItemMenu(event.target, ownerId)) return;
      onCloseRef.current(false);
    };
    document?.addEventListener("pointerdown", onPointerDown, true);
    return () => document?.removeEventListener("pointerdown", onPointerDown, true);
  }, [isOpen, ownerId]);

  return { menuRef, ownerId };
}

function itemClass(action: ItemAction) {
  const tone = action.isDestructive ? "text-destructive" : "text-foreground";
  return `flex cursor-pointer items-center gap-2 whitespace-nowrap px-3 py-1.5 pointer-coarse:py-2.5 text-sm ${tone} outline-none data-focused:bg-muted data-disabled:cursor-default data-disabled:opacity-50`;
}

function ActionShortcut({ hint }: { hint: ReturnType<typeof useCommandHint> }) {
  if (!hint) return null;
  return (
    <Keyboard className="ml-4 font-sans">
      <KeyboardShortcut shortcut={hint.formatted} alwaysVisible />
    </Keyboard>
  );
}

function ActionMenuItem({
  action,
  className,
  children,
}: {
  action: ItemAction;
  className: string;
  children: (hint: ReturnType<typeof useCommandHint>) => ReactNode;
}) {
  const hint = useCommandHint(action.commandId);
  return (
    <MenuItem id={action.id} textValue={action.label} className={className}>
      {children(hint)}
    </MenuItem>
  );
}

function ActionItems({
  actions,
  label,
  autoFocus,
  onClose,
  onChosen,
  ownerId,
}: {
  actions: ItemAction[];
  label: string;
  autoFocus?: boolean;
  onClose?: () => void;
  onChosen?: () => void;
  ownerId: string;
}) {
  return (
    <Menu
      aria-label={label}
      autoFocus={autoFocus ? "first" : undefined}
      onClose={onClose}
      className="outline-none"
      disabledKeys={actions.filter((action) => action.isDisabled).map((action) => action.id)}
      onAction={(key) => {
        actions.find((action) => action.id === key)?.onAction?.();
        onChosen?.();
      }}
    >
      {actions.map((action) => {
        const Icon = action.icon;
        const content = (
          <>
            {Icon ? (
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : action.isCurrent !== undefined ? (
              <Check
                className={`h-4 w-4 shrink-0 ${action.isCurrent ? "opacity-100" : "opacity-0"}`}
                aria-hidden="true"
              />
            ) : null}
            {action.swatch && (
              <span
                className="size-4 shrink-0 rounded border border-border"
                style={{ backgroundColor: action.swatch }}
                aria-hidden="true"
              />
            )}
            <span className="min-w-0 flex-1 truncate">{action.label}</span>
            {action.children && <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </>
        );

        if (action.children) {
          return (
            <SubmenuTrigger key={action.id}>
              <MenuItem id={action.id} textValue={action.label} className={itemClass(action)}>
                {content}
              </MenuItem>
              <Popover
                isNonModal
                data-item-menu-owner={ownerId}
                className={`${POPOVER_CLASS} max-h-72`}
              >
                <ActionItems
                  actions={action.children}
                  label={action.label}
                  ownerId={ownerId}
                  onChosen={onChosen}
                />
              </Popover>
            </SubmenuTrigger>
          );
        }

        return (
          <ActionMenuItem key={action.id} action={action} className={itemClass(action)}>
            {(hint) => (
              <>
                {content}
                <ActionShortcut hint={hint} />
              </>
            )}
          </ActionMenuItem>
        );
      })}
    </Menu>
  );
}

export function ItemActionsPopover({
  triggerRef,
  label,
  actions,
  isOpen,
  onOpenChange,
}: Omit<ItemActionsMenuProps, "className" | "anchorRef" | "placement"> & {
  triggerRef: RefObject<Element | null>;
}) {
  const { menuRef, ownerId } = useItemMenuDismissal(isOpen, onOpenChange);
  return (
    <Popover
      ref={menuRef}
      data-item-menu-owner={ownerId}
      isNonModal
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      className={POPOVER_CLASS}
    >
      <ActionItems
        actions={actions}
        label={label}
        ownerId={ownerId}
        autoFocus
        onClose={() => onOpenChange(false)}
        onChosen={() => onOpenChange(false)}
      />
    </Popover>
  );
}

export function ItemActionsMenu({
  label,
  actions,
  isOpen,
  onOpenChange,
  className = "",
  anchorRef,
  placement = "bottom end",
}: ItemActionsMenuProps) {
  const { menuRef, ownerId } = useItemMenuDismissal(isOpen, onOpenChange);
  return (
    <MenuTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Tooltip content={label}>
        <Button
          aria-label={label}
          data-item-actions=""
          data-item-menu-owner={ownerId}
          className={`shrink-0 items-center justify-center rounded p-1 pointer-coarse:p-1.5 pointer-coarse:min-h-10 pointer-coarse:min-w-10 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-pressed:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </Tooltip>
      <Popover
        ref={menuRef}
        data-item-menu-owner={ownerId}
        isNonModal
        triggerRef={anchorRef}
        shouldCloseOnInteractOutside={(element) => !belongsToItemMenu(element, ownerId)}
        placement={placement}
        className={POPOVER_CLASS}
      >
        <ActionItems actions={actions} label={label} ownerId={ownerId} />
      </Popover>
    </MenuTrigger>
  );
}
