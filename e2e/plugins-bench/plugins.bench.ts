import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { pluginHighlightsMeasureName } from "@/lib/bench-marks";
import { ECHO_WARMUP_KEYS, echoWarmupText } from "@/features/plugins/bench/measure";
import { isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { PERF_BOOK, SEED_BOOK } from "../support/seed/names";
import { REPO_ROOT } from "../support/seed/seeds";
import { clonePluginSeeds, seedSettings } from "../support/storage";
import { expect, test } from "../support/test";
import { MEASUREMENT_FILES, type EchoMeasurement } from "./report";

function benchOutDir(): string {
  const dir = process.env.PLUGINS_BENCH_OUT;
  if (!dir) {
    throw new Error("PLUGINS_BENCH_OUT is not set: run the lane with `pnpm bench:plugins`");
  }
  return dir;
}
const OUT = benchOutDir();
const SAMPLES = Number(process.env.PLUGINS_BENCH_SAMPLES ?? 20);
if (!Number.isInteger(SAMPLES) || SAMPLES < 1) {
  throw new Error(
    `PLUGINS_BENCH_SAMPLES must be a positive integer, got "${process.env.PLUGINS_BENCH_SAMPLES}"`
  );
}

const WARMUPS = 2;
const GALLERY_MARK = "app.gallery.first-render";
const PLUGIN_READY_MARK = "plugin.start:fixture-everything";

const ON_DEMAND_FIXTURE = "fixture-everything-on-demand";

const EVERYTHING_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const BENCH_PERMISSIONS: PluginPermissionId[] = ["editor:read", "editor:decorate"];

const ECHOES_PLUGIN = "maibuk-echoes";
const ECHOES_PERMISSIONS: PluginPermissionId[] = ["library:read", "editor:read", "editor:decorate"];

function stampShortcut(): string {
  const path = resolve(REPO_ROOT, "e2e/.output/plugins/fixture-everything/manifest.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as {
    contributes?: { commands?: { id: string; defaults?: string[][] }[] };
  };
  const chord = manifest.contributes?.commands?.find((command) => command.id === "stamp")
    ?.defaults?.[0]?.[0];
  if (chord === undefined)
    throw new Error("fixture-everything declares no default Shortcut for stamp");
  return chord.replace(/Mod/g, "ControlOrMeta");
}
const STAMP_SHORTCUT = stampShortcut();
const STAMP_EFFECT = "Fixture stamped";
const ECHO_TEXT = Array.from({ length: SAMPLES }, (_, i) =>
  String.fromCharCode(97 + (i % 26))
).join("");
const ECHO_DELAY_MS = 120;

const navList = (page: Page) => page.getByRole("listbox", { name: "Primary navigation" });

function write(name: string, data: unknown): void {
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(data));
}

async function galleryFirstRender(page: Page): Promise<number> {
  await page.waitForFunction(
    (mark) => performance.getEntriesByName(mark).length > 0,
    GALLERY_MARK,
    { timeout: 30_000 }
  );
  return page.evaluate((mark) => performance.getEntriesByName(mark)[0].startTime, GALLERY_MARK);
}

async function measureLaunch(page: Page): Promise<number[]> {
  const samples: number[] = [];
  for (let i = 0; i < WARMUPS + SAMPLES; i++) {
    await page.goto("/");
    const start = await galleryFirstRender(page);
    if (i >= WARMUPS) samples.push(start);
  }
  return samples;
}

function pluginSurface(id: string): { pageId: string; title: string } {
  for (const dir of [
    resolve(REPO_ROOT, "e2e/.output/plugins", id),
    resolve(REPO_ROOT, "plugins", id),
  ]) {
    const manifestPath = resolve(dir, "manifest.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      contributes?: { pages?: { id: string; title: string }[] };
    };
    const page = manifest.contributes?.pages?.[0];
    if (page) return { pageId: page.id, title: page.title };
  }
  throw new Error(`no manifest with a page for Plugin "${id}"`);
}

