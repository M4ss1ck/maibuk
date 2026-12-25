import { createAsyncQueue } from "@/lib/async-queue";
import { getDatabase } from "@/lib/db";
import { assertWritableId } from "@/features/tutorial/library-switch";
import type { DesignScene } from "@/features/design/scene/model";
import {
  PRESENTATION_SCHEMA_VERSION,
  type Presentation,
  type PresentationDoc,
} from "@/features/presentations/types";

export const presentationWriteQueue = createAsyncQueue();

export class PresentationDocError extends Error {
  readonly code: "newer" | "unreadable";

  constructor(code: "newer" | "unreadable") {
    super(`Presentation is ${code}`);
    this.name = "PresentationDocError";
    this.code = code;
  }
}

export interface PresentationRecord extends Presentation {
  images: Record<string, string>;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export function parsePresentationDoc(raw: unknown): PresentationDoc {
  let doc: PresentationDoc;
  try {
    doc = JSON.parse(String(raw)) as PresentationDoc;
  } catch {
    throw new PresentationDocError("unreadable");
  }
  if (doc?.schemaVersion > PRESENTATION_SCHEMA_VERSION) throw new PresentationDocError("newer");
  if (!Array.isArray(doc?.slides) || doc.slides.length === 0) {
    throw new PresentationDocError("unreadable");
  }
  return doc;
}

export function imageRefs(scene: DesignScene): string[] {
  const refs = scene.layers.flatMap((layer) => (layer.kind === "picture" ? [layer.image] : []));
  if (scene.background.type === "image") refs.push(scene.background.image);
  return refs;
}

export function withImages(
  doc: PresentationDoc,
  images: Readonly<Record<string, string>>
): PresentationDoc {
  return {
    ...doc,
    slides: doc.slides.map((slide) => {
      const own: Record<string, string> = {};
      for (const id of imageRefs(slide.scene)) if (images[id]) own[id] = images[id];
      return { ...slide, scene: { ...slide.scene, images: own } };
    }),
  };
}

export function splitImages(doc: PresentationDoc): {
  doc: PresentationDoc;
  images: Record<string, string>;
} {
  const images: Record<string, string> = {};
  const slides = doc.slides.map((slide) => {
    for (const id of imageRefs(slide.scene)) {
      const data = slide.scene.images[id];
      if (data) images[id] = data;
    }
    return { ...slide, scene: { ...slide.scene, images: {} } };
  });
  return { doc: { ...doc, slides }, images };
}

type Row = Record<string, unknown>;

function toMeta(row: Row): Omit<Presentation, "doc"> {
  return {
    id: row.id as string,
    title: row.title as string,
    bookId: (row.book_id as string | null) ?? null,
    pinned: Boolean(row.pinned),
    order: 0,
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export interface PresentationSummary extends Omit<Presentation, "doc"> {
  cover: DesignScene | null;
  slideCount: number;
}

async function readImages(presentationId: string): Promise<Record<string, string>> {
  const db = await getDatabase();
  const rows = await db.select<{ id: string; data: string }[]>(
    "SELECT id, data FROM presentation_images WHERE presentation_id = ?",
    [presentationId]
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.data]));
}

export async function listPresentationRows(): Promise<PresentationSummary[]> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>(
    "SELECT * FROM presentations ORDER BY pinned DESC, updated_at DESC, rowid DESC"
  );
  return Promise.all(
    rows.map(async (row) => {
      const meta = toMeta(row);
      let cover: DesignScene | null = null;
      let slideCount = 0;
      try {
        const doc = parsePresentationDoc(row.doc);
        slideCount = doc.slides.length;
        const first = doc.slides[0];
        const images = imageRefs(first.scene).length > 0 ? await readImages(meta.id) : {};
        cover = withImages({ ...doc, slides: [first] }, images).slides[0].scene;
      } catch (error) {
        if (!(error instanceof PresentationDocError)) throw error;
      }
      return { ...meta, cover, slideCount };
    })
  );
}

