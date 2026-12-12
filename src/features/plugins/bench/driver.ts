import { BENCH_COLLECTOR_PATHS } from "@/features/plugins/bench/protocol";
import {
  dispatchShortcut,
  dispatchTypingKey,
  ECHO_WARMUP_KEYS,
  type EchoSamples,
  echoTextArrived,
  echoWarmupText,
  findEchoElement,
  findEchoInput,
  GALLERY_MARK,
  matchEchoSamples,
  type EchoMutation,
  parseChord,
  pluginStartMeasure,
  pollFor,
  readMarkStart,
  readMeasureDuration,
  stampEffectShown,
} from "@/features/plugins/bench/measure";
import { getPluginsBenchSeed } from "@/features/plugins/bench/seed";
import type { PluginsBenchSeed } from "@/features/plugins/bench/types";

const MEASURE_TIMEOUT_MS = 45_000;
const READY_TIMEOUT_MS = 30_000;
const ROW_SENTINEL = "Row 1000";
const ECHO_PACE_MS = 120;
const STAMP_EFFECT = "Fixture stamped";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function navigateTo(to: string): void {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

async function closeOverlays(): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const dialog = document.querySelector('[role="dialog"]');
    if (dialog === null) return;
    const target = document.activeElement ?? dialog;
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    await sleep(100);
  }
}

