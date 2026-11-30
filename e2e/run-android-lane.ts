// `pnpm bench:android-lane [options]`: the Android emulator lane (issue #925).
// It measures, on both AVDs `scripts/android-avds.sh` creates, the Plugin
// engine's own start-up and call latency (the Plugin conformance run),
// Reader's start-up measure, and, for a large EPUB, a ~50 MB PDF, and a large
// CBZ: how long each takes to open from the Shelf to its Reading Position, its
// page turns, and the host's heartbeat misses. It also times a 500-Document
// Shelf's first paint, and checks the medians against #917's targets (#965).
// It writes e2e/.output/android-lane/<started>/report.json and prints one table
// row per AVD.
//
// `--device <serial>` instead measures a physical phone without touching the
// app or its data: only the Shelf paint, in the phone's Chrome.
//
// Never in CI: it boots emulators. It needs `scripts/android-avds.sh create`
// once first, so both AVDs exist, and a working `adb` on PATH.

import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type AndroidDevice, type Page, _android as android, expect } from "@playwright/test";
import {
  buildFb2,
  buildFlowingEpub,
  buildImageEpub,
  buildLargeComicBook,
  buildLargePdf,
} from "../plugins/maibuk-reader/scripts/generate-fixtures.mjs";
import { buildPluginFrameEntry } from "../scripts/build-plugin";
import { pluginStartMeasure } from "@/features/plugins/bench/measure";
import { pluginHeartbeatMissMarkName } from "@/lib/bench-marks";
import { buildAndroidApp, findDebugApk } from "./conformance/android";
import {
  ANDROID_PACKAGE,
  PrerequisiteMissing,
  attachWebView,
  claimTestInstall,
  connectDevice,
} from "./frames/android";
import {
  type ReaderTargetRow,
  checkReaderTargets,
  median,
} from "../scripts/reader-bench-budget.mjs";
import { shelfOpenMessage } from "./reader-bench/shelf-open";
import { paintShelfOnce, prepareShelfFrame } from "./reader-bench/shelf-paint";
import {
  documentFrame,
  indicatorText,
  nowIn,
  pageIndicator,
  timeTurnInFrame,
} from "./reader-bench/support";
import { root } from "./run-steps.mjs";

const LANE_DIR = "e2e/.output/android-lane";
const CONFORMANCE_APK = `${LANE_DIR}/conformance.apk`;
const BENCH_APK = `${LANE_DIR}/bench.apk`;

/** The AVDs `scripts/android-avds.sh create` makes. */
const AVDS = ["maibuk_api26", "maibuk_api36"] as const;
type AvdName = (typeof AVDS)[number];

const USAGE = `usage: pnpm bench:android-lane [--avd ${AVDS.join("|")}|all] [--opens N] [--skip-build]
       pnpm bench:android-lane --device <serial>`;

/** The target both APKs build for; the AVDs' images are x86_64. */
const BUILD_TARGET = "x86_64";

/** How long one Document may take to show its first page, in ms. */
const OPEN_TIMEOUT_MS = 120_000;

/** Pages turned, and timed, in each fixture before its Reading Position is kept. */
const TURNS = 10;

/** Shelf paint loads: warm-ups thrown away, then samples, as the desktop bench. */
const SHELF_WARM_UPS = 2;
const SHELF_SAMPLES = 10;

/** Reader's Frame files; the lane builds `reader.js` into this folder first. */
const FRAME_DIR = "plugins/maibuk-reader/assets/ui";

/** The Reader Plugin's User Timing names, as the host emits them. */
const READER_START = pluginStartMeasure("maibuk-reader");
const READER_HEARTBEAT_MISS = pluginHeartbeatMissMarkName("maibuk-reader");

interface Options {
  avd: AvdName | "all";
  opens: number;
  skipBuild: boolean;
  /** A physical device's serial: Shelf paint only, in its Chrome, no app data. */
  device: string | null;
}

/** A bad invocation: the runner prints the usage and exits 2. */
class UsageError extends Error {}

