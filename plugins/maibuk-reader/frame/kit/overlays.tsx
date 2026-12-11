/** @jsxImportSource preact */

import {
  type ComponentChildren,
  Fragment,
  createPortal,
  type RefObject,
  type TargetedKeyboardEvent,
} from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useLayoutMode } from "../use-layout-mode";
import { Button } from "./controls";
import { Icon, type IconName } from "./icons";

interface Layer {
  onEscape: () => void;
  modal: boolean;
  element: () => HTMLElement | null;
  trigger: () => HTMLElement | null;
}

const layers: Layer[] = [];

let listening = false;

function topLayer(): Layer | undefined {
  return layers[layers.length - 1];
}

function topModalLayer(): Layer | undefined {
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (layer.modal) return layer;
  }
  return undefined;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
  "details > summary:first-of-type",
].join(",");

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") {
    return false;
  }
  const style = window.getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden";
}

function focusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
}

function focusFirst(root: HTMLElement): void {
  if (!document.hasFocus()) window.focus();
  const items = focusable(root);
  const first = items.find((item) => item.hasAttribute("data-autofocus")) ?? items[0];
  if (first) first.focus();
  else root.focus();
}

function trapTab(event: KeyboardEvent, root: HTMLElement): boolean {
  const items = focusable(root);
  if (items.length === 0) {
    root.focus();
    return true;
  }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const index = active === null ? -1 : items.indexOf(active);
  if (event.shiftKey) {
    if (index <= 0) {
      items[items.length - 1].focus();
      return true;
    }
    return false;
  }
  if (index === -1 || index === items.length - 1) {
    items[0].focus();
    return true;
  }
  return false;
}

