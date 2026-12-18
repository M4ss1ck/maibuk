import { servePluginUi } from "@/plugin-sdk/worker-ui";
import {
  type CanvasReferenceSourceResolution,
  type CanvasReferenceSourceRequests,
  canvasReferenceRequests,
  createPluginClient,
  PluginApiError,
} from "@/plugin-sdk";

const ITEM_ROW = { id: "one", title: "One" };

function itemsSource(): CanvasReferenceSourceRequests {
  return {
    list: () => [ITEM_ROW],

    resolve(ids) {
      const answers: Record<string, CanvasReferenceSourceResolution> = {};
      for (const id of ids) {
        answers[id] =
          id === ITEM_ROW.id ? { status: "present", title: ITEM_ROW.title } : { status: "missing" };
      }
      return answers;
    },

    open: () => "opened",
  };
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
    servePluginUi(client, {
      pages: {},
      onHostRequest: canvasReferenceRequests({ items: itemsSource() }, (method, params) => {
        if (method === "health.check") return "pong";
        if (method === "conformance.networkFetch") {
          const { url } = (params ?? {}) as { url: string };
          return (async () => {
            const chunks: string[] = [];
            let ended: () => void = () => {};
            const end = new Promise<void>((resolve) => {
              ended = resolve;
            });
            try {
              const result = await client.network.fetch(
                { url },
                {
                  onChunk: (chunk) => {
                    if ("text" in chunk) chunks.push(chunk.text);
                  },
                  onEnd: () => ended(),
                }
              );
              await end;
              return { ok: true, status: result.status, body: chunks.join("") };
            } catch (error) {
              if (error instanceof PluginApiError) {
                return {
                  ok: false,
                  code: error.code,
                  message: error.message,
                  permission: error.permission,
                };
              }
              throw error;
            }
          })();
        }
        throw new Error(`No handler for ${method}`);
      }),
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
