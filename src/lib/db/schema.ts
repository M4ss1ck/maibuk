import { sqliteTable, text, integer, primaryKey, uniqueIndex } from "drizzle-orm/sqlite-core";
import { DEFAULT_CANVAS_DOC_JSON } from "@/lib/canvas/defaultDoc";

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  authorName: text("author_name").notNull(),
  description: text("description"),
  genre: text("genre"),
  language: text("language").default("en"),

  coverImagePath: text("cover_image_path"),
  coverData: text("cover_data"),

  wordCount: integer("word_count").default(0),
  targetWordCount: integer("target_word_count"),

  status: text("status").default("draft"),

  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  contentUpdatedAt: integer("content_updated_at"),
  lastOpenedAt: integer("last_opened_at"),
});

export const chapters = sqliteTable("chapters", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),

  title: text("title").notNull(),
  content: text("content"),
  synopsis: text("synopsis"),

  order: integer("order").notNull(),
  parentId: text("parent_id"),
  chapterType: text("chapter_type").default("chapter"),

  wordCount: integer("word_count").default(0),

  status: text("status").default("draft"),
  isIncludedInExport: integer("is_included_in_export", { mode: "boolean" }).default(true),

  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const bookVersions = sqliteTable("book_versions", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  name: text("name"),
  snapshot: text("snapshot").notNull(),
  wordCount: integer("word_count").notNull().default(0),
  checksum: text("checksum").notNull(),
  triggerType: text("trigger_type").notNull().default("manual"),
  createdAt: integer("created_at").notNull(),
  syncedAt: integer("synced_at"),
  format: text("format").notNull().default("inline"),
});

export const versionBlobs = sqliteTable("version_blobs", {
  hash: text("hash").primaryKey(),
  content: text("content").notNull(),
});

export const bookVersionChapters = sqliteTable(
  "book_version_chapters",
  {
    versionId: text("version_id").notNull(),
    chapterId: text("chapter_id").notNull(),
    position: integer("position").notNull(),
    contentHash: text("content_hash"),
    meta: text("meta").notNull(),
  },
  (table) => [primaryKey({ columns: [table.versionId, table.chapterId] })]
);

export const bookVersionAssets = sqliteTable(
  "book_version_assets",
  {
    versionId: text("version_id").notNull(),
    role: text("role").notNull(),
    hash: text("hash").notNull(),
  },
  (table) => [primaryKey({ columns: [table.versionId, table.role] })]
);

export const versionTombstones = sqliteTable("version_tombstones", {
  versionId: text("version_id").primaryKey(),
  bookId: text("book_id").notNull(),
  deletedAt: integer("deleted_at").notNull(),
});

