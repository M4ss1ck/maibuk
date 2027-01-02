import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, type Page, type PlaywrightWorkerOptions, type Worker } from "@playwright/test";
import type { DbRequest, DbRequestPayload, DbResponse } from "@/lib/db/worker-protocol";
import { WEB_PLUGIN_DIRECTORY_NAME } from "@/lib/platform/web/plugins";
import {
  PLUGIN_APPROVALS_STORAGE_KEY,
  serializePluginApprovals,
} from "@/features/plugins/approvals";
import { hashPluginDirectory, pluginFileDigests } from "@/features/plugins/directory-hash";
import type {
  PluginApproval,
  PluginFolderFile,
  PluginManifest,
  PluginPermissionId,
} from "@/features/plugins/types";
import { PASTE_CLEANUP_PRESETS, type PasteCleanupPreset } from "@/features/settings/types";
import { readFolderFiles } from "@/test/support/plugin-fixtures";
import type { FramePage } from "../frames/frame-page";
import type { SeedName } from "./seed/libraries";
import { REPO_ROOT, SEED_DIR } from "./seed/seeds";

const E2E_BUILTIN_PLUGINS_DB = "maibuk-e2e-built-in-plugins";
const E2E_BUILTIN_PLUGINS_STORE = "seed";
const E2E_BUILTIN_PLUGINS_RECORD = "list";

export type LibrarySeed = SeedName | "empty";

export type TutorialProgressSeed = "dismissed" | "clean";

export type PluginSeed =
  | "tracer"
  | "remote-ui"
  | "approvals"
  | "fixture-hostile"
  | "fixture-healthy"
  | "fixture-everything"
  | "fixture-everything-on-demand"
  | "fixture-bench"
  | "fixture-endpoint"
  | "fixture-frame"
  | "fixture-stopped"
  | "maibuk-echoes"
  | "maibuk-mcp"
  | "maibuk-reader"
  | "maibuk-maps"
  | "maibuk-clock"
  | "maibuk-spreadsheets";

export interface PluginSeedEntry {
  name: string;
  from?: PluginSeed;
  files?: Record<string, string>;
}

export type PluginSeedOverride = PluginSeedEntry & { name: PluginSeed };

export interface PluginApprovalSeed {
  pluginId: string;
  pinnedHash?: string;
  granted?: PluginPermissionId[];
  enabled?: boolean;
  approvedVersion?: string;
  approvedPermissions?: { required: PluginPermissionId[]; optional: PluginPermissionId[] };
  approvedFiles?: Record<string, string>;
  changedFile?: string;
  builtIn?: { shippedHash: string; keptModifiedHash?: string };
  notifiedHash?: string;
  notifiedBuiltInHash?: string;
}

export interface BuiltInPluginSeed {
  id: PluginSeed;
  hash?: string;
}

const PLUGIN_FIXTURES_DIR = resolve(REPO_ROOT, "e2e/fixtures/plugins");
const PLUGIN_BUILD_DIR = resolve(REPO_ROOT, "e2e/.output/plugins");

const BUILT_PLUGIN_SEEDS: ReadonlySet<PluginSeed> = new Set([
  "remote-ui",
  "fixture-hostile",
  "fixture-healthy",
  "fixture-everything",
  "fixture-everything-on-demand",
  "fixture-bench",
  "fixture-endpoint",
  "fixture-frame",
  "fixture-stopped",
  "maibuk-echoes",
  "maibuk-mcp",
  "maibuk-reader",
  "maibuk-maps",
  "maibuk-clock",
  "maibuk-spreadsheets",
]);

const BLANK_PATH = "/__e2e__/blank";

export interface PluginSeedData {
  name: string;
  files: { path: string; base64: string }[];
  pinnedHash: string;
}

function pluginSeedDir(name: PluginSeed): string {
  return BUILT_PLUGIN_SEEDS.has(name)
    ? resolve(PLUGIN_BUILD_DIR, name)
    : resolve(PLUGIN_FIXTURES_DIR, name);
}