export async function readPresentation(id: string): Promise<PresentationRecord | null> {
  const db = await getDatabase();
  const rows = await db.select<Row[]>("SELECT * FROM presentations WHERE id = ?", [id]);
  if (rows.length === 0) return null;
  const images = await readImages(id);
  const doc = withImages(parsePresentationDoc(rows[0].doc), images);
  return { ...toMeta(rows[0]), doc, images };
}

function imageStatements(
  presentationId: string,
  images: Record<string, string>,
  have: Set<string>
) {
  return Object.entries(images)
    .filter(([id]) => !have.has(id))
    .map(([id, data]) => ({
      sql: "INSERT OR REPLACE INTO presentation_images (presentation_id, id, data) VALUES (?, ?, ?)",
      params: [presentationId, id, data],
    }));
}

export async function insertPresentation(input: {
  title: string;
  bookId: string | null;
  doc: PresentationDoc;
}): Promise<string> {
  const db = await getDatabase();
  const id = crypto.randomUUID();
  const now = nowSeconds();
  const { doc, images } = splitImages(input.doc);
  await db.executeAtomic([
    {
      sql: "INSERT INTO presentations (id, title, book_id, doc, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)",
      params: [id, input.title, input.bookId, JSON.stringify(doc), now, now],
    },
    ...imageStatements(id, images, new Set()),
  ]);
  return id;
}

export async function savePresentationDoc(id: string, next: PresentationDoc): Promise<void> {
  assertWritableId(id);
  const db = await getDatabase();
  const stored = await db.select<{ id: string }[]>(
    "SELECT id FROM presentation_images WHERE presentation_id = ?",
    [id]
  );
  const { doc, images } = splitImages(next);
  await db.executeAtomic([
    {
      sql: "UPDATE presentations SET doc = ?, updated_at = ? WHERE id = ?",
      params: [JSON.stringify(doc), nowSeconds(), id],
    },
    ...imageStatements(id, images, new Set(stored.map((row) => row.id))),
  ]);
}

export async function pruneStoredImages(id: string, doc: PresentationDoc): Promise<void> {
  assertWritableId(id);
  const used = JSON.stringify(doc.slides.flatMap((slide) => imageRefs(slide.scene)));
  const db = await getDatabase();
  await db.execute(
    "DELETE FROM presentation_images WHERE presentation_id = ? AND id NOT IN (SELECT value FROM json_each(?))",
    [id, used]
  );
}

export async function updatePresentationRow(
  id: string,
  patch: { title?: string; bookId?: string | null; pinned?: boolean }
): Promise<void> {
  assertWritableId(id);
  const columns: [string, string | number | null][] = [];
  if (patch.title !== undefined) columns.push(["title", patch.title]);
  if (patch.bookId !== undefined) columns.push(["book_id", patch.bookId]);
  if (patch.pinned !== undefined) columns.push(["pinned", patch.pinned ? 1 : 0]);
  else columns.push(["updated_at", nowSeconds()]);
  const db = await getDatabase();
  await db.execute(
    `UPDATE presentations SET ${columns.map(([name]) => `${name} = ?`).join(", ")} WHERE id = ?`,
    [...columns.map(([, value]) => value), id]
  );
}

export async function deletePresentationRow(id: string): Promise<void> {
  assertWritableId(id);
  const db = await getDatabase();
  await db.executeAtomic([
    { sql: "DELETE FROM presentation_images WHERE presentation_id = ?", params: [id] },
    { sql: "DELETE FROM presentations WHERE id = ?", params: [id] },
  ]);
}

export interface SourceChapterRow {
  id: string;
  title: string;
  content: string | null;
}

export async function listSourceChapters(bookId: string): Promise<SourceChapterRow[]> {
  const db = await getDatabase();
  return db.select<SourceChapterRow[]>(
    'SELECT id, title, content FROM chapters WHERE book_id = ? ORDER BY "order" ASC',
    [bookId]
  );
}