function handleKeyDown(event: KeyboardEvent): void {
  const top = topLayer();
  if (!top) return;

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopImmediatePropagation();
    top.onEscape();
    return;
  }

  if (event.key === "Tab") {
    const modal = topModalLayer();
    const element = modal?.element();
    if (modal && element && trapTab(event, element)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
}

function holds(element: HTMLElement | null, target: Node): boolean {
  return element?.contains(target) ?? false;
}

function handlePointerDown(event: PointerEvent): void {
  const target = event.target;
  if (!(target instanceof Node)) return;
  for (const layer of layers.slice().reverse()) {
    if (layer.modal || holds(layer.element(), target) || holds(layer.trigger(), target)) return;
    layer.onEscape();
  }
}

function pushLayer(layer: Layer): void {
  layers.push(layer);
  if (listening) return;
  document.addEventListener("keydown", handleKeyDown, true);
  document.addEventListener("pointerdown", handlePointerDown, true);
  listening = true;
}

function removeLayer(layer: Layer): void {
  const index = layers.indexOf(layer);
  if (index !== -1) layers.splice(index, 1);
  if (layers.length === 0 && listening) {
    document.removeEventListener("keydown", handleKeyDown, true);
    document.removeEventListener("pointerdown", handlePointerDown, true);
    listening = false;
  }
}

interface UseLayerOptions {
  active: boolean;
  onEscape: () => void;
  modal: boolean;
  focusFirstControl?: boolean;
  triggerRef?: RefObject<HTMLElement | null>;
}

interface LayerHandle {
  ref: RefObject<HTMLDivElement | null>;
  nested: boolean;
}

export function useLayer({
  active,
  onEscape,
  modal,
  focusFirstControl = true,
  triggerRef,
}: UseLayerOptions): LayerHandle {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const previous = useRef<HTMLElement | null>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const triggerRefRef = useRef(triggerRef);
  triggerRefRef.current = triggerRef;
  const [nested, setNested] = useState(false);

  useLayoutEffect(() => {
    if (!active) return;
    setNested(!modal && layers.some((layer) => layer.modal));
    const element = elementRef.current;
    previous.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const layer: Layer = {
      onEscape: () => escapeRef.current(),
      modal,
      element: () => elementRef.current,
      trigger: () => triggerRefRef.current?.current ?? previous.current,
    };
    pushLayer(layer);
    if (focusFirstControl && element) focusFirst(element);
    return () => {
      removeLayer(layer);
      const focused = document.activeElement;
      const lost = focused === null || focused === document.body;
      if (!lost && !element?.contains(focused)) return;
      const target = previous.current;
      if (target?.isConnected) target.focus();
    };
  }, [active, modal, focusFirstControl]);

  return { ref: elementRef, nested };
}

let overlayId = 0;

export function useOverlayId(): string {
  const id = useRef<string | null>(null);
  if (id.current === null) {
    overlayId += 1;
    id.current = `kit-overlay-${overlayId}`;
  }
  return id.current;
}

function usePosition(
  layerRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
  active: boolean
): void {
  useLayoutEffect(() => {
    if (!active) return;
    const update = () => {
      const layer = layerRef.current;
      const anchor = anchorRef.current;
      if (!layer || !anchor) return;
      const anchorRect = anchor.getBoundingClientRect();
      const size = layer.getBoundingClientRect();
      const margin = 8;
      const maxLeft = Math.max(margin, window.innerWidth - size.width - margin);
      const maxTop = Math.max(margin, window.innerHeight - size.height - margin);
      const left = Math.min(Math.max(anchorRect.left, margin), maxLeft);
      const top = Math.min(Math.max(anchorRect.bottom + margin, margin), maxTop);
      layer.style.left = `${left}px`;
      layer.style.top = `${top}px`;
    };
    update();
    const frameWindow = window;
    frameWindow.addEventListener("resize", update);
    frameWindow.addEventListener("scroll", update, true);
    return () => {
      frameWindow.removeEventListener("resize", update);
      frameWindow.removeEventListener("scroll", update, true);
    };
  }, [active, layerRef, anchorRef]);
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  doneLabel?: string;
  titleHidden?: boolean;
  role?: "dialog" | "alertdialog";
  actions?: ComponentChildren;
  footer?: ComponentChildren;
  children?: ComponentChildren;
  class?: string;
}

export function Sheet({
  open,
  onClose,
  title,
  doneLabel,
  titleHidden = false,
  role = "dialog",
  actions,
  footer,
  children,
  class: extra,
}: SheetProps) {
  const { mode } = useLayoutMode();
  const active = open && mode === "narrow";
  const titleId = useOverlayId();
  const { ref: layerRef } = useLayer({ active, onEscape: onClose, modal: true });

  if (!active) return null;

  return createPortal(
    <div class={`kit-layer kit-layer--sheet ${extra ?? ""}`.trim()}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a scrim tap is the pointer shortcut for Escape, which the layer stack handles. */}
      <div class="kit-scrim" onClick={onClose} />
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-modal is valid on both dialog and alertdialog. */}
      <div
        ref={layerRef}
        class="kit-sheet"
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div class="kit-sheet__grab" aria-hidden="true" />
        <div
          class={
            titleHidden && doneLabel === undefined
              ? "kit-sheet__header kit-sheet__header--bare"
              : "kit-sheet__header"
          }
        >
          <h2
            id={titleId}
            class={titleHidden ? "kit-sheet__title kit-visually-hidden" : "kit-sheet__title"}
          >
            {title}
          </h2>
          {actions}
          {doneLabel === undefined ? null : (
            <Button variant={actions === undefined ? "ghost" : "primary"} onClick={onClose}>
              {doneLabel}
            </Button>
          )}
        </div>
        <div class="kit-sheet__body">{children}</div>
        {footer === undefined ? null : <div class="kit-sheet__footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  role?: "dialog" | "alertdialog";
  children?: ComponentChildren;
  actions?: ComponentChildren;
  class?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  role = "dialog",
  children,
  actions,
  class: extra,
}: DialogProps) {
  const { mode } = useLayoutMode();
  const active = open && mode === "wide";
  const titleId = useOverlayId();
  const { ref: layerRef } = useLayer({ active, onEscape: onClose, modal: true });

  if (!active) return null;

  return createPortal(
    <div class={`kit-layer kit-layer--dialog ${extra ?? ""}`.trim()}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a scrim tap is the pointer shortcut for Escape, which the layer stack handles. */}
      <div class="kit-scrim" onClick={onClose} />
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: aria-modal is valid on both dialog and alertdialog. */}
      <div
        ref={layerRef}
        class="kit-dialog"
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} class="kit-dialog__title">
          {title}
        </h2>
        <div class="kit-dialog__body">{children}</div>
        {actions ? <div class="kit-dialog__actions">{actions}</div> : null}
      </div>
    </div>,
    document.body
  );
}

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLElement | null>;
  label: string;
  children?: ComponentChildren;
  class?: string;
}

