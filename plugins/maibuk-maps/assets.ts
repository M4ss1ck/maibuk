import { MAX_NAME_LENGTH, type MapStorage } from "./maps";

export const ASSET_MAX_BYTES = 3.9 * 1024 * 1024;

export const ASSETS_KEY = "assets";

export const CUSTOM_FILLS_KEY = "custom-fills";

export function assetKey(id: string): string {
  return `asset:${id}`;
}

export const ASSET_MIMES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
export type MapAssetMime = (typeof ASSET_MIMES)[number];

export const ASSET_USES = ["stamp", "image", "texture"] as const;
export type AssetUse = (typeof ASSET_USES)[number];

export interface MapAsset {
  id: string;
  name: string;
  mime: MapAssetMime;
  data: string;
  width: number;
  height: number;
  recolorable: boolean;
}

export interface AssetIndexEntry {
  id: string;
  name: string;
  mime: MapAssetMime;
  width: number;
  height: number;
  recolorable: boolean;
  use: AssetUse;
}

export function assetName(name: string): string {
  return name.trim().slice(0, MAX_NAME_LENGTH);
}

export interface CustomFill {
  id: string;
  name: string;
  texture?: string;
  stamps?: string[];
}

export function customStampRef(assetId: string): string {
  return `custom:${assetId}`;
}

export function parseCustomStampRef(ref: string): string | null {
  const prefix = "custom:";
  if (!ref.startsWith(prefix)) return null;
  const id = ref.slice(prefix.length);
  return id === "" ? null : id;
}

export class AssetTooLargeError extends Error {
  readonly limit: number;

  constructor(limit: number) {
    super(`asset-too-large:${limit}`);
    this.name = "AssetTooLargeError";
    this.limit = limit;
  }
}

export type AssetStorage = MapStorage;

export interface AssetStore {
  saveAsset(asset: MapAsset, use: AssetUse): Promise<AssetIndexEntry>;
  getAsset(id: string): Promise<MapAsset | null>;
  listAssets(): Promise<AssetIndexEntry[]>;
  listCustomFills(): Promise<CustomFill[]>;
  saveCustomFill(fill: CustomFill): Promise<void>;
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

export function isMapAssetMime(value: unknown): value is MapAssetMime {
  return typeof value === "string" && (ASSET_MIMES as readonly string[]).includes(value);
}

export function isAssetUse(value: unknown): value is AssetUse {
  return typeof value === "string" && (ASSET_USES as readonly string[]).includes(value);
}

export function isMapAsset(value: unknown): value is MapAsset {
  if (typeof value !== "object" || value === null) return false;
  const asset = value as Record<string, unknown>;
  return (
    isString(asset.id) &&
    typeof asset.name === "string" &&
    isMapAssetMime(asset.mime) &&
    isString(asset.data) &&
    isPositiveNumber(asset.width) &&
    isPositiveNumber(asset.height) &&
    typeof asset.recolorable === "boolean"
  );
}

export function isAssetIndexEntry(value: unknown): value is AssetIndexEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    isString(entry.id) &&
    typeof entry.name === "string" &&
    isMapAssetMime(entry.mime) &&
    isPositiveNumber(entry.width) &&
    isPositiveNumber(entry.height) &&
    typeof entry.recolorable === "boolean" &&
    isAssetUse(entry.use)
  );
}

export function isCustomFill(value: unknown): value is CustomFill {
  if (typeof value !== "object" || value === null) return false;
  const fill = value as Record<string, unknown>;
  if (!isString(fill.id) || typeof fill.name !== "string") return false;
  if (fill.texture !== undefined && !isString(fill.texture)) return false;
  if (fill.stamps !== undefined) {
    if (!Array.isArray(fill.stamps) || fill.stamps.length === 0) return false;
    if (!fill.stamps.every(isString)) return false;
  }
  return fill.texture !== undefined || fill.stamps !== undefined;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function upsert<T extends { id: string }>(rows: T[], row: T): T[] {
  return rows.some((candidate) => candidate.id === row.id)
    ? rows.map((candidate) => (candidate.id === row.id ? row : candidate))
    : [...rows, row];
}

export function createAssetStore(storage: AssetStorage): AssetStore {
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function readIndex(): Promise<AssetIndexEntry[]> {
    const value = await storage.get({ key: ASSETS_KEY });
    return Array.isArray(value) ? value.filter(isAssetIndexEntry) : [];
  }

  async function readCustomFills(): Promise<CustomFill[]> {
    const value = await storage.get({ key: CUSTOM_FILLS_KEY });
    return Array.isArray(value) ? value.filter(isCustomFill) : [];
  }

  return {
    saveAsset(asset, use) {
      return serial(async () => {
        if (!isMapAsset(asset) || !isAssetUse(use)) throw new Error("invalid-asset");
        const name = assetName(asset.name);
        if (name === "") throw new Error("invalid-asset");
        const saved: MapAsset = { ...asset, name };
        if (utf8Bytes(JSON.stringify(saved)) > ASSET_MAX_BYTES) {
          throw new AssetTooLargeError(ASSET_MAX_BYTES);
        }
        const entry: AssetIndexEntry = {
          id: saved.id,
          name: saved.name,
          mime: saved.mime,
          width: saved.width,
          height: saved.height,
          recolorable: saved.recolorable,
          use,
        };
        const index = await readIndex();
        await storage.set({ key: assetKey(saved.id), value: saved });
        try {
          await storage.set({ key: ASSETS_KEY, value: upsert(index, entry) });
        } catch (error) {
          await storage.delete({ key: assetKey(saved.id) }).catch(() => null);
          throw error;
        }
        return entry;
      });
    },

    async getAsset(id) {
      const stored = await storage.get({ key: assetKey(id) });
      return isMapAsset(stored) && stored.id === id ? stored : null;
    },

    async listAssets() {
      return readIndex();
    },

    async listCustomFills() {
      return readCustomFills();
    },

    saveCustomFill(fill) {
      return serial(async () => {
        if (!isCustomFill(fill)) throw new Error("invalid-custom-fill");
        const fills = await readCustomFills();
        await storage.set({ key: CUSTOM_FILLS_KEY, value: upsert(fills, fill) });
      });
    },
  };
}
