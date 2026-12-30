import { MODEL_CATALOG } from "@/features/dictation/catalog";
import type { DictationEvent, DictationLanguage } from "@/features/dictation/types";
import { cacheModelFiles } from "@/lib/platform/web/dictation/cache-model-files";
import { createWebRecognizerHost } from "@/lib/platform/web/dictation/host";

const TYPING_EVENTS = new Set(["keydown", "keyup", "keypress", "input", "beforeinput"]);

interface RawEvent {
  ts: number;
  type: "partial" | "final" | "stopped";
  text?: string;
  latencyMs?: number;
}

interface TraceEntry {
  firstTextAudio: number | null;
  completedAudio: number;
  finalLatencyMs: number | null;
  text: string;
}

const LONG_TASK_MS = 50;
const HEARTBEAT_MS = 10;

interface RunInput {
  modelId: string;
  language: DictationLanguage;
  audioSeconds: number;
  audio: string;
  runId: string;
  backend: "web" | "web-firefox";
}

interface ConformanceResult {
  backend: RunInput["backend"];
  model: string;
  language: string;
  audio: string;
  summary: {
    loadMs: number;
    cpuPctOfOneCore: null;
    longTasksOver50: number;
    typingEventMaxMs: number;
    contractViolations: string[];
  };
  events: { t: number; type: string; text?: string }[];
  trace: TraceEntry[];
}

const status = document.getElementById("status");

function watchMainThread(since: number): () => number {
  if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
    let count = 0;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.startTime >= since && entry.duration > LONG_TASK_MS) count += 1;
    });
    observer.observe({ type: "longtask", buffered: true });
    return () => {
      observer.disconnect();
      return count;
    };
  }
  let count = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    if (now - last > LONG_TASK_MS + HEARTBEAT_MS) count += 1;
    last = now;
  }, HEARTBEAT_MS);
  return () => {
    clearInterval(timer);
    return count;
  };
}

async function buildResult(input: RunInput): Promise<ConformanceResult> {
  const { modelId, language, audioSeconds } = input;
  const entry = MODEL_CATALOG.find((m) => m.id === modelId);
  if (!entry) throw new Error(`unknown model: ${modelId}`);
  const spec = {
    ...entry,
    files: entry.files.map((file) => ({
      ...file,
      url: `/models/${entry.id}/${file.name}`,
    })),
  };

  if (status) status.textContent = `installing ${modelId}`;
  const controller = new AbortController();
  await cacheModelFiles.install(spec, () => {}, controller.signal);

  const host = createWebRecognizerHost();
  const support = await host.isSupported();
  if (!support.supported) throw new Error(`unsupported: ${JSON.stringify(support)}`);

  const runStart = performance.now();
  const loadStart = runStart;
  await host.load(spec, language);
  const loadMs = performance.now() - loadStart;

  const stopWatching = watchMainThread(runStart);
  const typingEvents: PerformanceEventTiming[] = [];
  const eventObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as PerformanceEventTiming[])
      if (TYPING_EVENTS.has(entry.name) && entry.startTime >= runStart) typingEvents.push(entry);
  });
  eventObserver.observe({
    type: "event",
    durationThreshold: 16,
    buffered: true,
  } as PerformanceObserverInit);

  const raw: RawEvent[] = [];
  const violations: string[] = [];
  let audioT0: number | null = null;
  let stopped = false;
  let lastFinalText: string | null = null;

  const listener = (event: DictationEvent) => {
    const ts = performance.now();
    if (stopped) {
      violations.push(`event after stopped: ${event.type}`);
      return;
    }
    if (event.type === "level") {
      if (audioT0 === null) audioT0 = ts - 100;
      return;
    }
    if (event.type === "error") {
      violations.push(`error event: ${event.code}`);
      return;
    }
    if (event.type === "final") {
      if (lastFinalText !== null && event.text !== "" && event.text === lastFinalText)
        violations.push(`repeated final: ${event.text}`);
      lastFinalText = event.text;
      raw.push({ ts, type: "final", text: event.text, latencyMs: event.latencyMs });
      return;
    }
    raw.push({ ts, type: "partial", text: event.text });
  };

  await host.start(listener);
  await new Promise((resolve) => setTimeout(resolve, (audioSeconds + 1.5) * 1000));
  await host.stop();
  const stoppedAt = performance.now();
  stopped = true;
  raw.push({ ts: stoppedAt, type: "stopped" });
  await host.dispose();
  const longTasksOver50 = stopWatching();
  eventObserver.disconnect();

  const origin = audioT0 ?? 0;
  const t = (ts: number) => Number(((ts - origin) / 1000).toFixed(3));

  const events = raw.map((event) =>
    event.type === "stopped"
      ? { t: t(event.ts), type: "stopped" }
      : { t: t(event.ts), type: event.type, text: event.text }
  );

  const trace: TraceEntry[] = [];
  let pendingFirstText: number | null = null;
  for (const event of raw) {
    if (event.type === "partial") {
      if (pendingFirstText === null) pendingFirstText = t(event.ts);
    } else if (event.type === "final") {
      trace.push({
        firstTextAudio: pendingFirstText,
        completedAudio: t(event.ts),
        finalLatencyMs: event.latencyMs ?? null,
        text: event.text ?? "",
      });
      pendingFirstText = null;
    }
  }

  const typingEventMaxMs = typingEvents.length
    ? Number(Math.max(...typingEvents.map((entry) => entry.duration)).toFixed(2))
    : 0;

  return {
    backend: input.backend,
    model: input.runId,
    language,
    audio: input.audio,
    summary: {
      loadMs: Math.round(loadMs),
      cpuPctOfOneCore: null,
      longTasksOver50,
      typingEventMaxMs,
      contractViolations: violations,
    },
    events,
    trace,
  };
}

const conformance = {
  result: null as ConformanceResult | null,
  async run(input: RunInput): Promise<void> {
    conformance.result = await buildResult(input);
  },
};

declare global {
  interface Window {
    __conformance: typeof conformance;
  }
}

window.__conformance = conformance;
