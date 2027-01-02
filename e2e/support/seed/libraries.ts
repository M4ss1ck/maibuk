import { createBookRow, updateBookRow, updateBookWordCountRow } from "@/features/books/write";
import type { BookStatus } from "@/features/books/types";
import { createChapterRow, updateChapterRow } from "@/features/chapters/write";
import { createNoteRow, updateNoteRow } from "@/features/notes/write";
import { createCanvasRow, updateCanvasDocRow, updateCanvasRow } from "@/features/canvas/write";
import { insertPresentation, updatePresentationRow } from "@/features/presentations/write";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { CURRENT_CANVAS_SCHEMA_VERSION, type CanvasDoc } from "@/features/canvas/types";
import {
  createDefaultScene,
  createImageLayer,
  createTextLayer,
} from "@/features/covers/scene/defaults";
import type { CoverScene } from "@/features/covers/scene/schema";
import { setPluginStorageValue } from "@/features/plugins/storage";
import { highlightsKey, SHELF_KEY } from "../../../plugins/maibuk-reader/shelf";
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
  OUTLINE_HEADINGS,
  PALETTE_CANVAS,
  PORTUGUESE_BOOK,
  READER_DOCUMENT_TITLE,
  READER_HIGHLIGHT_NOTE,
  READER_HIGHLIGHT_PASSAGES,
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
  await updateBookWordCountRow(book.id, words);
  await updateBookRow(book.id, { status: "in-progress" }, "local");
}

async function oneBookThreeHeadings(): Promise<void> {
  const paragraph =
    "<p>The keeper watched the storm roll in across the water and wrote a long paragraph about the light, the gulls, and every small change in the weather that the day had brought.</p>";
  const content = OUTLINE_HEADINGS.map(
    ({ name, level }) => `<h${level}>${name}</h${level}>${paragraph.repeat(8)}`
  ).join("");
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  const chapter = await createChapterRow({ bookId: book.id, title: "Storm" }, "local");
  const saved = await updateChapterRow(chapter.id, { content }, "local");
  await updateBookWordCountRow(book.id, saved?.wordCount ?? 0);
}

const SVG_COVER_DOT =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR4nGP8z8Dwn4EIwESMolGFAB0kAgH02W5zAAAAAElFTkSuQmCC";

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
  await withFixedClock(NOTE_STAMP.harborNotes, () =>
    updateNoteRow({ id: harborNotes.id, content: harborNotes.content }, "local")
  );
}

