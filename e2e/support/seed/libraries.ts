// Named seed Libraries. Each builder runs in Node (loaded through Vite SSR by
// build-seeds.ts) against an in-memory Library and writes only through the
// real per-entity write paths, so a seed holds exactly what the app itself
// would have stored. Specs locate seeded content by these visible names.

import { createBookRow, updateBookRow, updateBookWordCountRow } from "@/features/books/write";
import { createChapterRow, updateChapterRow } from "@/features/chapters/write";
import { createNoteRow, updateNoteRow } from "@/features/notes/write";
import { createCanvasRow, updateCanvasDocRow } from "@/features/canvas/write";
import { CURRENT_CANVAS_SCHEMA_VERSION, type CanvasDoc } from "@/features/canvas/types";
import {
  createDefaultScene,
  createImageLayer,
  createTextLayer,
} from "@/features/covers/scene/defaults";
import type { CoverScene } from "@/features/covers/scene/schema";
import { setPluginStorageValue } from "@/features/plugins/storage";
import { backupsPresent } from "./backups-present";
import {
  SEED_BOOK,
  SEED_CANVAS_NODES,
  SEED_CANVASES,
  SEED_CHAPTERS,
  SEED_LONG_CARDS,
  SEED_NOTES,
  SEED_NOTE_TAGS,
  SHELF_BOOKS,
  LANGUAGE_BOOKS,
  PALETTE_CANVAS,
  PORTUGUESE_BOOK,
  SVG_COVER_LAYERS,
  TIGHT_FIXED_COVER,
} from "./names";
import { checkpointHistory } from "./checkpoint-history";
import { checkpointBacklog } from "./checkpoint-backlog";
import { metricsHistory } from "./metrics-history";
import { PERF_SEED_LIBRARIES } from "./perf-libraries";

async function oneBookThreeChapters(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  for (const chapter of SEED_CHAPTERS) {
    const created = await createChapterRow({ bookId: book.id, title: chapter.title }, "local");
    const saved = await updateChapterRow(
      created.id,
      { content: `<p>${chapter.text}</p>` },
      "local"
    );
    words += saved?.wordCount ?? 0;
  }
  // The Book's total is derived; the editor's store recomputes it the same way.
  await updateBookWordCountRow(book.id, words);
  await updateBookRow(book.id, { status: "in-progress" }, "local");
}

// An 8x8 opaque PNG, the same bytes as `DOT_PNG` in `support/fixtures/images.ts`.
// Inlined because the seed builder runs in Node and the fixture module exports
// only the file name, not its bytes.
const SVG_COVER_DOT =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR4nGP8z8Dwn4EIwESMolGFAB0kAgH02W5zAAAAAElFTkSuQmCC";

/**
 * The SVG designer's seed: a Book with a v1 Cover scene holding two Cover
 * Labels and a Cover Picture, so both kinds reach the Layers card without the
 * author having to add them.
 */
async function oneBookSvgCover(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  const scene = createDefaultScene("6x9");
  const { width, height } = scene.doc;
  const title = createTextLayer({
    role: "title",
    text: SVG_COVER_LAYERS.title,
    docWidth: width,
    docHeight: height,
  });
  const author = createTextLayer({
    role: "author",
    text: SVG_COVER_LAYERS.author,
    docWidth: width,
    docHeight: height,
  });
  const picture = createImageLayer({
    src: SVG_COVER_DOT,
    naturalWidth: 8,
    naturalHeight: 8,
    docWidth: width,
    docHeight: height,
  });
  const cover: CoverScene = {
    ...scene,
    layers: [
      { ...picture, name: SVG_COVER_LAYERS.picture },
      { ...title, name: SVG_COVER_LAYERS.title },
      { ...author, name: SVG_COVER_LAYERS.author },
    ],
  };
  await updateBookRow(book.id, { coverData: JSON.stringify(cover) }, "local");
}

/**
 * A stored v2 Cover with one fixed Label exactly as wide as its own drawn
 * text: Georgia bold measured 1167.78 for "Test Book" at size 239.25 on the
 * Linux desktop engine, and the box is that width. Opening its text box used
 * to disable kerning, which made the same text 1174.97 wide and wrapped the
 * Label onto a second row while the page still drew one (#800).
 */
