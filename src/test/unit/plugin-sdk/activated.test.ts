// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { createPluginClient } from "@/plugin-sdk";
import { PLUGIN_INIT_MESSAGE, type PluginMessagePort } from "@/plugin-sdk/protocol";

interface StubPort {
  sent: unknown[];
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}

function stubPort(): StubPort {
  const port: StubPort = {
    sent: [],
    onmessage: null,
    postMessage(message: unknown) {
      port.sent.push(message);
    },
  };
  return port;
}

function receive(port: StubPort, data: unknown) {
  port.onmessage?.({ data } as MessageEvent);
}

function client(port: StubPort) {
  return createPluginClient(port as unknown as PluginMessagePort);
}

describe("the SDK activation signal", () => {
  it("stays pending until init arrives, then resolves with no start reason", async () => {
    const port = stubPort();
    const plugin = client(port);
    let settled = false;
    void plugin.activated.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(plugin.activation).toBeNull();

    receive(port, { kind: PLUGIN_INIT_MESSAGE.kind });
    await plugin.activated;
    expect(settled).toBe(true);
    expect(plugin.activation).toBeNull();
  });

  it("has the activation populated when it resolves after a start reason", async () => {
    const port = stubPort();
    const plugin = client(port);

    receive(port, { kind: PLUGIN_INIT_MESSAGE.kind, startReason: "restore" });
    await plugin.activated;
    expect(plugin.activation).toEqual({ startReason: "restore" });
  });

  it("settles when the host stops the client before init arrives", async () => {
    const port = stubPort();
    const plugin = client(port);

    receive(port, { kind: "stopped", reason: "requested" });
    await plugin.activated;
    expect(plugin.stopped).toBe(true);
    expect(plugin.activation).toBeNull();
  });
});
