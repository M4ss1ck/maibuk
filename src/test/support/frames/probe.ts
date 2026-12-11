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
}

declare global {
  interface Window {
    __maibukFrameProbe?: FrameProbe;
  }
}

export function installFrameProbe(): void {
  type Loaf = ProbeLongAnimationFrame;
  let recording = false;
  let rafLoop = false;
  let rafTimestamps: number[] = [];
  let inputs: { atMs: number; nextFrameMs: number; key: string }[] = [];
  let longAnimationFrames: Loaf[] = [];
  let pendingInputs = 0;

  const loafSupported =
    typeof PerformanceObserver !== "undefined" &&
    (PerformanceObserver.supportedEntryTypes ?? []).includes("long-animation-frame");
  if (loafSupported) {
    new PerformanceObserver((list) => {
      if (!recording) return;
      for (const entry of list.getEntries() as unknown as (Loaf & {
        scripts: (Loaf["scripts"][number] & Record<string, unknown>)[];
      })[]) {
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
    }).observe({ type: "long-animation-frame", buffered: false });
  }

  window.addEventListener(
    "keydown",
    (event) => {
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

  window.__maibukFrameProbe = {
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
      await new Promise((resolve) => setTimeout(resolve, 100));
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
