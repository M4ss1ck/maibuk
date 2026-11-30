// @vitest-environment jsdom
/**
 * Reading Sessions on the Worker side (#963), through the Plugin test kit:
 * the real broker and its storage, with a fake clock. The Frame's messages
 * stand in for the author: `activity` for focus, `position` for page turns.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { createShelfService } from "./library";
import { READING_STATS_KEY, type ReadingStats } from "./reading-stats";
import { createReaderSession } from "./session";
import { SHELF_KEY } from "./shelf";
import { readerManifest, shelfEntry } from "./test-support";

const MIN = 60_000;
// A local morning, so no Session crosses midnight unless a test means it to.
const MORNING = new Date(2026, 10, 2, 9, 0, 0).getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(MORNING);
});

afterEach(() => {
  vi.useRealTimers();
});

const dune = shelfEntry({ id: "doc-1", grant: "grant-1", title: "Dune", format: "epub" });

function setup(storage = new Map<string, unknown>([[SHELF_KEY, [dune]]])) {
  const host = createTestHost({ manifest: readerManifest(), storage });
  const client = createPluginClient(host.port);
  const channel = new MessageChannel();
  const messages: Record<string, unknown>[] = [];
  channel.port2.onmessage = (event: MessageEvent) => {
    messages.push(event.data as Record<string, unknown>);
  };
  const library = createShelfService(client);
  const session = createReaderSession({
    client,
    library,
    entry: dune,
    language: "en",
    port: channel.port1,
    navigateToShelf: () => {},
    returnLabel: () => null,
  });
  session.start();
  const send = (message: unknown) => channel.port2.postMessage(message);
  return {
    storage,
    messages,
    library,
    send,
    stats: () => storage.get(READING_STATS_KEY) as ReadingStats | undefined,
    /**
     * The author turns to `fraction` of the Document; `words` is what the
     * Frame counted on the page this turn leaves.
     */
    turn: (fraction: number, words?: number) =>
      send({
        kind: "position",
        position: { kind: "section", index: 0, fraction },
        progress: { fraction },
        ...(words === undefined ? {} : { words }),
      }),
    async open() {
      send({ kind: "ready" });
      await until(() => messages.some((m) => m.kind === "open"));
    },
    async closeDocument() {
      const ended = () =>
        (storage.get(READING_STATS_KEY) as ReadingStats | undefined)?.sessions.length ?? 0;
      const before = ended();
      void session.showShelf();
      await until(() => ended() > before);
    },
    async stop() {
      session.dispose();
      channel.port2.close();
      await host.stop();
    },
  };
}

/** Waits for `done` without moving the fake clock, which `vi.waitFor` would. */
async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setImmediate(resolve));
  expect(done()).toBe(true);
}

/** Lets the port deliver what the test sent. */
async function delivered() {
  await vi.advanceTimersByTimeAsync(0);
  await new Promise((resolve) => setImmediate(resolve));
}

