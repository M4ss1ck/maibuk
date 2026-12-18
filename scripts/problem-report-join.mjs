import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SCHEMA_VERSION = 1;
const APP_NAME = "maibuk";
const OBJECT_LIST_FIELDS = "id,kind,key,checksum,deleted,updated";
const REMOTE_REPORT_DIR = "/sdcard/Download";
const REMOTE_REPORT_PREFIX = "maibuk-problem-report-";
const REMOTE_REPORT_SUFFIX = ".json";
const COUNT_KEYS = ["pushed", "pulled", "conflicts", "deferred", "errors"];
const EVENT_FIELDS = {
  "sync-item": [
    "entityType",
    "entityId",
    "decision",
    "choice",
    "localChecksum",
    "baseLocalChecksum",
    "baseRemoteChecksum",
    "remoteChecksum",
    "errorCode",
  ],
  "sync-run": ["trigger", "scope", "direction", "outcome", "counts", "errorCode"],
  "renderer-death": ["reason", "didCrash", "foreground", "rendererPriorityAtExit"],
  "plugin-stopped": ["pluginId", "reason"],
  "database-error": ["phase", "errorClass", "errorCode"],
  "backup-failure": ["trigger", "errorClass", "errorCode"],
  "unhandled-error": ["source", "errorClass"],
};
const SERVER_RECORD_FIELDS = ["id", "kind", "key", "checksum", "deleted", "updated"];
const TIMELINE_FILTER_FLAGS = new Set([
  "--report",
  "--serial",
  "--remote-path",
  "--server",
  "--entity",
  "--out",
]);

const USAGE = `Usage: node scripts/problem-report-join.mjs (--report <file> | --serial <adb serial> [--remote-path <path>])
       --server <url> [--entity <id>] [--out <file>]

Joins a Problem Report with the sync server objects metadata.

  --report <file>       read the Problem Report JSON from a local file
  --serial <serial>     pull the newest Problem Report from an Android device with adb
  --remote-path <path>  device path to pull instead of the newest in /sdcard/Download
  --server <url>        sync server URL; reads a PocketBase auth token from MAIBUK_SYNC_TOKEN
  --entity <id>         only print timeline lines for one entity id
  --out <file>          write the joined JSON timeline to a file`;

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseProblemReport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Problem report is not valid JSON: ${reason}`);
  }
  if (!isRecord(parsed)) {
    throw new Error("Problem report must be a JSON object");
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported problem report schemaVersion: expected ${SCHEMA_VERSION}, got ${JSON.stringify(parsed.schemaVersion)}`
    );
  }
  for (const field of ["events", "syncState", "tombstones"]) {
    if (!Array.isArray(parsed[field])) {
      throw new Error(`Problem report field "${field}" must be an array`);
    }
  }
  return parsed;
}

function cloneCounts(raw) {
  if (!isRecord(raw)) return undefined;
  const counts = {};
  for (const key of COUNT_KEYS) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
    counts[key] = value;
  }
  return counts;
}

function pickServerRecord(raw) {
  if (!isRecord(raw) || typeof raw.key !== "string" || raw.key.length === 0) return null;
  const record = {};
  for (const field of SERVER_RECORD_FIELDS) {
    const value = raw[field];
    if (field === "key") {
      record.key = raw.key;
    } else if (field === "deleted") {
      if (typeof value === "boolean") record.deleted = value;
    } else if (typeof value === "string") {
      record[field] = value;
    }
  }
  return record;
}

function parseServerTimestamp(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  let iso = value.replace(" ", "T");
  if (!iso.endsWith("Z")) iso += "Z";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return ms;
}

function matchesServerRecord(record, entityType, entityId) {
  if (record.key !== entityId) return false;
  return record.kind === undefined || record.kind === entityType;
}

function deviceEventEntry(event) {
  const entry = {
    source: "device-event",
    ts: typeof event.ts === "number" ? event.ts : null,
  };
  if (typeof event.kind === "string") entry.kind = event.kind;
  if (typeof event.entityType === "string") entry.entityType = event.entityType;
  if (typeof event.entityId === "string") entry.entityId = event.entityId;
  const fields = EVENT_FIELDS[event.kind] ?? [];
  for (const field of fields) {
    if (field === "entityType" || field === "entityId") continue;
    const value = event[field];
    if (value === undefined) continue;
    if (field === "counts") {
      const counts = cloneCounts(value);
      if (counts !== undefined) entry.counts = counts;
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      entry[field] = value;
    }
  }
  return entry;
}

