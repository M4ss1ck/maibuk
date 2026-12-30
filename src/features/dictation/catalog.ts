import data from "@/features/dictation/catalog.json";
import type {
  DictationLanguage,
  DictationPlatform,
  EngineId,
  ModelFile,
  ModelSpec,
  ModelTier,
} from "@/features/dictation/types";

type Covers<Union, Tuple extends readonly Union[]> =
  Exclude<Union, Tuple[number]> extends never ? Tuple : never;

const ENGINE_NAMES = ["moonshine", "sherpa", "tinyasr"] as const;
const ENGINES: Covers<EngineId, typeof ENGINE_NAMES> = ENGINE_NAMES;
const TIER_NAMES = ["fast", "accurate"] as const;
const TIERS: Covers<ModelTier, typeof TIER_NAMES> = TIER_NAMES;
const PLATFORM_NAMES = ["web", "tauri-linux", "tauri-windows"] as const;
const PLATFORMS: Covers<DictationPlatform, typeof PLATFORM_NAMES> = PLATFORM_NAMES;
const LANGUAGE_NAMES = ["en", "es"] as const;
const LANGUAGES: Covers<DictationLanguage, typeof LANGUAGE_NAMES> = LANGUAGE_NAMES;

const MODEL_SPEC_KEYS = [
  "id",
  "name",
  "engine",
  "languages",
  "recommendedFor",
  "tier",
  "platforms",
  "files",
  "installedBytes",
  "engineOptions",
  "capabilities",
  "source",
] as const;
const MODEL_FILE_KEYS = ["name", "url", "bytes", "checksum"] as const;
const CHECKSUM_KEYS = ["algo", "value"] as const;
const CAPABILITIES_KEYS = ["casing", "punctuation", "streaming"] as const;

function invalid(id: string, field: string, problem: string): Error {
  return new Error(`catalog.json: ${id}: ${field}: ${problem}`);
}

function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return typeof value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown, id: string, field: string): Record<string, unknown> {
  if (!isRecord(value)) throw invalid(id, field, `expected an object, got ${typeName(value)}`);
  return value;
}

function stringValue(value: unknown, id: string, field: string): string {
  if (typeof value !== "string") {
    throw invalid(id, field, `expected a string, got ${typeName(value)}`);
  }
  return value;
}

function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  id: string,
  field: string
): T {
  const match = allowed.find((option) => option === value);
  if (match === undefined) throw invalid(id, field, `expected one of ${allowed.join(", ")}`);
  return match;
}

function stringField(entry: Record<string, unknown>, key: string, id: string, field = key): string {
  return stringValue(entry[key], id, field);
}

function numberField(entry: Record<string, unknown>, key: string, id: string, field = key): number {
  const value = entry[key];
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw invalid(id, field, `expected a number, got ${typeName(value)}`);
  }
  return value;
}

function booleanField(
  entry: Record<string, unknown>,
  key: string,
  id: string,
  field = key
): boolean {
  const value = entry[key];
  if (typeof value !== "boolean") {
    throw invalid(id, field, `expected a boolean, got ${typeName(value)}`);
  }
  return value;
}

function arrayField(entry: Record<string, unknown>, key: string, id: string): unknown[] {
  const value = entry[key];
  if (!Array.isArray(value)) throw invalid(id, key, `expected an array, got ${typeName(value)}`);
  return value;
}

function requiredField(
  entry: Record<string, unknown>,
  key: string,
  id: string,
  field = key
): unknown {
  if (!(key in entry)) throw invalid(id, field, "is required");
  return entry[key];
}

function checkKeys(
  entry: Record<string, unknown>,
  allowed: readonly string[],
  id: string,
  prefix: string
): void {
  for (const key of Object.keys(entry)) {
    if (allowed.includes(key)) continue;
    throw invalid(id, prefix === "" ? key : `${prefix}.${key}`, "is not a known field");
  }
}

function stringRecord(value: unknown, id: string, field: string): Record<string, string> {
  const entry = asRecord(value, id, field);
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(entry)) {
    if (typeof item !== "string") {
      throw invalid(id, `${field}.${key}`, `expected a string, got ${typeName(item)}`);
    }
    out[key] = item;
  }
  return out;
}

function parseChecksum(value: unknown, id: string, field: string): ModelFile["checksum"] {
  const entry = asRecord(value, id, field);
  checkKeys(entry, CHECKSUM_KEYS, id, field);
  const algo = stringField(entry, "algo", id, `${field}.algo`);
  if (algo !== "crc32c") throw invalid(id, `${field}.algo`, 'expected "crc32c"');
  return { algo, value: stringField(entry, "value", id, `${field}.value`) };
}

