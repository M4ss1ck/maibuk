import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { memo, useState } from "react";
import { createPluginClient, ui, type PluginClient } from "@/plugin-sdk";

const ROWS = Array.from({ length: 1000 }, (_, index) => `Row ${index + 1}`);

const GRID_ROW_COUNT = 10_000;

const GRID_ROWS = Array.from({ length: GRID_ROW_COUNT }, (_, index) => ({
  id: `row-${index}`,
  title: `Row ${index}`,
  progress: (index % 100) / 100,
  minutes: index % 240,
}));

const GRID_BY_ID = new Map(GRID_ROWS.map((row) => [row.id, row]));

const GRID_COLUMNS = [
  { id: "cover", header: "Cover", kind: "custom" as const, sortable: false, filterable: false },
  { id: "title", header: "Title", kind: "custom" as const, value: "title" },
  { id: "progress", header: "Progress", kind: "custom" as const, value: "progress" },
  { id: "minutes", header: "Minutes", kind: "number" as const },
];

const GRID_COVER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="20"><rect width="16" height="20" rx="2" fill="#2563eb"/></svg>'
)}`;

function Grid() {
  const [windowIds, setWindowIds] = useState<readonly string[]>([]);
  const label =
    windowIds.length === 0 ? "none" : `${windowIds[0]}:${windowIds[windowIds.length - 1]}`;
  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Bench grid</ui.Heading>
      <ui.Text>{`window:${label}`}</ui.Text>
      <ui.DataTable
        label="Bench grid"
        columns={GRID_COLUMNS}
        rows={GRID_ROWS}
        onRangeChange={(event) => {
          const ids = (event.detail as { ids?: readonly string[] }).ids ?? [];
          setWindowIds(ids);
        }}
      >
        {windowIds.flatMap((id) => {
          const row = GRID_BY_ID.get(id);
          if (row === undefined) return [];
          return [
            <ui.DataTableCell key={`${id}:cover`} row={id} column="cover">
              <ui.Image src={GRID_COVER} alt="" width={16} height={20} />
            </ui.DataTableCell>,
            <ui.DataTableCell key={`${id}:title`} row={id} column="title">
              <ui.Text>{String(row.title)}</ui.Text>
            </ui.DataTableCell>,
            <ui.DataTableCell key={`${id}:progress`} row={id} column="progress">
              <ui.View direction="row" gap="sm" align="center">
                <ui.ProgressBar label="Progress" value={Number(row.progress) * 100} />
                <ui.Text size="sm">{`${Math.round(Number(row.progress) * 100)}%`}</ui.Text>
              </ui.View>
            </ui.DataTableCell>,
          ];
        })}
      </ui.DataTable>
    </ui.View>
  );
}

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
      pages: { echo: Echo, grid: Grid },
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
