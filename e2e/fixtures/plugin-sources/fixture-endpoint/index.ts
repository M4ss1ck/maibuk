import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { createPluginClient, type PluginClient } from "@/plugin-sdk";

const STREAM_CHUNKS = ["one ", "two ", "three "];

const PREFIX = "/plugin/fixture-endpoint";

const received: string[] = [];

const TEXT = { "content-type": "text/plain; charset=utf-8" };

async function* streamed(): AsyncGenerator<string> {
  for (const chunk of STREAM_CHUNKS) yield chunk;
}

async function answer(client: PluginClient, request: { method: string; path: string }) {
  const pathname = new URL(request.path, "http://127.0.0.1").pathname;
  const seen = [...received];
  received.push(pathname);
  const path = pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : pathname;
  if (path === "/hello") return { status: 200, headers: TEXT, body: "hello" };
  if (path === "/stream") return { status: 200, headers: TEXT, body: streamed() };
  if (path === "/address" && request.method === "GET") {
    const { url } = await client.endpoint.address();
    const headers = { "content-type": "application/json" };
    return { status: 200, headers, body: JSON.stringify({ url }) };
  }
  if (path === "/received") {
    const headers = { "content-type": "application/json" };
    return { status: 200, headers, body: JSON.stringify(seen) };
  }
  return { status: 404, headers: TEXT, body: "not found" };
}

if (
  typeof self !== "undefined" &&
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = (event) => {
    const port = event.ports && event.ports[0];
    if (!port) return;
    const client = createPluginClient(port);
    let reported = false;
    servePluginUi(client, {
      pages: {},
      onHostRequest: (method) => {
        if (method !== "health.check") throw new Error(`No handler for ${method}`);
        if (!reported) {
          reported = true;
          void client.notifications.show({ variant: "info", message: "endpoint fixture running" });
        }
        return "pong";
      },
    });
    client.onEndpointRequest((request) => answer(client, request));
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