export const projectAssets = sqliteTable("project_assets", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  href: text("href").notNull(),
  mediaType: text("media_type").notNull(),
  role: text("role"),
  dataBase64: text("data_base64"),
  textContent: text("text_content"),
  sizeBytes: integer("size_bytes"),
  checksum: text("checksum"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const bookMetadata = sqliteTable("book_metadata", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  namespace: text("namespace"),
  key: text("key").notNull(),
  value: text("value").notNull(),
  attributesJson: text("attributes_json"),
  order: integer("order").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const bookStyles = sqliteTable("book_styles", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  css: text("css").notNull(),
  sourceHref: text("source_href"),
  isDefault: integer("is_default", { mode: "boolean" }).default(false),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const epubStructures = sqliteTable("epub_structures", {
  id: text("id").primaryKey(),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  epubVersion: text("epub_version"),
  packagePath: text("package_path").notNull(),
  manifestJson: text("manifest_json").notNull(),
  spineJson: text("spine_json").notNull(),
  navJson: text("nav_json"),
  compatibilityJson: text("compatibility_json").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const chapterEpubMeta = sqliteTable("chapter_epub_meta", {
  chapterId: text("chapter_id")
    .primaryKey()
    .references(() => chapters.id, { onDelete: "cascade" }),
  bookId: text("book_id")
    .notNull()
    .references(() => books.id, { onDelete: "cascade" }),
  href: text("href").notNull(),
  mediaType: text("media_type").notNull(),
  navTitle: text("nav_title"),
  spineIndex: integer("spine_index").notNull(),
  linear: integer("linear", { mode: "boolean" }).default(true),
  capabilitiesJson: text("capabilities_json"),
});

export const notes = sqliteTable("notes", {
  id: text("id").primaryKey(),
  bookId: text("book_id"),
  title: text("title").notNull(),
  content: text("content"),
  language: text("language").default("en"),
  tags: text("tags"),
  pinned: integer("pinned", { mode: "boolean" }).default(false),
  order: integer("order").notNull(),
  wordCount: integer("word_count").default(0),
  collapsedHeadings: text("collapsed_headings").default("[]"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  contentUpdatedAt: integer("content_updated_at"),
});

export const canvases = sqliteTable("canvases", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  doc: text("doc").notNull().default(DEFAULT_CANVAS_DOC_JSON),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  order: integer("order").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  contentUpdatedAt: integer("content_updated_at").notNull(),
});

export const presentations = sqliteTable("presentations", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  bookId: text("book_id"),
  doc: text("doc").notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const presentationImages = sqliteTable(
  "presentation_images",
  {
    presentationId: text("presentation_id").notNull(),
    id: text("id").notNull(),
    data: text("data").notNull(),
  },
  (table) => [primaryKey({ columns: [table.presentationId, table.id] })]
);

export const links = sqliteTable("links", {
  id: text("id").primaryKey(),
  sourceType: text("source_type").notNull(),
  sourceId: text("source_id").notNull(),
  sourceBookId: text("source_book_id"),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  targetHeadingId: text("target_heading_id"),
  label: text("label"),
  resolved: integer("resolved", { mode: "boolean" }).default(true),
  updatedAt: integer("updated_at").notNull(),
});

export const syncTombstones = sqliteTable("sync_tombstones", {
  id: text("id").primaryKey(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  title: text("title").notNull(),
  deletedAt: integer("deleted_at").notNull(),
  confirmedAt: integer("confirmed_at"),
  pushedAt: integer("pushed_at"),
});

export const coverTemplates = sqliteTable("cover_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category"),
  fabricJson: text("fabric_json").notNull(),
  thumbnailPath: text("thumbnail_path"),
  isBuiltIn: integer("is_built_in", { mode: "boolean" }).default(false),
  createdAt: integer("created_at").notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const searchText = sqliteTable(
  "search_text",
  {
    id: integer("id").primaryKey(),
    itemKind: text("item_kind").notNull(),
    itemId: text("item_id").notNull(),
    bookId: text("book_id"),
    field: text("field").notNull(),
    blockIndex: integer("block_index").notNull(),
    text: text("text").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_search_text_block").on(
      table.itemKind,
      table.itemId,
      table.field,
      table.blockIndex
    ),
  ]
);

export const pluginStorage = sqliteTable(
  "plugin_storage",
  {
    pluginId: text("plugin_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.pluginId, table.key] })]
);

export const pluginDataVersions = sqliteTable("plugin_data_versions", {
  pluginId: text("plugin_id").primaryKey(),
  dataVersion: integer("data_version").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export type Book = typeof books.$inferSelect;
export type NewBook = typeof books.$inferInsert;
export type Chapter = typeof chapters.$inferSelect;
export type NewChapter = typeof chapters.$inferInsert;
export type NoteRow = typeof notes.$inferSelect;
export type NewNoteRow = typeof notes.$inferInsert;
export type CanvasRow = typeof canvases.$inferSelect;
export type NewCanvasRow = typeof canvases.$inferInsert;
export type SyncTombstoneRow = typeof syncTombstones.$inferSelect;
export type NewSyncTombstoneRow = typeof syncTombstones.$inferInsert;
export type CoverTemplate = typeof coverTemplates.$inferSelect;
export type Setting = typeof settings.$inferSelect;
export type BookVersionRow = typeof bookVersions.$inferSelect;
export type NewBookVersionRow = typeof bookVersions.$inferInsert;
export type ProjectAssetRow = typeof projectAssets.$inferSelect;
export type NewProjectAssetRow = typeof projectAssets.$inferInsert;
export type BookMetadataRow = typeof bookMetadata.$inferSelect;
export type NewBookMetadataRow = typeof bookMetadata.$inferInsert;
export type BookStyleRow = typeof bookStyles.$inferSelect;
export type NewBookStyleRow = typeof bookStyles.$inferInsert;
export type EpubStructureRow = typeof epubStructures.$inferSelect;
export type NewEpubStructureRow = typeof epubStructures.$inferInsert;
export type ChapterEpubMetaRow = typeof chapterEpubMeta.$inferSelect;
export type NewChapterEpubMetaRow = typeof chapterEpubMeta.$inferInsert;
export type LinkRow = typeof links.$inferSelect;
export type NewLinkRow = typeof links.$inferInsert;
export type PluginStorageRow = typeof pluginStorage.$inferSelect;
export type NewPluginStorageRow = typeof pluginStorage.$inferInsert;
export type SearchTextRow = typeof searchText.$inferSelect;
export type NewSearchTextRow = typeof searchText.$inferInsert;
export type PluginDataVersionRow = typeof pluginDataVersions.$inferSelect;
export type NewPluginDataVersionRow = typeof pluginDataVersions.$inferInsert;
