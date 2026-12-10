export function endBooting(): void {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.documentElement.removeAttribute("data-booting");
    });
  });
}

interface StartupCapture {
  elapsed: number;
  at: number;
}

const FINISHED_ENTRANCE_MS = 60_000;

const CAPTURE_STALE_MS = 2000;

let capture: StartupCapture | null = null;
let consumed = false;

export function captureStartupScreen(
  doc: Document = document,
  now: () => number = () => performance.now()
): void {
  const screen = doc.querySelector("#startup-screen");
  if (!screen) return;
  const current = screen.querySelector("svg")?.getAnimations?.()[0]?.currentTime;
  capture = {
    elapsed: typeof current === "number" ? current : FINISHED_ENTRANCE_MS,
    at: now(),
  };
  consumed = false;
}

export function startupEntranceDelay(now: () => number = () => performance.now()): string | null {
  if (!capture || consumed) return null;
  const since = now() - capture.at;
  if (since >= CAPTURE_STALE_MS) return null;
  return `-${Math.round(capture.elapsed + since)}ms`;
}

export function consumeStartupEntrance(): void {
  consumed = true;
}

export function resetStartupScreenForTests(): void {
  capture = null;
  consumed = false;
}