function syncStateEntry(entry) {
  const result = {
    source: "device-sync-state",
    ts: typeof entry.syncedAt === "number" ? entry.syncedAt * 1000 : null,
  };
  if (typeof entry.entityType === "string") result.entityType = entry.entityType;
  if (typeof entry.entityId === "string") result.entityId = entry.entityId;
  if (typeof entry.syncedAt === "number") result.syncedAt = entry.syncedAt;
  if (typeof entry.baseLocalChecksum === "string")
    result.baseLocalChecksum = entry.baseLocalChecksum;
  if (typeof entry.baseRemoteChecksum === "string") {
    result.baseRemoteChecksum = entry.baseRemoteChecksum;
  }
  return result;
}

function tombstoneEntry(entry) {
  const result = {
    source: "device-tombstone",
    ts: typeof entry.deletedAt === "number" ? entry.deletedAt * 1000 : null,
  };
  if (typeof entry.entityType === "string") result.entityType = entry.entityType;
  if (typeof entry.entityId === "string") result.entityId = entry.entityId;
  if (typeof entry.deletedAt === "number") result.deletedAt = entry.deletedAt;
  return result;
}

function serverObjectEntry(record) {
  const result = {
    source: "server-object",
    ts: parseServerTimestamp(record.updated),
  };
  if (record.kind !== undefined) result.entityType = record.kind;
  result.entityId = record.key;
  for (const field of SERVER_RECORD_FIELDS) {
    if (field === "kind" || field === "key") continue;
    if (record[field] !== undefined) result[field] = record[field];
  }
  return result;
}

export function joinTimeline(report, serverObjects = []) {
  const serverRecords = [];
  for (const raw of serverObjects) {
    const record = pickServerRecord(raw);
    if (record !== null) serverRecords.push(record);
  }

  const entries = [];
  const deviceEntities = [];

  for (const event of report.events) {
    if (!isRecord(event)) continue;
    const entry = deviceEventEntry(event);
    if (entry.entityId !== undefined) {
      deviceEntities.push({ entityType: entry.entityType, entityId: entry.entityId });
    }
    if (event.kind === "sync-item" && entry.entityId !== undefined) {
      const match =
        serverRecords.find((record) =>
          matchesServerRecord(record, entry.entityType, entry.entityId)
        ) ?? null;
      entry.serverRecord = match === null ? null : { ...match };
      if (match === null) entry.missingOnServer = true;
    }
    entries.push(entry);
  }

  for (const raw of report.syncState) {
    if (!isRecord(raw)) continue;
    const entry = syncStateEntry(raw);
    if (entry.entityId !== undefined) {
      deviceEntities.push({ entityType: entry.entityType, entityId: entry.entityId });
    }
    entries.push(entry);
  }

  for (const raw of report.tombstones) {
    if (!isRecord(raw)) continue;
    const entry = tombstoneEntry(raw);
    if (entry.entityId !== undefined) {
      deviceEntities.push({ entityType: entry.entityType, entityId: entry.entityId });
    }
    entries.push(entry);
  }

  for (const record of serverRecords) {
    const onDevice = deviceEntities.some((device) =>
      matchesServerRecord(record, device.entityType, device.entityId)
    );
    if (!onDevice) entries.push(serverObjectEntry(record));
  }

  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const aMissing = typeof a.entry.ts !== "number";
      const bMissing = typeof b.entry.ts !== "number";
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      if (!aMissing && a.entry.ts !== b.entry.ts) return a.entry.ts - b.entry.ts;
      return a.index - b.index;
    })
    .map(({ entry }) => entry);
}

function formatValue(value) {
  if (typeof value === "string") return value;
  if (value === null || typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  return JSON.stringify(value);
}

export function formatTimeline(entries, options = {}) {
  const entityId = options.entityId;
  const lines = [];
  for (const entry of entries) {
    if (entityId !== undefined && entry.entityId !== entityId) continue;
    const timestamp =
      typeof entry.ts === "number" && Number.isFinite(entry.ts)
        ? new Date(entry.ts).toISOString()
        : "unknown-time";
    const parts = [timestamp, entry.source];
    if (entry.kind !== undefined) parts.push(entry.kind);
    for (const [key, value] of Object.entries(entry)) {
      if (key === "source" || key === "ts" || key === "kind" || value === undefined) continue;
      parts.push(`${key}=${formatValue(value)}`);
    }
    lines.push(parts.join(" "));
  }
  return lines;
}

function causeLine(error) {
  const failure = isRecord(error) ? error : {};
  const stderr = typeof failure.stderr === "string" ? failure.stderr.trim() : "";
  const text = stderr || (error instanceof Error ? error.message : String(error));
  const line = text
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  return line ?? "unknown error";
}

function parseArgs(argv) {
  const args = {
    report: null,
    serial: null,
    remotePath: null,
    server: null,
    entity: null,
    out: null,
  };
  const keys = {
    "--report": "report",
    "--serial": "serial",
    "--remote-path": "remotePath",
    "--server": "server",
    "--entity": "entity",
    "--out": "out",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!TIMELINE_FILTER_FLAGS.has(flag)) {
      return { error: `unknown argument: ${flag}` };
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) {
      return { error: `missing value for ${flag}` };
    }
    args[keys[flag]] = value;
    index += 1;
  }
  if (args.report !== null && args.serial !== null) {
    return { error: "--report and --serial cannot be used together" };
  }
  if (args.report === null && args.serial === null) {
    return { error: "one of --report or --serial is required" };
  }
  if (args.remotePath !== null && args.serial === null) {
    return { error: "--remote-path requires --serial" };
  }
  if (args.server === null) {
    return { error: "--server is required" };
  }
  return { args };
}

