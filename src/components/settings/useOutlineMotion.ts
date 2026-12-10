import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { OutlineTransition, OutlineTransitionEvent } from "@/features/settings/outline";
import { cubicBezier, edgeKeyframes } from "@/features/settings/outline-edge";
import { prefersReducedMotion } from "@/lib/motion";

export const OUTLINE_MOTION_MS = 220;
export const OUTLINE_EASING = "cubic-bezier(0.2, 0, 0, 1)";
export const OUTLINE_FOLD_EASING = "cubic-bezier(0.4, 0, 1, 1)";
export const OUTLINE_GROW_EASING = "cubic-bezier(0, 0, 0.2, 1)";
const FOLD_CURVE = cubicBezier(0.4, 0, 1, 1);
const GROW_CURVE = cubicBezier(0, 0, 0.2, 1);
export const OUTLINE_PHASE_MS = 320;
export const OUTLINE_REVERSAL_MIN_MS = 90;
const SCROLL_MARGIN = 8;

const rowsOf = (scroller: HTMLElement, section: string) => [
  ...scroller.querySelectorAll<HTMLElement>(`[role="row"][data-key^="row:${section}:"]`),
];

function sectionOf(row: HTMLElement): string | null {
  const key = row.dataset.key;
  if (!key?.startsWith("row:")) return null;
  const end = key.indexOf(":", "row:".length);
  return end < 0 ? null : key.slice("row:".length, end);
}

function boxHeight(row: HTMLElement): number {
  const rect = row.getBoundingClientRect().height;
  return rect > 0 ? rect : row.offsetHeight;
}

function phaseMs(distance: number, natural: number) {
  if (natural <= 0 || distance < 1) return 0;
  return Math.max(OUTLINE_REVERSAL_MIN_MS, Math.round((OUTLINE_PHASE_MS * distance) / natural));
}