export function clonePluginId(from: PluginSeed, index: number): string {
  return `${from}-clone-${String(index).padStart(2, "0")}`;
}

export function clonePluginManifest(manifestText: string, id: string, name: string): string {
  const manifest = JSON.parse(manifestText) as Record<string, unknown>;
  const ownPrefix = `plugin.${String(manifest.id)}.`;
  const reprefix = (value: string): string =>
    value.startsWith(ownPrefix) ? `plugin.${id}.${value.slice(ownPrefix.length)}` : value;
  manifest.id = id;
  manifest.name = name;
  const contributes = manifest.contributes as
    | {
        commands?: { defaults?: unknown; web?: unknown; contexts?: string[]; targets?: string[] }[];
      }
    | undefined;
  for (const command of contributes?.commands ?? []) {
    delete command.defaults;
    delete command.web;
    if (command.contexts !== undefined) command.contexts = command.contexts.map(reprefix);
    if (command.targets !== undefined) command.targets = command.targets.map(reprefix);
  }
  return JSON.stringify(manifest, null, 2);
}

function withDesktopPlatform(manifestText: string): string {
  const manifest = JSON.parse(manifestText) as { platforms?: string[] };
  manifest.platforms = [...new Set([...(manifest.platforms ?? []), "desktop"])];
  return JSON.stringify(manifest, null, 2);
}

function manifestTextOf(files: PluginFolderFile[], from: string): string {
  const manifest = files.find((file) => file.path === "manifest.json");
  if (manifest === undefined) throw new Error(`the fixture Plugin "${from}" has no manifest.json`);
  return new TextDecoder().decode(manifest.bytes);
}

function filesWithManifest(files: PluginFolderFile[], manifestText: string): PluginFolderFile[] {
  const bytes = new TextEncoder().encode(manifestText);
  return files.map((file) => ({
    path: file.path,
    bytes: file.path === "manifest.json" ? bytes : file.bytes,
  }));
}

export function pluginFolderFiles(dir: string): PluginFolderFile[] {
  if (!existsSync(dir)) {
    throw new Error(`the built fixture Plugin is missing at ${dir}; run the E2E setup`);
  }
  const files = readFolderFiles(dir);
  return filesWithManifest(files, withDesktopPlatform(manifestTextOf(files, dir)));
}

export interface PluginClone {
  id: string;
  manifest: string;
  files: PluginFolderFile[];
}

interface PluginCloneManifest {
  id: string;
  manifest: string;
}

function clonePluginManifests(from: PluginSeed, count: number, dir: string): PluginCloneManifest[] {
  const manifestPath = resolve(dir, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error(
      `the fixture Plugin "${from}" has no built manifest at ${manifestPath}; run the E2E global setup`
    );
  }
  const sourceManifest = readFileSync(manifestPath, "utf8");
  const sourceName = (JSON.parse(sourceManifest) as { name: string }).name;
  return Array.from({ length: count }, (_, offset) => {
    const index = offset + 1;
    const id = clonePluginId(from, index);
    return {
      id,
      manifest: clonePluginManifest(sourceManifest, id, `${sourceName} Clone ${index}`),
    };
  });
}

export function clonePluginVariants(
  from: PluginSeed,
  count: number,
  dir: string = pluginSeedDir(from)
): PluginClone[] {
  const manifests = clonePluginManifests(from, count, dir);
  if (manifests.length === 0) return [];
  const files = readFolderFiles(dir);
  return manifests.map(({ id, manifest }) => ({
    id,
    manifest,
    files: filesWithManifest(files, withDesktopPlatform(manifest)),
  }));
}

