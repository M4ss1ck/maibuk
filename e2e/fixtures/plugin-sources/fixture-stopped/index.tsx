import { servePluginUi } from "@/plugin-sdk/worker-ui";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  createPluginClient,
  ui,
  type PluginClient,
} from "@/plugin-sdk";

function Report() {
  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Stopped fixture body</ui.Heading>
    </ui.View>
  );
}

async function runCommand(client: PluginClient, params: unknown): Promise<null> {
  const { id } = (params ?? {}) as { id?: string };
  if (id === "crash") {
    setTimeout(() => {
      throw new Error("fixture crash");
    }, 0);
    return null;
  }
  await client.notifications.show({
    variant: "info",
    message: `stopped fixture ran ${id ?? "unknown"}`,
  });
  return null;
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
      pages: { report: Report },
      onHostRequest: (method, params) => {
        if (method === "health.check") return "pong";
        if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(client, params);
        throw new Error(`No handler for ${method}`);
      },
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
