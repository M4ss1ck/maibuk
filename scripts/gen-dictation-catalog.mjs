import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCrc32c } from "../src/features/dictation/crc32c.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const tag = process.argv[2] ?? "v0.1.5";
const metadataUrl = `https://raw.githubusercontent.com/moonshine-ai/moonshine/${tag}/core/moonshine-model-file-metadata.generated.cpp`;
const response = await fetch(metadataUrl);
if (!response.ok) throw new Error(`${metadataUrl}: HTTP ${response.status}`);
const src = await response.text();

const MOONSHINE_SOURCE = "https://huggingface.co/moonshine-ai/moonshine-streaming";
const PICK = {
  "tiny-streaming-en": { name: "Moonshine Tiny English", lang: "en", tier: "fast", punct: true },
  "small-streaming-en": {
    name: "Moonshine Small English",
    lang: "en",
    tier: "accurate",
    punct: true,
  },
  "tiny-streaming-es": { name: "Moonshine Tiny Spanish", lang: "es", tier: "fast", punct: false },
  "small-streaming-es": {
    name: "Moonshine Small Spanish",
    lang: "es",
    tier: "accurate",
    punct: false,
  },
};

const models = {};
for (const m of src.matchAll(/\{((?:"[^"]*"\s*)+),\s*(\d+),\s*"([^"]*)",\s*"([^"]*)"\}/g)) {
  const url = [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]).join("");
  const mm = url.match(/^https:\/\/download\.moonshine\.ai\/model\/([a-z-]+)\/([^/]+)\/(.+)$/);
  if (!mm || !PICK[mm[1]] || mm[3].includes("with_attention")) continue;
  models[mm[1]] ??= { dir: mm[2], files: [] };
  const model = models[mm[1]];
  model.files.push({
    name: mm[3],
    url,
    bytes: Number(m[2]),
    checksum: { algo: m[4], value: m[3] },
  });
}

const moonshine = Object.entries(PICK).map(([key, p]) => {
  const model = models[key];
  if (!model) throw new Error(`${key} missing from ${tag} metadata`);
  const size = key.split("-")[0];
  return {
    id: `moonshine-${size}-${p.lang}-${model.dir.replace("quantized_", "").replaceAll("_", "")}`,
    name: p.name,
    engine: "moonshine",
    languages: [p.lang],
    tier: p.tier,
    platforms: ["web", "tauri-linux"],
    files: model.files.sort((a, b) => a.name.localeCompare(b.name)),
    engineOptions: {
      arch: size === "tiny" ? "tiny-streaming" : "small-streaming",
      transcription_interval: "0.2",
    },
    capabilities: { casing: p.punct, punctuation: p.punct, streaming: true },
    source: MOONSHINE_SOURCE,
  };
});

function pinned(repo, sha, names) {
  return names.map((name) => ({ repo, sha, name }));
}

const HF = [
  {
    id: "tinyasr-en-es-it-pt-0b8ad96",
    name: "TinyASR",
    engine: "tinyasr",
    languages: ["en", "es"],
    recommendedFor: ["en", "es"],
    tier: "accurate",
    platforms: ["web", "tauri-linux", "tauri-windows"],
    source: "https://huggingface.co/TelegramMessenger/TinyASR",
    capabilities: { casing: true, punctuation: true, streaming: true },
    engineOptions: { model: "en-es-it-pt.tzf.gz", vad: "silero_vad.onnx.gz" },
    pins: pinned("TelegramMessenger/TinyASR", "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239", [
      "models/en-es-it-pt.tzf.gz",
      "models/silero_vad.onnx.gz",
    ]),
  },
  {
    id: "canary-180m-flash-int8-9077164",
    name: "Canary 180M Flash",
    engine: "sherpa",
    languages: ["en", "es"],
    tier: "accurate",
    platforms: ["tauri-linux"],
    source: "https://huggingface.co/nvidia/canary-180m-flash",
    capabilities: { casing: true, punctuation: true, streaming: false },
    engineOptions: {
      model: "canary",
      encoder: "encoder.int8.onnx",
      decoder: "decoder.int8.onnx",
      tokens: "tokens.txt",
      vad: "silero_vad.onnx",
      min_silence: "0.5",
      max_line: "8",
    },
    pins: [
      ...pinned(
        "csukuangfj/sherpa-onnx-nemo-canary-180m-flash-en-es-de-fr-int8",
        "9077164e0d3dd1d5353743e89ceaa1d3a770838c",
        ["decoder.int8.onnx", "encoder.int8.onnx", "tokens.txt"]
      ),
      ...pinned("csukuangfj/vad", "fba88cd2e921609e7675c3aaf51e0b9b295da4bc", ["silero_vad.onnx"]),
    ],
  },
  {
    id: "nemotron-3.5-streaming-160ms-int8-b3a4dbd",
    name: "Nemotron 3.5 Streaming",
    engine: "sherpa",
    languages: ["en", "es"],
    tier: "accurate",
    platforms: ["tauri-linux"],
    source: "https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b",
    capabilities: { casing: true, punctuation: true, streaming: true },
    engineOptions: {
      model: "transducer",
      encoder: "encoder.int8.onnx",
      decoder: "decoder.int8.onnx",
      joiner: "joiner.int8.onnx",
      tokens: "tokens.txt",
    },
    pins: pinned(
      "csukuangfj2/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11",
      "b3a4dbde84fba1a13cb4270e6730b525ac6a2db6",
      ["decoder.int8.onnx", "encoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"]
    ),
  },
];

async function measure(id, pin) {
  const name = basename(pin.name);
  const url = `https://huggingface.co/${pin.repo}/resolve/${pin.sha}/${pin.name}`;
  const local = join(ROOT, "vendor/moonshine/models", id, name);
  let chunks;
  if (existsSync(local)) {
    chunks = createReadStream(local);
  } else {
    const download = await fetch(url);
    if (!download.ok) throw new Error(`${url}: HTTP ${download.status}`);
    chunks = download.body;
  }
  const crc = createCrc32c();
  let bytes = 0;
  for await (const chunk of chunks) {
    crc.update(chunk);
    bytes += chunk.length;
  }
  return { name, url, bytes, checksum: { algo: "crc32c", value: crc.digestBase64() } };
}

const pinnedModels = [];
for (const entry of HF) {
  const files = [];
  for (const pin of entry.pins) files.push(await measure(entry.id, pin));
  pinnedModels.push({
    id: entry.id,
    name: entry.name,
    engine: entry.engine,
    languages: entry.languages,
    ...(entry.recommendedFor ? { recommendedFor: entry.recommendedFor } : {}),
    tier: entry.tier,
    platforms: entry.platforms,
    files: files.sort((a, b) => a.name.localeCompare(b.name)),
    engineOptions: entry.engineOptions,
    capabilities: entry.capabilities,
    source: entry.source,
  });
}

const recommended = pinnedModels.filter((spec) => spec.recommendedFor);
const others = pinnedModels.filter((spec) => !spec.recommendedFor);
const specs = [...recommended, ...moonshine, ...others];
const out = join(ROOT, "src/features/dictation/catalog.json");
writeFileSync(out, `${JSON.stringify(specs, null, 2)}\n`);
execFileSync(join(ROOT, "node_modules/.bin/biome"), ["format", "--write", out], {
  stdio: "ignore",
});
console.log(
  specs
    .map((s) => `${s.id} ${s.files.length} files ${s.files.reduce((a, f) => a + f.bytes, 0)} bytes`)
    .join("\n")
);
