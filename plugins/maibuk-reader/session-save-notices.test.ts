// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { translate } from "./i18n";
import { createShelfService } from "./library";
import { createReaderSession, SAVE_NOTICE_THROTTLE_MS } from "./session";
import {
  DEFAULT_READER_SETTINGS,
  DEFAULT_SHELF_VIEW,
  FONTS_KEY,
  IMPORT_COLLECT_KEY,
  SETTINGS_KEY,
  SHELF_KEY,
  SHELF_VIEW_KEY,
  bookmarksKey,
  highlightsKey,
  positionKey,
  textOverrideKey,
} from "./shelf";
import { readerManifest, shelfEntry } from "./test-support";

class RefusingStorage extends Map<string, unknown> {
  refuse: ((key: string) => boolean) | null = null;

  set(key: string, value: unknown): this {
    if (this.refuse?.(key) === true) throw new Error(`storage refused ${key}`);
    return super.set(key, value);
  }
}

const dune = shelfEntry({ id: "doc-1", grant: "grant-1", title: "Dune", format: "epub" });
const NOTICE = { variant: "error", message: translate("en", "storage.saveFailed") };

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(storage = new RefusingStorage()) {
  const host = createTestHost({ manifest: readerManifest(), storage });
  const client = createPluginClient(host.port);
  const channel = new MessageChannel();
  const messages: Record<string, unknown>[] = [];
  channel.port2.onmessage = (event: MessageEvent) => {
    messages.push(event.data as Record<string, unknown>);
  };
  const session = createReaderSession({
    client,
    library: createShelfService(client),
    entry: dune,
    language: "en",
    port: channel.port1,
    navigateToShelf: () => {},
    returnLabel: () => null,
  });
  session.start();
  const send = (message: unknown) => channel.port2.postMessage(message);
  return {
    host,
    client,
    storage,
    messages,
    send,
    async open() {
      send({ kind: "ready" });
      await vi.waitFor(() => expect(messages.some((m) => m.kind === "open")).toBe(true));
      await vi.waitFor(() => expect(messages.some((m) => m.kind === "reading-stats")).toBe(true));
    },
    async stop() {
      session.dispose();
      channel.port2.close();
      await host.stop();
    },
  };
}

type Harness = ReturnType<typeof setup>;

async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 500 && !done(); i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  expect(done()).toBe(true);
}

async function refused(
  storage: RefusingStorage,
  key: string,
  send: (harness: Harness) => void
): Promise<void> {
  const harness = setup(storage);
  try {
    await harness.open();
    const drawn = storage.get(key);
    const messages = harness.messages.length;
    storage.refuse = (candidate) => candidate === key;
    send(harness);
    await vi.waitFor(() => expect(harness.host.notifications).toEqual([NOTICE]));
    for (let i = 0; i < 2; i += 1) await new Promise((resolve) => setImmediate(resolve));
    expect(storage.get(key)).toEqual(drawn);
    expect(harness.messages).toHaveLength(messages);
  } finally {
    await harness.stop();
  }
}