/** One bench fixture, copied to the device's Downloads and opened from the Shelf. */
interface Fixture {
  id: "epub" | "pdf" | "cbz";
  file: string;
  /** The title Reader shows on the Shelf card: the file's metadata title where
   * Reader applies one (the EPUB's `dc:title`), else the file name's stem. */
  title: string;
  path: string;
}

/** The Plugin timings the conformance run recorded, null when it recorded none. */
interface PluginTimings {
  startMs: number | null;
  callLatencyMs: number | null;
}

/** One fixture's samples on one AVD. */
interface FixtureSamples {
  id: Fixture["id"];
  file: string;
  title: string;
  /** Opens from the Shelf to the kept Reading Position, ms. */
  samples: number[];
  medianMs: number | null;
  /** The page indicator at the kept Reading Position each open waited for. */
  position: string;
  /** Page turns, ms from the key: first change and settled (see timeTurnInFrame). */
  turnFirstMs: number[];
  turnSettledMs: number[];
  heartbeatMisses: number;
}

/**
 * A #917 story only a real Android WebView can prove (#965): what the AVD
 * showed, so a failed check is reported beside the numbers instead of
 * throwing them away.
 */
interface DeviceCheck {
  story: number;
  name: string;
  passed: boolean;
  detail: string;
}

/** One AVD's numbers, as the report and the table carry them. */
interface AvdReport {
  name: AvdName;
  webViewVersion: string;
  plugin: PluginTimings;
  readerStartMs: number | null;
  fixtures: FixtureSamples[];
  shelfPaint: ShelfPaint;
  targets: ReaderTargetRow[];
  checks: DeviceCheck[];
}

/** A Shelf paint run: the Documents it held, the cells drawn, and each sample. */
interface ShelfPaint {
  documents: number;
  cells: number;
  paintMs: number[];
}

/** A physical device's numbers: the Shelf paint only. */
interface DeviceReport {
  serial: string;
  model: string;
  browser: string;
  shelfPaint: ShelfPaint;
  targets: ReaderTargetRow[];
}

function parseArgs(argv: string[]): Options {
  const options: Options = { avd: "all", opens: 5, skipBuild: false, device: null };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--skip-build") options.skipBuild = true;
    else if (arg === "--avd") {
      const value = argv[++index];
      if (value !== "all" && !(AVDS as readonly string[]).includes(value ?? "")) {
        throw new UsageError(`--avd takes ${AVDS.join(", ")}, or all`);
      }
      options.avd = value as Options["avd"];
    } else if (arg === "--opens") {
      const value = Number(argv[++index]);
      if (!Number.isInteger(value) || value < 1) {
        throw new UsageError("--opens takes an integer of 1 or more");
      }
      options.opens = value;
    } else if (arg === "--device") {
      const value = argv[++index];
      if (!value || value.startsWith("--")) throw new UsageError("--device takes a serial");
      options.device = value;
    } else {
      throw new UsageError(`unknown option ${arg}`);
    }
  }
  return options;
}

/** Builds the two APKs the lane installs, and keeps them under the lane's output. */
function buildApks(): void {
  mkdirSync(resolve(root, LANE_DIR), { recursive: true });
  console.log("[android-lane] building the conformance APK");
  buildAndroidApp({ root, target: BUILD_TARGET, env: { VITE_PLUGIN_CONFORMANCE: "1" } });
  copyDebugApk(resolve(root, CONFORMANCE_APK));
  console.log("[android-lane] building the bench APK");
  buildAndroidApp({ root, target: BUILD_TARGET, env: { VITE_PLUGIN_BENCH: "1" } });
  copyDebugApk(resolve(root, BENCH_APK));
}

/** Copies the newest debug APK to `destination`, refusing when the build wrote none. */
function copyDebugApk(destination: string): void {
  const apk = findDebugApk(root);
  if (!apk) throw new PrerequisiteMissing("no debug APK under the Android build outputs");
  copyFileSync(apk, destination);
}