function onDemandBuiltinIds(): string[] {
  const path = resolve(REPO_ROOT, "plugins/builtins.json");
  if (!existsSync(path)) return [];
  const list = JSON.parse(readFileSync(path, "utf8")) as { plugins?: unknown[] };
  const ids: string[] = [];
  for (const entry of list.plugins ?? []) {
    const id = typeof entry === "string" ? entry : (entry as { id?: string }).id;
    if (id === undefined) continue;
    const manifestPath = resolve(REPO_ROOT, "plugins", id, "manifest.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { lifecycle?: string };
    if (manifest.lifecycle === "on-demand") ids.push(id);
  }
  return ids;
}

async function measureStart(page: Page, id: string): Promise<number[]> {
  const surface = pluginSurface(id);
  const measure = `plugin.start:${id}`;
  const samples: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    await page.goto("/");
    const option = navList(page).getByRole("option", { name: new RegExp(`^${surface.title}`) });
    await expect(option).toBeVisible({ timeout: 15_000 });
    await tabTo(page, navList(page).getByRole("option", { name: /^Books/ }));
    await pressUntilFocused(page, "ArrowDown", option, { max: 12 });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/plugin/${id}/${surface.pageId}$`));
    await page.waitForFunction(
      (name) => performance.getEntriesByName(name, "measure").length > 0,
      measure,
      { timeout: 15_000 }
    );
    samples.push(
      await page.evaluate(
        (name) => performance.getEntriesByName(name, "measure")[0].duration,
        measure
      )
    );
  }
  return samples;
}

async function openChapter(page: Page): Promise<void> {
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: SEED_BOOK.title, level: 1 })).toBeVisible();
  const pane = page.getByRole("complementary", { name: "Chapter list" });
  for (let i = 0; i < 3; i++) {
    if (await isFocusWithin(pane)) break;
    await page.keyboard.press("Escape");
  }
  const grid = page.getByRole("grid", { name: "Chapters" });
  await tabTo(page, grid.getByRole("row", { selected: true }));
}

async function pressStamp(page: Page): Promise<number> {
  await page.evaluate((effect) => {
    const w = window as unknown as {
      __benchCmd: { lastKey: number; sample: number | null; armed: boolean };
    };
    w.__benchCmd = { lastKey: 0, sample: null, armed: false };
    const onKey = (event: KeyboardEvent) => {
      w.__benchCmd.lastKey = event.timeStamp;
      w.__benchCmd.armed = true;
    };
    window.addEventListener("keydown", onKey, true);
    const observer = new MutationObserver(() => {
      const probe = w.__benchCmd;
      if (!probe.armed) return;
      const toast = [...document.querySelectorAll('[role="status"]')].find((el) =>
        el.textContent?.includes(effect)
      );
      if (!toast) return;
      probe.armed = false;
      const keyedAt = probe.lastKey;
      requestAnimationFrame(() => {
        probe.sample = performance.now() - keyedAt;
        observer.disconnect();
        window.removeEventListener("keydown", onKey, true);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }, STAMP_EFFECT);
  await page.keyboard.press(STAMP_SHORTCUT);
  await page.waitForFunction(
    () =>
      (window as unknown as { __benchCmd: { sample: number | null } }).__benchCmd.sample !== null,
    undefined,
    { timeout: 15_000 }
  );
  return page.evaluate(
    () =>
      (window as unknown as { __benchCmd: { sample: number | null } }).__benchCmd.sample as number
  );
}

async function waitForStampToastGone(page: Page): Promise<void> {
  await page.waitForFunction(
    (effect) =>
      ![...document.querySelectorAll('[role="status"]')].some((element) =>
        element.textContent?.includes(effect)
      ),
    STAMP_EFFECT,
    { timeout: 15_000 }
  );
}

async function measureCommand(page: Page): Promise<number[]> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/");
  await page.waitForFunction(
    (mark) => performance.getEntriesByName(mark, "measure").length > 0,
    PLUGIN_READY_MARK,
    { timeout: 20_000 }
  );
  await openChapter(page);
  const samples: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    samples.push(await pressStamp(page));
    if (i < SAMPLES - 1) await waitForStampToastGone(page);
  }
  return samples;
}

async function waitForEcho(page: Page, value: string): Promise<void> {
  await page.waitForFunction((expected) => {
    const el = [...document.querySelectorAll("p")].find((p) => p.textContent?.startsWith("echo:"));
    return el?.textContent === expected;
  }, value);
}

async function measureEcho(page: Page, text: string, delay: number): Promise<EchoMeasurement> {
  const field = page.getByRole("textbox", { name: "Echo input" });
  await expect(field).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Row 1000", { exact: true })).toBeVisible({ timeout: 15_000 });
  await field.focus();

  await page.evaluate(() => {
    const w = window as unknown as {
      __benchEcho: { keys: number[]; mutations: { t: number; text: string }[]; armed: boolean };
    };
    const el = [...document.querySelectorAll("p")].find((p) => p.textContent?.startsWith("echo:"));
    if (!el) throw new Error("the echo Text was not found");
    w.__benchEcho = { keys: [], mutations: [], armed: false };
    window.addEventListener(
      "keydown",
      (event) => {
        if (w.__benchEcho.armed) w.__benchEcho.keys.push(event.timeStamp);
      },
      true
    );
    const observer = new MutationObserver(() => {
      if (!w.__benchEcho.armed) return;
      w.__benchEcho.mutations.push({ t: performance.now(), text: el.textContent ?? "" });
    });
    observer.observe(el, { childList: true, characterData: true, subtree: true });
  });

  const warmup = echoWarmupText(ECHO_WARMUP_KEYS);
  await page.keyboard.type(warmup, { delay });
  await waitForEcho(page, `echo:${warmup}`);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await waitForEcho(page, "echo:");

  await page.evaluate(() => {
    const w = window as unknown as {
      __benchEcho: { keys: number[]; mutations: unknown[]; armed: boolean };
    };
    w.__benchEcho.keys = [];
    w.__benchEcho.mutations = [];
    w.__benchEcho.armed = true;
  });

  await page.keyboard.type(text, { delay });
  let textLost = false;
  try {
    await page.waitForFunction(
      (full) => {
        const w = window as unknown as { __benchEcho: { mutations: { text: string }[] } };
        return w.__benchEcho.mutations.some((entry) => entry.text === `echo:${full}`);
      },
      text,
      { timeout: 20_000 }
    );
  } catch {
    textLost = true;
  }

  const { keys, mutations } = await page.evaluate(() => {
    const w = window as unknown as {
      __benchEcho: { keys: number[]; mutations: { t: number; text: string }[] };
    };
    return { keys: w.__benchEcho.keys, mutations: w.__benchEcho.mutations };
  });
  const samples: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const expected = `echo:${text.slice(0, i + 1)}`;
    const mutation = mutations.find((entry) => entry.text.includes(expected));
    if (mutation !== undefined && keys[i] !== undefined) samples.push(mutation.t - keys[i]);
  }
  return { samples, textLost };
}

const DATA_TABLE_WINDOW_MEASURE = "fixture.dataTable.window";

async function measureDataTableWindow(
  page: Page
): Promise<{ windowMs: number[]; frameMs: number[] }> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-bench/grid");
  await expect(page.getByRole("grid", { name: "Bench grid" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^window:/)).toBeVisible({ timeout: 30_000 });
  const samples = await page.evaluate(
    async ({ samples, warmups, measure }) => {
      const marker = [...document.querySelectorAll("p")].find((entry) =>
        entry.textContent?.startsWith("window:")
      );
      if (marker === undefined) throw new Error("no window marker");
      const grid = document.querySelector('[role="grid"][aria-label="Bench grid"]');
      const scroller = grid?.querySelector('[role="rowgroup"]')?.parentElement;
      if (!(scroller instanceof HTMLElement)) throw new Error("no Data Table scroller");
      const waitForMarker = (before: string) =>
        new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            if (marker.textContent === before) return;
            observer.disconnect();
            resolve();
          });
          observer.observe(marker, { childList: true, subtree: true, characterData: true });
        });
      const windowMs: number[] = [];
      const frameMs: number[] = [];
      for (let index = 0; index < warmups + samples; index += 1) {
        const before = marker.textContent ?? "";
        const done = waitForMarker(before);
        const frames: number[] = [];
        let running = true;
        let last = 0;
        const tick = (time: number) => {
          if (last > 0) frames.push(time - last);
          last = time;
          if (running) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        const started = performance.now();
        scroller.scrollTop += 44;
        await done;
        const elapsed = performance.now() - started;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        running = false;
        if (index < warmups) continue;
        windowMs.push(elapsed);
        frameMs.push(...frames);
        performance.measure(measure, { start: started, end: started + elapsed });
      }
      return { windowMs, frameMs };
    },
    { samples: SAMPLES, warmups: WARMUPS, measure: DATA_TABLE_WINDOW_MEASURE }
  );
  return samples;
}

test.describe("dataTableWindow: 10,000 rows with custom cells", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-bench"],
    pluginApprovals: [{ pluginId: "fixture-bench", granted: BENCH_PERMISSIONS }],
  });
  test("dataTableWindow", async ({ page }) => {
    const result = await measureDataTableWindow(page);
    write(MEASUREMENT_FILES.dataTableWindow, result.windowMs);
    write(MEASUREMENT_FILES.dataTableFrame, result.frameMs);
  });
});

test.describe("dataTableWindow at 4x CPU throttle", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-bench"],
    pluginApprovals: [{ pluginId: "fixture-bench", granted: BENCH_PERMISSIONS }],
  });
  test("dataTableWindow4x", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "CPU throttling needs CDP");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const result = await measureDataTableWindow(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    write(MEASUREMENT_FILES.dataTableWindow4x, result.windowMs);
  });
});

test.describe("launch: no Plugins", () => {
  test.use({ library: "empty" });
  test("launch-baseline", async ({ page }) => {
    write("launch-baseline", await measureLaunch(page));
  });
});

test.describe("launch: twenty on-demand clones", () => {
  test.use({ library: "empty", plugins: clonePluginSeeds("fixture-everything-on-demand", 20) });
  test("launch-installed20", async ({ page }) => {
    write("launch-installed20", await measureLaunch(page));
  });
});

test.describe("launch: three persistent", () => {
  test.use({ library: "empty", plugins: clonePluginSeeds("fixture-everything", 3) });
  test("launch-persistent3", async ({ page }) => {
    write("launch-persistent3", await measureLaunch(page));
  });
});

test.describe("startToReady: on-demand Plugins", () => {
  test.use({
    library: "empty",
    plugins: [ON_DEMAND_FIXTURE, ECHOES_PLUGIN],
    pluginApprovals: [{ pluginId: ECHOES_PLUGIN, granted: ECHOES_PERMISSIONS }],
    builtInPlugins: [{ id: ECHOES_PLUGIN }],
  });
  test("startToReady", async ({ page }) => {
    await seedSettings(page, { lastPath: null });
    const ids = [ON_DEMAND_FIXTURE, ECHOES_PLUGIN, ...onDemandBuiltinIds()].filter(
      (id, index, all) => all.indexOf(id) === index
    );
    const result: Record<string, number[]> = {};
    for (const id of ids) result[id] = await measureStart(page, id);
    write("startToReady", result);
  });
});

test.describe("commandToEffect: the stamp Command", () => {
  test.use({
    library: "oneBookThreeChapters",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: EVERYTHING_PERMISSIONS }],
  });
  test("commandToEffect", async ({ page }) => {
    write("commandToEffect", await measureCommand(page));
  });
});

test.describe("remoteUiEcho: typing into the echo page", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-bench"],
    pluginApprovals: [{ pluginId: "fixture-bench", granted: BENCH_PERMISSIONS }],
  });
  test("remoteUiEcho", async ({ page }) => {
    await seedSettings(page, { lastPath: null });
    await page.goto("/plugin/fixture-bench/echo");
    write("remoteUiEcho", await measureEcho(page, ECHO_TEXT, ECHO_DELAY_MS));
  });
});

test.describe("remoteUiBurst: typing into the echo page in a burst", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-bench"],
    pluginApprovals: [{ pluginId: "fixture-bench", granted: BENCH_PERMISSIONS }],
  });
  test("remoteUiBurst", async ({ page }) => {
    await seedSettings(page, { lastPath: null });
    await page.goto("/plugin/fixture-bench/echo");
    write("remoteUiBurst", await measureEcho(page, ECHO_TEXT, 0));
  });
});

const ECHOES_RECOMPUTE_GLOBAL = "__maibukEchoesRecomputeMs";
const ECHOES_HIGHLIGHTS_MEASURE = pluginHighlightsMeasureName(ECHOES_PLUGIN);
const ECHOES_WARMUPS = 2;

interface EchoesProbe {
  armed: boolean;
  lastKey: number;
}

function echoSampleToken(index: number): string {
  const first = String.fromCharCode(97 + (index % 26));
  const second = String.fromCharCode(97 + (Math.floor(index / 26) % 26));
  return `zq${first}${second}`;
}

async function armEchoesProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __benchEchoes?: EchoesProbe };
    w.__benchEchoes = { armed: false, lastKey: 0 };
    window.addEventListener(
      "keydown",
      (event) => {
        const probe = w.__benchEchoes;
        if (probe && probe.armed) probe.lastKey = event.timeStamp;
      },
      true
    );
  });
}

async function armEchoesSample(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = (window as unknown as { __benchEchoes: EchoesProbe }).__benchEchoes;
    probe.lastKey = 0;
    probe.armed = true;
  });
}

async function clearEchoesMeasures(page: Page): Promise<void> {
  await page.evaluate((name) => performance.clearMeasures(name), ECHOES_HIGHLIGHTS_MEASURE);
}

async function readEchoesMeasures(page: Page): Promise<number[]> {
  return page.evaluate(
    (name) => performance.getEntriesByName(name, "measure").map((entry) => entry.duration),
    ECHOES_HIGHLIGHTS_MEASURE
  );
}

async function echoesMeasureCount(page: Page): Promise<number> {
  return page.evaluate(
    (name) => performance.getEntriesByName(name, "measure").length,
    ECHOES_HIGHLIGHTS_MEASURE
  );
}

async function echoesRefreshLatency(page: Page): Promise<number | null> {
  return page.evaluate((name) => {
    const probe = (window as unknown as { __benchEchoes: EchoesProbe }).__benchEchoes;
    const entries = performance.getEntriesByName(name, "measure");
    const first = entries.find((entry) => entry.startTime >= probe.lastKey);
    return first === undefined ? null : first.startTime + first.duration - probe.lastKey;
  }, ECHOES_HIGHLIGHTS_MEASURE);
}

async function echoesWorkers(page: Page) {
  const found = [];
  for (const worker of page.workers()) {
    try {
      const hasRing = await worker.evaluate(
        (key) => Array.isArray((self as unknown as Record<string, unknown>)[key]),
        ECHOES_RECOMPUTE_GLOBAL
      );
      if (hasRing) found.push(worker);
    } catch {}
  }
  return found;
}

async function clearEchoesRecompute(page: Page): Promise<void> {
  for (const worker of await echoesWorkers(page)) {
    await worker.evaluate((key) => {
      const ring = (self as unknown as Record<string, unknown>)[key];
      if (Array.isArray(ring)) ring.length = 0;
    }, ECHOES_RECOMPUTE_GLOBAL);
  }
}

async function readEchoesRecompute(page: Page): Promise<number[]> {
  for (const worker of await echoesWorkers(page)) {
    const values = await worker.evaluate((key) => {
      const ring = (self as unknown as Record<string, unknown>)[key];
      return Array.isArray(ring) ? [...(ring as number[])] : [];
    }, ECHOES_RECOMPUTE_GLOBAL);
    if (values.length > 0) return values;
  }
  return [];
}

interface EchoesHighlightsMeasurement {
  hostUpdateMs: number[];
  workerRecomputeMs: number[];
  refreshLatencyMs: number[];
}

async function measureEchoesHighlights(page: Page): Promise<EchoesHighlightsMeasurement> {
  await page.goto("/");
  await expect(navList(page).getByRole("option", { name: /^Echoes/ })).toBeVisible({
    timeout: 60_000,
  });

  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: PERF_BOOK.title, level: 1 })).toBeVisible();
  const editor = page.getByRole("textbox", { name: `Text of ${PERF_BOOK.longChapter}` });
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");

  await armEchoesProbe(page);
  await page.keyboard.press("Alt+F7");
  await expect(page.locator("[data-plugin-highlight]").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);

  await clearEchoesMeasures(page);
  await clearEchoesRecompute(page);

  const total = ECHOES_WARMUPS + SAMPLES;
  const refreshes: number[] = [];
  for (let i = 0; i < total; i++) {
    await armEchoesSample(page);
    const before = await echoesMeasureCount(page);
    const token = echoSampleToken(i);
    await page.keyboard.type(` ${token} ${token}`);
    await page.waitForFunction(
      ({ name, seen }) => performance.getEntriesByName(name, "measure").length > seen,
      { name: ECHOES_HIGHLIGHTS_MEASURE, seen: before },
      { timeout: 20_000 }
    );
    const latency = await echoesRefreshLatency(page);
    if (latency !== null) refreshes.push(latency);
  }

  return {
    hostUpdateMs: await readEchoesMeasures(page),
    workerRecomputeMs: await readEchoesRecompute(page),
    refreshLatencyMs: refreshes.slice(ECHOES_WARMUPS),
  };
}

test.describe("echoesHighlights: typing in the long Chapter with Echoes on", () => {
  test.use({
    library: "perfLongChapter",
    plugins: [ECHOES_PLUGIN],
    pluginApprovals: [{ pluginId: ECHOES_PLUGIN, granted: ECHOES_PERMISSIONS }],
    builtInPlugins: [{ id: ECHOES_PLUGIN }],
  });
  test("echoesHighlights", async ({ page }) => {
    await seedSettings(page, { lastPath: null });
    const result = await measureEchoesHighlights(page);
    write(MEASUREMENT_FILES.echoHighlightUpdate, result.hostUpdateMs);
    write(MEASUREMENT_FILES.echoWorkerRecompute, result.workerRecomputeMs);
    write(MEASUREMENT_FILES.echoRefreshLatency, result.refreshLatencyMs);
  });
});