describe("Refused Reader saves (#1304)", () => {
  it("reports a refused Shelf view save", async () => {
    await refused(new RefusingStorage(), SHELF_VIEW_KEY, (harness) =>
      harness.send({ kind: "shelf-view", settings: DEFAULT_SHELF_VIEW })
    );
  });

  it("reports a refused Import options save", async () => {
    await refused(new RefusingStorage(), IMPORT_COLLECT_KEY, (harness) =>
      harness.send({ kind: "shelf-import", action: "collect", collect: false })
    );
  });

  it("reports a refused text settings save", async () => {
    await refused(new RefusingStorage(), SETTINGS_KEY, (harness) =>
      harness.send({ kind: "settings", settings: DEFAULT_READER_SETTINGS })
    );
  });

  it("reports a refused font removal", async () => {
    const storage = new RefusingStorage([
      [
        FONTS_KEY,
        [{ id: "font-1", name: "Literata", fileName: "literata.ttf", size: 10, grant: "g-font" }],
      ],
    ]);
    await refused(storage, FONTS_KEY, (harness) =>
      harness.send({ kind: "font-remove", fontId: "font-1" })
    );
  });

  it("reports a refused Bookmark save", async () => {
    await refused(new RefusingStorage(), bookmarksKey(dune.id), (harness) =>
      harness.send({ kind: "bookmarks", documentId: dune.id, bookmarks: [] })
    );
  });

  it("reports a refused Highlight save", async () => {
    await refused(new RefusingStorage(), highlightsKey(dune.id), (harness) =>
      harness.send({ kind: "highlights", documentId: dune.id, highlights: [] })
    );
  });

  it("reports a refused text override save", async () => {
    await refused(new RefusingStorage(), textOverrideKey(dune.id), (harness) =>
      harness.send({
        kind: "text-override",
        documentId: dune.id,
        override: { fontSize: 120 },
      })
    );
  });

  it("reports a refused Reading Position save", async () => {
    await refused(new RefusingStorage(), positionKey(dune.id), (harness) =>
      harness.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.2 },
        progress: { fraction: 0.2 },
      })
    );
  });

  it("reports a refused Reading Position progress save", async () => {
    await refused(new RefusingStorage([[SHELF_KEY, [dune]]]), SHELF_KEY, (harness) =>
      harness.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.2 },
        progress: { fraction: 0.2 },
      })
    );
  });

  it("shows no notice for a successful save", async () => {
    const storage = new RefusingStorage();
    const harness = setup(storage);
    try {
      await harness.open();
      harness.send({ kind: "bookmarks", documentId: dune.id, bookmarks: [] });
      await vi.waitFor(() => expect(storage.has(bookmarksKey(dune.id))).toBe(true));
      expect(harness.host.notifications).toEqual([]);
    } finally {
      await harness.stop();
    }
  });

  it("shows one notice for a burst of refusals on one path", async () => {
    const storage = new RefusingStorage();
    const harness = setup(storage);
    try {
      await harness.open();
      const show = vi.spyOn(harness.client.notifications, "show");
      const set = vi.spyOn(harness.client.storage, "set");
      storage.refuse = (key) => key === positionKey(dune.id);
      for (let i = 1; i <= 20; i += 1) {
        harness.send({
          kind: "position",
          position: { kind: "section", index: 0, fraction: i / 100 },
          progress: { fraction: i / 100 },
        });
      }
      await until(() => {
        const attempts = set.mock.calls.filter(([params]) => params.key === positionKey(dune.id));
        return attempts.length === 20;
      });
      expect(show).toHaveBeenCalledTimes(1);
      await until(() => harness.host.notifications.length === 1);
      expect(harness.host.notifications).toEqual([NOTICE]);
    } finally {
      await harness.stop();
    }
  });

  it("notices again once the throttle window passes", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const storage = new RefusingStorage();
    const harness = setup(storage);
    try {
      await harness.open();
      const show = vi.spyOn(harness.client.notifications, "show");
      storage.refuse = (key) => key === positionKey(dune.id);
      harness.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.1 },
        progress: { fraction: 0.1 },
      });
      await until(() => show.mock.calls.length === 1);
      now.mockReturnValue(1_000_000 + SAVE_NOTICE_THROTTLE_MS);
      harness.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.2 },
        progress: { fraction: 0.2 },
      });
      await until(() => show.mock.calls.length === 2);
    } finally {
      await harness.stop();
    }
  });

  it("shares one throttle across all eight save paths", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const storage = new RefusingStorage([
      [
        FONTS_KEY,
        [{ id: "font-1", name: "Literata", fileName: "literata.ttf", size: 10, grant: "g-font" }],
      ],
      [SHELF_KEY, [dune]],
    ]);
    const harness = setup(storage);
    try {
      await harness.open();
      const show = vi.spyOn(harness.client.notifications, "show");
      const set = vi.spyOn(harness.client.storage, "set");
      const keys = new Set([
        SHELF_VIEW_KEY,
        IMPORT_COLLECT_KEY,
        SETTINGS_KEY,
        FONTS_KEY,
        bookmarksKey(dune.id),
        highlightsKey(dune.id),
        textOverrideKey(dune.id),
        positionKey(dune.id),
        SHELF_KEY,
      ]);
      storage.refuse = (key) => keys.has(key);
      harness.send({ kind: "shelf-view", settings: DEFAULT_SHELF_VIEW });
      harness.send({ kind: "shelf-import", action: "collect", collect: false });
      harness.send({ kind: "settings", settings: DEFAULT_READER_SETTINGS });
      harness.send({ kind: "font-remove", fontId: "font-1" });
      harness.send({ kind: "bookmarks", documentId: dune.id, bookmarks: [] });
      harness.send({ kind: "highlights", documentId: dune.id, highlights: [] });
      harness.send({ kind: "text-override", documentId: dune.id, override: { fontSize: 120 } });
      harness.send({
        kind: "position",
        position: { kind: "section", index: 0, fraction: 0.2 },
        progress: { fraction: 0.2 },
      });
      await until(() => {
        const attempted = new Set(set.mock.calls.map(([params]) => params.key));
        return [...keys].every((key) => attempted.has(key));
      });
      expect(show).toHaveBeenCalledTimes(1);
    } finally {
      await harness.stop();
    }
  });

  it("keeps saving when the notice itself fails", async () => {
    const storage = new RefusingStorage();
    const harness = setup(storage);
    try {
      await harness.open();
      vi.spyOn(harness.client.notifications, "show").mockRejectedValue(new Error("no notice"));
      let refusals = 1;
      storage.refuse = (key) => {
        if (key !== bookmarksKey(dune.id) || refusals === 0) return false;
        refusals -= 1;
        return true;
      };
      harness.send({ kind: "bookmarks", documentId: dune.id, bookmarks: [] });
      harness.send({
        kind: "bookmarks",
        documentId: dune.id,
        bookmarks: [
          { id: "b1", position: { kind: "cfi", cfi: "x" }, createdAt: 1, where: "", text: "" },
        ],
      });
      await vi.waitFor(() =>
        expect(storage.get(bookmarksKey(dune.id))).toEqual([
          { id: "b1", position: { kind: "cfi", cfi: "x" }, createdAt: 1, where: "", text: "" },
        ])
      );
      expect(harness.host.notifications).toEqual([]);
    } finally {
      await harness.stop();
    }
  });
});
