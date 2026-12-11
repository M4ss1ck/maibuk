import type { PluginClient } from "@/plugin-sdk";
import { parseEchoPalette } from "./colors";
import {
  DEFAULT_ECHO_SETTINGS,
  type EchoKind,
  type EchoSettings,
  NEARBY_WINDOW_MAX,
  NEARBY_WINDOW_MIN,
} from "./find-echoes";

export const ECHOES_SETTINGS_KEY = "settings";

export const ECHOES_EDITOR_KEY = "editor";

export const ECHOES_COLOR_KEY = "color";

export const ECHOES_PALETTE_KEY = "palette";

export const ECHOES_HIGHLIGHTS_KEY = "highlights";

export const DEFAULT_EDITOR_KINDS: readonly EchoKind[] = ["nearby"];

const ECHO_KIND_ORDER: readonly EchoKind[] = ["nearby", "overused", "phrase"];
const ECHO_KIND_SET: ReadonlySet<string> = new Set(ECHO_KIND_ORDER);

function orderKinds(value: Iterable<unknown>): EchoKind[] {
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === "string" && ECHO_KIND_SET.has(entry)) seen.add(entry);
  }
  return ECHO_KIND_ORDER.filter((kind) => seen.has(kind));
}

export type EchoesStorage = Pick<PluginClient, "storage">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function clampNearbyWindow(value: unknown): number {
  if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) {
    return DEFAULT_ECHO_SETTINGS.nearbyWindow;
  }
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_ECHO_SETTINGS.nearbyWindow;
  const rounded = Math.round(numeric);
  if (rounded < NEARBY_WINDOW_MIN) return NEARBY_WINDOW_MIN;
  if (rounded > NEARBY_WINDOW_MAX) return NEARBY_WINDOW_MAX;
  return rounded;
}

function normalizeIgnore(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const words: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    const key = trimmed.toLowerCase();
    if (trimmed === "" || seen.has(key)) continue;
    seen.add(key);
    words.push(trimmed);
  }
  return words;
}

export function parseEchoesSettings(value: unknown): EchoSettings {
  const record = isRecord(value) ? value : {};
  return {
    nearby: booleanOr(record.nearby, DEFAULT_ECHO_SETTINGS.nearby),
    overused: booleanOr(record.overused, DEFAULT_ECHO_SETTINGS.overused),
    phrases: booleanOr(record.phrases, DEFAULT_ECHO_SETTINGS.phrases),
    stemming: booleanOr(record.stemming, DEFAULT_ECHO_SETTINGS.stemming),
    nearbyWindow: clampNearbyWindow(record.nearbyWindow),
    ignore: normalizeIgnore(record.ignore),
  };
}

export function toFindEchoesOptions(settings: EchoSettings): EchoSettings {
  return {
    nearby: settings.nearby,
    overused: settings.overused,
    phrases: settings.phrases,
    stemming: settings.stemming,
    nearbyWindow: clampNearbyWindow(settings.nearbyWindow),
    ignore: normalizeIgnore(settings.ignore),
  };
}

export function toEditorFindOptions(
  settings: EchoSettings,
  editorKinds: readonly EchoKind[]
): EchoSettings {
  const enabled = new Set<EchoKind>(editorKinds);
  return {
    ...toFindEchoesOptions(settings),
    nearby: enabled.has("nearby"),
    overused: enabled.has("overused"),
    phrases: enabled.has("phrase"),
  };
}

export async function readEchoesSettings(client: EchoesStorage): Promise<EchoSettings> {
  try {
    return parseEchoesSettings(await client.storage.get({ key: ECHOES_SETTINGS_KEY }));
  } catch {
    return parseEchoesSettings(undefined);
  }
}

export async function writeEchoesSettings(
  client: EchoesStorage,
  settings: EchoSettings
): Promise<void> {
  try {
    await client.storage.set({
      key: ECHOES_SETTINGS_KEY,
      value: toFindEchoesOptions(settings),
    });
  } catch {}
}

export function parseEditorKinds(value: unknown): EchoKind[] {
  if (!Array.isArray(value)) return [...DEFAULT_EDITOR_KINDS];
  return orderKinds(value);
}

export async function readEditorKinds(client: EchoesStorage): Promise<EchoKind[]> {
  try {
    return parseEditorKinds(await client.storage.get({ key: ECHOES_EDITOR_KEY }));
  } catch {
    return [...DEFAULT_EDITOR_KINDS];
  }
}

export async function writeEditorKinds(
  client: EchoesStorage,
  kinds: readonly EchoKind[]
): Promise<void> {
  try {
    await client.storage.set({ key: ECHOES_EDITOR_KEY, value: orderKinds(kinds) });
  } catch {}
}

export function toggledEditorKind(kinds: readonly EchoKind[], kind: EchoKind): EchoKind[] {
  const next = new Set(kinds);
  if (next.has(kind)) next.delete(kind);
  else next.add(kind);
  return orderKinds(next);
}

export function parseColorByEcho(value: unknown): boolean {
  return value === true;
}

function keyedSetting<T>(key: string, parse: (value: unknown) => T) {
  return {
    async read(client: EchoesStorage): Promise<T> {
      try {
        return parse(await client.storage.get({ key }));
      } catch {
        return parse(undefined);
      }
    },
    async write(client: EchoesStorage, value: T): Promise<void> {
      try {
        await client.storage.set({ key, value });
      } catch {}
    },
  };
}

export function parseHighlightsOn(value: unknown): boolean {
  return value === true;
}

const colorByEchoSetting = keyedSetting(ECHOES_COLOR_KEY, parseColorByEcho);
const echoPaletteSetting = keyedSetting(ECHOES_PALETTE_KEY, parseEchoPalette);
const highlightsOnSetting = keyedSetting(ECHOES_HIGHLIGHTS_KEY, parseHighlightsOn);

export const readColorByEcho = colorByEchoSetting.read;
export const writeColorByEcho = colorByEchoSetting.write;
export const readEchoPalette = echoPaletteSetting.read;
export const writeEchoPalette = echoPaletteSetting.write;
export const readHighlightsOn = highlightsOnSetting.read;
export const writeHighlightsOn = highlightsOnSetting.write;
