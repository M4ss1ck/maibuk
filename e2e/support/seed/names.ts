import { LONG_CHAPTER_PARAGRAPHS } from "@/test/support/long-chapter";

export const SEED_BOOK = {
  title: "The Lighthouse Keeper",
  authorName: "Ada Marsh",
} as const;

export const SEED_CHAPTERS = [
  { title: "Arrival", text: "The ferry left her on the rocks at dusk." },
  { title: "The Lamp", text: "Every night the lamp needed oil and a steady hand." },
  { title: "Storm", text: "The storm came in from the west without warning." },
] as const;

export const OUTLINE_HEADINGS = [
  { name: "Alpha Section", level: 1 },
  { name: "Beta Section", level: 2 },
  { name: "Gamma Section", level: 3 },
] as const;

export const LANGUAGE_BOOKS = {
  spanish: {
    title: "El Faro",
    language: "es",
    chapter: "Llegada",
    text: "El barco la dejó en las rocas.",
  },
  english: {
    title: "The Harbor",
    language: "en",
    chapter: "Arrival",
    text: "The boat left her on the rocks.",
  },
} as const;

export const PORTUGUESE_BOOK = {
  title: "O Farol",
  language: "pt-BR",
  chapter: "Chegada",
  text: "O barco a deixou nas pedras ao anoitecer.",
} as const;

export const SVG_COVER_LAYERS = {
  title: SEED_BOOK.title,
  author: SEED_BOOK.authorName,
  picture: "Lighthouse at dusk",
} as const;

export const TIGHT_FIXED_COVER = {
  book: "Test Book",
  layer: "Test Book",
} as const;

export const SHELF_BOOKS = [
  { title: "Salt and Iron", authorName: "Ada Marsh", status: "draft" },
  { title: "Winter Orchard", authorName: "Lena Voss", status: "completed" },
  { title: "The Old Map", authorName: "Ada Marsh", status: "archived" },
] as const;

export const SEED_NOTES = {
  keeperLog: "Keeper's Log",
  tideTables: "Tide Tables",
  harborNotes: "Harbor Notes",
} as const;

export const SEED_NOTE_TAGS = {
  research: "research",
  lamp: "lamp",
  harbor: "harbor",
} as const;

export const SEED_CANVASES = {
  map: "Map",
  ideas: "Ideas",
  broken: "Broken map",
} as const;

export const SEED_LONG_CARDS = {
  canvas: "Long cards",
  book: "The Lighthouse at the End of the Long Northern Road",
  note: "Notes on the keeper's routine, the lamp, the storms, and the long winter nights",
  chapter: "The night the lamp went dark and the keeper climbed the stairs alone",
  text: "The keeper trims the wick at dusk, winds the clockwork, polishes the lens, and writes the weather in the log before the first ship rounds the point. ".repeat(
    4
  ),
  tags: ["routine", "weather"],
} as const;

export const SEED_CANVAS_NODES = {
  storm: "Storm watch",
  stormLink: "lamp",
  second: "Second idea",
  note: "Keeper's Log",
  connection: "leads to",
} as const;

export const PALETTE_CANVAS = {
  title: "Harbor Chart",
  cardId: "card-beacon",
} as const;

export const PERF_BOOK = {
  title: "The Long Watch",
  authorName: "Ada Marsh",
  longChapter: "The Long Night",
} as const;

export const PERF_CANVAS = {
  title: "Dense map",
  nodePrefix: "Station",
} as const;

export const PERF_WIDGET_CANVAS = { title: "Widget map" } as const;

export const PERF_NOTES = { titlePrefix: "Watch note" } as const;

export const PERF_TAGGED_NOTES = {
  titlePrefix: "Tagged note",
  tags: ["task", "idea", "draft"],
} as const;

export const PERF_MANY_CHAPTERS_BOOK = {
  title: "The Hundred Logs",
  authorName: "Ada Marsh",
  chapterPrefix: "Log",
} as const;

export const PERF_SIZES = {
  longChapterParagraphs: LONG_CHAPTER_PARAGRAPHS,
  shortChapters: 20,
  canvasGrid: { columns: 20, rows: 12 },
  manyNotes: 500,
  taggedNotes: 2000,
  manyChapters: 100,
} as const;

export const READER_DOCUMENT_TITLE = "Harbor Notes";
export const READER_HIGHLIGHT_NOTE = "Ask the keeper what the lamp was for.";
export const READER_HIGHLIGHT_PASSAGES = [
  "The harbor was calm before the keeper lit the lamp.",
  "We left the harbor late with nothing but the tide.",
] as const;