function normalizeServerUrl(url) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

async function fetchServerObjects(server, token) {
  const base = normalizeServerUrl(server);
  if (!base) throw new Error("server URL is empty");
  const url = base.replace(/\/+$/, "");
  const records = [];
  for (let page = 1; ; page += 1) {
    const params = new URLSearchParams({
      page: String(page),
      perPage: "500",
      fields: OBJECT_LIST_FIELDS,
      filter: `app_name = "${APP_NAME}"`,
      sort: "updated",
    });
    const response = await fetch(`${url}/api/collections/objects/records?${params}`, {
      headers: { Authorization: token },
    });
    if (!response.ok) {
      throw new Error(`sync server returned HTTP ${response.status}`);
    }
    const body = await response.json();
    if (!isRecord(body) || !Array.isArray(body.items)) {
      throw new Error("sync server returned an unexpected objects payload");
    }
    for (const item of body.items) records.push(item);
    const totalPages = typeof body.totalPages === "number" ? body.totalPages : page;
    if (page >= totalPages || body.items.length === 0) break;
  }
  return records;
}

function adbFailure(operation, error) {
  return new Error(`adb ${operation} failed: ${causeLine(error)}`);
}

function findRemoteReport(serial) {
  let output;
  try {
    output = execFileSync(
      "adb",
      [
        "-s",
        serial,
        "shell",
        "ls",
        `${REMOTE_REPORT_DIR}/${REMOTE_REPORT_PREFIX}*${REMOTE_REPORT_SUFFIX}`,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
    );
  } catch (error) {
    throw adbFailure("ls", error);
  }
  const paths = output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      const name = basename(line);
      return name.startsWith(REMOTE_REPORT_PREFIX) && name.endsWith(REMOTE_REPORT_SUFFIX);
    });
  if (paths.length === 0) {
    throw new Error(`no problem report found in ${REMOTE_REPORT_DIR}`);
  }
  paths.sort();
  return paths[paths.length - 1];
}

function readRemoteReport(serial, remotePath) {
  const directory = mkdtempSync(join(tmpdir(), "maibuk-problem-report-"));
  try {
    try {
      execFileSync("adb", ["-s", serial, "pull", remotePath, directory], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      throw adbFailure("pull", error);
    }
    const localPath = join(directory, basename(remotePath));
    try {
      return readFileSync(localPath, "utf8");
    } catch (error) {
      throw new Error(`adb pull left no readable ${basename(remotePath)}: ${causeLine(error)}`);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.error !== undefined) {
    process.stderr.write(`${parsed.error}\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  const { args } = parsed;
  const token = process.env.MAIBUK_SYNC_TOKEN;
  if (!token) {
    process.stderr.write("MAIBUK_SYNC_TOKEN is not set\n");
    process.exitCode = 1;
    return;
  }
  try {
    let text;
    if (args.report !== null) {
      try {
        text = readFileSync(args.report, "utf8");
      } catch (error) {
        throw new Error(`failed to read report: ${causeLine(error)}`);
      }
    } else {
      const remotePath = args.remotePath ?? findRemoteReport(args.serial);
      text = readRemoteReport(args.serial, remotePath);
    }
    const report = parseProblemReport(text);
    let serverObjects;
    try {
      serverObjects = await fetchServerObjects(args.server, token);
    } catch (error) {
      throw new Error(`failed to fetch sync server objects: ${causeLine(error)}`);
    }
    const entries = joinTimeline(report, serverObjects);
    if (args.out !== null) {
      try {
        writeFileSync(args.out, `${JSON.stringify(entries, null, 2)}\n`);
      } catch (error) {
        throw new Error(`failed to write timeline: ${causeLine(error)}`);
      }
    }
    const lines = formatTimeline(entries, args.entity === null ? {} : { entityId: args.entity });
    if (lines.length > 0) process.stdout.write(`${lines.join("\n")}\n`);
  } catch (error) {
    process.stderr.write(`${causeLine(error)}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${causeLine(error)}\n`);
    process.exitCode = 1;
  });
}
