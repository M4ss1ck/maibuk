// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { ASYNC_UTIL_TIMEOUT_MS } from "@/test/time-budget";
import { createShelfService } from "./library";
import { READING_STATS_KEY, type ReadingStats } from "./reading-stats";
import { createReaderSession } from "./session";
import { SHELF_KEY } from "./shelf";
import { readerManifest, shelfEntry } from "./test-support";

const MIN = 60_000;
const MORNING = new Date(2026, 10, 2, 9, 0, 0).getTime();
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;

type PostedMessage = Record<string, unknown>;

interface Waiter {
  predicate: (message: PostedMessage) => boolean;
  resolve: (message: PostedMessage) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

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
  const messages: PostedMessage[] = [];
  const waiters: Waiter[] = [];
  channel.port2.onmessage = (event: MessageEvent) => {
    const message = event.data as PostedMessage;
    messages.push(message);
    for (const waiter of [...waiters]) {
      if (!waiter.predicate(message)) continue;
      waiters.splice(waiters.indexOf(waiter), 1);
      realClearTimeout(waiter.timer);
      waiter.resolve(message);
    }
  };
  function nextMessage(
    kind: string,
    matches: (message: PostedMessage) => boolean = () => true,
    expected: string = `a "${kind}" message`
  ): Promise<PostedMessage> {
    const pending = new Promise<PostedMessage>((resolve, reject) => {
      const waiter: Waiter = {
        predicate: (message) => message.kind === kind && matches(message),
        resolve,
        reject,
        timer: realSetTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index !== -1) waiters.splice(index, 1);
          reject(new Error(`Timed out after ${ASYNC_UTIL_TIMEOUT_MS}ms waiting for ${expected}`));
        }, ASYNC_UTIL_TIMEOUT_MS),
      };
      waiters.push(waiter);
    });
    void pending.catch(() => {});
    return pending;
  }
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
    nextMessage,
    stats: () => storage.get(READING_STATS_KEY) as ReadingStats | undefined,
    turn: (fraction: number, words?: number) =>
      send({
        kind: "position",
        position: { kind: "section", index: 0, fraction },
        progress: { fraction },
        ...(words === undefined ? {} : { words }),
      }),
    async open() {
      const opened = nextMessage("open");
      send({ kind: "ready" });
      await opened;
    },
    async closeDocument() {
      const sessions = () =>
        (storage.get(READING_STATS_KEY) as ReadingStats | undefined)?.sessions.length ?? 0;
      const before = sessions();
      const written = nextMessage(
        "reading-stats",
        (message) => ((message.stats as ReadingStats | undefined)?.sessions.length ?? 0) > before,
        `a "reading-stats" message with a session count above ${before}`
      );
      await session.showShelf();
      await written;
    },
    async stop() {
      for (const waiter of waiters.splice(0)) {
        realClearTimeout(waiter.timer);
        waiter.reject(new Error("The session stopped before the awaited message arrived"));
      }
      session.dispose();
      channel.port2.close();
      await host.stop();
    },
  };
}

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
      await vi.advanceTimersByTimeAsync(60 * MIN);
      await vi.waitFor(() => expect(h.stats()?.documents["doc-1"]?.ms).toBe(14 * MIN));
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
      h.turn(0);
      await delivered();
      for (let i = 1; i <= 4; i++) {
        await vi.advanceTimersByTimeAsync(MIN / 2);
        h.turn(i * 0.01);
        await delivered();
      }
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
      const published = h.nextMessage("reading-stats");
      await h.open();
      await published;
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
      h.turn(0);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 250);
      await delivered();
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
      await vi.advanceTimersByTimeAsync(5_000);
      h.turn(0.02, 300);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.01, 300);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.5, 300);
      await delivered();
      await vi.advanceTimersByTimeAsync(11 * MIN);
      h.turn(0.51, 300);
      await delivered();
      await vi.advanceTimersByTimeAsync(MIN);
      h.turn(0.52, 200);
      await delivered();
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