/** Writes the three fixtures into `dir`, the same generators the Reader bench uses. */
function writeFixtures(dir: string): Fixture[] {
  const fixtures = [
    { id: "epub", file: "images.epub", title: "Plates, large", bytes: buildImageEpub() },
    // Titles are the file stems, so each must not appear inside another's title.
    { id: "pdf", file: "bench-scan.pdf", title: "bench-scan", bytes: buildLargePdf() },
    { id: "cbz", file: "bench-comic.cbz", title: "bench-comic", bytes: buildLargeComicBook() },
  ] as const;
  return fixtures.map(({ id, file, title, bytes }) => {
    const path = join(dir, file);
    writeFileSync(path, bytes);
    return { id, file, title, path };
  });
}

/** Boots one AVD headless and returns the serial `scripts/android-avds.sh` prints. */
function bootAvd(name: AvdName): string {
  const serial = execFileSync("bash", ["scripts/android-avds.sh", "boot", name], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  if (serial === "")
    throw new PrerequisiteMissing(`scripts/android-avds.sh boot ${name} printed no serial`);
  return serial;
}

/** Shuts one AVD down; a failure here never replaces the measurement's own error. */
function stopAvd(serial: string): void {
  try {
    execFileSync("bash", ["scripts/android-avds.sh", "stop", serial], {
      cwd: root,
      stdio: "ignore",
    });
  } catch {
    console.warn(`[android-lane] could not stop ${serial}; stop it by hand`);
  }
}

/**
 * Runs the Plugin conformance lane against the booted AVD and reads the Plugin
 * timings it wrote. Android's T2-frame-ipc fails by design, so the exit code is
 * not the result: the JSON is.
 */
function runConformance(outPath: string): PluginTimings {
  const apk = resolve(root, CONFORMANCE_APK);
  if (!existsSync(apk))
    throw new PrerequisiteMissing(`${CONFORMANCE_APK} is missing; run without --skip-build`);
  spawnSync(
    "pnpm",
    ["conformance:plugins", "--platform", "android", "--apk", apk, "--out", outPath],
    { cwd: root, stdio: "inherit" }
  );
  const file = join(outPath, "plugins-conformance-android.json");
  if (!existsSync(file)) throw new PrerequisiteMissing(`conformance wrote no ${file}`);
  const run = JSON.parse(readFileSync(file, "utf8")) as {
    timings?: { startMs: number; callLatencyMs: number };
  };
  return {
    startMs: run.timings?.startMs ?? null,
    callLatencyMs: run.timings?.callLatencyMs ?? null,
  };
}

/** The Shelf cell for `title`, in the Reader Frame, found by its name rather than its position. */
function shelfCell(page: Page, title: string) {
  return documentFrame(page).getByRole("gridcell", { name: new RegExp(title) });
}

/** Waits for the Document's page indicator, the sign the first page is drawn. */
async function waitForFirstPage(page: Page): Promise<void> {
  await expect(pageIndicator(page)).toContainText(/\d+ of \d+/, { timeout: OPEN_TIMEOUT_MS });
}

/** The Shelf, by the Reader Frame's heading: Reader's landing page. */
async function waitForShelf(page: Page): Promise<void> {
  await expect(
    documentFrame(page).getByRole("heading", { name: /^(All Documents|Shelf)$/, level: 1 })
  ).toBeVisible({ timeout: OPEN_TIMEOUT_MS });
}

/**
 * Returns from a Document to the Shelf with the reading bar's Back button. At
 * phone width the bars hide while reading, so the button is clicked in the
 * page rather than tapped.
 */
async function backToShelf(page: Page): Promise<void> {
  await documentFrame(page)
    .locator("#back")
    .evaluate((button) => (button as HTMLElement).click());
  await waitForShelf(page);
}

/** A Built-in Plugin starts disabled on first sight (approveBuiltInCopy): turn Reader on once per install. */
async function enableReader(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/settings#plugins`);
  // A fresh install offers the Tutorial first; the offer comes once, so it may be absent.
  await page
    .getByRole("button", { name: "Not now", exact: true })
    .click({ timeout: 5_000 })
    .catch(() => {});
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Reader/ }).click();
  const toggle = main.getByRole("switch", { name: "Enable Reader" });
  // React Aria's switch input is visually hidden, so it takes keys, not a pointer click.
  if (!(await toggle.isChecked())) {
    await toggle.focus();
    await page.keyboard.press("Space");
  }
  await expect(toggle).toBeChecked();
}

