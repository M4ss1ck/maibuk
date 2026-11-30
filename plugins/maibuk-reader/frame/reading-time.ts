/**
 * The Frame's half of Reading Sessions (#963): it tells the Worker whether
 * Reader is the part of Maibuk in use and when the author gives input, and it
 * turns the Worker's reading speed into the status bar's time left.
 */

// Han and kana letters, and the CJK punctuation that separates words; the
// lookahead leaves letters and numbers in these blocks (〇, fullwidth Ａ ４) out.
const HAN_KANA_LETTER = "(?=\\p{L})[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}]";
const CJK_PUNCTUATION =
  "(?=[\\p{P}\\p{S}\\p{Zs}])[\\u3000-\\u303F\\u30A0\\u30FB\\uFE30-\\uFE4F\\uFF00-\\uFFEF]";
const HAN_KANA_OR_PUNCTUATION = new RegExp(`${HAN_KANA_LETTER}|${CJK_PUNCTUATION}`, "u");
const HAN_KANA_LETTERS = new RegExp(HAN_KANA_LETTER, "gu");
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/**
 * Words in `text` by Maibuk's own rule (`src/features/metrics/word-count.ts`,
 * which the Frame cannot import): whitespace tokens, and in Han and kana text
 * every letter is a word of its own. A token with no letter or number (a lone
 * dash, an ornament) is not a word a reader reads.
 */
export function countWords(text: string): number {
  let words = 0;
  for (const token of text.split(/\s+/)) {
    if (!HAS_LETTER_OR_NUMBER.test(token)) continue;
    if (!HAN_KANA_OR_PUNCTUATION.test(token)) {
      words += 1;
      continue;
    }
    words += token.match(HAN_KANA_LETTERS)?.length ?? 0;
    for (const fragment of token.split(HAN_KANA_OR_PUNCTUATION)) {
      if (HAS_LETTER_OR_NUMBER.test(fragment)) words += 1;
    }
  }
  return words;
}

/** Elements whose text is never shown. */
const UNSHOWN = new Set(["script", "style", "noscript", "template", "head", "title"]);

/** Elements that start a new line, so words either side of them never join. */
const BLOCKS =
  "address,article,aside,blockquote,body,caption,dd,div,dl,dt,figcaption,figure,footer," +
  "h1,h2,h3,h4,h5,h6,header,li,main,nav,ol,p,pre,section,table,td,th,tr,ul";

/**
 * Words shown under `root`: its text nodes, with a break wherever the block
 * around them changes or a line breaks, so `<p>end.</p><p>Next` is two words
 * and a drop cap's `<span>T</span>he` is one. Image alt text is not read.
 */
export function shownWords(root: Node): number {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.nodeType === Node.ELEMENT_NODE && UNSHOWN.has((node as Element).localName)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const parts: string[] = [];
  let block: Element | null = null;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).localName === "br") parts.push("\n");
      continue;
    }
    const around = node.parentElement?.closest(BLOCKS) ?? null;
    if (around !== block) parts.push("\n");
    block = around;
    parts.push(node.nodeValue ?? "");
  }
  return countWords(parts.join(""));
}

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