export function clonePluginSeeds(
  from: PluginSeed,
  count: number,
  dir: string = pluginSeedDir(from)
): Set<PluginSeedEntry> {
  const localesDir = resolve(dir, "locales");
  const sourceLocales = existsSync(localesDir)
    ? readdirSync(localesDir)
        .filter((file) => file.endsWith(".json"))
        .map((file) => ({ file, text: readFileSync(resolve(localesDir, file), "utf8") }))
    : [];
  const entries = new Set<PluginSeedEntry>();
  clonePluginManifests(from, count, dir).forEach(({ id, manifest }, offset) => {
    const index = offset + 1;
    const files: Record<string, string> = { "manifest.json": manifest };
    for (const { file, text } of sourceLocales) {
      const locale = JSON.parse(text) as Record<string, unknown>;
      if (typeof locale.name === "string") locale.name = `${locale.name} Clone ${index}`;
      files[`locales/${file}`] = `${JSON.stringify(locale, null, 2)}\n`;
    }
    entries.add({ name: id, from, files });
  });
  return entries;
}

async function readPluginSeed(seed: PluginSeed | PluginSeedEntry): Promise<PluginSeedData> {
  const entry: PluginSeedEntry = typeof seed === "string" ? { name: seed } : seed;
  const name = entry.name;
  const from = entry.from ?? name;
  const overrides = entry.files;
  const dir = BUILT_PLUGIN_SEEDS.has(from as PluginSeed)
    ? await builtPluginSeed(from as PluginSeed)
    : { dir: resolve(PLUGIN_FIXTURES_DIR, from) };
  let files = readFolderFiles(dir.dir);
  if (overrides !== undefined) {
    files = files.filter((file) => !(file.path in overrides));
    for (const [path, text] of Object.entries(overrides)) {
      files.push({ path, bytes: new TextEncoder().encode(text) });
    }
  }
  const pinnedHash =
    name === "tracer"
      ? (
          JSON.parse(
            readFileSync(resolve(PLUGIN_FIXTURES_DIR, `${name}.expected.json`), "utf8")
          ) as { hash: string }
        ).hash
      : await hashPluginDirectory(files);
  return {
    name,
    files: files.map((file) => ({
      path: file.path,
      base64: Buffer.from(file.bytes).toString("base64"),
    })),
    pinnedHash,
  };
}

async function builtPluginSeed(name: PluginSeed): Promise<{ dir: string }> {
  const dir = resolve(PLUGIN_BUILD_DIR, name);
  if (!existsSync(dir)) {
    throw new Error(
      `the built fixture Plugin "${name}" is missing at ${dir}; run the E2E global setup`
    );
  }
  return { dir };
}

function seedFolderFiles(seed: PluginSeedData): PluginFolderFile[] {
  return seed.files.map((file) => ({
    path: file.path,
    bytes: Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0)),
  }));
}

function manifestOf(seed: PluginSeedData): PluginManifest {
  const file = seed.files.find((entry) => entry.path === "manifest.json");
  if (!file) throw new Error(`fixture Plugin "${seed.name}" has no manifest.json`);
  return JSON.parse(Buffer.from(file.base64, "base64").toString("utf8")) as PluginManifest;
}

export async function buildApproval(
  seed: PluginSeedData,
  overrides: PluginApprovalSeed
): Promise<PluginApproval> {
  const files = seedFolderFiles(seed);
  const manifest = manifestOf(seed);
  const digests = Object.fromEntries(await pluginFileDigests(files));
  const approvedFiles = { ...(overrides.approvedFiles ?? digests) };
  if (overrides.changedFile !== undefined) {
    approvedFiles[overrides.changedFile] = "0".repeat(64);
  }
  return {
    pluginId: overrides.pluginId,
    pinnedHash: overrides.pinnedHash ?? seed.pinnedHash,
    granted: overrides.granted ?? [],
    enabled: overrides.enabled ?? true,
    approvedVersion: overrides.approvedVersion ?? manifest.version,
    approvedPermissions: overrides.approvedPermissions ?? {
      required: [...manifest.permissions.required],
      optional: [...manifest.permissions.optional],
    },
    approvedFiles,
    ...(overrides.builtIn !== undefined ? { builtIn: overrides.builtIn } : {}),
    ...(overrides.notifiedHash !== undefined ? { notifiedHash: overrides.notifiedHash } : {}),
    ...(overrides.notifiedBuiltInHash !== undefined
      ? { notifiedBuiltInHash: overrides.notifiedBuiltInHash }
      : {}),
  };
}