/**
 * Taps a system UI element. The picker redraws while it loads, so a node found
 * a moment ago can go stale before the tap lands; a stale one is found again.
 */
async function tapSystemUi(
  pw: AndroidDevice,
  selector: Parameters<AndroidDevice["tap"]>[0]
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await pw.wait(selector, { timeout: 30_000 });
      await pw.tap(selector);
      return;
    } catch (error) {
      if (attempt >= 3 || !String(error).includes("StaleObjectException")) throw error;
    }
  }
}

/** Shelves one fixture once, through Import and the Android system file picker. */
async function shelve(page: Page, pw: AndroidDevice, fixture: Fixture): Promise<void> {
  const frame = documentFrame(page);
  await frame.getByRole("button", { name: "Import", exact: true }).click();
  await frame.getByRole("button", { name: /^Files/ }).click();
  // The picker reopens where it was last, so after the first pick the file is
  // already in view. Only otherwise go through the roots drawer, and pick its
  // Downloads row by id: the toolbar title also reads "Downloads" by then.
  const file = { text: fixture.file };
  const inView = await pw
    .wait(file, { timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!inView) {
    await tapSystemUi(pw, { desc: "Show roots" });
    await tapSystemUi(pw, { text: "Downloads", res: "android:id/title" });
  }
  await tapSystemUi(pw, file);
  await expect(shelfCell(page, fixture.title)).toBeVisible({ timeout: OPEN_TIMEOUT_MS });
}

/**
 * Opens a shelved fixture once, turns TURNS pages timing each, and goes back:
 * the Reading Position Reader keeps is then mid-Document, so the timed opens
 * that follow restore a real position, not the first page. Returns the turns
 * and the page indicator at the kept position.
 */
async function turnAndKeep(
  page: Page,
  fixture: Fixture
): Promise<{ position: string; firstMs: number[]; settledMs: number[] }> {
  await shelfCell(page, fixture.title).click();
  await waitForFirstPage(page);
  const firstMs: number[] = [];
  const settledMs: number[] = [];
  for (let turn = 0; turn < TURNS; turn++) {
    const timing = await timeTurnInFrame(page);
    firstMs.push(timing.firstMs);
    settledMs.push(timing.settledMs);
  }
  const position = await indicatorText(page);
  await backToShelf(page);
  return { position, firstMs, settledMs };
}

/** The folder Folder import picks on the device: one match on top, one in a subfolder, one skipped. */
const FOLDER_NAME = "maibuk-folder";
const FOLDER_ON_DEVICE = `/sdcard/Download/${FOLDER_NAME}`;
/** The Shelf titles the folder's two matches take (their metadata titles). */
const FOLDER_TITLES = ["Dune", "Notes from the Archive"] as const;

/** Runs one check, turning a throw into a failed row with its message. */
async function check(
  story: number,
  name: string,
  run: () => Promise<string>
): Promise<DeviceCheck> {
  const CHECK_LIMIT_MS = 90_000;
  try {
    // A system picker that never answers must not hang the lane and lose its numbers.
    const detail = await Promise.race([
      run(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`no answer in ${CHECK_LIMIT_MS} ms`)), CHECK_LIMIT_MS)
      ),
    ]);
    return { story, name, passed: true, detail };
  } catch (error) {
    const detail = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return { story, name, passed: false, detail };
  }
}

/**
 * #917 story 25 on Android: Import's Folder picks a folder in the system tree
 * picker, and Reader shelves every supported file in it and its subfolders
 * (the Kotlin walk behind `files.rs`'s Android `pick_folder`, which no unit
 * test reaches).
 */
