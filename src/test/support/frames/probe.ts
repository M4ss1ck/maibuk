export interface ProbeLongAnimationFrame {
  startTime: number;
  duration: number;
  blockingDuration?: number;
  scripts: {
    invoker: string;
    sourceURL: string;
    sourceFunctionName: string;
    sourceCharPosition?: number;
    duration: number;
  }[];
}

export interface ProbeDump {
  userAgent: string;
  loafSupported: boolean;
  rafTimestamps: number[];
  inputs: { atMs: number; nextFrameMs: number; key: string }[];
  longAnimationFrames: ProbeLongAnimationFrame[];
}

export interface FrameProbe {
  calibrate(durationMs: number): Promise<number[]>;
  start(options: { raf: boolean }): void;
  stop(): Promise<ProbeDump>;
  trackSaveSettled(): void;
  lastInputAt(): number | null;
  lastSettledAt(): number | null;
}

declare global {
  interface Window {
    __maibukFrameProbe?: FrameProbe;
  }
}

export function installFrameProbe(): void {
  type Loaf = ProbeLongAnimationFrame;
  type LoafEntry = Loaf & {
    scripts: (Loaf["scripts"][number] & Record<string, unknown>)[];
  };
  let recording = false;
  let rafLoop = false;
  let rafTimestamps: number[] = [];
  let inputs: { atMs: number; nextFrameMs: number; key: string }[] = [];
  let longAnimationFrames: Loaf[] = [];
  let pendingInputs = 0;
  let loafObserver: PerformanceObserver | null = null;
  let lastInputAt: number | null = null;
  let lastSettledAt: number | null = null;
  let saveObserver: MutationObserver | null = null;

  const noteSaveState = (value: string | null) => {
    if (value === "idle" || value === "saved") lastSettledAt = performance.now();
  };

  const trackSaveSettled = () => {
    if (typeof document === "undefined") return;
    const saveElement = document.querySelector("[data-save-state]");
    if (!saveElement) return;
    noteSaveState(saveElement.getAttribute("data-save-state"));
    if (saveObserver !== null || typeof MutationObserver === "undefined") return;
    const host = saveElement.parentElement ?? saveElement;
    saveObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") {
          noteSaveState((record.target as Element).getAttribute("data-save-state"));
          continue;
        }
        for (const node of record.addedNodes) {
          const element = node as Element;
          if (element.nodeType !== 1 || typeof element.matches !== "function") continue;
          noteSaveState(
            element.matches("[data-save-state]") ? element.getAttribute("data-save-state") : null
          );
        }
      }
    });
    saveObserver.observe(host, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-save-state"],
    });
  };

  const evidenceMs = 50;
  const pollIntervalMs = 5;
  const pollTimeoutMs = 300;

  const recordLongAnimationFrames = (entries: LoafEntry[]) => {
    for (const entry of entries) {
      longAnimationFrames.push({
        startTime: entry.startTime,
        duration: entry.duration,
        blockingDuration: entry.blockingDuration,
        scripts: entry.scripts.map((script) => ({
          invoker: String(script.invoker ?? ""),
          sourceURL: String(script.sourceURL ?? ""),
          sourceFunctionName: String(script.sourceFunctionName ?? ""),
          sourceCharPosition: Number(script.sourceCharPosition ?? -1),
          duration: Number(script.duration ?? 0),
        })),
      });
    }
  };

  const loafSupported =
    typeof PerformanceObserver !== "undefined" &&
    (PerformanceObserver.supportedEntryTypes ?? []).includes("long-animation-frame");
  if (loafSupported) {
    loafObserver = new PerformanceObserver((list) => {
      if (!recording) return;
      recordLongAnimationFrames(list.getEntries() as unknown as LoafEntry[]);
    });
    loafObserver.observe({ type: "long-animation-frame", buffered: false });
  }

  window.addEventListener(
    "keydown",
    (event) => {
      lastInputAt = event.timeStamp;
      if (!recording) return;
      const atMs = event.timeStamp;
      const key = event.key;
      pendingInputs++;
      requestAnimationFrame(() => {
        pendingInputs--;
        if (recording) inputs.push({ atMs, nextFrameMs: performance.now(), key });
      });
    },
    { capture: true }
  );

  const tick = (timestamp: number) => {
    if (!rafLoop) return;
    rafTimestamps.push(timestamp);
    requestAnimationFrame(tick);
  };

  const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

  const delay = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(() => resolve(), ms);
    });

  window.__maibukFrameProbe = {
    trackSaveSettled,
    lastInputAt: () => lastInputAt,
    lastSettledAt: () => lastSettledAt,
    async calibrate(durationMs) {
      const stamps: number[] = [];
      const end = performance.now() + durationMs;
      while (performance.now() < end) stamps.push(await nextFrame());
      return stamps.slice(1).map((stamp, i) => stamp - stamps[i]);
    },
    start({ raf }) {
      rafTimestamps = [];
      inputs = [];
      longAnimationFrames = [];
      recording = true;
      rafLoop = raf;
      if (raf) requestAnimationFrame(tick);
    },
    async stop() {
      rafLoop = false;
      for (let i = 0; i < 5 && pendingInputs > 0; i++) await nextFrame();
      await nextFrame();
      const longFrameEvidenced =
        rafTimestamps.some((stamp, i) => i > 0 && stamp - rafTimestamps[i - 1] > evidenceMs) ||
        inputs.some((input) => input.nextFrameMs - input.atMs > evidenceMs);
      if (loafSupported && loafObserver !== null && longFrameEvidenced) {
        const observer = loafObserver;
        const deadlineMs = performance.now() + pollTimeoutMs;
        let waitedMs = 0;
        while (true) {
          if (typeof observer.takeRecords === "function") {
            recordLongAnimationFrames(observer.takeRecords() as unknown as LoafEntry[]);
          }
          if (longAnimationFrames.length > 0) break;
          if (waitedMs >= pollTimeoutMs || performance.now() >= deadlineMs) break;
          await delay(pollIntervalMs);
          waitedMs += pollIntervalMs;
        }
      }
      recording = false;
      return {
        userAgent: navigator.userAgent,
        loafSupported,
        rafTimestamps,
        inputs,
        longAnimationFrames,
      };
    },
  };
}

export function frameProbeScript(): string {
  return `var __name = (fn) => fn;\n(${installFrameProbe.toString()})();`;
}