export function needsPersistentContext({
  browserName,
  plugins,
  unapprovedPlugins,
  usesPluginDirectory = false,
}: {
  browserName: PlaywrightWorkerOptions["browserName"];
  plugins: Iterable<PluginSeed | PluginSeedEntry>;
  unapprovedPlugins: Iterable<PluginSeed>;
  usesPluginDirectory?: boolean;
}): boolean {
  if (browserName !== "webkit") return false;
  return usesPluginDirectory || [...plugins, ...unapprovedPlugins].length > 0;
}

export async function prepareDevice(
  page: Page,
  {
    library,
    tutorial,
    plugins = [],
    unapprovedPlugins = [],
    pluginApprovals = [],
    builtInPlugins = [],
  }: {
    library: LibrarySeed;
    tutorial: TutorialProgressSeed;
    plugins?: Iterable<PluginSeed | PluginSeedEntry>;
    unapprovedPlugins?: PluginSeed[];
    pluginApprovals?: PluginApprovalSeed[];
    builtInPlugins?: Iterable<BuiltInPluginSeed>;
  }
): Promise<void> {
  const bytes =
    library === "empty"
      ? null
      : (await readFile(resolve(SEED_DIR, `${library}.sqlite`))).toString("base64");
  const seeds = await Promise.all(
    [...plugins, ...unapprovedPlugins].map((seed) => readPluginSeed(seed))
  );
  const byId = new Map(seeds.map((seed) => [seed.name, seed]));
  const custom = new Map(pluginApprovals.map((approval) => [approval.pluginId, approval]));
  const unapproved = new Set<string>(unapprovedPlugins);
  const builtInList = [...builtInPlugins];
  const builtInIds = new Set(builtInList.map((entry) => entry.id as string));

  const approvals: PluginApproval[] = [];
  for (const seed of seeds) {
    if (unapproved.has(seed.name)) continue;
    const override = custom.get(seed.name);
    if (override !== undefined) {
      approvals.push(await buildApproval(seed, override));
      custom.delete(seed.name);
      continue;
    }
    if (builtInIds.has(seed.name)) continue;
    approvals.push({
      pluginId: seed.name,
      pinnedHash: seed.pinnedHash,
      granted: [],
      enabled: true,
      approvedVersion: "",
      approvedPermissions: { required: [], optional: [] },
      approvedFiles: {},
    });
  }
  const orphan = [...custom.keys()][0];
  if (orphan !== undefined) {
    throw new Error(`plugin approval seed "${orphan}" names no seeded (approved) Plugin folder`);
  }
  const serialized = serializePluginApprovals(approvals);

  const builtIns = builtInList.map((entry) => {
    const seed = byId.get(entry.id);
    if (seed === undefined) {
      throw new Error(`built-in "${entry.id}" names no seeded Plugin folder`);
    }
    return {
      id: entry.id,
      manifest: manifestOf(seed),
      hash: entry.hash ?? seed.pinnedHash,
      files: seed.files,
    };
  });

  await page.route(`**${BLANK_PATH}`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>e2e</title>" })
  );
  await page.goto(BLANK_PATH);
  await page.evaluate(
    async ({
      bytes,
      dismissed,
      seeds,
      approvals,
      approvalsKey,
      directoryName,
      builtIns,
      builtInsDb,
    }) => {
      if (dismissed) {
        const progress = {
          dismissedAt: 1,
          completedAt: null,
          lastSection: null,
          lastStep: null,
          skippedAt: null,
          sections: {},
        };
        localStorage.setItem(
          "maibuk-tutorial",
          JSON.stringify({ state: { progress }, version: 1 })
        );
      }
      if (seeds.length > 0) {
        const root = await navigator.storage.getDirectory();
        const directory = await root.getDirectoryHandle(directoryName, { create: true });
        for (const seed of seeds) {
          const folder = await directory.getDirectoryHandle(seed.name, { create: true });
          for (const file of seed.files) {
            const parts = file.path.split("/");
            let current = folder;
            for (const part of parts.slice(0, -1)) {
              current = await current.getDirectoryHandle(part, { create: true });
            }
            const handle = await current.getFileHandle(parts[parts.length - 1], { create: true });
            const writable = await handle.createWritable();
            await writable.write(Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0)));
            await writable.close();
          }
        }
        localStorage.setItem(approvalsKey, approvals);
      }
      if (builtIns.length > 0) {
        const plugins = builtIns.map((entry) => ({
          ...entry,
          files: entry.files.map((file) => ({
            path: file.path,
            bytes: Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0)),
          })),
        }));
        await new Promise<void>((resolve, reject) => {
          const open = indexedDB.open(builtInsDb.name, 1);
          open.onupgradeneeded = () => open.result.createObjectStore(builtInsDb.store);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction(builtInsDb.store, "readwrite");
            tx.objectStore(builtInsDb.store).put({ version: 1, plugins }, builtInsDb.record);
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        });
      }
      if (bytes === null) return;
      const data = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("maibuk-db-storage", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("database");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("database", "readwrite");
          tx.objectStore("database").put(data, "main");
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    },
    {
      bytes,
      dismissed: tutorial === "dismissed",
      seeds,
      approvals: serialized,
      approvalsKey: PLUGIN_APPROVALS_STORAGE_KEY,
      directoryName: WEB_PLUGIN_DIRECTORY_NAME,
      builtIns,
      builtInsDb: {
        name: E2E_BUILTIN_PLUGINS_DB,
        store: E2E_BUILTIN_PLUGINS_STORE,
        record: E2E_BUILTIN_PLUGINS_RECORD,
      },
    }
  );
  await page.unroute(`**${BLANK_PATH}`);
}