export function useOutlineMotion({
  scrollerRef,
  markerRef,
  transition,
  dispatch,
  currentKey,
  visibleKey,
  query,
}: {
  scrollerRef: RefObject<HTMLElement | null>;
  markerRef: RefObject<HTMLElement | null>;
  transition: OutlineTransition;
  dispatch: (event: OutlineTransitionEvent) => void;
  currentKey: string | null;
  visibleKey: string | null;
  query: string;
}) {
  const animations = useRef(new Map<HTMLElement, Animation>());
  const phaseRef = useRef(transition);
  const generation = useRef(0);
  const runs = useRef(new Map<"collapsing" | "expanding", Animation[]>());
  const currentKeyRef = useRef<string | null>(currentKey);
  const visibleKeyRef = useRef<string | null>(visibleKey);
  const shownRef = useRef(transition.shown);
  const previousQuery = useRef(query);
  const seen = useRef(new Set<HTMLElement>());
  const waitingFor = useRef<string | null>(null);
  const pendingVisible = useRef(false);
  const quiet = useRef(false);
  const observed = useRef<{ element: HTMLElement; observer: MutationObserver } | null>(null);
  const grown = useRef(new Set<HTMLElement>());
  const waited = useRef(0);
  const frames = useRef(new Set<number>());

  const cancelAll = useCallback(() => {
    for (const animation of animations.current.values()) animation.cancel();
    animations.current.clear();
  }, []);

  const cancelRow = useCallback((row: HTMLElement) => {
    const running = animations.current.get(row);
    if (!running) return;
    animations.current.delete(row);
    running.cancel();
  }, []);

  const whenSettled = useCallback(
    (list: readonly Animation[]) =>
      Promise.all(
        list.map(
          (animation) =>
            new Promise<void>((resolve) => {
              const promise: Promise<unknown> | undefined = animation.finished;
              if (!promise) resolve();
              else
                promise.then(
                  () => resolve(),
                  () => resolve()
                );
            })
        )
      ),
    []
  );

  const track = useCallback((element: HTMLElement, animation: Animation) => {
    animations.current.set(element, animation);
    const forget = () => {
      if (animations.current.get(element) === animation) animations.current.delete(element);
    };
    animation.onfinish = forget;
    animation.oncancel = forget;
    return animation;
  }, []);

  const nextFrame = useCallback((step: () => void) => {
    const outer = requestAnimationFrame(() => {
      frames.current.delete(outer);
      const inner = requestAnimationFrame(() => {
        frames.current.delete(inner);
        step();
      });
      frames.current.add(inner);
    });
    frames.current.add(outer);
  }, []);

  const beginPhase = useCallback((phase: "collapsing" | "expanding") => {
    generation.current += 1;
    runs.current.set(phase, []);
  }, []);

  const settle = useCallback(
    function settleRun(phase: "collapsing" | "expanding", event: OutlineTransitionEvent) {
      const mine = generation.current;
      const list = [...(runs.current.get(phase) ?? [])];
      void whenSettled(list).then(() => {
        if (generation.current !== mine) return;
        if (phaseRef.current.phase !== phase) return;
        if ((runs.current.get(phase)?.length ?? 0) > list.length) {
          settleRun(phase, event);
          return;
        }
        runs.current.delete(phase);
        dispatch(event);
      });
    },
    [dispatch, whenSettled]
  );

  const placeMarker = useCallback(
    (animate: boolean) => {
      const scroller = scrollerRef.current;
      const marker = markerRef.current;
      if (!scroller || !marker) return;
      const key = currentKeyRef.current;
      const row = key
        ? scroller.querySelector<HTMLElement>(`[role="row"][data-key="${key}"]`)
        : null;
      if (!animate) marker.style.transitionProperty = "none";
      marker.style.opacity = row ? "1" : "0";
      if (row) {
        marker.style.transform = `translateY(${row.offsetTop}px)`;
        marker.style.height = `${row.offsetHeight}px`;
      }
      if (!animate) {
        void marker.offsetHeight;
        marker.style.transitionProperty = "";
      }
    },
    [markerRef, scrollerRef]
  );

  const scrollToVisible = useCallback(() => {
    const scroller = scrollerRef.current;
    const key = visibleKeyRef.current;
    if (!scroller || !key) {
      pendingVisible.current = false;
      return;
    }
    const row = scroller.querySelector<HTMLElement>(`[role="row"][data-key="${key}"]`);
    if (!row) {
      pendingVisible.current = true;
      return;
    }
    pendingVisible.current = false;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    let target: number | null = null;
    if (top < scroller.scrollTop) target = top - SCROLL_MARGIN;
    else if (bottom > scroller.scrollTop + scroller.clientHeight)
      target = bottom - scroller.clientHeight + SCROLL_MARGIN;
    if (target === null) return;
    if (scroller.scrollTo)
      scroller.scrollTo({ top: target, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    else scroller.scrollTop = target;
  }, [scrollerRef]);

  const sweepRows = useCallback(
    (
      rows: readonly HTMLElement[],
      painted: readonly number[],
      to: "fold" | "grow",
      fill: FillMode
    ) => {
      for (const row of rows) cancelRow(row);
      const naturals = rows.map((row) => boxHeight(row));
      const from = painted.reduce((total, height) => total + height, 0);
      const target = to === "fold" ? 0 : naturals.reduce((total, height) => total + height, 0);
      const natural = naturals.reduce((total, height) => total + height, 0);
      const duration = phaseMs(Math.abs(target - from), natural);
      const created: Animation[] = [];
      if (duration <= 0) {
        if (to === "grow") return created;
        for (const row of rows) {
          if (!row.animate) continue;
          created.push(
            track(
              row,
              row.animate([{ height: "0px" }, { height: "0px" }], {
                duration: 0,
                fill: "forwards",
              })
            )
          );
        }
        return created;
      }
      const frames = edgeKeyframes(naturals, from, target, to === "fold" ? FOLD_CURVE : GROW_CURVE);
      for (const [index, row] of rows.entries()) {
        if (!row.animate) continue;
        const keyframes: Keyframe[] = frames.map((frame) => ({
          offset: frame.offset,
          height: `${frame.heights[index]}px`,
        }));
        created.push(track(row, row.animate(keyframes, { duration, easing: "linear", fill })));
      }
      return created;
    },
    [cancelRow, track]
  );

  const foldSection = useCallback(
    (section: string) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const rows = rowsOf(scroller, section).filter((row) => row.isConnected);
      const painted = rows.map((row) => boxHeight(row));
      const run = runs.current.get("collapsing") ?? [];
      run.push(...sweepRows(rows, painted, "fold", "forwards"));
      runs.current.set("collapsing", run);
      if (run.length === 0) {
        runs.current.delete("collapsing");
        dispatch({ type: "collapsed" });
        return;
      }
      settle("collapsing", { type: "collapsed" });
    },
    [dispatch, settle, sweepRows]
  );

  const growSection = useCallback(
    function grow(section: string) {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const rows = rowsOf(scroller, section).filter((row) => row.isConnected);
      const fresh = rows.filter((row) => !grown.current.has(row));
      const run = runs.current.get("expanding") ?? [];
      if (fresh.length === 0) {
        if (rows.length > 0) return;
        if (waited.current < 1) {
          waited.current += 1;
          const mine = generation.current;
          nextFrame(() => {
            if (generation.current === mine && phaseRef.current.phase === "expanding") {
              grow(section);
            }
          });
          return;
        }
        waited.current = 0;
        waitingFor.current = null;
        runs.current.delete("expanding");
        dispatch({ type: "expanded" });
        return;
      }
      waited.current = 0;
      const painted = fresh.map((row) => (animations.current.has(row) ? boxHeight(row) : 0));
      for (const row of fresh) grown.current.add(row);
      run.push(...sweepRows(fresh, painted, "grow", "backwards"));
      runs.current.set("expanding", run);
      settle("expanding", { type: "expanded" });
    },
    [dispatch, nextFrame, settle, sweepRows]
  );

  const growRow = useCallback(
    (row: HTMLElement) => {
      const created = sweepRows([row], [0], "grow", "backwards");
      if (created.length === 0) return;
      void whenSettled(created);
    },
    [sweepRows, whenSettled]
  );

  const runTransition = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const current = transition;
    const previous = phaseRef.current;
    phaseRef.current = current;

    if (current.phase === "idle") {
      if (previous.phase !== "idle") {
        generation.current += 1;
        runs.current.delete("collapsing");
        runs.current.delete("expanding");
        waitingFor.current = null;
        grown.current.clear();
        waited.current = 0;
        cancelAll();
        quiet.current = true;
        nextFrame(() => {
          quiet.current = false;
        });
      }
      placeMarker(previous.phase !== "idle");
      scrollToVisible();
      return;
    }

    if (current.phase === "collapsing") {
      if (previous.phase === "collapsing" && previous.shown === current.shown) {
        placeMarker(true);
        scrollToVisible();
        return;
      }
      beginPhase("collapsing");
      waitingFor.current = null;
      grown.current.clear();
      waited.current = 0;
      foldSection(current.shown);
      placeMarker(true);
      scrollToVisible();
      return;
    }

    const section = current.shown;
    if (section === null) {
      placeMarker(true);
      scrollToVisible();
      return;
    }

    if (previous.phase !== "expanding" || previous.shown !== section) {
      beginPhase("expanding");
      grown.current.clear();
      waited.current = 0;
    }
    waitingFor.current = section;
    growSection(section);
    placeMarker(true);
    scrollToVisible();
  }, [
    beginPhase,
    cancelAll,
    foldSection,
    growSection,
    nextFrame,
    placeMarker,
    scrollToVisible,
    transition,
  ]);

  useLayoutEffect(() => {
    currentKeyRef.current = currentKey;
    visibleKeyRef.current = visibleKey;
    shownRef.current = transition.shown;
    if (previousQuery.current !== query) {
      previousQuery.current = query;
      quiet.current = true;
      nextFrame(() => {
        quiet.current = false;
      });
    }
    const scroller = scrollerRef.current;
    if (observed.current?.element !== scroller) {
      observed.current?.observer.disconnect();
      observed.current = null;
      if (scroller && typeof MutationObserver !== "undefined") {
        const observer = new MutationObserver(() => {
          const rows = [...scroller.querySelectorAll<HTMLElement>('[role="row"][data-key]')];
          const added = rows.filter((row) => !seen.current.has(row));
          for (const row of rows) seen.current.add(row);
          for (const row of [...seen.current]) if (!row.isConnected) seen.current.delete(row);
          if (pendingVisible.current) scrollToVisible();
          if (waitingFor.current !== null) {
            growSection(waitingFor.current);
            return;
          }
          if (phaseRef.current.phase !== "idle") return;
          if (quiet.current || prefersReducedMotion()) return;
          for (const row of added) {
            const section = sectionOf(row);
            if (section !== null && section !== shownRef.current) growRow(row);
          }
        });
        observer.observe(scroller, { childList: true, subtree: true });
        observed.current = { element: scroller, observer };
      }
    }
    runTransition();
  });

  useLayoutEffect(
    () => () => {
      observed.current?.observer.disconnect();
      observed.current = null;
      for (const frame of frames.current) cancelAnimationFrame(frame);
      frames.current.clear();
      cancelAll();
    },
    [cancelAll]
  );
}
