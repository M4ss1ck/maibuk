import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { memo, useState } from "react";
import { createPluginClient, ui, type PluginClient } from "@/plugin-sdk";

const ROWS = Array.from({ length: 1000 }, (_, index) => `Row ${index + 1}`);

const HIGHLIGHT_RANGE_TARGET = 500;

const HIGHLIGHT_DEBOUNCE_MS = 300;

interface HighlightRange {
  from: number;
  to: number;
  label?: string;
}

function spreadRanges(text: string, count = HIGHLIGHT_RANGE_TARGET): HighlightRange[] {
  const words: { start: number; end: number }[] = [];
  const pattern = /\S+/g;
  let match = pattern.exec(text);
  while (match !== null) {
    words.push({ start: match.index, end: match.index + match[0].length });
    match = pattern.exec(text);
  }
  const ranges: HighlightRange[] = [];
  const step = Math.max(1, Math.floor(words.length / count));
  for (let i = 0; i < words.length && ranges.length < count; i += step) {
    ranges.push({ from: words[i].start, to: words[i].end, label: `bench ${ranges.length + 1}` });
  }
  return ranges;
}

const Rows = memo(function Rows() {
  return (
    <ui.Table label="Bench rows" columns={[{ value: "row", label: "Row" }]}>
      {ROWS.map((row) => (
        <ui.TableRow key={row} cells={[{ value: "row", label: row }]} />
      ))}
    </ui.Table>
  );
});

function Echo() {
  const [value, setValue] = useState("");
  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Bench echo</ui.Heading>
      <ui.TextField
        label="Echo input"
        value={value}
        onInput={(event) => setValue(event.detail)}
        onChange={(event) => setValue(event.detail)}
      />
      <ui.Text>{`echo:${value}`}</ui.Text>
      <Rows />
    </ui.View>
  );
}

async function watchFocusedEditor(client: PluginClient): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const refresh = async (): Promise<void> => {
    const content = await client.editor.getContent();
    if (content.status !== "ok") return;
    await client.editor.setHighlights({
      kind: "info",
      ranges: spreadRanges(content.content.text),
    });
  };

  await client.on("editor.focusChanged", (payload) => {
    if (payload.entity === null) return;
    void refresh();
  });
  await client.on("editor.contentChanged", () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void refresh();
    }, HIGHLIGHT_DEBOUNCE_MS);
  });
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
      pages: { echo: Echo },
      onHostRequest: (method) => {
        if (method === "health.check") return "pong";
        throw new Error(`No handler for ${method}`);
      },
    });
    void watchFocusedEditor(client).catch((error) => {
      console.error("fixture-bench: editor highlights unavailable", error);
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
