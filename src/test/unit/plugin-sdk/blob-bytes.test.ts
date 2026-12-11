// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { createPluginClient, PluginApiError, type PluginMessagePort } from "@/plugin-sdk";

class RecordingPort implements PluginMessagePort {
  readonly messages: unknown[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;

  postMessage(message: unknown): void {
    this.messages.push(message);
  }
}

function start(): { port: RecordingPort; client: ReturnType<typeof createPluginClient> } {
  const port = new RecordingPort();
  return { port, client: createPluginClient(port) };
}

describe("files.save bytes folding", () => {
  it("still refuses a stream piece that is not a Uint8Array", async () => {
    const { port, client } = start();
    const bytes = (async function* () {
      yield "not bytes";
    })() as unknown as AsyncIterable<Uint8Array>;

    const error = await client.files
      .save({ name: "a.txt", mimeType: "text/plain", bytes })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(PluginApiError);
    expect(error).toMatchObject({ code: "invalid-params", method: "files.save" });
    expect(port.messages).toHaveLength(0);
  });
});
