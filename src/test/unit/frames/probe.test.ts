import { runInThisContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  frameProbeScript,
  installFrameProbe,
  type FrameProbe,
  type ProbeDump,
} from "@/test/support/frames/probe";

interface StubLongAnimationFrame {
  startTime: number;
  duration: number;
  blockingDuration: number;
  scripts: {
    invoker: string;
    sourceURL: string;
    sourceFunctionName: string;
    sourceCharPosition: number;
    duration: number;
  }[];
}

interface KeydownEvent {
  timeStamp: number;
  key: string;
}

type KeydownHandler = (event: KeydownEvent) => void;

class StubObserver {
  static supportedEntryTypes: string[] = ["long-animation-frame"];
  static instances: StubObserver[] = [];

  readonly queuedEntries: StubLongAnimationFrame[] = [];
  takeRecordsCalls = 0;

  private readonly callback: PerformanceObserverCallback;

  constructor(callback: PerformanceObserverCallback) {
    this.callback = callback;
    StubObserver.instances.push(this);
  }

  observe(): void {}

  takeRecords(): PerformanceEntry[] {
    this.takeRecordsCalls++;
    const entries = this.queuedEntries.splice(0);
    return entries as unknown as PerformanceEntry[];
  }

  deliver(entry: StubLongAnimationFrame): void {
    this.callback(
      { getEntries: () => [entry] } as unknown as PerformanceObserverEntryList,
      this as unknown as PerformanceObserver
    );
  }

  queue(entry: StubLongAnimationFrame): void {
    this.queuedEntries.push(entry);
  }
}

interface ProbeHarness {
  probeWindow: {
    addEventListener: (type: string, handler: KeydownHandler) => void;
    __maibukFrameProbe: FrameProbe | undefined;
  };
  flushFrame: (timestamp: number) => void;
  dispatchKeydown: (event: KeydownEvent) => void;
  observer: () => StubObserver;
}

function stubProbeGlobals(loafSupported: boolean): ProbeHarness {
  StubObserver.instances = [];
  StubObserver.supportedEntryTypes = loafSupported ? ["long-animation-frame"] : [];
  const keydownHandlers: KeydownHandler[] = [];
  const rafCallbacks: FrameRequestCallback[] = [];
  const probeWindow: ProbeHarness["probeWindow"] = {
    addEventListener: (_type, handler) => {
      keydownHandlers.push(handler);
    },
    __maibukFrameProbe: undefined,
  };
  vi.stubGlobal("window", probeWindow);
  vi.stubGlobal("navigator", { userAgent: "frame-probe-test" });
  vi.stubGlobal("PerformanceObserver", StubObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    rafCallbacks.push(callback);
    return rafCallbacks.length;
  });
  return {
    probeWindow,
    flushFrame: (timestamp) => {
      const callbacks = rafCallbacks.splice(0);
      for (const callback of callbacks) callback(timestamp);
    },
    dispatchKeydown: (event) => {
      for (const handler of keydownHandlers) handler(event);
    },
    observer: () => {
      const observer = StubObserver.instances[0];
      if (!observer) throw new Error("frame probe created no observer");
      return observer;
    },
  };
}

function installedProbe(harness: ProbeHarness): FrameProbe {
  const probe = harness.probeWindow.__maibukFrameProbe;
  if (!probe) throw new Error("frame probe was not installed");
  return probe;
}

async function stopProbe(
  harness: ProbeHarness,
  probe: FrameProbe
): Promise<{ dump: ProbeDump; elapsedMs: number }> {
  const startedAt = performance.now();
  const stopping = probe.stop();
  harness.flushFrame(1000);
  const dump = await stopping;
  return { dump, elapsedMs: performance.now() - startedAt };
}

