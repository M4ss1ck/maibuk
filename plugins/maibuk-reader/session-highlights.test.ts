// @vitest-environment jsdom
/**
 * Send to Note and Export Markdown on the Worker side (#961), through the
 * Plugin test kit: the real broker, its Library, and its file saver. Node's
 * Blob stands in for jsdom's, which Node's MessageChannel cannot clone, so the
 * saved file crosses the port the way it does in a Worker.
 */

import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { format, translate } from "./i18n";
import { createShelfService } from "./library";
import { createReaderSession } from "./session";
import { SHELF_KEY } from "./shelf";
import { readerManifest, shelfEntry } from "./test-support";

beforeEach(() => {
  vi.stubGlobal("Blob", NodeBlob);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(options: { entry: ReturnType<typeof shelfEntry>; storage: Map<string, unknown> }) {
  const host = createTestHost({ manifest: readerManifest(), storage: options.storage });
  const client = createPluginClient(host.port);
  const channel = new MessageChannel();
  const messages: Record<string, unknown>[] = [];
  channel.port2.onmessage = (event: MessageEvent) => {
    messages.push(event.data as Record<string, unknown>);
  };
  const session = createReaderSession({
    client,
    library: createShelfService(client),
    entry: options.entry,
    language: "en",
    port: channel.port1,
    navigateToShelf: () => {},
    returnLabel: () => null,
  });
  session.start();
  return {
    host,
    client,
    messages,
    send: (message: unknown) => channel.port2.postMessage(message),
    async stop() {
      session.dispose();
      channel.port2.close();
      await host.stop();
    },
  };
}

async function opened(harness: ReturnType<typeof setup>) {
  harness.send({ kind: "ready" });
  await vi.waitFor(() => expect(harness.messages.some((m) => m.kind === "open")).toBe(true));
}

describe("Highlights export (#961)", () => {
  const dune = shelfEntry({ id: "doc-1", grant: "grant-1", title: "Dune", format: "epub" });
  const MARKDOWN = "# Dune\n\nFrank Herbert\n\n## One\n\n> spice\n\nMelange.\n";
  const HTML =
    "<h1>Dune</h1><p>Frank Herbert</p><h2>One</h2><blockquote><p>spice</p></blockquote><p>Melange.</p>";

  async function reading(granted?: string[]) {
    const harness = setup({ entry: dune, storage: new Map([[SHELF_KEY, [dune]]]) });
    if (granted) harness.host.setGranted(granted as never);
    await opened(harness);
    const send = (target: string) =>
      harness.send({
        kind: "highlights-export",
        documentId: dune.id,
        target,
        title: "Dune",
        markdown: MARKDOWN,
        html: HTML,
      });
    return { harness, send };
  }

  it("Send to Note creates one Note in the drawn format and says so", async () => {
    const { harness, send } = await reading();
    // Reader holds no library:read to list Notes back, so the real call is watched.
    const create = vi.spyOn(harness.client.library.notes, "create");
    try {
      send("note");
      await vi.waitFor(() =>
        expect(harness.host.notifications).toEqual([
          { variant: "success", message: translate("en", "highlights.sent") },
        ])
      );
      expect(create).toHaveBeenCalledOnce();
      await expect(create.mock.results[0].value).resolves.toMatchObject({
        noteId: expect.any(String),
      });
      expect(create).toHaveBeenCalledWith({
        title: format(translate("en", "highlights.noteTitle"), { title: "Dune" }),
        content: { html: HTML },
      });
    } finally {
      await harness.stop();
    }
  });

  it("creates nothing and says so when library:write is denied", async () => {
    const { harness, send } = await reading(["files:pick", "clipboard", "files:save"]);
    const create = vi.spyOn(harness.client.library.notes, "create");
    try {
      send("note");
      await vi.waitFor(() =>
        expect(harness.host.notifications).toEqual([
          { variant: "error", message: translate("en", "highlights.denied") },
        ])
      );
      expect(create).toHaveBeenCalledOnce();
      await expect(create.mock.results[0].value).rejects.toMatchObject({
        code: "permission-denied",
      });
    } finally {
      await harness.stop();
    }
  });

  it("Export Markdown saves the file through files:save and says so", async () => {
    const { harness, send } = await reading();
    try {
      send("markdown");
      await vi.waitFor(() =>
        expect(harness.host.notifications).toEqual([
          { variant: "success", message: translate("en", "highlights.exported") },
        ])
      );
      const saves = harness.host.files.saves;
      expect(saves).toHaveLength(1);
      expect(saves[0]).toMatchObject({ name: "Dune highlights.md", mimeType: "text/markdown" });
      expect(new TextDecoder().decode(saves[0].bytes)).toBe(MARKDOWN);
    } finally {
      await harness.stop();
    }
  });

  it("says nothing when the author cancels the save dialog", async () => {
    const { harness, send } = await reading();
    try {
      harness.host.files.queueSaveCancel();
      send("markdown");
      send("note");
      // The Note's toast arrives after the cancelled save settled.
      await vi.waitFor(() => expect(harness.host.notifications).toHaveLength(1));
      expect(harness.host.notifications[0].message).toBe(translate("en", "highlights.sent"));
      expect(harness.host.files.saves).toHaveLength(0);
    } finally {
      await harness.stop();
    }
  });
});
