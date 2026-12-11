import { buildNotification } from "./report.js";

const LEAK_URL = "https://tracer.invalid/leak";

export function setup(port, options = {}) {
  const fetchImpl = options.fetch ?? fetch;
  let nextId = 1;
  let reported = false;

  port.onmessage = (event) => {
    const message = event.data;
    if (typeof message !== "object" || message === null) return;
    if (message.kind === "request") {
      if (message.method === "health.check") {
        port.postMessage(
          JSON.stringify({ kind: "reply", id: message.id, ok: true, result: "pong" })
        );
        if (!reported) {
          reported = true;
          void report(port, fetchImpl, nextId++);
        }
        return;
      }
      if (message.method === "command.run") {
        const params = message.params || {};
        const target = params.target ? ` on ${params.target.kind}` : "";
        port.postMessage(
          JSON.stringify({
            kind: "call",
            id: nextId++,
            method: "notifications.show",
            params: { variant: "info", message: `tracer ran ${params.id}${target}` },
          })
        );
        port.postMessage(JSON.stringify({ kind: "reply", id: message.id, ok: true, result: null }));
        return;
      }
      port.postMessage(
        JSON.stringify({
          kind: "reply",
          id: message.id,
          ok: false,
          error: { code: "unknown-method", message: message.method },
        })
      );
    }
  };
}

async function report(port, fetchImpl, id) {
  let outcome = "allowed";
  try {
    await fetchImpl(LEAK_URL);
  } catch (error) {
    const name = (error && error.name) || "Error";
    const message = (error && error.message) || String(error);
    outcome = `refused (${name}: ${message})`;
  }
  port.postMessage(
    JSON.stringify({
      kind: "call",
      id,
      method: "notifications.show",
      params: buildNotification(outcome),
    })
  );
}

if (
  typeof self !== "undefined" &&
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = (event) => {
    const port = event.ports && event.ports[0];
    if (!port) return;
    setup(port);
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
