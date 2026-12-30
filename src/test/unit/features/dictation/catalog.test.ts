import { describe, expect, it } from "vitest";
import catalogData from "@/features/dictation/catalog.json";
import {
  isRecommendedFor,
  MODEL_CATALOG,
  modelsFor,
  parseModelCatalog,
  validateCatalog,
} from "@/features/dictation/catalog";
import type { ModelSpec } from "@/features/dictation/types";

const fixture: ModelSpec = {
  id: "fake-tiny-pt-1",
  name: "Fake Tiny",
  engine: "moonshine",
  languages: ["en"],
  tier: "fast",
  platforms: ["web"],
  files: [
    {
      name: "a.bin",
      url: "https://example.test/a.bin",
      bytes: 9,
      checksum: { algo: "crc32c", value: "4waSgw==" },
    },
  ],
  engineOptions: {},
  capabilities: { casing: true, punctuation: true, streaming: true },
  source: "https://example.test/fake",
};

describe("MODEL_CATALOG", () => {
  it("is valid", () => {
    expect(validateCatalog(MODEL_CATALOG)).toEqual([]);
  });

  it("offers Fast and Accurate in English and Spanish on web and Linux", () => {
    for (const platform of ["web", "tauri-linux"] as const) {
      const pairs = modelsFor(MODEL_CATALOG, platform)
        .filter((m) => m.engine === "moonshine")
        .map((m) => `${m.languages[0]}-${m.tier}`);
      expect(pairs.sort()).toEqual(["en-accurate", "en-fast", "es-accurate", "es-fast"]);
    }
  });

  it("names every model and links its https source", () => {
    for (const m of MODEL_CATALOG) {
      expect(m.name.trim(), m.id).not.toBe("");
      expect(m.source.startsWith("https://"), m.id).toBe(true);
    }
  });

  it("marks Spanish Moonshine models as uncased and unpunctuated", () => {
    const es = MODEL_CATALOG.filter((m) => m.engine === "moonshine" && m.languages.includes("es"));
    expect(es.length).toBeGreaterThan(0);
    expect(es.every((m) => !m.capabilities.casing && !m.capabilities.punctuation)).toBe(true);
  });

  it("sets the 0.2 s transcription interval on every Moonshine model", () => {
    const moonshine = MODEL_CATALOG.filter((m) => m.engine === "moonshine");
    expect(moonshine.every((m) => m.engineOptions.transcription_interval === "0.2")).toBe(true);
  });

  it("ships the sherpa-onnx models for Linux only, in English and Spanish", () => {
    const sherpa = MODEL_CATALOG.filter((m) => m.engine === "sherpa");
    expect(sherpa.map((m) => m.name).sort()).toEqual([
      "Canary 180M Flash",
      "Nemotron 3.5 Streaming",
    ]);
    for (const m of sherpa) {
      expect(m.platforms, m.id).toEqual(["tauri-linux"]);
      expect(m.languages, m.id).toEqual(["en", "es"]);
    }
  });

  it("lists TinyASR first and recommends it in both Dictation Languages", () => {
    const [first, ...others] = MODEL_CATALOG;
    expect(first).toMatchObject({
      name: "TinyASR",
      engine: "tinyasr",
      tier: "accurate",
      languages: ["en", "es"],
      recommendedFor: ["en", "es"],
      platforms: ["web", "tauri-linux", "tauri-windows"],
    });
    expect(others.filter((m) => m.recommendedFor)).toEqual([]);
  });

  it("offers only TinyASR on Windows", () => {
    expect(modelsFor(MODEL_CATALOG, "tauri-windows").map((m) => m.name)).toEqual(["TinyASR"]);
  });

  it("marks Canary as offline and Nemotron as streaming", () => {
    const canary = MODEL_CATALOG.find((m) => m.name === "Canary 180M Flash");
    const nemotron = MODEL_CATALOG.find((m) => m.name === "Nemotron 3.5 Streaming");
    expect(canary?.capabilities.streaming).toBe(false);
    expect(nemotron?.capabilities.streaming).toBe(true);
  });
});

