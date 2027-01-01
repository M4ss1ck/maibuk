import { PLUGIN_DATA_VERSIONS_TABLE, PLUGIN_STORAGE_TABLE } from "@/features/plugins/tables";

export interface SqlExportTable {
  name: string;
  comment: string;
}

export const CANVASES_SECTION_TITLE = "Canvases";
export const PRESENTATIONS_SECTION_TITLE = "Presentations";

const PLUGIN_STORAGE_SECTION_TITLE = "Plugin Storage";
const PLUGIN_DATA_VERSIONS_SECTION_TITLE = "Plugin Data Versions";
export const PLUGIN_SECTION_TITLES: readonly string[] = [
  PLUGIN_STORAGE_SECTION_TITLE,
  PLUGIN_DATA_VERSIONS_SECTION_TITLE,
];

export const SQL_EXPORT_TABLES: SqlExportTable[] = [
  { name: "books", comment: "-- Books" },
  { name: "chapters", comment: "-- Chapters" },
  { name: "book_versions", comment: "-- Book Versions" },
  { name: "notes", comment: "-- Notes" },
  { name: "canvases", comment: `-- ${CANVASES_SECTION_TITLE}` },
  { name: "presentations", comment: `-- ${PRESENTATIONS_SECTION_TITLE}` },
  { name: "presentation_images", comment: "-- Presentation Images" },
  { name: "sync_tombstones", comment: "-- Sync Tombstones" },
  { name: "cover_templates", comment: "-- Cover Templates" },
  { name: "settings", comment: "-- Settings" },
  { name: PLUGIN_STORAGE_TABLE, comment: `-- ${PLUGIN_STORAGE_SECTION_TITLE}` },
  {
    name: PLUGIN_DATA_VERSIONS_TABLE,
    comment: `-- ${PLUGIN_DATA_VERSIONS_SECTION_TITLE}`,
  },
  { name: "version_blobs", comment: "-- Version Content" },
  { name: "book_version_chapters", comment: "-- Version Chapters" },
  { name: "book_version_assets", comment: "-- Version Covers" },
];

export const SQL_DUMP_FORMAT = 2;
const DUMP_FORMAT_RE = /^-- Maibuk dump format: (\d+)$/m;

export function sqlDumpFormat(sql: string): number {
  const match = DUMP_FORMAT_RE.exec(sql.slice(0, 1024));
  return match ? Number(match[1]) : 1;
}

function nulSafeSqlText(text: string): string {
  const hex = Array.from(new TextEncoder().encode(text), (byte) =>
    byte.toString(16).padStart(2, "0")
  );
  return `CAST(X'${hex.join("")}' AS TEXT)`;
}

export function escapeSqlExportValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return String(value);
  const text = String(value);
  if (text.includes("\0")) return nulSafeSqlText(text);
  return `'${text.replace(/'/g, "''")}'`;
}

export function formatExportInsertStatements(
  tableName: string,
  rows: Record<string, unknown>[]
): string {
  if (rows.length === 0) return "";

  const statements: string[] = [];
  for (const row of rows) {
    const columns = Object.keys(row);
    const values = columns.map((col) => escapeSqlExportValue(row[col]));
    statements.push(
      `INSERT OR REPLACE INTO "${tableName}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${values.join(", ")});`
    );
  }
  return statements.join("\n");
}

export function assembleSqlDump(
  exportedAt: string,
  sections: Map<string, string> | Record<string, string>
): string {
  const getSection = (name: string): string =>
    sections instanceof Map ? (sections.get(name) ?? "") : (sections[name] ?? "");
  const lines: string[] = [
    "-- Maibuk Database Export (SQL Dump)",
    `-- Exported at: ${exportedAt}`,
    `-- Maibuk dump format: ${SQL_DUMP_FORMAT}`,
    "-- Import this file into a SQLite database after creating the schema",
    "",
  ];
  SQL_EXPORT_TABLES.forEach((table, index) => {
    lines.push(table.comment, getSection(table.name));
    if (index < SQL_EXPORT_TABLES.length - 1) lines.push("");
  });
  return lines.join("\n");
}

export type SqlExportInitMessage = { type: "init"; exportedAt: string };
export type SqlExportPageMessage = {
  type: "page";
  table: string;
  rows: Record<string, unknown>[];
};
export type SqlExportFinishMessage = { type: "finish" };
export type SqlExportRequest = SqlExportInitMessage | SqlExportPageMessage | SqlExportFinishMessage;

export type SqlExportAckResponse = { type: "ack" };
export type SqlExportResultResponse = { type: "result"; buffer: ArrayBuffer };
export type SqlExportResponse = SqlExportAckResponse | SqlExportResultResponse;