function parseModelFile(value: unknown, id: string, field: string): ModelFile {
  const entry = asRecord(value, id, field);
  checkKeys(entry, MODEL_FILE_KEYS, id, field);
  return {
    name: stringField(entry, "name", id, `${field}.name`),
    url: stringField(entry, "url", id, `${field}.url`),
    bytes: numberField(entry, "bytes", id, `${field}.bytes`),
    checksum: parseChecksum(
      requiredField(entry, "checksum", id, `${field}.checksum`),
      id,
      `${field}.checksum`
    ),
  };
}

function parseCapabilities(value: unknown, id: string): ModelSpec["capabilities"] {
  const field = "capabilities";
  const entry = asRecord(value, id, field);
  checkKeys(entry, CAPABILITIES_KEYS, id, field);
  return {
    casing: booleanField(entry, "casing", id, `${field}.casing`),
    punctuation: booleanField(entry, "punctuation", id, `${field}.punctuation`),
    streaming: booleanField(entry, "streaming", id, `${field}.streaming`),
  };
}

function languagesField(
  entry: Record<string, unknown>,
  key: string,
  id: string
): DictationLanguage[] {
  return arrayField(entry, key, id).map((item, at) =>
    oneOf(stringValue(item, id, `${key}[${at}]`), LANGUAGES, id, `${key}[${at}]`)
  );
}

function parseModelSpec(value: unknown, index: number): ModelSpec {
  const entry = asRecord(value, `#${index}`, "entry");
  const id = stringField(entry, "id", `#${index}`);
  checkKeys(entry, MODEL_SPEC_KEYS, id, "");
  const languages = languagesField(entry, "languages", id);
  const platforms = arrayField(entry, "platforms", id).map((item, at) =>
    oneOf(stringValue(item, id, `platforms[${at}]`), PLATFORMS, id, `platforms[${at}]`)
  );
  return {
    id,
    name: stringField(entry, "name", id),
    engine: oneOf(stringField(entry, "engine", id), ENGINES, id, "engine"),
    languages,
    recommendedFor:
      entry.recommendedFor === undefined ? undefined : languagesField(entry, "recommendedFor", id),
    tier: oneOf(stringField(entry, "tier", id), TIERS, id, "tier"),
    platforms,
    files: arrayField(entry, "files", id).map((file, at) =>
      parseModelFile(file, id, `files[${at}]`)
    ),
    installedBytes:
      entry.installedBytes === undefined ? undefined : numberField(entry, "installedBytes", id),
    engineOptions: stringRecord(requiredField(entry, "engineOptions", id), id, "engineOptions"),
    capabilities: parseCapabilities(requiredField(entry, "capabilities", id), id),
    source: stringField(entry, "source", id),
  };
}

export function parseModelCatalog(input: unknown): ModelSpec[] {
  if (!Array.isArray(input)) throw new Error("catalog.json: expected an array of model entries");
  return input.map(parseModelSpec);
}

export const MODEL_CATALOG: readonly ModelSpec[] = parseModelCatalog(data);

const CHECKSUM = /^[A-Za-z0-9+/]{6}==$/;

export function validateCatalog(catalog: readonly ModelSpec[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const recommended = new Map<string, string>();
  for (const spec of catalog) {
    if (seen.has(spec.id)) problems.push(`duplicate id ${spec.id}`);
    seen.add(spec.id);
    if (spec.name.trim() === "") problems.push(`${spec.id}: no name`);
    if (!spec.source.startsWith("https://")) problems.push(`${spec.id}: source must be https`);
    if (spec.languages.length === 0) problems.push(`${spec.id}: no languages`);
    if (spec.platforms.length === 0) problems.push(`${spec.id}: no platforms`);
    if (spec.files.length === 0) problems.push(`${spec.id}: no files`);
    for (const language of spec.recommendedFor ?? []) {
      if (!spec.languages.includes(language))
        problems.push(`${spec.id}: recommended for ${language}, which it does not serve`);
      for (const platform of spec.platforms) {
        const place = `${language} on ${platform}`;
        const taken = recommended.get(place);
        if (taken) problems.push(`${spec.id}: ${place} already recommends ${taken}`);
        else recommended.set(place, spec.id);
      }
    }
    for (const file of spec.files) {
      const at = `${spec.id}/${file.name}`;
      if (!file.url.startsWith("https://")) problems.push(`${at}: url must be https`);
      if (!(file.bytes > 0)) problems.push(`${at}: bytes must be > 0`);
      if (file.checksum.algo !== "crc32c" || !CHECKSUM.test(file.checksum.value)) {
        problems.push(`${at}: checksum must be 4 bytes base64`);
      }
    }
  }
  return problems;
}

export function modelsFor(catalog: readonly ModelSpec[], platform: DictationPlatform): ModelSpec[] {
  return catalog.filter((spec) => spec.platforms.includes(platform));
}

export function isRecommendedFor(spec: ModelSpec, language: DictationLanguage): boolean {
  return spec.recommendedFor?.includes(language) === true;
}
