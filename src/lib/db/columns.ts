import type { DatabaseAdapter } from "@/lib/platform/types";

export async function addMissingColumns(
  db: Pick<DatabaseAdapter, "execute" | "select">,
  table: string,
  columns: Readonly<Record<string, string>>
): Promise<void> {
  const rows = await db.select<{ name: string }[]>(`PRAGMA table_info(${table})`);
  const existing = new Set(rows.map((row) => row.name.toLowerCase()));
  for (const [column, definition] of Object.entries(columns)) {
    if (existing.has(column.toLowerCase())) continue;
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
