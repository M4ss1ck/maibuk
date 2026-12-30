import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox } from "@playwright/test";
import { build, preview } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const configFile = join(here, "vite.config.ts");
const catalogPath = join(repoRoot, "src/features/dictation/catalog.json");
const modelsDir = join(repoRoot, "vendor/moonshine/models");
const audioDir = join(repoRoot, "vendor/moonshine/audio");
const outDir = join(repoRoot, "vendor/moonshine/conformance");

const PROSE =
  "The rain had not stopped since Tuesday, and Marta counted the drips from the ceiling. ";
const TYPE_FOR_MS = 30_000;
const TYPE_EVERY_MS = 111;

const AUDIO = { en: "two_cities_16k.wav", es: "quijote_es_16k.wav" };

function languageRuns(spec) {
  return spec.languages.map((language) => ({
    modelId: spec.id,
    runId: spec.languages.length > 1 ? `${spec.id}-${language}` : spec.id,
    language,
    audio: AUDIO[language],
  }));
}

function playWavAsMicrophone(url) {
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new AudioContext();
    const bytes = await (await fetch(url)).arrayBuffer();
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(bytes);
    const microphone = context.createMediaStreamDestination();
    source.connect(microphone);
    await context.resume();
    source.start();
    return microphone.stream;
  };
}

const BROWSERS = {
  chromium: {
    backend: "web",
    launch: (wav) =>
      chromium.launch({
        args: [
          "--use-fake-ui-for-media-stream",
          "--use-fake-device-for-media-stream",
          `--use-file-for-fake-audio-capture=${wav}%noloop`,
          "--autoplay-policy=no-user-gesture-required",
        ],
      }),
    prepare: async () => {},
  },
  firefox: {
    backend: "web-firefox",
    launch: () =>
      firefox.launch({
        firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 },
      }),
    prepare: (page, audio) => page.addInitScript(playWavAsMicrophone, `/audio/${audio}`),
  },
};

function wavSeconds(path) {
  const buf = readFileSync(path);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE")
    throw new Error(`${path}: not a WAV`);
  let offset = 12;
  let byteRate = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") byteRate = buf.readUInt32LE(body + 8);
    if (id === "data") {
      if (!byteRate) throw new Error(`${path}: data chunk before fmt`);
      return size / byteRate;
    }
    offset = body + size + (size % 2);
  }
  throw new Error(`${path}: no data chunk`);
}

async function typeFor(page, ms) {
  await page.focus("#typing");
  const end = Date.now() + ms;
  let i = 0;
  while (Date.now() < end) {
    await page.keyboard.type(PROSE[i++ % PROSE.length], { delay: 0 });
    await page.waitForTimeout(TYPE_EVERY_MS);
  }
}

async function main() {
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  const args = process.argv.slice(2);
  const useFirefox = args.includes("--firefox");
  const browserUnderTest = BROWSERS[useFirefox ? "firefox" : "chromium"];
  const named = args.filter((arg) => arg !== "--firefox");
  const ids = named.length
    ? named
    : catalog.filter((m) => m.platforms.includes("web")).map((m) => m.id);
  const runs = [];

  const missing = [];
  for (const id of ids) {
    const spec = catalog.find((m) => m.id === id);
    if (!spec) {
      console.error(`unknown model: ${id}`);
      process.exit(1);
    }
    if (!existsSync(join(modelsDir, id))) missing.push(`vendor/moonshine/models/${id}`);
    for (const run of languageRuns(spec)) {
      runs.push(run);
      if (!existsSync(join(audioDir, run.audio)))
        missing.push(`vendor/moonshine/audio/${run.audio}`);
    }
  }
  if (missing.length) {
    console.error(`missing: ${missing.join(", ")}`);
    console.error("run pnpm fetch:dictation --test-assets");
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  await build({ configFile });
  symlinkSync(modelsDir, join(outDir, "harness-dist/models"), "dir");
  symlinkSync(audioDir, join(outDir, "harness-dist/audio"), "dir");
  const server = await preview({ configFile });
  const pageUrl =
    process.env.CONFORMANCE_URL ?? new URL("harness.html", server.resolvedUrls.local[0]).href;
  console.log(`harness at ${pageUrl}`);

  try {
    for (const run of runs) {
      const wav = join(audioDir, run.audio);
      const input = { ...run, backend: browserUnderTest.backend, audioSeconds: wavSeconds(wav) };
      const browser = await browserUnderTest.launch(wav);
      try {
        const page = await browser.newPage();
        page.on("console", (m) => {
          if (m.type() === "error") console.error(`  [console] ${m.text()}`);
        });
        page.on("pageerror", (e) => console.error(`  [pageerror] ${e.message}`));
        await page.route(/\/models\/.+\.gz$/, (route) =>
          route.fulfill({
            path: join(modelsDir, new URL(route.request().url()).pathname.replace("/models/", "")),
            contentType: "application/gzip",
          })
        );
        await browserUnderTest.prepare(page, run.audio);
        await page.goto(pageUrl);
        const runPromise = page.evaluate((value) => window.__conformance.run(value), input);
        await typeFor(page, TYPE_FOR_MS);
        await runPromise;
        const result = await page.evaluate(() => window.__conformance.result);
        writeFileSync(
          join(outDir, `${input.backend}-${run.runId}.json`),
          `${JSON.stringify(result, null, 2)}\n`
        );
        const s = result.summary;
        console.log(
          `${input.backend} ${run.runId}: load ${s.loadMs} ms, finals ${result.trace.length}, ` +
            `longTasks>50 ${s.longTasksOver50}, typing max ${s.typingEventMaxMs} ms, ` +
            `violations ${s.contractViolations.length}`
        );
      } finally {
        await browser.close();
      }
    }
  } finally {
    await server.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