async function tightFixedCover(): Promise<void> {
  const book = await createBookRow(
    { title: TIGHT_FIXED_COVER.book, authorName: SEED_BOOK.authorName },
    "local"
  );
  const scene = {
    schemaVersion: 2,
    doc: { width: 1800, height: 2700, dpi: 300, bleed: 0, safeMargin: 90, presetId: "6x9" },
    background: { type: "solid", color: "#191978" },
    images: {},
    layers: [
      {
        id: "tight-fixed-title",
        name: TIGHT_FIXED_COVER.layer,
        opacity: 1,
        locked: false,
        hidden: false,
        kind: "label",
        x: 316.09704279359545,
        y: 563.3900792817583,
        width: 1167.805914412809,
        height: 270.34842913684935,
        rotation: 0,
        text: TIGHT_FIXED_COVER.layer,
        font: "Georgia",
        size: 239.25,
        weight: "bold",
        italic: false,
        align: "center",
        letterSpacing: 0,
        lineHeight: 1.3559999999999999,
        sizing: "fixed",
        bend: 0,
        fill: { type: "solid", color: "#ffffff" },
      },
    ],
  };
  await updateBookRow(book.id, { coverData: JSON.stringify(scene) }, "local");
}

// Opening Marks act on Spanish text only, so the specs need a Book in each language.
async function spanishAndEnglishBooks(): Promise<void> {
  for (const seed of [LANGUAGE_BOOKS.spanish, LANGUAGE_BOOKS.english]) {
    const book = await createBookRow(
      { title: seed.title, authorName: SEED_BOOK.authorName, language: seed.language },
      "local"
    );
    const created = await createChapterRow({ bookId: book.id, title: seed.chapter }, "local");
    const saved = await updateChapterRow(created.id, { content: `<p>${seed.text}</p>` }, "local");
    await updateBookWordCountRow(book.id, saved?.wordCount ?? 0);
  }
}

// A Book whose stored tag is outside the Book Settings picker: the Writing
// Language paths must keep the tag as stored, never narrow it to a listed code.
async function portugueseBook(): Promise<void> {
  const book = await createBookRow(
    {
      title: PORTUGUESE_BOOK.title,
      authorName: SEED_BOOK.authorName,
      language: PORTUGUESE_BOOK.language,
    },
    "local"
  );
  const created = await createChapterRow(
    { bookId: book.id, title: PORTUGUESE_BOOK.chapter },
    "local"
  );
  const saved = await updateChapterRow(
    created.id,
    { content: `<p>${PORTUGUESE_BOOK.text}</p>` },
    "local"
  );
  await updateBookWordCountRow(book.id, saved?.wordCount ?? 0);
}

// A Book with exactly two Chapters (issue #446). The target-Command specs open
// Chapter A while Chapter B is the Book's last, so a result that names B proves
// the host acted on a chapter other than the one the author is in.
async function oneBookTwoChapters(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  for (const chapter of [SEED_CHAPTERS[0], SEED_CHAPTERS[1]]) {
    const created = await createChapterRow({ bookId: book.id, title: chapter.title }, "local");
    const saved = await updateChapterRow(
      created.id,
      { content: `<p>${chapter.text}</p>` },
      "local"
    );
    words += saved?.wordCount ?? 0;
  }
  await updateBookWordCountRow(book.id, words);
  await updateBookRow(book.id, { status: "in-progress" }, "local");
}

async function bookShelf(): Promise<void> {
  await oneBookThreeChapters();
  for (const { title, authorName, status } of SHELF_BOOKS) {
    const book = await createBookRow({ title, authorName }, "local");
    const chapter = await createChapterRow({ bookId: book.id, title: "One" }, "local");
    await updateChapterRow(chapter.id, { content: `<p>${title} begins.</p>` }, "local");
    await updateBookWordCountRow(book.id, 3);
    await updateBookRow(book.id, { status }, "local");
  }
}

// `notesWithLinksAndTags` Note timestamps. The Gallery's default Sort is Last
// Edited (newest first), and #525 (ADR 0028) breaks every date tie by Custom
// Order. The three Notes would otherwise be created within the same second,
// tie, and show in Custom Order (pinned first) under any Sort. The specs
// expect the pinned Tide Tables to lead, then Keeper's Log, then Harbor Notes,
// so stamp each Note with its own fixed wall clock through the real write path
// below, whatever the machine's clock does while seeding.
const NOTES_CLOCK = Date.UTC(2025, 0, 1, 12, 0, 0);
const NOTE_STAMP = {
  harborNotes: NOTES_CLOCK,
  keeperLog: NOTES_CLOCK + 60_000,
  tideTables: NOTES_CLOCK + 120_000,
} as const;

