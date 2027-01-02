import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { type ComponentType, type Ref, useRef, useState } from "react";
import {
  type CanvasReferenceSourceResolution,
  type CanvasReferenceSourceRequests,
  type CanvasReferenceSourceRow,
  PLUGIN_COMMAND_RUN_REQUEST,
  type PluginClient,
  type PluginUiElementProps,
  canvasReferenceRequests,
  toolRequests,
  createPluginClient,
  ui,
} from "@/plugin-sdk";

type FixtureTableRow = PluginUiElementProps["maibuk-data-table"]["rows"][number];

interface FixtureTableHandle {
  upsertRows(rows: readonly FixtureTableRow[]): void;
}

const FIXTURE_TABLE_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "name", header: "Name", kind: "text" },
  { id: "size", header: "Size", kind: "number" },
];

const FIXTURE_ROOT_ROWS: readonly FixtureTableRow[] = [
  { id: "alpha", name: "Alpha", size: 10, parentId: null, hasChildren: true },
  { id: "beta", name: "Beta", size: 20, parentId: null, hasChildren: true },
  { id: "gamma", name: "Gamma", size: 30, parentId: null, hasChildren: true },
];

const FIXTURE_GROUP_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "name", header: "Name", kind: "text" },
  { id: "status", header: "Status", kind: "text" },
  { id: "pages", header: "Pages", kind: "number" },
];

const FIXTURE_GROUP_ROWS: readonly FixtureTableRow[] = [
  { id: "draft-one", name: "Draft one", status: "Draft", pages: 1200 },
  { id: "draft-two", name: "Draft two", status: "Draft", pages: 300 },
  { id: "done-one", name: "Done one", status: "Done", pages: 10 },
  { id: "done-two", name: "Done two", status: "Done", pages: 20 },
  { id: "done-three", name: "Done three", status: "Done", pages: 30 },
];

const FIXTURE_EDITING_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "name", header: "Name", kind: "text", editor: { kind: "text" } },
];

const FIXTURE_EDITING_ROWS: readonly FixtureTableRow[] = [
  { id: "edit-one", name: "Edit one" },
  { id: "edit-two", name: "Edit two" },
];

const FIXTURE_PINNING_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "name", header: "Name", kind: "text" },
  { id: "status", header: "Status", kind: "text" },
  { id: "pages", header: "Pages", kind: "number" },
  { id: "format", header: "Format", kind: "text" },
];

const FIXTURE_PINNING_ROWS: readonly FixtureTableRow[] = [
  { id: "pinning-one", name: "Pinning one", status: "Draft", pages: 120, format: "Print" },
  { id: "pinning-two", name: "Pinning two", status: "Done", pages: 80, format: "Ebook" },
];

const FIXTURE_EXPORT_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "name", header: "Name", kind: "text" },
  { id: "words", header: "Words", kind: "number" },
  { id: "created", header: "Created", kind: "date" },
];

const FIXTURE_EXPORT_ROWS: readonly FixtureTableRow[] = [
  { id: "x1", name: "Plain row", words: 10, created: "2024-03-15T12:00:00Z" },
  { id: "x2", name: "=SUM(1,2)", words: -5, created: "2024-03-15T12:00:00Z" },
  { id: "x3", name: "+cmd", words: 3, created: "2024-03-15T12:00:00Z" },
  { id: "x4", name: "@user", words: 4, created: "2024-03-15T12:00:00Z" },
  { id: "x5", name: "-dash", words: 5, created: "2024-03-15T12:00:00Z" },
];

const FIXTURE_MORE_ROWS: readonly FixtureTableRow[] = [
  { id: "delta", name: "Delta", size: 40, parentId: null, hasChildren: true },
  { id: "epsilon", name: "Epsilon", size: 50, parentId: null, hasChildren: true },
  { id: "zeta", name: "Zeta", size: 60, parentId: null, hasChildren: true },
];

const FIXTURE_ROW_NAMES: Readonly<Record<string, string>> = {
  alpha: "Alpha",
  beta: "Beta",
  gamma: "Gamma",
  delta: "Delta",
  epsilon: "Epsilon",
  zeta: "Zeta",
};

