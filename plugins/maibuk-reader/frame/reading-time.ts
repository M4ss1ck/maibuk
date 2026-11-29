/**
 * The Frame's half of Reading Sessions (#963): it tells the Worker whether
 * Reader is the part of Maibuk in use and when the author gives input, and it
 * turns the Worker's reading speed into the status bar's time left.
 */

/** Input is reported at most this often; the Worker's pause is ten minutes. */
export const INPUT_THROTTLE_MS = 5_000;

/** How long is left, and of what: the chapter, or the book when it has no chapter ahead. */
export interface TimeLeft {
  minutes: number;
  scope: "chapter" | "book";
}

/**
 * Time left from `fraction` to the end of its chapter (or of the book when
 * no chapter starts after it), at `speed` fractions per millisecond.
 */
export function timeLeft(
  speed: number | null,
  fraction: number,
  chapters: readonly { fraction: number }[]
): TimeLeft | null {
  if (speed === null || !(speed > 0) || !Number.isFinite(fraction)) return null;
  const next = chapters.find((chapter) => chapter.fraction > fraction + 1e-9);
  const end = next ? next.fraction : 1;
  const left = Math.max(0, end - fraction);
  return {
    minutes: Math.max(1, Math.ceil(left / speed / 60_000)),
    scope: next ? "chapter" : "book",
  };
}

export interface ReadingActivity {
  /** Reports Reader's current state, as after a Document opens. */
  report(): void;
  dispose(): void;
}

/**
 * Watches focus, visibility, and input in the Frame. Focus moving into a
 * nested page iframe blurs this window but keeps Reader in use, so the state
 * is read a turn after each event from `document.hasFocus()`.
 */
export function watchReadingActivity(post: (message: unknown) => void): ReadingActivity {
  let active: boolean | null = null;
  let lastInput = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function current(): boolean {
    return document.visibilityState !== "hidden" && document.hasFocus();
  }

  function update(force = false) {
    const next = current();
    if (!force && next === active) return;
    active = next;
    post({ kind: "activity", active: next });
  }

  function later() {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      update();
    }, 0);
  }

  function onInput() {
    const now = Date.now();
    if (now - lastInput < INPUT_THROTTLE_MS) return;
    lastInput = now;
    post({ kind: "reading-input" });
  }

  const inputs = ["keydown", "pointerdown", "wheel", "touchstart"] as const;
  window.addEventListener("focus", later);
  window.addEventListener("blur", later);
  document.addEventListener("visibilitychange", later);
  for (const type of inputs)
    document.addEventListener(type, onInput, { capture: true, passive: true });

  return {
    report() {
      update(true);
    },
    dispose() {
      if (timer !== null) clearTimeout(timer);
      window.removeEventListener("focus", later);
      window.removeEventListener("blur", later);
      document.removeEventListener("visibilitychange", later);
      for (const type of inputs) document.removeEventListener(type, onInput, { capture: true });
    },
  };
}