describe("parseModelCatalog()", () => {
  const { capabilities: _capabilities, ...withoutCapabilities } = fixture;

  it("keeps every shipped entry in its order", () => {
    expect(parseModelCatalog(catalogData)).toEqual(catalogData);
    expect(MODEL_CATALOG).toEqual(catalogData);
  });

  it("returns ModelSpec[] without a cast", () => {
    const specs: ModelSpec[] = parseModelCatalog(catalogData);
    expect(specs).toHaveLength(MODEL_CATALOG.length);
  });

  it("rejects input that is not an array", () => {
    expect(() => parseModelCatalog({})).toThrow("expected an array");
  });

  it("rejects a non-object entry", () => {
    expect(() => parseModelCatalog(["nope"])).toThrow("#0: entry: expected an object");
  });

  it.each([
    ["unknown engine", { ...fixture, engine: "whisper" }, "engine"],
    ["unknown tier", { ...fixture, tier: "best" }, "tier"],
    ["missing capabilities", withoutCapabilities, "capabilities"],
    [
      "non-string engineOptions value",
      { ...fixture, engineOptions: { arch: 1 } },
      "engineOptions.arch",
    ],
    [
      "wrong-typed bytes",
      { ...fixture, files: [{ ...fixture.files[0], bytes: "9" }] },
      "files[0].bytes",
    ],
    ["non-object file", { ...fixture, files: ["nope"] }, "files[0]"],
    [
      "unknown checksum algo",
      {
        ...fixture,
        files: [{ ...fixture.files[0], checksum: { algo: "sha256", value: "4waSgw==" } }],
      },
      "files[0].checksum.algo",
    ],
    [
      "non-boolean capability",
      { ...fixture, capabilities: { ...fixture.capabilities, casing: "yes" } },
      "capabilities.casing",
    ],
    ["wrong-typed installedBytes", { ...fixture, installedBytes: "big" }, "installedBytes"],
    ["unknown platform", { ...fixture, platforms: ["android"] }, "platforms[0]"],
    ["unknown language", { ...fixture, languages: ["fr"] }, "languages[0]"],
    ["unknown recommended language", { ...fixture, recommendedFor: ["fr"] }, "recommendedFor[0]"],
    ["wrong-typed recommendedFor", { ...fixture, recommendedFor: true }, "recommendedFor"],
    ["unknown key", { ...fixture, extra: true }, "extra"],
  ])("rejects %s", (_name, entry, field) => {
    expect(() => parseModelCatalog([entry])).toThrow(`${fixture.id}: ${field}`);
  });
});

describe("modelsFor()", () => {
  it("keeps only the models a platform can run", () => {
    const desktopOnly: ModelSpec = { ...fixture, id: "desktop", platforms: ["tauri-linux"] };
    expect(modelsFor([fixture, desktopOnly], "web").map((m) => m.id)).toEqual(["fake-tiny-pt-1"]);
    expect(modelsFor([fixture, desktopOnly], "tauri-linux").map((m) => m.id)).toEqual(["desktop"]);
  });
});

describe("isRecommendedFor()", () => {
  it("answers per Dictation Language, not per model", () => {
    const bilingual: ModelSpec = { ...fixture, languages: ["en", "es"], recommendedFor: ["es"] };
    expect(isRecommendedFor(bilingual, "es")).toBe(true);
    expect(isRecommendedFor(bilingual, "en")).toBe(false);
    expect(isRecommendedFor(fixture, "en")).toBe(false);
  });
});

describe("validateCatalog()", () => {
  it("accepts a new model as data only", () => {
    expect(validateCatalog([...MODEL_CATALOG, fixture])).toEqual([]);
  });

  it.each([
    ["duplicate id", [fixture, fixture], "duplicate id fake-tiny-pt-1"],
    ["no files", [{ ...fixture, files: [] }], "fake-tiny-pt-1: no files"],
    [
      "http url",
      [{ ...fixture, files: [{ ...fixture.files[0], url: "http://x/a" }] }],
      "fake-tiny-pt-1/a.bin: url must be https",
    ],
    [
      "zero bytes",
      [{ ...fixture, files: [{ ...fixture.files[0], bytes: 0 }] }],
      "fake-tiny-pt-1/a.bin: bytes must be > 0",
    ],
    [
      "bad checksum",
      [
        {
          ...fixture,
          files: [{ ...fixture.files[0], checksum: { algo: "crc32c" as const, value: "x" } }],
        },
      ],
      "fake-tiny-pt-1/a.bin: checksum must be 4 bytes base64",
    ],
    ["no language", [{ ...fixture, languages: [] }], "fake-tiny-pt-1: no languages"],
    ["no platform", [{ ...fixture, platforms: [] }], "fake-tiny-pt-1: no platforms"],
    [
      "a recommendation for a language the model lacks",
      [{ ...fixture, recommendedFor: ["es"] }],
      "fake-tiny-pt-1: recommended for es, which it does not serve",
    ],
    [
      "two recommendations for one language on one platform",
      [
        { ...fixture, recommendedFor: ["en"] },
        { ...fixture, id: "other", recommendedFor: ["en"] },
      ],
      "other: en on web already recommends fake-tiny-pt-1",
    ],
    ["no name", [{ ...fixture, name: "" }], "fake-tiny-pt-1: no name"],
    ["http source", [{ ...fixture, source: "http://x" }], "fake-tiny-pt-1: source must be https"],
  ])("reports %s", (_name, catalog, message) => {
    expect(validateCatalog(catalog as ModelSpec[])).toContain(message);
  });
});
