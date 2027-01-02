import { connect, mcpManifest, mcpRequest } from "../../../../plugins/maibuk-mcp/test-support";
import { startReader } from "../../../../plugins/maibuk-reader/runtime";
import { readerManifest } from "../../../../plugins/maibuk-reader/test-support";
import { htmlToPlainText } from "@/features/plugins/library";
import { createTestHost } from "@/features/plugins/test-kit";
import type { TestHost } from "@/features/plugins/types";
import { createPluginClient } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import {
  parseMcpBody,
  parseRequestBody,
  toolCallsOf,
  type ChapterState,
  type LibrarySnapshot,
  type WireEntry,
} from "./report";
import { evalLibrary, evalShelf, type EvalTask } from "./tasks";

export const ENDPOINT_PREFIX = "/plugin/maibuk-mcp";

export interface EvalRequest {
  method: string;
  path: string;
  headers: [string, string][];
  body: Uint8Array;
}

export interface EvalAnswerSink {
  head(status: number, headers: [string, string][]): void;
  write(chunk: Uint8Array): void;
  end(): void;
  closed: Promise<void>;
}

export interface EvalLibrary {
  key: string;
  host: TestHost;
  wire: WireEntry[];
  handle(request: EvalRequest, sink: EvalAnswerSink): Promise<void>;
  snapshot(): Promise<LibrarySnapshot>;
  toolsOffered(): Promise<string[]>;
  stop(): Promise<void>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function headerValue(headers: readonly [string, string][], name: string): string | null {
  for (const [key, value] of headers) if (key.toLowerCase() === name) return value;
  return null;
}

function opensStream(method: string, rpcMethod: string | null): boolean {
  return method === "GET" || rpcMethod === "subscriptions/listen";
}

export async function startEvalLibrary(task: EvalTask): Promise<EvalLibrary> {
  const fixture = evalLibrary();
  const { host, key } = await connect({ library: fixture });
  const { required, optional } = mcpManifest().permissions;
  if (task.readOnly === true) {
    host.setGranted([...required, ...optional].filter((name) => name !== "library:write"));
  }
  const readers: TestHost[] = [];
  host.connectPlugins([
    {
      manifest: readerManifest(),
      start() {
        const reader = createTestHost({ manifest: readerManifest(), storage: evalShelf() });
        startReader(createPluginClient(reader.port), servePluginUi);
        readers.push(reader);
        return reader;
      },
    },
  ]);
  const wire: WireEntry[] = [];
  let authorTyped = false;

  function afterExchange(entry: WireEntry): void {
    const typing = task.authorTypes;
    if (typing === undefined || authorTyped || entry.method !== "tools/call") return;
    const [call] = toolCallsOf([entry]);
    const ref = String(call.args.chapter ?? "").trim();
    if (
      call.name === "read_chapter" &&
      !call.isError &&
      ref.length >= 8 &&
      typing.chapterId.startsWith(ref)
    ) {
      authorTyped = true;
      host.setPendingEdit(typing.chapterId, typing.html);
    }
  }

  async function handle(request: EvalRequest, sink: EvalAnswerSink): Promise<void> {
    if (request.path !== ENDPOINT_PREFIX && !request.path.startsWith(`${ENDPOINT_PREFIX}/`)) {
      sink.head(404, []);
      sink.end();
      return;
    }
    const tail = request.path.slice(ENDPOINT_PREFIX.length) || "/";
    const bodyText = decoder.decode(request.body);
    const parsed = parseRequestBody(bodyText);
    const rpcMethod = typeof parsed?.method === "string" ? (parsed.method as string) : null;
    const forwarded = {
      method: request.method,
      path: tail,
      headers: request.headers,
      ...(request.body.length > 0 ? { body: request.body } : {}),
    };

    if (opensStream(request.method, rpcMethod)) {
      const stream = host.endpointStream(forwarded);
      const head = await stream.head;
      sink.head(head.status, head.headers);
      let sent = 0;
      const pump = setInterval(() => {
        const chunks = stream.chunks();
        for (; sent < chunks.length; sent += 1) sink.write(chunks[sent]);
      }, 20);
      await sink.closed;
      clearInterval(pump);
      stream.close();
      wire.push({ method: rpcMethod, request: parsed, response: null, status: head.status });
      return;
    }

    const answer = await host.endpoint(forwarded);
    const text = answer.text();
    sink.head(answer.status, answer.headers);
    if (answer.body.length > 0) sink.write(answer.body);
    sink.end();
    const entry: WireEntry = {
      method: rpcMethod,
      request: parsed,
      response:
        headerValue(answer.headers, "content-type") === null && text === ""
          ? null
          : parseMcpBody(text),
      status: answer.status,
    };
    wire.push(entry);
    afterExchange(entry);
  }

  async function inspectWith(name: string, args: Record<string, unknown>): Promise<any> {
    await mcpRequest(host, key, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "eval-inspector", version: "0.0.0" },
      },
    });
    const answer = await mcpRequest(host, key, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name, arguments: args },
    });
    const result = answer.json?.result;
    if (result === undefined || result.isError === true) {
      throw new Error(`The eval could not read the Library back (${name}): ${answer.text}`);
    }
    return result;
  }

  function inspect(name: string, input: Record<string, unknown>): Promise<any> {
    return inspectWith("call_tool", { name, input });
  }

  async function toolsOffered(): Promise<string[]> {
    const text = String((await inspectWith("list_tools", {})).content?.[0]?.text ?? "");
    return [...text.matchAll(/^- ([^\s:*]+)/gmu)].map((match) => match[1]);
  }

  async function createdNotes(): Promise<LibrarySnapshot["notes"]> {
    const known = (fixture.notes ?? []).map((entry) => entry.id);
    const listing = String((await inspect("list_notes", { limit: 100 })).content?.[0]?.text ?? "");
    const created: LibrarySnapshot["notes"] = [];
    for (const line of listing.split("\n")) {
      const id = /^(\S{8,}) {2}/.exec(line)?.[1];
      if (id === undefined || known.some((entry) => entry.startsWith(id))) continue;
      const read = await inspect("read_note", { note: id, format: "html", length: 50_000 });
      const header = String(read.content?.[0]?.text ?? "");
      const field = (name: string) =>
        header
          .split("\n")
          .find((entry) => entry.startsWith(`${name}: `))
          ?.slice(name.length + 2) ?? "";
      const bookRef = field("Book").split(" ")[0];
      created.push({
        id,
        bookId:
          bookRef === "Unfiled"
            ? null
            : ((fixture.books ?? []).find((book) => book.id.startsWith(bookRef))?.id ?? null),
        title: /^Note \S+: (.*)$/m.exec(header)?.[1] ?? "",
        tags: field("Tags") === "none" ? [] : field("Tags").split(", "),
        html: String(read.content?.[1]?.text ?? ""),
      });
    }
    return created;
  }

  async function snapshot(): Promise<LibrarySnapshot> {
    const fixtureChapterIds = (fixture.chapters ?? []).map((entry) => entry.id);
    const chapters: ChapterState[] = [];
    for (const book of fixture.books ?? []) {
      const listing = String(
        (await inspect("get_book", { book: book.id })).content?.[0]?.text ?? ""
      );
      for (const line of listing.split("\n")) {
        const match = /^(\d+)\. (\S+) {2}(.*) {2}\d+ words$/.exec(line);
        if (match === null) continue;
        const [, position, shortId, title] = match;
        const read = await inspect("read_chapter", {
          chapter: shortId,
          format: "html",
          length: 50_000,
        });
        const html = String(read.content?.[1]?.text ?? "");
        chapters.push({
          bookId: book.id,
          position: Number(position),
          id: fixtureChapterIds.find((id) => id.startsWith(shortId)) ?? shortId,
          title,
          html,
          text: htmlToPlainText(html),
        });
      }
    }
    return {
      books: (fixture.books ?? []).map(({ id, title, authorName, genre, status }) => ({
        id,
        title,
        authorName,
        genre,
        status,
      })),
      chapters,
      notes: [
        ...(fixture.notes ?? []).map((entry) => ({
          id: entry.id,
          bookId: entry.bookId,
          title: entry.title,
          tags: [...entry.tags],
          html: entry.content?.html ?? "",
        })),
        ...(await createdNotes()),
      ],
      checkpoints: host.checkpoints.map(({ bookId, label }) => ({ bookId, label })),
    };
  }

  return {
    key,
    host,
    wire,
    handle,
    snapshot,
    toolsOffered,
    async stop() {
      await host.stop();
      await Promise.all(readers.map((reader) => reader.stop()));
    },
  };
}

export function bodyOf(text: string): Uint8Array {
  return encoder.encode(text);
}
