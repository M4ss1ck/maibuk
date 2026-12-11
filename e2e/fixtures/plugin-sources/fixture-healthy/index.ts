import { servePluginUi } from "@/plugin-sdk/worker-ui";
import {
  type CanvasReferenceSourceResolution,
  type CanvasReferenceSourceRequests,
  canvasReferenceRequests,
  createPluginClient,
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
      onHostRequest: canvasReferenceRequests({ items: itemsSource() }, (method) => {
        if (method === "health.check") return "pong";
        throw new Error(`No handler for ${method}`);
      }),
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