export async function seedSettings(
  page: Page,
  state: Record<string, unknown>,
  { once = false }: { once?: boolean } = {}
): Promise<void> {
  await page.addInitScript(
    ({ partial, once }) => {
      const marker = "e2e-settings-seeded";
      if (once && sessionStorage.getItem(marker)) return;
      const key = "maibuk-settings";
      const raw = localStorage.getItem(key);
      const parsed = raw
        ? (JSON.parse(raw) as { state: Record<string, unknown>; version: number })
        : { state: {}, version: 0 };
      parsed.state = { ...parsed.state, ...partial };
      localStorage.setItem(key, JSON.stringify(parsed));
      if (once) sessionStorage.setItem(marker, "1");
    },
    { partial: state, once }
  );
}

export async function seedPasteCleanupPreset(
  page: Page,
  preset: Exclude<PasteCleanupPreset, "custom">
): Promise<void> {
  await seedSettings(page, {
    pasteCleanup: { preset, options: { ...PASTE_CLEANUP_PRESETS[preset] }, rules: [] },
  });
}

export async function readStorageValue(page: Page, key: string): Promise<string | null> {
  return page.evaluate((k) => localStorage.getItem(k), key);
}

export async function countBackupsByTrigger(page: Page, trigger: string): Promise<number> {
  return page.evaluate(
    (prefix) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("maibuk-backups");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("backups")) {
            db.close();
            resolve(0);
            return;
          }
          const keys = db.transaction("backups", "readonly").objectStore("backups").getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve(keys.result.filter((key) => String(key).startsWith(prefix)).length);
          };
          keys.onerror = () => reject(keys.error);
        };
      }),
    `maibuk-backup-${trigger}-`
  );
}

export async function countBackups(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("maibuk-backups");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("backups")) {
            db.close();
            resolve(0);
            return;
          }
          const count = db.transaction("backups", "readonly").objectStore("backups").count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
      })
  );
}

export async function libraryWorker(page: Page): Promise<Worker> {
  const find = () => page.workers().find((worker) => /\/db-worker[-.]/.test(worker.url()));
  await expect.poll(() => find() !== undefined, { message: "the Library Worker" }).toBe(true);
  return find() as Worker;
}

let nextPrivateRequestId = -1;