function longAnimationFrame(startTime: number): StubLongAnimationFrame {
  return {
    startTime,
    duration: 120,
    blockingDuration: 90,
    scripts: [
      {
        invoker: "Window.requestAnimationFrame",
        sourceURL: "https://example.test/app.js",
        sourceFunctionName: "tick",
        sourceCharPosition: 42,
        duration: 30,
      },
    ],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("installFrameProbe stop()", () => {
  it("resolves without polling when no long frame is evidenced", async () => {
    const harness = stubProbeGlobals(true);
    installFrameProbe();
    const probe = installedProbe(harness);
    probe.start({ raf: true });
    harness.flushFrame(0);
    harness.flushFrame(16);
    harness.flushFrame(32);

    const { dump, elapsedMs } = await stopProbe(harness, probe);

    expect(dump.loafSupported).toBe(true);
    expect(dump.longAnimationFrames).toEqual([]);
    expect(harness.observer().takeRecordsCalls).toBe(0);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("returns an entry drained after a delay when an rAF gap evidences a long frame", async () => {
    const harness = stubProbeGlobals(true);
    installFrameProbe();
    const probe = installedProbe(harness);
    probe.start({ raf: true });
    harness.flushFrame(0);
    harness.flushFrame(100);
    setTimeout(() => harness.observer().queue(longAnimationFrame(0)), 60);

    const { dump, elapsedMs } = await stopProbe(harness, probe);

    expect(dump.longAnimationFrames).toEqual([
      { startTime: 0, duration: 120, blockingDuration: 90, scripts: longAnimationFrame(0).scripts },
    ]);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("returns an entry delivered through the observer callback when a slow input evidences a long frame", async () => {
    const harness = stubProbeGlobals(true);
    installFrameProbe();
    const probe = installedProbe(harness);
    probe.start({ raf: false });
    harness.dispatchKeydown({ timeStamp: performance.now() - 100, key: "a" });
    harness.flushFrame(16);
    setTimeout(() => harness.observer().deliver(longAnimationFrame(0)), 60);

    const { dump, elapsedMs } = await stopProbe(harness, probe);

    expect(dump.inputs).toHaveLength(1);
    expect(dump.longAnimationFrames).toHaveLength(1);
    expect(dump.longAnimationFrames[0]?.duration).toBe(120);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("resolves after about 300 ms with an empty list when an evidenced entry never arrives", async () => {
    const harness = stubProbeGlobals(true);
    installFrameProbe();
    const probe = installedProbe(harness);
    probe.start({ raf: true });
    harness.flushFrame(0);
    harness.flushFrame(100);

    const { dump, elapsedMs } = await stopProbe(harness, probe);

    expect(dump.longAnimationFrames).toEqual([]);
    expect(harness.observer().takeRecordsCalls).toBeGreaterThan(0);
    expect(elapsedMs).toBeGreaterThanOrEqual(250);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("never polls when long animation frames are unsupported", async () => {
    const harness = stubProbeGlobals(false);
    installFrameProbe();
    const probe = installedProbe(harness);
    probe.start({ raf: true });
    harness.flushFrame(0);
    harness.flushFrame(100);

    const { dump, elapsedMs } = await stopProbe(harness, probe);

    expect(dump.loafSupported).toBe(false);
    expect(StubObserver.instances).toHaveLength(0);
    expect(dump.longAnimationFrames).toEqual([]);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("runs from frameProbeScript() without references outside the probe body", async () => {
    const harness = stubProbeGlobals(true);
    runInThisContext(frameProbeScript());
    const probe = installedProbe(harness);
    probe.start({ raf: true });
    harness.flushFrame(0);
    harness.flushFrame(100);
    setTimeout(() => harness.observer().queue(longAnimationFrame(0)), 60);

    const { dump } = await stopProbe(harness, probe);

    expect(dump.userAgent).toBe("frame-probe-test");
    expect(dump.rafTimestamps).toEqual([0, 100]);
    expect(dump.longAnimationFrames).toHaveLength(1);
    expect(dump.longAnimationFrames[0]?.duration).toBe(120);
  });
});
