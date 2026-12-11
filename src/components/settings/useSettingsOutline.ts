import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { SETTINGS_SECTIONS, type SettingsRowId } from "@/components/settings/settings-sections";
import type { SettingsSectionId } from "@/components/settings/SettingsSection";
import { focusSettingsRow } from "@/features/settings/focus-row";
import {
  INITIAL_OUTLINE_PIN,
  firstStartingInView,
  reduceOutlinePin,
  type OutlinePinEvent,
  type OutlineSelection,
} from "@/features/settings/outline";
import { prefersReducedMotion } from "@/lib/motion";

const LANDING_GAP = 24;
export const JUMP_SETTLE_MS = 150;

function sectionElement(id: string) {
  const heading = document.querySelector<HTMLElement>(`[data-settings-section="${id}"]`);
  return { heading, card: heading?.closest<HTMLElement>("section") ?? heading };
}

export function useSettingsOutline(scrollerRef: RefObject<HTMLElement | null>, topInset: number) {
  const [present, setPresent] = useState<SettingsSectionId[]>([]);
  const [selection, setSelection] = useState<OutlineSelection>({ section: null, row: null });
  const [progress, setProgress] = useState(0);
  const [jumping, setJumping] = useState(false);
  const pin = useRef(INITIAL_OUTLINE_PIN);
  const settleTimer = useRef(0);
  const jumpScrollSeen = useRef(false);

  const dispatch = useCallback((event: OutlinePinEvent) => {
    const next = reduceOutlinePin(pin.current, event);
    pin.current = next;
    setJumping(next.jumping);
  }, []);

  const settleAfter = useCallback(
    (ms: number) => {
      window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => dispatch({ type: "settled" }), ms);
    },
    [dispatch]
  );

  const settleJump = useCallback(() => {
    window.clearTimeout(settleTimer.current);
    dispatch({ type: "settled" });
  }, [dispatch]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const ids = SETTINGS_SECTIONS.map((section) => section.id).filter(
      (id) => sectionElement(id).heading
    );
    setPresent(ids);

    let frame = 0;
    const measure = () => {
      frame = 0;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const progress = max > 0 ? Math.min(1, scroller.scrollTop / max) : 0;
      setProgress(progress);
      const pinned = pin.current.pinned;
      if (pinned) {
        setSelection(pinned);
        return;
      }
      const rect = scroller.getBoundingClientRect();
      const section = firstStartingInView(
        ids,
        (id) => sectionElement(id).card?.getBoundingClientRect().top ?? null,
        rect.top + topInset,
        rect.bottom
      );
      setSelection((prev) =>
        prev.section === section && prev.row === null ? prev : { section, row: null }
      );
    };
    const onScroll = () => {
      if (pin.current.jumping) {
        jumpScrollSeen.current = true;
        settleAfter(JUMP_SETTLE_MS);
      }
      dispatch({ type: "scroll" });
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const onScrollEnd = () => {
      if (pin.current.jumping && jumpScrollSeen.current) settleJump();
    };
    const onResize = () => {
      dispatch({ type: "scroll" });
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onScrollEnd, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer.current);
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("resize", onResize);
    };
  }, [scrollerRef, topInset, dispatch, settleAfter, settleJump]);

  const jumpTo = useCallback(
    (section: SettingsSectionId, row: SettingsRowId | null = null) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const next = { section, row };
      dispatch({ type: "jump", selection: next });
      window.clearTimeout(settleTimer.current);
      jumpScrollSeen.current = false;
      setSelection(next);

      if (row) {
        focusSettingsRow(row);
        return;
      }
      const { heading, card } = sectionElement(section);
      if (!card) {
        settleJump();
        return;
      }
      const delta = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const startTop = scroller.scrollTop;
      const targetTop = startTop + delta - topInset - LANDING_GAP;
      const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const clampedTop = Math.min(Math.max(targetTop, 0), maxTop);
      const smooth = !prefersReducedMotion();
      scroller.scrollTo?.({
        top: targetTop,
        behavior: smooth ? "smooth" : "auto",
      });
      heading?.focus({ preventScroll: true });
      if (Math.abs(clampedTop - startTop) < 1) settleJump();
    },
    [scrollerRef, topInset, dispatch, settleJump]
  );

  return { present, selection, progress, jumpTo, jumping };
}
