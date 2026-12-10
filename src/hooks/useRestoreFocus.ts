import { useEffect, useRef } from "react";

function canTakeFocus(target: HTMLElement | null): target is HTMLElement {
  return !!target?.isConnected && target !== document.body && !target.matches(":disabled");
}

export function useRestoreFocus(
  isOpen: boolean,
  {
    skipWhenDialogFocused = false,
    onlyFromBody = false,
    getTarget,
  }: {
    skipWhenDialogFocused?: boolean;
    onlyFromBody?: boolean;
    getTarget?: () => HTMLElement | null;
  } = {}
): void {
  const targetRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const openedRef = useRef(false);
  const skipRef = useRef(skipWhenDialogFocused);
  skipRef.current = skipWhenDialogFocused;
  const onlyFromBodyRef = useRef(onlyFromBody);
  onlyFromBodyRef.current = onlyFromBody;
  const getTargetRef = useRef(getTarget);
  getTargetRef.current = getTarget;

  if (isOpen && !wasOpenRef.current && typeof document !== "undefined") {
    const provided = getTargetRef.current?.() ?? null;
    const activeElement = document.activeElement;
    targetRef.current = provided ?? (activeElement instanceof HTMLElement ? activeElement : null);
    openedRef.current = true;
  }
  wasOpenRef.current = isOpen;

  const restoreRef = useRef(() => {});
  restoreRef.current = () => {
    if (!openedRef.current) {
      targetRef.current = null;
      return;
    }
    openedRef.current = false;
    let target = targetRef.current;
    if (!canTakeFocus(target) && getTargetRef.current) {
      target = getTargetRef.current();
    }
    targetRef.current = null;
    if (!canTakeFocus(target)) return;
    if (skipRef.current && document.activeElement?.closest?.('[role="dialog"]')) return;
    if (onlyFromBodyRef.current) {
      const active = document.activeElement;
      if (active instanceof Element && active !== document.body) return;
    }
    target.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!isOpen) restoreRef.current();
  }, [isOpen]);

  useEffect(() => () => restoreRef.current(), []);
}
