const MESSAGE_CALL = 1;
const MUTATION_TYPE_INSERT_CHILD = 0;
const MUTATION_TYPE_UPDATE_PROPERTY = 3;
const NODE_TYPE_ELEMENT = 1;
const ROOT_ID = "~";

function drawKeptRow(mountPort) {
  mountPort.start();
  const records = [
    [
      MUTATION_TYPE_INSERT_CHILD,
      ROOT_ID,
      {
        id: "kept-1",
        type: NODE_TYPE_ELEMENT,
        element: "maibuk-switch",
        properties: {},
        children: [],
      },
      0,
    ],
    [MUTATION_TYPE_UPDATE_PROPERTY, "kept-1", "label", "Approvals kept data"],
    [MUTATION_TYPE_UPDATE_PROPERTY, "kept-1", "isSelected", false],
  ];
  mountPort.postMessage([MESSAGE_CALL, "kept-row", "mutate", [records]]);
}

export function setup(port) {
  let nextId = 1;
  let reported = false;
  let startReason = "unknown";
  const pending = new Map();
  let queue = Promise.resolve();

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function call(method, params) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      port.postMessage(JSON.stringify({ kind: "call", id, method, params: params ?? {} }));
    });
  }

  async function show(message) {
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        await call("notifications.show", { variant: "info", message });
        return;
      } catch (error) {
        if (error && error.code === "rate-limited") {
          await sleep(1000);
          continue;
        }
        return;
      }
    }
  }

  function report(message) {
    queue = queue.then(() => show(message)).catch(() => {});
    return queue;
  }

  function subscribe(event) {
    port.postMessage(JSON.stringify({ kind: "subscribe", id: nextId++, event }));
  }

  async function run(commandId) {
    if (commandId !== "readEditor") return;
    try {
      await call("editor.getSelection");
      report("approvals editor ok");
    } catch (error) {
      const code = (error && error.code) || "error";
      report(`approvals editor refused: ${code}`);
    }
  }

  subscribe("library.availabilityChanged");

  port.onmessage = (event) => {
    const message = event.data;
    if (typeof message !== "object" || message === null) return;
    if (message.kind === "maibuk:plugin-init") {
      if (typeof message.startReason === "string") startReason = message.startReason;
      return;
    }
    if (message.kind === "event") {
      if (message.event === "library.availabilityChanged") {
        const payload = message.payload || {};
        const reason = typeof payload.reason === "string" ? ` (${payload.reason})` : "";
        report(`library available: ${payload.available === true}${reason}`);
      }
      return;
    }
    if (message.kind === "result") {
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      if (message.ok) entry.resolve(message.result);
      else entry.reject(message.error ?? { code: "internal-error", message: "failed" });
      return;
    }
    if (message.kind !== "request") return;
    if (message.method === "health.check") {
      port.postMessage(JSON.stringify({ kind: "reply", id: message.id, ok: true, result: "pong" }));
      if (!reported) {
        reported = true;
        report(`approvals fixture running (started: ${startReason})`);
      }
      return;
    }
    if (message.method === "command.run") {
      const params = message.params || {};
      port.postMessage(JSON.stringify({ kind: "reply", id: message.id, ok: true, result: null }));
      void run(params.id);
      return;
    }
    if (message.method === "ui.mount") {
      const params = message.params || {};
      port.postMessage(JSON.stringify({ kind: "reply", id: message.id, ok: true, result: null }));
      if (params.port) drawKeptRow(params.port);
      return;
    }
    if (message.method === "ui.unmount") {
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
    setup(port);
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
