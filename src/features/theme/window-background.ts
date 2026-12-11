import { setWindowBackground } from "@/lib/platform";

export function normalizeWindowBackground(value: string): string | null {
  const text = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (hex) {
    const digits = hex[1];
    return digits.length === 3
      ? `#${[...digits].map((digit) => digit + digit).join("")}`
      : `#${digits}`;
  }
  const rgb = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/.exec(text);
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number);
    if (channels.every((channel) => channel <= 255)) {
      return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return null;
}

let lastReported: string | null = null;
let queue: Promise<void> = Promise.resolve();

export function syncWindowBackground(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue("--color-background");
  const color = normalizeWindowBackground(value);
  if (!color || color === lastReported) return;
  lastReported = color;
  queue = queue.then(() => Promise.resolve(setWindowBackground(color)).catch(() => {}));
}

export function resetWindowBackgroundForTests(): void {
  lastReported = null;
  queue = Promise.resolve();
}