async function paletteLibrary(): Promise<void> {
  const book = await createBookRow({ ...SEED_BOOK }, "local");
  let words = 0;
  for (const chapter of [SEED_CHAPTERS[0], SEED_CHAPTERS[1]]) {
    const created = await createChapterRow({ bookId: book.id, title: chapter.title }, "local");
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

export async function canvasWithNodes(): Promise<void> {
  const note = await createNoteRow(
    { title: SEED_CANVAS_NODES.note, content: "<p>Watch the lamp through the gale.</p>" },
    "local"
  );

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

  await createCanvasRow({ title: SEED_CANVASES.ideas }, "local");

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

async function pluginData(): Promise<void> {
  await setPluginStorageValue("tracer", "notes", { note: "kept ".repeat(500) });
  await setPluginStorageValue("tracer", "scratch", { text: "x".repeat(1024) });
}

async function readerHighlights(): Promise<void> {
  await oneBookThreeChapters();
  const id = "harbor-notes-document";
  await setPluginStorageValue("maibuk-reader", SHELF_KEY, [
    {
      id,
      grant: "harbor-notes-grant",
      fingerprint: "harbor-notes-fingerprint",
      title: READER_DOCUMENT_TITLE,
      author: "Ada Keeper",
      format: "epub",
      lastReadAt: 1_700_000_000_000,
      addedAt: 1_700_000_000_000,
      progress: null,
    },
  ]);
  await setPluginStorageValue("maibuk-reader", highlightsKey(id), [
    {
      id: "highlight-calm",
      section: 0,
      start: 0,
      end: READER_HIGHLIGHT_PASSAGES[0].length,
      color: "yellow",
      note: "",
      text: READER_HIGHLIGHT_PASSAGES[0],
      where: "Chapter 1",
      createdAt: 1_700_000_000_000,
    },
    {
      id: "highlight-tide",
      section: 1,
      start: 0,
      end: READER_HIGHLIGHT_PASSAGES[1].length,
      color: "green",
      note: READER_HIGHLIGHT_NOTE,
      text: READER_HIGHLIGHT_PASSAGES[1],
      where: "Chapter 2",
      createdAt: 1_700_000_100_000,
    },
  ]);
}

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

async function oneDeckPresentation(): Promise<void> {
  await insertPresentation({
    title: "Harbor Deck",
    bookId: null,
    doc: createPresentationDoc("paper", "16:9", []),
  });
}

const FULL_CLOCK = Date.UTC(2025, 0, 1, 12, 0, 0);

async function atFullClock<T>(index: number, write: () => Promise<T>): Promise<T> {
  return withFixedClock(FULL_CLOCK + index * 60_000, write);
}

const FULL_BOOKS: {
  title: string;
  authorName: string;
  status: BookStatus;
  words: number;
}[] = [
  { title: "The Lighthouse Keeper", authorName: "Ada Marsh", status: "draft", words: 0 },
  { title: "Árbol de sal", authorName: "Irene Solá", status: "in-progress", words: 4200 },
  { title: "Ébano", authorName: "Tomás Ruiz", status: "completed", words: 4200 },
  { title: "Orchard Notes", authorName: "Jun Park", status: "archived", words: 12000 },
  { title: "Salt Road", authorName: "Ada Marsh", status: "draft", words: 1500 },
  { title: "Old Map", authorName: "", status: "in-progress", words: 300 },
  { title: "Night Tide", authorName: "Ada Marsh", status: "completed", words: 65000 },
  { title: "Harbor Log", authorName: "Leo Brandt", status: "in-progress", words: 2300 },
  { title: "Winter Light", authorName: "Sam Ito", status: "draft", words: 45 },
  {
    title:
      "The Complete and Unabridged Chronicle of Every Keeper Who Ever Lit the Lamp on the Northern Coast Before the Great Storms",
    authorName: "Marta Vell",
    status: "in-progress",
    words: 58000,
  },
];

const FULL_NOTE_TAGS = ["research", "lamp", "harbor", "weather", "fieldwork", "draft"];

const FULL_NOTES: {
  title: string;
  book?: number;
  content?: string;
  pinned?: boolean;
  tags?: string[];
}[] = [
  { title: SEED_NOTES.tideTables, book: 0, pinned: true, tags: [SEED_NOTE_TAGS.research] },
  {
    title: SEED_NOTES.keeperLog,
    book: 1,
    pinned: true,
    content: "<h1>Night Watch</h1><p>The lamp holds through the gale.</p>",
  },
  { title: "", book: 0, content: "<p>A page without a name yet.</p>" },
  {
    title:
      "Every harbor pilot, lamp trimmer, and ferry captain who kept a careful log of the tides and weather on the northern coast",
    book: 2,
    content: "<p>Long title checked against the list truncation.</p>",
  },
  { title: "Harbor Notes", content: `<p>See ${SEED_NOTES.keeperLog} for the watch.</p>` },
  { title: "Lamp oil list", content: "<ul><li>Oil</li><li>Wick</li><li>Matches</li></ul>" },
  {
    title: "Storm watch",
    book: 1,
    content: "<p>The storm came in from the west without warning.</p>",
    tags: FULL_NOTE_TAGS,
  },
  { title: "Chapter one beats", book: 0, content: "<p>Arrival, dusk, the rocks.</p>" },
  { title: "Interview questions", book: 3, content: "<p>What did the keeper eat?</p>" },
  { title: "Research links", book: 2, content: "<p>Tide charts and lamp histories.</p>" },
  { title: "Dialogue fragments", book: 4, content: '<p>"Keep the light."</p>' },
  { title: "Character sketch", book: 5, content: "<p>Ada keeps a ledger of every ship.</p>" },
  { title: "Loose ideas", content: "<p>A ferry that never arrives.</p>", tags: ["draft"] },
  { title: "Weather almanac", book: 5, content: "<p>Gales in March, fog in May.</p>" },
];

const FULL_CANVASES: { title: string; nodes: number; edges: number; pinned?: boolean }[] = [
  { title: "Map", nodes: 4, edges: 2, pinned: true },
  { title: "", nodes: 1, edges: 0 },
  { title: "Ideas", nodes: 6, edges: 0 },
  { title: "Timeline", nodes: 9, edges: 8 },
  { title: "Characters", nodes: 3, edges: 1 },
  { title: "Research", nodes: 2, edges: 0 },
  { title: "Scratch", nodes: 0, edges: 0 },
  { title: "Structure", nodes: 12, edges: 5 },
];

const FULL_PRESENTATIONS: { title: string; slides: number; book?: number; pinned?: boolean }[] = [
  { title: "Harbor Deck", slides: 6, book: 0, pinned: true },
  { title: "Keeper Pitch", slides: 1 },
  { title: "Tide Review", slides: 3, book: 1 },
  { title: "Fundraiser", slides: 9 },
  { title: "Reading Tour", slides: 4, book: 2 },
  { title: "Workshop", slides: 2, book: 4 },
];

const FULL_LAYOUT_NAMES = {
  title: "Title",
  subtitle: "Subtitle",
  body: "Body",
  quote: "Quote",
  attribution: "Attribution",
  caption: "Caption",
  frame: "Frame",
};

async function fullGalleries(): Promise<void> {
  const books: string[] = [];
  for (const [index, entry] of FULL_BOOKS.entries()) {
    const book = await atFullClock(index, async () => {
      const created = await createBookRow(
        { title: entry.title, authorName: entry.authorName },
        "local"
      );
      await updateBookRow(created.id, { status: entry.status }, "local");
      await updateBookWordCountRow(created.id, entry.words);
      return created;
    });
    books.push(book.id);
  }

  for (const [index, entry] of FULL_NOTES.entries()) {
    await atFullClock(index + 10, () =>
      createNoteRow(
        {
          title: entry.title,
          bookId: entry.book === undefined ? null : books[entry.book],
          content: entry.content ?? "",
          pinned: entry.pinned ?? false,
          tags: entry.tags ?? [],
        },
        "local"
      )
    );
  }

  for (const [index, entry] of FULL_CANVASES.entries()) {
    await atFullClock(index + 30, async () => {
      const canvas = await createCanvasRow({ title: entry.title }, "local");
      const nodes = Array.from({ length: entry.nodes }, (_, n) => ({
        id: `node-${n}`,
        kind: "text" as const,
        html: `<p>Card ${n + 1}</p>`,
        position: { x: (n % 3) * 320, y: Math.floor(n / 3) * 200 },
        width: 288,
      }));
      const edges = Array.from({ length: entry.edges }, (_, n) => ({
        id: `edge-${n}`,
        source: `node-${n}`,
        target: `node-${n + 1}`,
        sourceHandle: "right",
        targetHandle: "left",
      }));
      await updateCanvasDocRow(
        canvas.id,
        {
          schemaVersion: CURRENT_CANVAS_SCHEMA_VERSION,
          nodes,
          edges,
          strokes: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
        "local"
      );
      if (entry.pinned) await updateCanvasRow(canvas.id, { pinned: true }, "local");
    });
  }

  for (const [index, entry] of FULL_PRESENTATIONS.entries()) {
    await atFullClock(index + 50, async () => {
      const slides = Array.from({ length: entry.slides }, (_, n) =>
        createSlide("titleBody", "paper", "16:9", FULL_LAYOUT_NAMES, { title: `Slide ${n + 1}` })
      );
      const id = await insertPresentation({
        title: entry.title,
        bookId: entry.book === undefined ? null : books[entry.book],
        doc: createPresentationDoc("paper", "16:9", slides),
      });
      if (entry.pinned) await updatePresentationRow(id, { pinned: true });
    });
  }
}

async function thousandNotes(): Promise<void> {
  for (let i = 1; i <= 1000; i++) {
    await createNoteRow(
      {
        title: `Note ${String(i).padStart(4, "0")}`,
        content: `<p>Body of note ${i}.</p>`,
      },
      "local"
    );
  }
}

export const SEED_LIBRARIES = {
  empty: async () => {},
  oneBookThreeChapters,
  oneBookThreeHeadings,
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
  oneDeckPresentation,
  fullGalleries,
  thousandNotes,
  checkpointHistory,
  checkpointBacklog,
  backupsPresent,
  metricsHistory,
  pluginData,
  readerHighlights,
  ...PERF_SEED_LIBRARIES,
} satisfies Record<string, () => Promise<void>>;

export type SeedName = keyof typeof SEED_LIBRARIES;