async function withFixedClock<T>(ms: number, write: () => Promise<T>): Promise<T> {
  const realNow = Date.now;
  Date.now = () => ms;
  try {
    return await write();
  } finally {
    Date.now = realNow;
  }
}

async function notesWithLinksAndTags(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  const chapter = await createChapterRow({ bookId: book.id, title: "Arrival" }, "local");
  await updateChapterRow(chapter.id, { content: `<p>${SEED_CHAPTERS[0].text}</p>` }, "local");
  await updateBookWordCountRow(book.id, SEED_CHAPTERS[0].text.split(/\s+/).length);

  const keeperLog = await withFixedClock(NOTE_STAMP.keeperLog, () =>
    createNoteRow(
      {
        bookId: book.id,
        title: SEED_NOTES.keeperLog,
        content:
          "<h1>Night Watch</h1><p>The lamp holds through the gale.</p><h2>Dawn</h2><p>First light on the water.</p>",
        tags: [SEED_NOTE_TAGS.research, SEED_NOTE_TAGS.lamp],
      },
      "local"
    )
  );

  await withFixedClock(NOTE_STAMP.tideTables, () =>
    createNoteRow(
      {
        title: SEED_NOTES.tideTables,
        content: "<p>High water at six. Low water at noon.</p>",
        pinned: true,
        tags: [SEED_NOTE_TAGS.research],
      },
      "local"
    )
  );

  const harborNotes = await withFixedClock(NOTE_STAMP.harborNotes, () =>
    createNoteRow(
      {
        title: SEED_NOTES.harborNotes,
        content: `<p>See <a class="wikilink" href="maibuk://note/${keeperLog.id}">${SEED_NOTES.keeperLog}</a> for the watch.</p>`,
        tags: [SEED_NOTE_TAGS.harbor],
      },
      "local"
    )
  );
  // The create path stores content without indexing it; a Note written through
  // the editor indexes its Links on save. Reproduce that save so the seeded
  // Backlink exists on Keeper's Log. Harbor Notes keeps its clock: the content
  // is unchanged, so this save leaves its Last Edited where it was.
  await withFixedClock(NOTE_STAMP.harborNotes, () =>
    updateNoteRow({ id: harborNotes.id, content: harborNotes.content }, "local")
  );
}

// Two Books with Chapters and an Unfiled Note: the Command Palette seed, so
// a Chapter of another Book, a Note, and a second Book are all findable.
async function paletteLibrary(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  for (const chapter of [SEED_CHAPTERS[0], SEED_CHAPTERS[1]]) {
    const created = await createChapterRow({ bookId: book.id, title: chapter.title }, "local");
    // Arrival carries the text specs' words: "ferry" twice (so the handoff
    // lands on "1 of 2") and "timetable" once (so Whole word drops "table"
    // out), while still ending on "dusk." like the shared seed text.
    const content =
      chapter.title === SEED_CHAPTERS[0].title
        ? `<p>A ferry timetable hung by the door. ${chapter.text}</p>`
        : `<p>${chapter.text}</p>`;
    const saved = await updateChapterRow(created.id, { content }, "local");
    words += saved?.wordCount ?? 0;
  }
  await updateBookWordCountRow(book.id, words);

  const other = await createBookRow(
    { title: SHELF_BOOKS[0].title, authorName: SHELF_BOOKS[0].authorName },
    "local"
  );
  const otherChapter = await createChapterRow(
    { bookId: other.id, title: SEED_CHAPTERS[2].title },
    "local"
  );
  const otherSaved = await updateChapterRow(
    otherChapter.id,
    { content: `<p>${SEED_CHAPTERS[2].text}</p>` },
    "local"
  );
  await updateBookWordCountRow(other.id, otherSaved?.wordCount ?? 0);

  await createNoteRow(
    {
      title: SEED_NOTES.tideTables,
      content: "<p>High water at six. Low water at noon.</p>",
    },
    "local"
  );

  // The text specs' Canvas landing: one card holding "beacon", a word that
  // appears nowhere else in this Library.
  const chart = await createCanvasRow({ title: PALETTE_CANVAS.title }, "local");
  await updateCanvasDocRow(
    chart.id,
    {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        {
          id: PALETTE_CANVAS.cardId,
          kind: "text",
          html: "<p>The beacon marks the harbor mouth.</p>",
          position: { x: 0, y: 0 },
          width: 288,
        },
      ],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
    "local"
  );
}