async function checkFolderImport(
  page: Page,
  pw: AndroidDevice,
  serial: string,
  scratch: string
): Promise<string> {
  const local = join(scratch, FOLDER_NAME);
  mkdirSync(join(local, "nested"), { recursive: true });
  writeFileSync(join(local, "flowing.epub"), buildFlowingEpub());
  writeFileSync(join(local, "nested", "story.fb2"), buildFb2());
  writeFileSync(join(local, "nested", "notes.txt"), "Not a Document.\n");
  execFileSync("adb", ["-s", serial, "shell", "rm", "-rf", FOLDER_ON_DEVICE]);
  execFileSync("adb", ["-s", serial, "push", local, "/sdcard/Download/"], { stdio: "ignore" });

  const frame = documentFrame(page);
  await frame.getByRole("button", { name: "Import", exact: true }).click();
  await frame.getByRole("button", { name: /^Folder/ }).click();
  // The tree picker opens where the file picks left it, Downloads; otherwise
  // go there through the roots drawer, as `shelve` does.
  const folder = { text: FOLDER_NAME };
  const inView = await pw
    .wait(folder, { timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (!inView) {
    await tapSystemUi(pw, { desc: "Show roots" });
    await tapSystemUi(pw, { text: "Downloads", res: "android:id/title" });
  }
  await tapSystemUi(pw, folder);
  // Android 8 labels the button SELECT; later versions USE THIS FOLDER, then ask
  // to ALLOW. UiAutomator matches text exactly, case included.
  let picked = false;
  for (const text of ["SELECT", "Select", "USE THIS FOLDER", "Use this folder"]) {
    picked = await pw.tap({ text }, { timeout: 3_000 }).then(
      () => true,
      () => false
    );
    if (picked) break;
  }
  if (!picked) throw new Error("the tree picker showed no Select or Use this folder button");
  for (const text of ["ALLOW", "Allow"]) {
    const allowed = await pw.tap({ text }, { timeout: 3_000 }).then(
      () => true,
      () => false
    );
    if (allowed) break;
  }
  for (const title of FOLDER_TITLES) {
    await expect(shelfCell(page, title)).toBeVisible({ timeout: OPEN_TIMEOUT_MS });
  }
  await expect(shelfCell(page, "notes")).toHaveCount(0);
  // The background Import's report, if it shows, closes on Escape.
  await page.keyboard.press("Escape");
  return `shelved ${FOLDER_TITLES.join(" and ")} from ${FOLDER_NAME}/ and ${FOLDER_NAME}/nested/, skipped notes.txt`;
}

/**
 * #917 story 85 on Android: a real long-press on a word selects it and opens
 * Reader's selection menu. Chromium's emulated touch has no long-press
 * gesture, so only a device proves it. The press is `input swipe` held in
 * place at the word's screen position: the WebView's bounds from UiAutomator
 * plus the word's CSS box scaled by the device pixel ratio.
 */
async function checkLongPressSelection(page: Page, pw: AndroidDevice): Promise<string> {
  await shelfCell(page, "Dune").click();
  await waitForFirstPage(page);
  const frame = documentFrame(page);
  const line = frame.getByText("The spice must flow across Arrakis.", { exact: true });
  await expect(line).toBeVisible({ timeout: OPEN_TIMEOUT_MS });
  const box = await line.boundingBox();
  if (box === null) throw new Error("the first line has no box on screen");
  const ratio = await page.evaluate(() => window.devicePixelRatio);
  const webView = await pw.info({ clazz: "android.webkit.WebView" });
  // The word "spice", a little into the line: x past "The ", y at mid-line.
  const x = Math.round(webView.bounds.x + (box.x + Math.min(40, box.width / 4)) * ratio);
  const y = Math.round(webView.bounds.y + (box.y + box.height / 2) * ratio);
  await pw.shell(`input swipe ${x} ${y} ${x} ${y} 1200`);
  const menu = frame.getByRole("toolbar", { name: "Selection" });
  await expect(menu).toBeVisible({ timeout: 10_000 });
  const selected = await frame
    .locator("body")
    .evaluate(() => document.getSelection()?.toString() ?? "");
  if (selected.trim() === "") throw new Error("the selection menu showed with nothing selected");
  await page.keyboard.press("Escape");
  await backToShelf(page);
  return `long-press at (${x}, ${y}) selected "${selected.trim()}" and opened the selection menu`;
}

/** Times `samples` Shelf paints in `page` after the warm-ups; the Frame files must be routed already. */
async function measureShelfPaint(page: Page): Promise<ShelfPaint> {
  const open = shelfOpenMessage() as { shelf: { entries: unknown[] } };
  const paintMs: number[] = [];
  let cells = 0;
  for (let run = 0; run < SHELF_WARM_UPS + SHELF_SAMPLES; run++) {
    const sample = await paintShelfOnce(page, open);
    if (run < SHELF_WARM_UPS) continue;
    paintMs.push(sample.paintMs);
    cells = sample.cells;
  }
  return { documents: open.shelf.entries.length, cells, paintMs };
}

/** Builds Reader's Frame bundle into its source folder, as the desktop bench does. */
async function buildReaderFrame(): Promise<void> {
  const readerDir = resolve(root, "plugins/maibuk-reader");
  await buildPluginFrameEntry({
    sourceDir: readerDir,
    manifestPath: join(readerDir, "manifest.json"),
  });
}

/**
 * Installs the bench APK, shelves every fixture, times its page turns and
 * `opens` opens to its kept Reading Position, then the Shelf paint in the
 * app's WebView (the emulator holds no one's data, so the page may leave the app).
 */
async function measureReader(
  failureDir: string,
  options: Options,
  fixtures: Fixture[],
  benchApk: string
): Promise<
  Pick<AvdReport, "webViewVersion" | "readerStartMs" | "fixtures" | "shelfPaint" | "checks">
> {
  const serial = process.env.ANDROID_SERIAL;
  if (serial === undefined) throw new PrerequisiteMissing("ANDROID_SERIAL is not set");
  // A clean install every run: an earlier run's data keeps an older Reader copy
  // pinned, and Reader's first-sight path (enableReader) is what the lane measures.
  // The AVD holds no one's data; measureDevice never comes here.
  spawnSync("adb", ["-s", serial, "uninstall", ANDROID_PACKAGE], { stdio: "ignore" });
  execFileSync("adb", ["-s", serial, "install", "-r", "-t", benchApk], {
    cwd: root,
    stdio: "inherit",
  });
  const device = await connectDevice();
  await claimTestInstall(device);
  execFileSync(
    "adb",
    ["-s", serial, "push", ...fixtures.map((fixture) => fixture.path), "/sdcard/Download/"],
    { cwd: root, stdio: "inherit" }
  );

  const session = await attachWebView(device);
  try {
    const page = session.page;
    await enableReader(page, session.origin);
    await page.goto(`${session.origin}/plugin/maibuk-reader/reader`);
    await waitForShelf(page);
    const readerStartMs = await page.evaluate((name) => {
      const [entry] = performance.getEntriesByName(name);
      return entry ? entry.duration : null;
    }, READER_START);

    const results: FixtureSamples[] = [];
    for (const fixture of fixtures) {
      await shelve(page, session.pw, fixture);
      const kept = await turnAndKeep(page, fixture);
      const samples: number[] = [];
      let heartbeatMisses = 0;
      for (let open = 0; open < options.opens; open++) {
        await page.evaluate(() => performance.clearMarks());
        const started = await nowIn(page);
        await shelfCell(page, fixture.title).click();
        await expect(pageIndicator(page)).toHaveText(kept.position, {
          timeout: OPEN_TIMEOUT_MS,
        });
        const ended = await nowIn(page);
        samples.push(ended - started);
        heartbeatMisses += await page.evaluate(
          (name) => performance.getEntriesByName(name, "mark").length,
          READER_HEARTBEAT_MISS
        );
        await backToShelf(page);
      }
      results.push({
        id: fixture.id,
        file: fixture.file,
        title: fixture.title,
        samples,
        medianMs: samples.length ? median(samples) : null,
        position: kept.position,
        turnFirstMs: kept.firstMs,
        turnSettledMs: kept.settledMs,
        heartbeatMisses,
      });
    }
    const scratch = dirname(fixtures[0].path);
    const checks = [
      await check(25, "Folder import walks subfolders", () =>
        checkFolderImport(page, session.pw, serial, scratch)
      ),
      await check(85, "Long-press starts a selection", () =>
        checkLongPressSelection(page, session.pw)
      ),
    ];
    await prepareShelfFrame(page, resolve(root, FRAME_DIR));
    const shelfPaint = await measureShelfPaint(page);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    return {
      webViewVersion: session.version,
      readerStartMs,
      fixtures: results,
      shelfPaint,
      checks,
    };
  } catch (error) {
    // What the screen showed when a step failed, for the next run's fix. The
    // device's screenshot, not the page's: a system picker left open covers
    // the WebView, and the page's screenshot then never returns.
    mkdirSync(failureDir, { recursive: true });
    await session.pw.screenshot({ path: join(failureDir, "failure.png") }).catch(() => {});
    const tree = await session.page
      .locator("body")
      .ariaSnapshot()
      .catch(() => "");
    writeFileSync(join(failureDir, "failure-aria.txt"), `${session.page.url()}\n${tree}\n`);
    throw error;
  } finally {
    await session.close();
  }
}

/**
 * The physical-device mode: times the Shelf paint in the phone's Chrome, with
 * the Frame files served from this machine through Playwright's routing. The
 * app, its WebView, and its data are never touched; only a Chrome tab opens
 * and closes.
 */
async function measureDevice(serial: string): Promise<DeviceReport> {
  const device = (await android.devices()).find((candidate) => candidate.serial() === serial);
  if (!device) throw new PrerequisiteMissing(`Playwright does not see ${serial}`);
  const context = await device.launchBrowser();
  try {
    await prepareShelfFrame(context, resolve(root, FRAME_DIR));
    const page = await context.newPage();
    const browser = await page.evaluate(
      () => /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? "unknown"
    );
    const shelfPaint = await measureShelfPaint(page);
    await page.close();
    return {
      serial,
      model: device.model(),
      browser: `Chrome ${browser}`,
      shelfPaint,
      targets: checkReaderTargets({ shelfPaintMs: shelfPaint.paintMs }),
    };
  } finally {
    await context.close().catch(() => {});
    await device.close().catch(() => {});
  }
}

/** The samples #917's targets judge: every fixture's settled turns and opens, and the Shelf paint. */
function targetsOf(fixtures: FixtureSamples[], shelfPaint: ShelfPaint): ReaderTargetRow[] {
  return checkReaderTargets({
    pageTurnMs: fixtures.flatMap((fixture) => fixture.turnSettledMs),
    openToPositionMs: fixtures.flatMap((fixture) => fixture.samples),
    shelfPaintMs: shelfPaint.paintMs,
  });
}

/** Prints the target rows: median, target, and pass, miss, or unmeasured. */
function printTargets(heading: string, rows: ReaderTargetRow[]): void {
  console.log(`\n${heading}: #917 targets`);
  for (const row of rows) {
    const verdict = row.ok === null ? "unmeasured" : row.ok ? "pass" : "MISS";
    console.log(
      `  ${row.label.padEnd(40)} ${ms(row.value).padStart(6)}  < ${row.limit}  ${verdict}`
    );
  }
}

/** Boots one AVD, measures both lanes on it, and always stops it. */
async function measureAvd(
  name: AvdName,
  options: Options,
  runDir: string,
  fixtures: Fixture[]
): Promise<AvdReport> {
  console.log(`[android-lane] booting ${name}`);
  const serial = bootAvd(name);
  process.env.ANDROID_SERIAL = serial;
  console.log(`[android-lane] ${name} is ${serial}`);
  try {
    const plugin = runConformance(join(runDir, name));
    const benchApk = resolve(root, BENCH_APK);
    if (!existsSync(benchApk)) {
      throw new PrerequisiteMissing(`${BENCH_APK} is missing; run without --skip-build`);
    }
    const reader = await measureReader(join(runDir, name), options, fixtures, benchApk);
    return { name, ...reader, plugin, targets: targetsOf(reader.fixtures, reader.shelfPaint) };
  } finally {
    stopAvd(serial);
  }
}

/** A number in ms, rounded for the table; a missing one is a dash. */
function ms(value: number | null): string {
  return value === null ? "-" : String(Math.round(value));
}

/** Prints the per-AVD table: medians, Reader start, and heartbeat misses. */
function printTable(reports: AvdReport[]): void {
  const fixtureMedian = (report: AvdReport, id: Fixture["id"]): number | null =>
    report.fixtures.find((fixture) => fixture.id === id)?.medianMs ?? null;
  const rows = reports.map((report) => [
    report.name,
    report.webViewVersion,
    ms(report.plugin.startMs),
    ms(report.plugin.callLatencyMs),
    ms(report.readerStartMs),
    ms(fixtureMedian(report, "epub")),
    ms(fixtureMedian(report, "pdf")),
    ms(fixtureMedian(report, "cbz")),
    ms(report.targets.find((row) => row.id === "page-turn")?.value ?? null),
    ms(report.targets.find((row) => row.id === "shelf-paint")?.value ?? null),
    String(report.fixtures.reduce((total, fixture) => total + fixture.heartbeatMisses, 0)),
  ]);
  const header = [
    "AVD",
    "WebView",
    "plugin start",
    "plugin call",
    "reader start",
    "epub open",
    "pdf open",
    "cbz open",
    "turn",
    "shelf paint",
    "misses",
  ];
  const widths = header.map((title, index) =>
    Math.max(title.length, ...rows.map((row) => row[index].length))
  );
  const line = (cells: string[]): string =>
    cells
      .map((cell, index) => cell.padEnd(widths[index]))
      .join("  ")
      .trimEnd();
  console.log("\nAndroid emulator lane (issue #925), ms");
  console.log(line(header));
  for (const row of rows) console.log(line(row));
  for (const report of reports) {
    printTargets(report.name, report.targets);
    for (const row of report.checks) {
      console.log(
        `  ${row.passed ? "PASS" : "FAIL"}  #917 story ${row.story}: ${row.name} (${row.detail})`
      );
    }
  }
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  const runDir = resolve(root, LANE_DIR, String(startedAt));

  await buildReaderFrame();
  if (options.device !== null) {
    const report = await measureDevice(options.device);
    mkdirSync(runDir, { recursive: true });
    writeFileSync(
      join(runDir, "report.json"),
      `${JSON.stringify({ createdAt: new Date(startedAt).toISOString(), device: report }, null, 2)}\n`
    );
    printTargets(`${report.model} (${report.browser})`, report.targets);
    console.log(`\n[android-lane] report at ${LANE_DIR}/${startedAt}/report.json`);
    return 0;
  }

  if (!options.skipBuild) buildApks();

  const fixtureDir = mkdtempSync(join(tmpdir(), "maibuk-android-lane-"));
  try {
    const fixtures = writeFixtures(fixtureDir);
    const names = options.avd === "all" ? [...AVDS] : [options.avd];
    const reports: AvdReport[] = [];
    for (const name of names) {
      reports.push(await measureAvd(name, options, runDir, fixtures));
    }
    mkdirSync(runDir, { recursive: true });
    writeFileSync(
      join(runDir, "report.json"),
      `${JSON.stringify({ createdAt: new Date(startedAt).toISOString(), avds: reports }, null, 2)}\n`
    );
    printTable(reports);
    console.log(`\n[android-lane] report at ${LANE_DIR}/${startedAt}/report.json`);
    return 0;
  } finally {
    rmSync(fixtureDir, { recursive: true, force: true });
  }
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    if (error instanceof UsageError) {
      console.error(`${error.message}\n${USAGE}`);
      process.exit(2);
    }
    if (error instanceof PrerequisiteMissing) {
      console.error(`[android-lane] cannot run: ${error.message}`);
      process.exit(2);
    }
    console.error(
      `[android-lane] could not measure: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(2);
  }
);