function fixtureChildren(id: string): readonly FixtureTableRow[] {
  const name = FIXTURE_ROW_NAMES[id] ?? id;
  return [
    { id: `${id}-1`, name: `${name} one`, size: 11, parentId: id },
    { id: `${id}-2`, name: `${name} two`, size: 12, parentId: id },
  ];
}

const LIBRARY_COVER = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32"><rect width="24" height="32" rx="2" fill="#6d28d9"/></svg>'
)}`;

const LIBRARY_COUNT = 120;

const LIBRARY_ROWS: readonly FixtureTableRow[] = Array.from(
  { length: LIBRARY_COUNT },
  (_, index) => ({
    id: `doc-${index + 1}`,
    title: `Fixture document ${index + 1}`,
    author: ["Ana Ruiz", "Bo Chen", "Cy Okafor"][index % 3],
    progress: ((index % 10) + 1) / 10,
    minutes: 30 + index,
    sessions: 1 + (index % 7),
    speed: 150 + (index % 90),
    finished: index % 4 === 0 ? "2026-03-15" : null,
  })
);

const LIBRARY_BY_ID = new Map(LIBRARY_ROWS.map((row) => [row.id, row]));

const LIBRARY_COLUMNS: PluginUiElementProps["maibuk-data-table"]["columns"] = [
  { id: "cover", header: "Cover", kind: "custom", sortable: false, filterable: false },
  { id: "title", header: "Title", kind: "custom", value: "title" },
  { id: "progress", header: "Progress", kind: "custom", value: "progress" },
  { id: "minutes", header: "Duration", kind: "number" },
  { id: "sessions", header: "Sessions", kind: "number" },
  { id: "speed", header: "Reading speed", kind: "number" },
  { id: "finished", header: "Finished", kind: "date" },
];

const SECRET_NAME = "apiKey";
const SECRET_HEADER = "x-api-key";

const GRANTED_URL = "https://api.fixture.test/echo";
const GRANTED_BYTES_URL = "https://api.fixture.test/bytes";
const UNGRANTED_URL = "https://evil.fixture.test/";
const SELF_HOST = "self.fixture.test";
const SELF_URL = "https://self.fixture.test/ping";

const CLIPBOARD_TEXT = "fixture clipboard text";

const CLIPBOARD_MARK = `round trip: ${CLIPBOARD_TEXT}`;

let pluginClient: PluginClient | null = null;

let savedSecret = "";

function saveSecret(client: PluginClient): Promise<null> {
  savedSecret = "fixture-secret-7c1f9a";
  return client.secrets.set({ name: SECRET_NAME, value: savedSecret });
}

interface FetchObserved {
  status: string;
  chunks: string[];
  observed: string;
}

async function fetchGranted(client: PluginClient): Promise<FetchObserved> {
  const chunks: string[] = [];
  let head: { status: number } | null = null;
  let failure: unknown = null;
  let names: string[] = [];
  const done = new Promise<void>((resolve) => {
    client.network
      .fetch(
        { url: GRANTED_URL, secretHeaders: { [SECRET_HEADER]: SECRET_NAME } },
        {
          onChunk: (chunk) => {
            if ("text" in chunk) chunks.push(chunk.text);
          },
          onEnd: () => resolve(),
        }
      )
      .then((result) => {
        head = result;
      })
      .catch((error: unknown) => {
        failure = error;
        resolve();
      });
  });
  await done;
  try {
    names = await client.secrets.listNames();
  } catch (error) {
    failure ??= error;
  }
  const observed = [
    JSON.stringify(head),
    chunks.join(""),
    JSON.stringify(names),
    JSON.stringify(failure === null ? null : { code: errorLabel(failure) }),
  ].join("\n");
  return { status: head === null ? "(no head)" : String(head.status), chunks, observed };
}

interface BytesObserved {
  status: string;
  byteLength: number;
  hex: string;
}

async function fetchGrantedBytes(client: PluginClient): Promise<BytesObserved> {
  const parts: Uint8Array[] = [];
  let head: { status: number } | null = null;
  let failure: unknown = null;
  const done = new Promise<void>((resolve) => {
    client.network
      .fetch(
        { url: GRANTED_BYTES_URL, responseType: "arrayBuffer" },
        {
          onChunk: (chunk) => {
            if ("bytes" in chunk) parts.push(new Uint8Array(chunk.bytes));
          },
          onEnd: () => resolve(),
        }
      )
      .then((result) => {
        head = result;
      })
      .catch((error: unknown) => {
        failure = error;
        resolve();
      });
  });
  await done;
  const byteLength = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new Uint8Array(byteLength);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  const hex = Array.from(joined, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const status =
    head === null ? (failure === null ? "(no head)" : errorLabel(failure)) : String(head.status);
  return { status, byteLength, hex };
}

function Panel() {
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState("(not run)");
  const [bytes, setBytes] = useState("0");
  const [chunkCount, setChunkCount] = useState("0");
  const [body, setBody] = useState("");
  const [refusal, setRefusal] = useState("(not run)");
  const [names, setNames] = useState("(not listed)");
  const [leak, setLeak] = useState("(not checked)");
  const [clipboard, setClipboard] = useState("(not run)");
  const [binary, setBinary] = useState("(not run)");
  const [runtimeHost, setRuntimeHost] = useState("(not run)");
  const [runtimeFetch, setRuntimeFetch] = useState("(not run)");
  const [moreRows, setMoreRows] = useState(true);
  const [editingRows, setEditingRows] = useState<readonly FixtureTableRow[]>(FIXTURE_EDITING_ROWS);
  const [libraryWindow, setLibraryWindow] = useState<readonly string[]>([]);
  const [openedTitle, setOpenedTitle] = useState("(none)");
  const tableRef = useRef<FixtureTableHandle | null>(null);
  const expandedIds = useRef(new Set<string>());
  const FixtureDataTable = ui.DataTable as unknown as ComponentType<
    PluginUiElementProps["maibuk-data-table"] & { ref?: Ref<FixtureTableHandle> }
  >;

  async function expandRow(id: string): Promise<void> {
    if (expandedIds.current.has(id)) return;
    expandedIds.current.add(id);
    await Promise.resolve();
    tableRef.current?.upsertRows(fixtureChildren(id));
  }

  function showMoreRows(): void {
    tableRef.current?.upsertRows(FIXTURE_MORE_ROWS);
    setMoreRows(false);
  }

  async function runSave(): Promise<void> {
    if (pluginClient === null) return;
    await saveSecret(pluginClient);
    setSaved(true);
  }

  async function runFetchGranted(): Promise<void> {
    if (pluginClient === null) return;
    await saveSecret(pluginClient);
    setSaved(true);
    const result = await fetchGranted(pluginClient);
    setStatus(result.status);
    setBody(result.chunks.join(""));
    setChunkCount(String(result.chunks.length));
    setBytes(String(new TextEncoder().encode(result.chunks.join("")).length));
    setLeak(result.observed.includes(savedSecret) ? "present" : "absent");
  }

  async function runFetchGrantedBytes(): Promise<void> {
    if (pluginClient === null) return;
    const result = await fetchGrantedBytes(pluginClient);
    setBinary(`Binary: ${result.status} ${result.byteLength} ${result.hex}`);
  }

  async function runFetchUngranted(): Promise<void> {
    if (pluginClient === null) return;
    try {
      await pluginClient.network.fetch({ url: UNGRANTED_URL });
      setRefusal("(allowed)");
    } catch (error) {
      setRefusal(errorLabel(error));
    }
  }

  async function runRequestHost(): Promise<void> {
    if (pluginClient === null) return;
    try {
      const { approved } = await pluginClient.network.requestHost({ host: SELF_HOST });
      if (!approved) {
        setRuntimeHost("approved false (not fetched)");
        return;
      }
      try {
        const result = await pluginClient.network.fetch({ url: SELF_URL });
        setRuntimeHost(`approved true ${result.status}`);
      } catch (error) {
        setRuntimeHost(`approved true ${errorLabel(error)}`);
      }
    } catch (error) {
      setRuntimeHost(errorLabel(error));
    }
  }

  async function runFetchSelf(): Promise<void> {
    if (pluginClient === null) return;
    try {
      const result = await pluginClient.network.fetch({ url: SELF_URL });
      setRuntimeFetch(String(result.status));
    } catch (error) {
      setRuntimeFetch(errorLabel(error));
    }
  }

  async function runListNames(): Promise<void> {
    if (pluginClient === null) return;
    const listed = await pluginClient.secrets.listNames();
    setNames(listed.length > 0 ? listed.join(", ") : "(none)");
  }

  async function runClipboard(): Promise<void> {
    if (pluginClient === null) return;
    try {
      await pluginClient.clipboard.writeText({ text: CLIPBOARD_TEXT });
      const text = await pluginClient.clipboard.readText();
      setClipboard(text === CLIPBOARD_TEXT ? CLIPBOARD_MARK : `mismatch: ${text}`);
    } catch (error) {
      setClipboard(errorLabel(error));
    }
  }

  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Fixture page</ui.Heading>
      <ui.Text>Every contribution point in one Plugin.</ui.Text>
      <ui.Status tone="info">Deterministic content</ui.Status>

      <ui.View direction="row" gap="sm" wrap>
        <ui.Button onPress={runSave}>Save secret</ui.Button>
        <ui.Button onPress={runFetchGranted}>Fetch granted host</ui.Button>
        <ui.Button onPress={runFetchGrantedBytes}>Fetch granted bytes</ui.Button>
        <ui.Button onPress={runFetchUngranted}>Fetch ungranted host</ui.Button>
        <ui.Button onPress={runRequestHost}>Ask for self.fixture.test</ui.Button>
        <ui.Button onPress={runFetchSelf}>Fetch self.fixture.test</ui.Button>
        <ui.Button onPress={runListNames}>List secrets</ui.Button>
        <ui.Button onPress={runClipboard}>Clipboard round trip</ui.Button>
      </ui.View>

      <ui.Text>{`Saved: ${saved ? "yes" : "no"}`}</ui.Text>
      <ui.Text>{`Status: ${status}`}</ui.Text>
      <ui.Text>{`Bytes: ${bytes}`}</ui.Text>
      <ui.Text>{`Chunks: ${chunkCount}`}</ui.Text>
      <ui.Text>{`Refusal: ${refusal}`}</ui.Text>
      <ui.Text>{`Runtime host: ${runtimeHost}`}</ui.Text>
      <ui.Text>{`Runtime fetch: ${runtimeFetch}`}</ui.Text>
      <ui.Text>{`Names: ${names}`}</ui.Text>
      <ui.Text>{`Leak: ${leak}`}</ui.Text>
      <ui.Text>{`Clipboard: ${clipboard}`}</ui.Text>
      <ui.Text>{binary}</ui.Text>
      <ui.Code block>{body}</ui.Code>
      <ui.Collection label="Fixture entries" selectionMode="none">
        <ui.CollectionRow
          id="entry-1"
          label="Fixture entry"
          itemKind="plugin.fixture-everything.entry"
        />
      </ui.Collection>
      <FixtureDataTable
        ref={tableRef}
        label="Fixture tree"
        columns={FIXTURE_TABLE_COLUMNS}
        rows={FIXTURE_ROOT_ROWS}
        selectable
        itemKind="plugin.fixture-everything.entry"
        moreLabel={moreRows ? "Show 3 more" : undefined}
        onExpand={(event) => {
          void expandRow(event.detail);
        }}
        onMore={showMoreRows}
      />
      <FixtureDataTable
        label="Fixture groups"
        columns={FIXTURE_GROUP_COLUMNS}
        rows={FIXTURE_GROUP_ROWS}
        mode="client"
        groupBy="status"
        aggregations={[{ column: "pages", fn: "sum" }]}
      />
      <FixtureDataTable
        label="Fixture editing"
        columns={FIXTURE_EDITING_COLUMNS}
        rows={editingRows}
        mode="client"
        onCellEdit={(event) => {
          const { rowId, columnId, value } = event.detail as {
            rowId: string;
            columnId: string;
            value: unknown;
          };
          setEditingRows((current) =>
            current.map((row) =>
              row.id === rowId ? { ...row, [columnId]: String(value ?? "") } : row
            )
          );
        }}
      />
      <FixtureDataTable
        label="Fixture pinning"
        columns={FIXTURE_PINNING_COLUMNS}
        rows={FIXTURE_PINNING_ROWS}
      />
      <FixtureDataTable
        label="Fixture export"
        columns={FIXTURE_EXPORT_COLUMNS}
        rows={FIXTURE_EXPORT_ROWS}
        selectable
      />
      <ui.Text>{`Opened: ${openedTitle}`}</ui.Text>
      <FixtureDataTable
        label="Fixture library"
        columns={LIBRARY_COLUMNS}
        rows={LIBRARY_ROWS}
        onRangeChange={(event) => {
          const ids = (event.detail as { ids?: readonly string[] }).ids ?? [];
          setLibraryWindow(ids);
        }}
        onRowAction={(event) => {
          const row = LIBRARY_BY_ID.get(event.detail);
          if (row !== undefined) setOpenedTitle(String(row.title));
        }}
      >
        {libraryWindow.flatMap((id) => {
          const row = LIBRARY_BY_ID.get(id);
          if (row === undefined) return [];
          return [
            <ui.DataTableCell key={`${id}:cover`} row={id} column="cover">
              <ui.Image src={LIBRARY_COVER} alt="" width={20} height={28} />
            </ui.DataTableCell>,
            <ui.DataTableCell key={`${id}:title`} row={id} column="title">
              <ui.View direction="column" gap="none">
                <ui.Text weight="semibold">{String(row.title)}</ui.Text>
                <ui.Text size="sm" tone="muted">
                  {String(row.author)}
                </ui.Text>
              </ui.View>
            </ui.DataTableCell>,
            <ui.DataTableCell key={`${id}:progress`} row={id} column="progress">
              <ui.View direction="row" gap="sm" align="center">
                <ui.ProgressBar label="Progress" value={Number(row.progress) * 100} />
                <ui.Text size="sm">{`${Math.round(Number(row.progress) * 100)}%`}</ui.Text>
              </ui.View>
            </ui.DataTableCell>,
          ];
        })}
      </FixtureDataTable>
    </ui.View>
  );
}

function AboutRow() {
  return (
    <ui.View direction="column" gap="sm">
      <ui.Switch label="Fixture switch" isSelected={false} onChange={() => {}} />
    </ui.View>
  );
}

interface CommandTarget {
  kind: string;
  id: string;
}

async function targetTitle(
  client: PluginClient,
  target: CommandTarget | undefined
): Promise<string> {
  if (target === undefined) return "the library";
  try {
    switch (target.kind) {
      case "book":
        return (await client.library.books.get({ bookId: target.id }))?.title ?? target.kind;
      case "chapter":
        return (await client.library.chapters.get({ chapterId: target.id }))?.title ?? target.kind;
      case "note":
        return (await client.library.notes.get({ noteId: target.id }))?.title ?? target.kind;
      case "canvas":
        return (await client.library.canvases.get({ canvasId: target.id }))?.title ?? target.kind;
      default:
        return target.kind;
    }
  } catch {
    return target.kind;
  }
}

function errorLabel(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const record = error as { code?: unknown; name?: unknown };
    if (typeof record.code === "string" && record.code !== "") return record.code;
    if (typeof record.name === "string" && record.name !== "") return record.name;
  }
  if (typeof error === "string" && error !== "") return error;
  return "unknown";
}

const WRITE_RELEASE_TIMEOUT_MS = 8_000;

let releaseWrite: (() => void) | null = null;
let writeChapterInFlight = false;

async function waitForWriteRelease(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      releaseWrite = null;
      reject(new Error("Fixture write chapter was never released"));
    }, WRITE_RELEASE_TIMEOUT_MS);
    releaseWrite = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

async function releaseWriteChapter(client: PluginClient): Promise<void> {
  if (releaseWrite === null) {
    await client.notifications.show({
      variant: "error",
      message: "Fixture release write chapter refused: no write is waiting",
    });
    return;
  }
  const release = releaseWrite;
  releaseWrite = null;
  release();
}

async function writeChapter(client: PluginClient): Promise<void> {
  if (writeChapterInFlight) {
    await client.notifications.show({
      variant: "error",
      message: "Fixture write chapter refused: another write is already in progress",
    });
    return;
  }
  writeChapterInFlight = true;
  try {
    try {
      await waitForWriteRelease();
    } catch {
      await client.notifications.show({
        variant: "error",
        message: "Fixture write chapter refused: write release timed out",
      });
      return;
    }
    const focused = await client.editor.getContent();
    if (focused.status !== "ok" || focused.entity.kind !== "chapter") {
      await client.notifications.show({
        variant: "error",
        message: "Fixture write chapter refused: no open Chapter",
      });
      return;
    }
    try {
      await client.library.chapters.updateContent({
        chapterId: focused.entity.id,
        content: { html: `${focused.content.html}<p>Plugin wrote this.</p>` },
      });
    } catch (error) {
      await client.notifications.show({
        variant: "error",
        message: `Fixture write chapter refused: ${errorLabel(error)}`,
      });
    }
  } finally {
    writeChapterInFlight = false;
  }
}

async function insertGreeting(client: PluginClient): Promise<void> {
  try {
    await client.editor.insert({ content: { text: "Hello from the Plugin" } });
  } catch (error) {
    await client.notifications.show({
      variant: "error",
      message: `Fixture insert greeting refused: ${errorLabel(error)}`,
    });
  }
}

async function runCommand(client: PluginClient, params: unknown): Promise<null> {
  const { id, target } = (params ?? {}) as { id?: string; target?: CommandTarget };
  if (id === "stamp") {
    const title = await targetTitle(client, target);
    await client.notifications.show({ variant: "info", message: `Fixture stamped ${title}` });
    return null;
  }
  if (id === "stampEntry") {
    if (target === undefined) {
      await client.notifications.show({
        variant: "info",
        message: "Fixture stamped (no target)",
      });
      return null;
    }
    await client.notifications.show({ variant: "info", message: `Fixture stamped ${target.id}` });
    return null;
  }
  if (id === "writeChapter") {
    await writeChapter(client);
    return null;
  }
  if (id === "releaseWriteChapter") {
    await releaseWriteChapter(client);
    return null;
  }
  if (id === "insertGreeting") {
    await insertGreeting(client);
    return null;
  }
  await client.notifications.show({ variant: "info", message: `Fixture ran ${id}` });
  return null;
}

const ITEM_ALPHA: CanvasReferenceSourceRow = {
  id: "alpha",
  title: "Fixture Alpha",
  subtitle: "Fixture subtitle",
};

const ITEM_GONE: CanvasReferenceSourceRow = { id: "gone", title: "Fixture Gone" };

const ITEM_ROWS: readonly CanvasReferenceSourceRow[] = [ITEM_ALPHA, ITEM_GONE];

const ITEM_OPENED_MESSAGE = `Fixture opened ${ITEM_ALPHA.title}`;

function fixtureItemSource(client: PluginClient): CanvasReferenceSourceRequests {
  return {
    list(query) {
      const needle = query.trim().toLocaleLowerCase();
      return ITEM_ROWS.filter((row) => row.title.toLocaleLowerCase().includes(needle));
    },

    resolve(ids) {
      const answers: Record<string, CanvasReferenceSourceResolution> = {};
      for (const id of ids) {
        answers[id] =
          id === ITEM_ALPHA.id
            ? { status: "present", title: ITEM_ALPHA.title, subtitle: ITEM_ALPHA.subtitle }
            : { status: "missing" };
      }
      return answers;
    },

    async open(id) {
      if (id !== ITEM_ALPHA.id) return "missing";
      await client.notifications.show({ variant: "info", message: ITEM_OPENED_MESSAGE });
      return "opened";
    },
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
    pluginClient = client;
    servePluginUi(client, {
      pages: { panel: Panel },
      settingsRows: { about: AboutRow },
      onHostRequest: toolRequests(
        { echo: ({ text }) => String(text) },
        canvasReferenceRequests({ items: fixtureItemSource(client) }, (method, params) => {
          if (method === "health.check") return "pong";
          if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(client, params);
          throw new Error(`No handler for ${method}`);
        })
      ),
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