// A Canvas library with two Text Boxes connected, a Note Reference, a dangling
// Note Reference that reads Missing ("This item no longer exists"), a second Canvas, and a Canvas whose
// stored doc cannot be parsed (the recovery path's seed).
export async function canvasWithNodes(): Promise<void> {
  // A Note the Canvas references, so the Note Reference has a live target.
  const note = await createNoteRow(
    { title: SEED_CANVAS_NODES.note, content: "<p>Watch the lamp through the gale.</p>" },
    "local"
  );

  // A Book the Book and Chapter Reference specs add to the Map themselves: it is
  // not in the stored doc, so only those specs see it on the Canvas. Two
  // Chapters, in SEED_CHAPTERS order, so the second one is a distinct target.
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  for (const chapter of [SEED_CHAPTERS[0], SEED_CHAPTERS[1]]) {
    const created = await createChapterRow({ bookId: book.id, title: chapter.title }, "local");
    const saved = await updateChapterRow(
      created.id,
      { content: `<p>${chapter.text}</p>` },
      "local"
    );
    words += saved?.wordCount ?? 0;
  }
  await updateBookWordCountRow(book.id, words);

  const map = await createCanvasRow({ title: SEED_CANVASES.map }, "local");
  await updateCanvasDocRow(
    map.id,
    {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        {
          id: "text-storm",
          kind: "text",
          html: `<p>${SEED_CANVAS_NODES.storm} <a href="https://example.com/lamp">${SEED_CANVAS_NODES.stormLink}</a></p>`,
          position: { x: 0, y: 0 },
          width: 288,
        },
        {
          id: "text-second",
          kind: "text",
          html: `<p>${SEED_CANVAS_NODES.second}</p>`,
          position: { x: 460, y: 0 },
          width: 288,
        },
        {
          id: "ref-log",
          kind: "reference",
          source: "note",
          targetId: note.id,
          label: SEED_CANVAS_NODES.note,
          position: { x: 0, y: 320 },
        },
        {
          // No label, so a note deleted elsewhere reads as Missing.
          id: "ref-missing",
          kind: "reference",
          source: "note",
          targetId: "missing-note-id",
          position: { x: 460, y: 320 },
        },
      ],
      edges: [
        {
          id: "edge-1",
          source: "text-storm",
          target: "text-second",
          sourceHandle: "right",
          targetHandle: "left",
          label: SEED_CANVAS_NODES.connection,
        },
      ],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
    "local"
  );

  // A second Canvas so the Gallery has a searchable, pinnable list.
  await createCanvasRow({ title: SEED_CANVASES.ideas }, "local");

  // A Canvas whose stored doc cannot be read: the recovery path is reachable.
  // `nodes` as a string is tolerated by the migration (it coerces to []), so the
  // doc also carries an invalid schema version, which normalizeParsedCanvasDoc
  // rejects as an invalid shape.
  const broken = await createCanvasRow({ title: SEED_CANVASES.broken }, "local");
  await updateCanvasDocRow(
    broken.id,
    {
      schemaVersion: "unreadable",
      nodes: "not-an-array",
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    } as unknown as CanvasDoc,
    "local"
  );
}

