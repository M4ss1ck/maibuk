import { useEffect, useRef, useState } from "react";
import { useFocusVisible } from "react-aria";
import { isFocusVisible } from "react-aria/private/interactions/useFocusVisible";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "@/features/settings/store";
import { PANE_CYCLED_EVENT, PANE_SELECTOR } from "@/lib/arrow-navigation";
import { prefersReducedMotion } from "@/lib/motion";

const SLIDE_MS = 180;
const BADGE_MS = 1500;

const NAVIGATION_KEYS = new Set([
  "Tab",
  "F6",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Shift",
  "Control",
  "Alt",
  "AltGraph",
  "Meta",
  "CapsLock",
]);

function place(frame: HTMLElement, rect: DOMRect): void {
  frame.style.left = `${rect.left}px`;
  frame.style.top = `${rect.top}px`;
  frame.style.width = `${rect.width}px`;
  frame.style.height = `${rect.height}px`;
}

function slide(frame: HTMLElement, from: HTMLElement, to: HTMLElement): void {
  if (typeof frame.animate !== "function" || prefersReducedMotion()) return;
  const fromRect = from.getBoundingClientRect();
  const toRect = to.getBoundingClientRect();
  if (toRect.width === 0 || toRect.height === 0) return;
  place(frame, toRect);
  frame.animate(
    [
      {
        transform: `translate(${fromRect.left - toRect.left}px, ${fromRect.top - toRect.top}px) scale(${fromRect.width / toRect.width}, ${fromRect.height / toRect.height})`,
        opacity: 1,
      },
      { transform: "none", opacity: 1 },
    ],
    { duration: SLIDE_MS, easing: "ease-out" }
  );
}

interface Badge {
  pane: HTMLElement;
  name: string;
}

export function PaneFocusFrame() {
  const { t } = useTranslation();
  const hideKeyboardHints = useSettingsStore((state) => state.hideKeyboardHints);
  const { isFocusVisible: keyboardModality } = useFocusVisible();
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [onResizeHandle, setOnResizeHandle] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [badge, setBadge] = useState<Badge | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      const next = target instanceof Element ? target.closest<HTMLElement>(PANE_SELECTOR) : null;
      const previous = paneRef.current;
      paneRef.current = next;
      setPane(next);
      setDismissed(false);
      setOnResizeHandle(target instanceof Element && target.matches('[role="separator"]'));
      if (previous && next && previous !== next && frameRef.current && isFocusVisible()) {
        slide(frameRef.current, previous, next);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget) return;
      paneRef.current = null;
      setPane(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!NAVIGATION_KEYS.has(event.key)) setDismissed(true);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!pane || !keyboardModality || onResizeHandle || dismissed || !frame) return;
    pane.setAttribute("data-pane-active", "");
    const follow = () => place(frame, pane.getBoundingClientRect());
    follow();
    frame.style.opacity = "1";
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(follow) : null;
    observer?.observe(pane);
    window.addEventListener("resize", follow);
    return () => {
      pane.removeAttribute("data-pane-active");
      frame.style.opacity = "0";
      observer?.disconnect();
      window.removeEventListener("resize", follow);
    };
  }, [pane, keyboardModality, onResizeHandle, dismissed]);

  useEffect(() => {
    if (badge && badge.pane !== pane) setBadge(null);
  }, [badge, pane]);

  useEffect(() => {
    if (hideKeyboardHints) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onCycled = (event: Event) => {
      const cycled = (event as CustomEvent<HTMLElement>).detail;
      const name = cycled?.getAttribute("aria-label");
      if (!name) return;
      setBadge({ pane: cycled, name });
      clearTimeout(timer);
      timer = setTimeout(() => setBadge(null), BADGE_MS);
    };
    document.addEventListener(PANE_CYCLED_EVENT, onCycled);
    return () => {
      document.removeEventListener(PANE_CYCLED_EVENT, onCycled);
      clearTimeout(timer);
      setBadge(null);
    };
  }, [hideKeyboardHints]);

  return (
    <>
      <div
        ref={frameRef}
        aria-hidden="true"
        data-testid="pane-frame"
        style={{ opacity: 0 }}
        className="fixed z-50 pointer-events-none rounded-sm border-2 border-primary/70 origin-top-left"
      />
      {badge && (
        <div
          aria-hidden="true"
          data-testid="pane-badge"
          className="pane-badge-enter fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none rounded-lg bg-primary px-2 py-1 text-xs font-medium text-primary-foreground shadow-md"
        >
          {t("panes.badge", { name: badge.name })}
        </div>
      )}
    </>
  );
}
