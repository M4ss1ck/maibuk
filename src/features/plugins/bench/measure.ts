export const GALLERY_MARK = "app.gallery.first-render";

export function pluginStartMeasure(pluginId: string): string {
  return `plugin.start:${pluginId}`;
}

export function readMarkStart(name: string): number | null {
  if (typeof performance === "undefined" || typeof performance.getEntriesByName !== "function") {
    return null;
  }
  const entries = performance.getEntriesByName(name);
  return entries.length > 0 ? entries[0].startTime : null;
}

export function readMeasureDuration(name: string): number | null {
  if (typeof performance === "undefined" || typeof performance.getEntriesByName !== "function") {
    return null;
  }
  const entries = performance.getEntriesByName(name, "measure");
  return entries.length > 0 ? entries[0].duration : null;
}

export interface PollOptions {
  timeoutMs: number;
  intervalMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export async function pollFor<T>(
  read: () => T | null,
  { timeoutMs, intervalMs = 50, now = () => Date.now(), sleep = defaultSleep }: PollOptions
): Promise<T> {
  const deadline = now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value !== null) return value;
    if (now() >= deadline) throw new Error("timed out waiting for a measurement");
    await sleep(intervalMs);
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ChordEvent {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

const LETTER_CODE: Record<string, string> = {
  a: "KeyA",
  b: "KeyB",
  c: "KeyC",
  d: "KeyD",
  e: "KeyE",
  f: "KeyF",
  g: "KeyG",
  h: "KeyH",
  i: "KeyI",
  j: "KeyJ",
  k: "KeyK",
  l: "KeyL",
  m: "KeyM",
  n: "KeyN",
  o: "KeyO",
  p: "KeyP",
  q: "KeyQ",
  r: "KeyR",
  s: "KeyS",
  t: "KeyT",
  u: "KeyU",
  v: "KeyV",
  w: "KeyW",
  x: "KeyX",
  y: "KeyY",
  z: "KeyZ",
};

export function parseChord(chord: string): ChordEvent {
  const parts = chord.split("+").filter((part) => part !== "");
  const keyToken = parts.pop() ?? "";
  const event: ChordEvent = {
    key: keyToken,
    code: LETTER_CODE[keyToken.toLowerCase()] ?? "",
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
  };
  for (const token of parts) {
    switch (token.toLowerCase()) {
      case "mod":
      case "ctrl":
      case "control":
        event.ctrlKey = true;
        break;
      case "meta":
      case "cmd":
      case "command":
        event.metaKey = true;
        break;
      case "alt":
      case "option":
        event.altKey = true;
        break;
      case "shift":
        event.shiftKey = true;
        break;
      default:
        break;
    }
  }
  return event;
}

export function dispatchShortcut(target: EventTarget, chord: ChordEvent): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: chord.key,
      code: chord.code,
      ctrlKey: chord.ctrlKey,
      altKey: chord.altKey,
      metaKey: chord.metaKey,
      shiftKey: chord.shiftKey,
      bubbles: true,
      cancelable: true,
    })
  );
}

export function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
}

export function dispatchTypingKey(input: HTMLInputElement, key: string, nextValue: string): void {
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key, code: LETTER_CODE[key.toLowerCase()] ?? "", bubbles: true })
  );
  setNativeInputValue(input, nextValue);
  input.dispatchEvent(new InputEvent("input", { bubbles: true, data: key }));
  input.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
}

export function findEchoElement(root: ParentNode): Element | null {
  for (const element of root.querySelectorAll("p, div, span")) {
    if (element.textContent?.startsWith("echo:")) return element;
  }
  return null;
}

function accessibleName(element: Element): string {
  const label = element.getAttribute("aria-label");
  if (label !== null && label !== "") return label;
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy !== null) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    if (text !== "") return text;
  }
  return element.textContent?.trim() ?? "";
}

export function findEchoInput(root: ParentNode): HTMLInputElement | null {
  for (const input of root.querySelectorAll("input")) {
    if (accessibleName(input) === "Echo input") return input;
  }
  return root.querySelector<HTMLInputElement>('input[aria-label="Echo input"]');
}

export function stampEffectShown(
  elements: Iterable<{ textContent: string | null }>,
  effect: string
): boolean {
  for (const element of elements) {
    if (element.textContent?.includes(effect)) return true;
  }
  return false;
}

export interface EchoMutation {
  t: number;
  text: string;
}

export const ECHO_WARMUP_KEYS = 2;

export function echoWarmupText(warmupKeys: number = ECHO_WARMUP_KEYS): string {
  return Array.from({ length: warmupKeys }, (_, index) => String.fromCharCode(97 + index)).join("");
}

export function matchEchoSamples(
  keyTimes: readonly number[],
  mutations: readonly EchoMutation[],
  text: string,
  warmupKeys = 0
): number[] {
  const samples: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const expected = `echo:${text.slice(0, i + 1)}`;
    const mutation = mutations.find((entry) => entry.text.includes(expected));
    const key = keyTimes[i + warmupKeys];
    if (mutation !== undefined && key !== undefined) {
      samples.push(mutation.t - key);
    }
  }
  return samples;
}

export interface EchoSamples {
  samples: number[];
  textLost: boolean;
}

export function echoTextArrived(mutations: readonly EchoMutation[], text: string): boolean {
  return mutations.some((entry) => entry.text === `echo:${text}`);
}