// A Canvas whose Note and Chapter References hold more title and text than
// their cards have room for: every card must still show whole lines.
async function canvasLongCards(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK, title: SEED_LONG_CARDS.book }, "local");
  const note = await createNoteRow(
    {
      title: SEED_LONG_CARDS.note,
      content: `<p>${SEED_LONG_CARDS.text}</p>`,
      bookId: book.id,
      tags: [...SEED_LONG_CARDS.tags],
    },
    "local"
  );
  const chapter = await createChapterRow(
    { bookId: book.id, title: SEED_LONG_CARDS.chapter },
    "local"
  );
  const saved = await updateChapterRow(
    chapter.id,
    { content: `<p>${SEED_LONG_CARDS.text}</p>` },
    "local"
  );
  await updateBookWordCountRow(book.id, saved?.wordCount ?? 0);

  const canvas = await createCanvasRow({ title: SEED_LONG_CARDS.canvas }, "local");
  await updateCanvasDocRow(
    canvas.id,
    {
      schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
      nodes: [
        {
          id: "ref-long-note",
          kind: "reference",
          source: "note",
          targetId: note.id,
          label: SEED_LONG_CARDS.note,
          position: { x: 0, y: 0 },
        },
        {
          id: "ref-long-chapter",
          kind: "reference",
          source: "chapter",
          targetId: chapter.id,
          label: SEED_LONG_CARDS.chapter,
          position: { x: 320, y: 0 },
        },
      ],
      edges: [],
      strokes: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
    "local"
  );
}

// A Library whose Plugin namespace holds retained data for the tracer Plugin,
// so a removed row still shows its Library data size and offers Delete data
// (#443).
async function pluginData(): Promise<void> {
  await setPluginStorageValue("tracer", "notes", { note: "kept ".repeat(500) });
  await setPluginStorageValue("tracer", "scratch", { text: "x".repeat(1024) });
}

// A small Book whose two Chapters hold echoes: a repeated word and phrase, and
// a word ("keeper") that repeats just past a narrow nearby window so the
// Settings window is observable. The Echoes report (issue #450) is proven
// against it.
async function echoesBook(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  const contents = [
    "The harbor was calm. The harbor was empty. The harbor was quiet. The keeper arrived at dawn and waited. We left the harbor late with the keeper. Into the dark night we go. Into the dark night we go. Into the dark night we go.",
    "The lamp burns bright. The lamp burns bright. Into the dark night we go. Into the dark night we go. Into the dark night we go.",
  ];
  const titles = ["Arrival", "The Lamp"];
  for (let index = 0; index < contents.length; index++) {
    const created = await createChapterRow({ bookId: book.id, title: titles[index] }, "local");
    const saved = await updateChapterRow(
      created.id,
      { content: `<p>${contents[index]}</p>` },
      "local"
    );
    words += saved?.wordCount ?? 0;
  }
  await updateBookWordCountRow(book.id, words);
  await updateBookRow(book.id, { status: "in-progress" }, "local");
}

// A large Book for the Echoes report's row caps: twelve Chapters of made-up
// five-letter words, each said twice a few words apart, so the Nearby tab has
// well over 200 rows, plus "harbor" said 450 times so one row has over 200
// occurrences. The words are generated, so no real text is needed.
async function echoesLargeBook(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  const consonants = "bdfgklmnprstvz";
  const vowels = "aeiou";
  const word = (n: number) =>
    consonants[n % 14] +
    vowels[Math.floor(n / 14) % 5] +
    consonants[Math.floor(n / 70) % 14] +
    vowels[Math.floor(n / 980) % 5] +
    "r";
  let words = 0;
  for (let chapter = 0; chapter < 12; chapter++) {
    const parts: string[] = [];
    for (let i = 0; i < 150; i++) {
      const w = word(chapter * 150 + i);
      parts.push(`${w} sat by the ${w} wall.`);
    }
    if (chapter === 0) {
      for (let i = 0; i < 450; i++) parts.push("The harbor was calm.");
    }
    const created = await createChapterRow(
      { bookId: book.id, title: `Part ${chapter + 1}` },
      "local"
    );
    const saved = await updateChapterRow(
      created.id,
      { content: `<p>${parts.join(" ")}</p>` },
      "local"
    );
    words += saved?.wordCount ?? 0;
  }
  await updateBookWordCountRow(book.id, words);
}

export const SEED_LIBRARIES = {
  empty: async () => {},
  oneBookThreeChapters,
  oneBookSvgCover,
  tightFixedCover,
  oneBookTwoChapters,
  spanishAndEnglishBooks,
  portugueseBook,
  echoesBook,
  echoesLargeBook,
  bookShelf,
  notesWithLinksAndTags,
  paletteLibrary,
  canvasWithNodes,
  canvasLongCards,
  checkpointHistory,
  checkpointBacklog,
  backupsPresent,
  metricsHistory,
  pluginData,
  ...PERF_SEED_LIBRARIES,
} satisfies Record<string, () => Promise<void>>;

export type SeedName = keyof typeof SEED_LIBRARIES;
