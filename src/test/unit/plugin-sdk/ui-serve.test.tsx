import { RemoteReceiver } from "@remote-dom/core/receivers";
import type { RemoteMutationRecord } from "@remote-dom/core";
import { release, retain, ThreadMessagePort } from "@quilted/threads";
import { afterEach, describe, expect, it, vi } from "vitest";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { ui } from "@/plugin-sdk/ui";

const channels: MessageChannel[] = [];

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
});

function createHost() {
  const channel = new MessageChannel();
  channels.push(channel);
  const receiver = new RemoteReceiver({ retain, release });
  new ThreadMessagePort(channel.port1, {
    exports: {
      mutate: (records: readonly RemoteMutationRecord[]) => receiver.connection.mutate(records),
      call: (id: string, method: string, ...args: unknown[]) =>
        receiver.connection.call(id, method, ...args),
    },
  });
  channel.port1.start();
  return { receiver, port: channel.port2 };
}

function createClient() {
  let handler: ((method: string, params: unknown) => unknown) | null = null;
  return {
    client: {
      onHostRequest(next: (method: string, params: unknown) => unknown) {
        handler = next;
      },
    },
    request(method: string, params: unknown): unknown {
      if (handler === null) throw new Error(`No handler for ${method}`);
      return handler(method, params);
    },
  };
}

function Page() {
  return <ui.Text>hi</ui.Text>;
}

describe("servePluginUi on the real-DOM path", () => {
  it("answers ui.unmount synchronously and the host sees the tree leave", async () => {
    const host = createHost();
    const client = createClient();
    servePluginUi(client.client, { pages: { main: Page } });

    client.request("ui.mount", { surface: "main#1", page: "main", port: host.port });
    await vi.waitFor(() => {
      expect(host.receiver.root.children).toHaveLength(1);
    });

    expect(client.request("ui.unmount", { surface: "main#1" })).toBeNull();
    await vi.waitFor(() => {
      expect(host.receiver.root.children).toHaveLength(0);
    });
  });
});