describe("Reading Sessions (#963)", () => {
  it("counts while Reader is in use and stores time per day and per Document", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(5 * MIN);
      await h.closeDocument();
      const stats = h.stats();
      expect(stats?.days).toEqual({ "2026-11-02": 5 * MIN });
      expect(stats?.documents["doc-1"]).toMatchObject({ ms: 5 * MIN, sessions: 1 });
      expect(stats?.sessions).toEqual([
        { documentId: "doc-1", start: MORNING, end: MORNING + 5 * MIN, ms: 5 * MIN },
      ]);
    } finally {
      await h.stop();
    }
  });

  it("stops while focus is elsewhere, as when the author moves to a Chapter", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(2 * MIN);
      h.send({ kind: "activity", active: false });
      await delivered();
      await vi.advanceTimersByTimeAsync(30 * MIN);
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(3 * MIN);
      await h.closeDocument();
      expect(h.stats()?.documents["doc-1"]).toMatchObject({ ms: 5 * MIN, sessions: 1 });
    } finally {
      await h.stop();
    }
  });

  it("never counts before the Frame says Reader is in use", async () => {
    const h = setup();
    try {
      await h.open();
      await vi.advanceTimersByTimeAsync(20 * MIN);
      h.send({ kind: "activity", active: false });
      await delivered();
      expect(h.stats()).toBeUndefined();
    } finally {
      await h.stop();
    }
  });

  it("pauses after 10 minutes without input and resumes on the next page turn", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(4 * MIN);
      h.send({ kind: "reading-input" });
      await delivered();
      // Asleep: the pause lands 10 minutes after that input, then nothing counts.
      await vi.advanceTimersByTimeAsync(60 * MIN);
      await vi.waitFor(() => expect(h.stats()?.documents["doc-1"]?.ms).toBe(14 * MIN));
      // Input that is not a page turn does not resume it.
      h.send({ kind: "reading-input" });
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.1);
      await delivered();
      await vi.advanceTimersByTimeAsync(2 * MIN);
      await h.closeDocument();
      const stats = h.stats();
      expect(stats?.documents["doc-1"]).toMatchObject({ ms: 16 * MIN, sessions: 2 });
    } finally {
      await h.stop();
    }
  });

  it("learns the speed from page turns and tells the Frame", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      // The Frame reports where the Document opened before any page turn.
      h.turn(0);
      await delivered();
      for (let i = 1; i <= 4; i++) {
        await vi.advanceTimersByTimeAsync(MIN / 2);
        h.turn(i * 0.01);
        await delivered();
      }
      // A jump through Contents is not reading.
      h.turn(0.5);
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.ms).toBe(2 * MIN);
      expect(doc?.read).toBeCloseTo(0.04, 9);
      const speed = h.messages.filter((m) => m.kind === "reading-speed").at(-1);
      expect(speed?.documentId).toBe("doc-1");
      expect(speed?.speed as number).toBeCloseTo(0.04 / (2 * MIN), 15);
    } finally {
      await h.stop();
    }
  });

  it("opens the Document with its stored speed", async () => {
    const stats: ReadingStats = {
      days: {},
      documents: { "doc-1": { ms: 10 * MIN, sessions: 2, read: 0.2 } },
      sessions: [],
    };
    const h = setup(
      new Map<string, unknown>([
        [SHELF_KEY, [dune]],
        [READING_STATS_KEY, stats],
      ])
    );
    try {
      await h.open();
      expect(h.messages.find((m) => m.kind === "open")).toMatchObject({ speed: 0.2 / (10 * MIN) });
    } finally {
      await h.stop();
    }
  });

  it("sends the Frame its Reading Stats on open and after each write (#964)", async () => {
    const stats: ReadingStats = {
      days: { "2026-11-01": 10 * MIN },
      documents: { "doc-1": { ms: 10 * MIN, sessions: 2, read: 0.2 } },
      sessions: [],
    };
    const h = setup(
      new Map<string, unknown>([
        [SHELF_KEY, [dune]],
        [READING_STATS_KEY, stats],
      ])
    );
    try {
      await h.open();
      await until(() => h.messages.some((m) => m.kind === "reading-stats"));
      expect(h.messages.find((m) => m.kind === "reading-stats")).toEqual({
        kind: "reading-stats",
        stats,
      });
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(5 * MIN);
      await h.closeDocument();
      const last = h.messages.filter((m) => m.kind === "reading-stats").at(-1) as {
        stats: ReadingStats;
      };
      expect(last.stats.days).toEqual({ "2026-11-01": 10 * MIN, "2026-11-02": 5 * MIN });
      expect(last.stats.documents["doc-1"]?.ms).toBe(15 * MIN);
    } finally {
      await h.stop();
    }
  });

  it("records the day a Document is finished, once", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      h.turn(0.98);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.995);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(1);
      await delivered();
      await h.closeDocument();
      expect(h.stats()?.documents["doc-1"]?.finishedAt).toBe(MORNING + MIN);
    } finally {
      await h.stop();
    }
  });

  it("splits a Session across midnight into both days", async () => {
    vi.setSystemTime(new Date(2026, 10, 2, 23, 58, 0));
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(5 * MIN);
      await h.closeDocument();
      expect(h.stats()?.days).toEqual({ "2026-11-02": 2 * MIN, "2026-11-03": 3 * MIN });
    } finally {
      await h.stop();
    }
  });

  it("learns words per minute from the words on each page read forward", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      // The report where the Document opened names no page before it.
      h.turn(0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 250);
      await delivered();
      // A second report of the same page (a resize) keeps the page's clock running.
      await vi.advanceTimersByTimeAsync(MIN / 2);
      h.turn(0.01, 0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN / 2);
      h.turn(0.02, 230);
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.words).toBe(480);
      expect(doc?.wordMs).toBe(2 * MIN);
    } finally {
      await h.stop();
    }
  });

  it("leaves skimmed pages, pages without words, jumps, going back, and the page before a pause out of words per minute", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      h.turn(0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 300);
      await delivered();
      // Skimming: 300 words in 5 seconds is past any reading pace.
      await vi.advanceTimersByTimeAsync(5_000);
      h.turn(0.02, 300);
      await delivered();
      // Going back, then a jump through Contents.
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 300);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.5, 300);
      await delivered();
      // Ten minutes without input pause the Session; the turn that resumes it counts no words.
      await vi.advanceTimersByTimeAsync(11 * MIN);
      h.turn(0.51, 300);
      await delivered();
      // The page after the jump, read in a minute, counts again.
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.52, 200);
      await delivered();
      // An illustration looked at for a minute has no words to read.
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.53, 0);
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.words).toBe(500);
      expect(doc?.wordMs).toBe(2 * MIN);
    } finally {
      await h.stop();
    }
  });

  it("starts the page's clock at the first turn of a Document with no progress", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      // No report where it opened: the first turn names its page, the cover read in a minute.
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.02, 250);
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.words).toBe(250);
      expect(doc?.wordMs).toBe(MIN);
    } finally {
      await h.stop();
    }
  });

  it("gives no page the idle stretch when a report of the same page resumes a paused Session", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      h.turn(0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 250);
      await delivered();
      // Ten idle minutes pause the Session; a resize reports the same page and resumes it.
      await vi.advanceTimersByTimeAsync(11 * MIN);
      h.turn(0.01, 0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.02, 250);
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.words).toBe(500);
      expect(doc?.wordMs).toBe(2 * MIN);
    } finally {
      await h.stop();
    }
  });

  it("counts no words for a page the Frame could not count", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      h.turn(0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.02 },
        progress: { fraction: 0.02 },
        words: Number.NaN,
      });
      await delivered();
      await h.closeDocument();
      const doc = h.stats()?.documents["doc-1"];
      expect(doc?.ms).toBe(2 * MIN);
      expect(doc?.words ?? 0).toBe(0);
      expect(doc?.wordMs ?? 0).toBe(0);
    } finally {
      await h.stop();
    }
  });

  it("keeps a Document's Reading Stats after it leaves the Shelf", async () => {
    const h = setup();
    try {
      await h.open();
      h.send({ kind: "activity", active: true });
      await delivered();
      await vi.advanceTimersByTimeAsync(3 * MIN);
      await h.closeDocument();
      await h.library.removeFromShelf("doc-1");
      expect(h.stats()?.documents["doc-1"]).toMatchObject({ ms: 3 * MIN, sessions: 1 });
      expect(h.stats()?.days["2026-11-02"]).toBe(3 * MIN);
    } finally {
      await h.stop();
    }
  });
});
