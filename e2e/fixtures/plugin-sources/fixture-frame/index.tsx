import { servePluginUi } from "@/plugin-sdk/worker-ui";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  createPluginClient,
  ui,
  type PluginFrame,
  type PluginClient,
} from "@/plugin-sdk";

const frames = new Map<string, MessagePort>();

let currentLanguage = "en";

function broadcast(message: unknown): void {
  for (const port of frames.values()) port.postMessage(message);
}

function setLanguage(language: string): void {
  currentLanguage = language;
  broadcast({ kind: "lang", lang: language });
}

function keepFrame(frame: PluginFrame): void {
  frames.set(frame.id, frame.port);
  frame.port.onmessage = (event: MessageEvent) => {
    const data = event.data as { kind?: unknown } | null;
    if (data !== null && typeof data === "object") {
      if (data.kind === "ping") {
        frame.port.postMessage({ kind: "pong", lang: currentLanguage });
        return;
      }
      if (data.kind === "navigate") {
        return;
      }
    }
  };
  frame.port.start();
}

function Embed() {
  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Embedded frame page</ui.Heading>
      <ui.Text>A kit Frame inside a Remote UI page.</ui.Text>
      <ui.Frame src="ui/embed.html" title="Embedded frame" />
    </ui.View>
  );
}

async function runCommand(client: PluginClient, params: unknown): Promise<null> {
  const { id } = (params ?? {}) as { id?: string };
  if (id === "navigateData") {
    broadcast({ kind: "navigate", target: "data" });
  } else if (id === "navigateBlob") {
    broadcast({ kind: "navigate", target: "blob" });
  }
  await client.notifications.show({ variant: "info", message: `frame ran ${id ?? "unknown"}` });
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
    client.onFrame(keepFrame);
    servePluginUi(client, {
      pages: { embed: Embed },
      onHostRequest: (method, params) => {
        if (method === "health.check") return "pong";
        if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(client, params);
        throw new Error(`No handler for ${method}`);
      },
    });
    client.on("language.changed", (payload) => {
      setLanguage(payload.language);
    });
    client.language
      .get()
      .then((result) => {
        currentLanguage = result.language;
      })
      .catch(() => {});
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