export function Popover({
  open,
  onClose,
  triggerRef,
  label,
  children,
  class: extra,
}: PopoverProps) {
  const { mode } = useLayoutMode();
  const active = open && mode === "wide";
  const labelId = useOverlayId();
  const { ref: layerRef, nested } = useLayer({
    active,
    onEscape: onClose,
    modal: false,
    triggerRef,
  });
  usePosition(layerRef, triggerRef, active);

  if (!active) return null;

  return createPortal(
    <div
      ref={layerRef}
      class={`kit-popover ${nested ? "kit-popover--nested" : ""} ${extra ?? ""}`.trim()}
      role="dialog"
      aria-labelledby={labelId}
      tabIndex={-1}
    >
      <span id={labelId} class="kit-visually-hidden">
        {label}
      </span>
      {children}
    </div>,
    document.body
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  groupStart?: boolean;
  checked?: boolean;
  detail?: string;
  section?: string;
}

export interface MenuProps {
  open: boolean;
  onClose: () => void;
  label: string;
  items: ReadonlyArray<MenuItem>;
  onSelect: (id: string) => void;
  header?: ComponentChildren;
  inline?: boolean;
  slots?: Readonly<Record<string, ComponentChildren>>;
  class?: string;
}

function groupRows(
  items: ReadonlyArray<MenuItem>
): Array<{ section: string | undefined; indices: number[] }> {
  const groups: Array<{ section: string | undefined; indices: number[] }> = [];
  items.forEach((item, index) => {
    const last = groups[groups.length - 1];
    if (last !== undefined && item.section !== undefined && last.section === item.section) {
      last.indices.push(index);
    } else {
      groups.push({ section: item.section, indices: [index] });
    }
  });
  return groups;
}

function firstEnabled(items: ReadonlyArray<MenuItem>): number {
  const index = items.findIndex((item) => !item.disabled);
  return index === -1 ? 0 : index;
}

function nextEnabled(items: ReadonlyArray<MenuItem>, from: number, delta: number): number {
  const count = items.length;
  if (count === 0) return 0;
  for (let step = 1; step <= count; step += 1) {
    const index = (((from + delta * step) % count) + count) % count;
    if (!items[index].disabled) return index;
  }
  return from;
}

export function Menu({
  open,
  onClose,
  label,
  items,
  onSelect,
  header,
  inline = false,
  slots,
  class: extra,
}: MenuProps) {
  const { target } = useLayoutMode();
  const { ref: layerRef, nested } = useLayer({
    active: open && !inline,
    onEscape: onClose,
    modal: false,
    focusFirstControl: false,
  });
  const anchorRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const search = useRef({ text: "", at: 0 });
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [active, setActive] = useState(() => firstEnabled(items));
  const activeRef = useRef(active);
  activeRef.current = active;

  useLayoutEffect(() => {
    if (!open) {
      anchorRef.current = null;
      return;
    }
    if (anchorRef.current === null) {
      anchorRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, [open]);

  usePosition(layerRef, anchorRef, open && !inline);

  const keyed = useRef(false);
  useEffect(() => {
    if (!open) {
      keyed.current = false;
      return;
    }
    if (keyed.current) return;
    const index = firstEnabled(itemsRef.current);
    activeRef.current = index;
    setActive(index);
    itemRefs.current[index]?.focus();
  }, [open]);

  const moveTo = (index: number) => {
    keyed.current = true;
    activeRef.current = index;
    setActive(index);
    itemRefs.current[index]?.focus();
  };

  const select = (index: number) => {
    const item = items[index];
    if (!item || item.disabled) return;
    onSelect(item.id);
    if (item.checked === undefined) onClose();
  };

  const typeAhead = (character: string) => {
    const now = Date.now();
    const previous = now - search.current.at > 500 ? "" : search.current.text;
    const text = `${previous}${character}`.toLowerCase();
    search.current = { text, at: now };
    const count = items.length;
    for (let step = 1; step <= count; step += 1) {
      const index = (activeRef.current + step) % count;
      const item = items[index];
      if (!item.disabled && item.label.toLowerCase().startsWith(text)) {
        moveTo(index);
        return;
      }
    }
  };

  const onKeyDown = (event: TargetedKeyboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains("kit-menu__item")) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveTo(nextEnabled(items, activeRef.current, 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        moveTo(nextEnabled(items, activeRef.current, -1));
        break;
      case "Home":
        event.preventDefault();
        moveTo(firstEnabled(items));
        break;
      case "End": {
        event.preventDefault();
        let index = items.length - 1;
        while (index > 0 && items[index].disabled) index -= 1;
        moveTo(index);
        break;
      }
      case "Enter":
      case " ":
        event.preventDefault();
        select(activeRef.current);
        break;
      default:
        if (event.key.length === 1 && event.key !== " ") {
          event.preventDefault();
          typeAhead(event.key);
        }
        break;
    }
  };

  if (!open) return null;

  const row = (item: MenuItem, index: number) => {
    const checkbox = item.checked !== undefined;
    return (
      <Fragment key={item.id}>
        {slots?.[item.id] ?? null}
        {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is menuitemcheckbox whenever aria-checked is set. */}
        <button
          ref={(node) => {
            itemRefs.current[index] = node;
          }}
          type="button"
          role={checkbox ? "menuitemcheckbox" : "menuitem"}
          aria-checked={checkbox ? item.checked : undefined}
          class={`kit-menu__item${item.destructive ? " kit-menu__item--destructive" : ""}${
            item.groupStart ? " kit-menu__item--group-start" : ""
          }`}
          tabIndex={index === active && !item.disabled ? 0 : -1}
          disabled={item.disabled}
          style={{ height: `${target}px` }}
          onClick={() => select(index)}
        >
          {checkbox ? (
            <span
              class={item.checked ? "kit-menu__check kit-menu__check--on" : "kit-menu__check"}
              aria-hidden="true"
            >
              {item.checked ? <Icon name="check" /> : null}
            </span>
          ) : item.icon ? (
            <Icon name={item.icon} />
          ) : null}
          <span class="kit-menu__label">{item.label}</span>
          {item.detail ? <span class="kit-menu__detail">{item.detail}</span> : null}
          {item.shortcut ? <span class="kit-menu__shortcut">{item.shortcut}</span> : null}
        </button>
      </Fragment>
    );
  };

  const modifier = inline ? "kit-menu--inline" : nested ? "kit-menu--nested" : "";
  const menu = (
    <div
      ref={layerRef}
      class={`kit-menu ${modifier} ${extra ?? ""}`.trim()}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {header ?? null}
      {groupRows(items).map((group) => {
        const rows = group.indices.map((index) => row(items[index], index));
        if (group.section === undefined) return rows;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a menu's group must be role=group; a fieldset is a form part.
          <div key={`section-${group.indices[0]}`} role="group" aria-label={group.section}>
            <p class="kit-menu__section" aria-hidden="true">
              {group.section}
            </p>
            {rows}
          </div>
        );
      })}
    </div>
  );

  return inline ? menu : createPortal(menu, document.body);
}

export interface ResponsiveLayerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  role?: "dialog" | "alertdialog";
  actions?: ComponentChildren;
  doneLabel?: string;
  doneVariant?: "primary" | "ghost";
  sheet?: Pick<SheetProps, "doneLabel" | "titleHidden" | "footer"> & { end?: ComponentChildren };
  children?: ComponentChildren;
  class?: string;
}

export function ResponsiveLayer({
  open,
  onClose,
  title,
  role,
  actions,
  doneLabel,
  doneVariant = "ghost",
  sheet,
  children,
  class: extra,
}: ResponsiveLayerProps) {
  const closing =
    doneLabel === undefined ? undefined : (
      <Button variant={doneVariant} onClick={onClose}>
        {doneLabel}
      </Button>
    );
  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        role={role}
        actions={actions ?? closing}
        class={extra}
      >
        {children}
      </Dialog>
      <Sheet
        open={open}
        onClose={onClose}
        title={title}
        role={role}
        doneLabel={sheet !== undefined && "doneLabel" in sheet ? sheet.doneLabel : doneLabel}
        titleHidden={sheet?.titleHidden}
        footer={sheet?.footer}
        class={extra}
      >
        {children}
        {sheet?.end}
      </Sheet>
    </>
  );
}