async function post(seed: PluginsBenchSeed, path: string, body?: unknown): Promise<void> {
  try {
    await fetch(`${seed.collectorUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {}
}

async function diagnosePlugins(seed: PluginsBenchSeed): Promise<string> {
  const parts = [
    `mode=${seed.mode}`,
    `approvals=${seed.approvals.map((a) => a.pluginId).join(",")}`,
    `path=${window.location.pathname}`,
    `dialogs=${document.querySelectorAll('[role="dialog"]').length}`,
    `statuses=${document.querySelectorAll('[role="status"]').length}`,
  ];
  try {
    const { getPluginDirectory } = await import("@/lib/platform");
    const directory = await getPluginDirectory();
    const folders = await directory.listFolders();
    parts.push(`kind=${directory.kind}`, `folders=${folders.join(",")}`);
    for (const folder of folders) {
      const read = await directory.readFolder(folder);
      parts.push(`${folder}:hash=${read?.hash ?? "none"}`);
    }
  } catch (error) {
    parts.push(`directory-error=${error instanceof Error ? error.message : String(error)}`);
  }
  return parts.join(" ");
}

function firstVisibleEffect(effect: string, arm: () => void): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const observer = new MutationObserver(() => {
      const shown = stampEffectShown(document.querySelectorAll('[role="status"]'), effect);
      if (!shown) return;
      observer.disconnect();
      clearTimeout(timer);
      requestAnimationFrame(() => resolve(performance.now()));
    });
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error(`the "${effect}" effect never appeared`));
    }, 15_000);
    observer.observe(document.body, { childList: true, subtree: true });
    arm();
  });
}

async function pressStamp(chord: ReturnType<typeof parseChord>): Promise<number> {
  const target = document.activeElement ?? document.body;
  const started = performance.now();
  const effectAt = await firstVisibleEffect(STAMP_EFFECT, () => dispatchShortcut(target, chord));
  return effectAt - started;
}

async function waitForStampToastGone(): Promise<void> {
  await pollFor(
    () =>
      stampEffectShown(document.querySelectorAll('[role="status"]'), STAMP_EFFECT) ? null : true,
    { timeoutMs: 15_000, sleep }
  );
}

function stampChordOf(seed: PluginsBenchSeed): ReturnType<typeof parseChord> {
  return parseChord(seed.stampShortcut ?? "Mod+Alt+e");
}

function waitForPluginReady(pluginId: string): Promise<number> {
  return pollFor(() => readMeasureDuration(pluginStartMeasure(pluginId)), {
    timeoutMs: READY_TIMEOUT_MS,
    sleep,
  });
}

async function waitForEchoPage(): Promise<{ input: HTMLInputElement; element: Element }> {
  return pollFor(
    () => {
      const input = findEchoInput(document);
      const element = findEchoElement(document);
      const row = document.body.textContent?.includes(ROW_SENTINEL) ?? false;
      if (input === null || element === null || !row) return null;
      return { input, element };
    },
    { timeoutMs: READY_TIMEOUT_MS, sleep }
  );
}

async function measureEcho(
  input: HTMLInputElement,
  element: Element,
  text: string,
  pace: number
): Promise<EchoSamples> {
  const keys: number[] = [];
  const mutations: EchoMutation[] = [];
  let textLost = false;
  const observer = new MutationObserver(() => {
    mutations.push({ t: performance.now(), text: element.textContent ?? "" });
  });
  observer.observe(element, { childList: true, characterData: true, subtree: true });
  input.focus();
  try {
    const warmup = echoWarmupText();
    for (let i = 0; i < warmup.length; i += 1) {
      keys.push(performance.now());
      dispatchTypingKey(input, warmup[i], warmup.slice(0, i + 1));
      await sleep(pace);
    }
    await pollFor(() => (element.textContent === `echo:${warmup}` ? true : null), {
      timeoutMs: MEASURE_TIMEOUT_MS,
      sleep,
    });
    dispatchTypingKey(input, "Backspace", "");
    await pollFor(() => (element.textContent === "echo:" ? true : null), {
      timeoutMs: MEASURE_TIMEOUT_MS,
      sleep,
    });
    mutations.length = 0;

    for (let i = 0; i < text.length; i += 1) {
      keys.push(performance.now());
      dispatchTypingKey(input, text[i], text.slice(0, i + 1));
      await sleep(pace);
    }
    try {
      await pollFor(() => (echoTextArrived(mutations, text) ? true : null), {
        timeoutMs: MEASURE_TIMEOUT_MS,
        sleep,
      });
    } catch {
      textLost = true;
    }
  } finally {
    observer.disconnect();
  }
  return { samples: matchEchoSamples(keys, mutations, text, ECHO_WARMUP_KEYS), textLost };
}

async function measureLaunch(): Promise<number[]> {
  const start = await pollFor(() => readMarkStart(GALLERY_MARK), {
    timeoutMs: READY_TIMEOUT_MS,
    sleep,
  });
  return [start];
}

async function measureStartToReady(seed: PluginsBenchSeed): Promise<number[]> {
  const target = seed.startToReady;
  if (target === undefined) throw new Error("startToReady has no target");
  await closeOverlays();
  navigateTo(`/plugin/${target.pluginId}/${target.pageId}`);
  const duration = await waitForPluginReady(target.pluginId);
  return [duration];
}

async function measureCommand(seed: PluginsBenchSeed): Promise<number[]> {
  const pluginId = "fixture-everything";
  await waitForPluginReady(pluginId);
  await closeOverlays();
  navigateTo("/book/plugins-bench");
  await sleep(500);
  await closeOverlays();
  const chord = stampChordOf(seed);
  const samples: number[] = [];
  for (let i = 0; i < seed.samples; i += 1) {
    samples.push(await pressStamp(chord));
    if (i < seed.samples - 1) await waitForStampToastGone();
  }
  return samples;
}

async function measureRemoteUi(seed: PluginsBenchSeed, pace: number): Promise<EchoSamples> {
  const text = seed.echoText ?? "";
  await closeOverlays();
  navigateTo("/plugin/fixture-bench/echo");
  const { input, element } = await waitForEchoPage();
  return measureEcho(input, element, text, pace);
}

async function runMode(seed: PluginsBenchSeed): Promise<EchoSamples> {
  switch (seed.mode) {
    case "launch":
      return { samples: await measureLaunch(), textLost: false };
    case "startToReady":
      return { samples: await measureStartToReady(seed), textLost: false };
    case "commandToEffect":
      return { samples: await measureCommand(seed), textLost: false };
    case "remoteUiEcho":
      return measureRemoteUi(seed, ECHO_PACE_MS);
    case "remoteUiBurst":
      return measureRemoteUi(seed, 0);
    default: {
      const unreachable: never = seed.mode;
      throw new Error(`unknown bench mode ${String(unreachable)}`);
    }
  }
}

export async function runPluginsBenchDriver(): Promise<void> {
  const seed = getPluginsBenchSeed();
  if (seed === null) return;
  let result: EchoSamples = { samples: [], textLost: false };
  let error: string | undefined;
  try {
    result = await runMode(seed);
  } catch (thrown) {
    error = thrown instanceof Error ? thrown.message : String(thrown);
    console.warn(`[plugins-bench] ${seed.mode} failed`, thrown);
    error = `${error} | ${await diagnosePlugins(seed)}`;
  }
  await post(seed, BENCH_COLLECTOR_PATHS.measure, {
    mode: seed.mode,
    samples: result.samples,
    ...(result.textLost ? { textLost: true } : {}),
    ...(error !== undefined ? { error } : {}),
  });
  await post(seed, BENCH_COLLECTOR_PATHS.done);
}