export async function requestLibraryWorker(
  page: Page,
  payload: DbRequestPayload
): Promise<Extract<DbResponse, { ok: true }>> {
  const worker = await libraryWorker(page);
  return worker.evaluate(
    async ({ id, request }: { id: number; request: DbRequestPayload }) => {
      const scope = self as unknown as {
        postMessage: (message: DbResponse, transfer?: Transferable[]) => void;
        onmessage: ((event: MessageEvent<DbRequest>) => void) | null;
      };
      const original = scope.postMessage;
      let settle: (reply: DbResponse) => void = () => {};
      const caught = new Promise<DbResponse>((resolve) => {
        settle = resolve;
      });
      const toBase64 = (value: Uint8Array): string => {
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < value.length; i += chunk) {
          binary += String.fromCharCode(...value.subarray(i, i + chunk));
        }
        return btoa(binary);
      };
      scope.postMessage = (message, transfer) => {
        if (message.id !== id) {
          original.call(scope, message, transfer);
          return;
        }
        settle(
          message.ok && message.value instanceof ArrayBuffer
            ? { ...message, value: toBase64(new Uint8Array(message.value)) }
            : message
        );
      };
      try {
        const handler = scope.onmessage;
        if (!handler) throw new Error("The Library Worker has no message handler");
        handler({ data: { id, ...request } } as MessageEvent<DbRequest>);
        const reply = await caught;
        if (!reply.ok) {
          const error = new Error(reply.error.message);
          error.name = reply.error.name;
          throw error;
        }
        return reply;
      } finally {
        scope.postMessage = original;
      }
    },
    { id: nextPrivateRequestId--, request: payload }
  );
}

export async function readLibraryBytes(page: Page): Promise<string> {
  const reply = await requestLibraryWorker(page, { op: "exportBytes" });
  const base64 = reply.value;
  if (typeof base64 !== "string" || base64.length === 0) {
    throw new Error("The Library export is empty");
  }
  const bytes = Buffer.from(base64, "base64");
  return `${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`;
}

export async function dismissTutorialOnLoadedPage(
  page: Pick<FramePage, "evaluate">
): Promise<void> {
  await page.evaluate(() => {
    const progress = {
      dismissedAt: 1,
      completedAt: null,
      lastSection: null,
      lastStep: null,
      skippedAt: null,
      sections: {},
    };
    localStorage.setItem("maibuk-tutorial", JSON.stringify({ state: { progress }, version: 1 }));
  });
}

export async function resetDeviceAndOpen(page: Page, rootUrl: string): Promise<void> {
  await page.addInitScript(() => {
    const marker = "frames-device-reset";
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, "1");
    localStorage.clear();
    const progress = {
      dismissedAt: 1,
      completedAt: null,
      lastSection: null,
      lastStep: null,
      skippedAt: null,
      sections: {},
    };
    localStorage.setItem("maibuk-tutorial", JSON.stringify({ state: { progress }, version: 1 }));
  });
  await page.goto(rootUrl);
}

export async function seedWebBackups(page: Page, count: number): Promise<void> {
  await page.evaluate(async (n) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("maibuk-backups", 2);
      open.onupgradeneeded = () => {
        const target = open.result;
        if (!target.objectStoreNames.contains("backups")) {
          const store = target.createObjectStore("backups", { keyPath: "filename" });
          store.createIndex("createdAt", "createdAt");
          return;
        }
        const store = open.transaction?.objectStore("backups");
        if (store && !store.indexNames.contains("createdAt")) {
          store.createIndex("createdAt", "createdAt");
        }
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("backups", "readwrite");
    const store = tx.objectStore("backups");
    for (let i = 0; i < n; i++) {
      const createdAt = new Date(Date.UTC(2026, 0, i + 1, 12, 0, i)).toISOString();
      store.put({
        filename: `maibuk-backup-manual-${createdAt}-${i}.sql`,
        sql: new Uint8Array([i & 0xff, 1, 2, 3]),
        trigger: "manual",
        createdAt,
        sizeBytes: 4,
        checksum: `seed-${i}`,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, count);
}
