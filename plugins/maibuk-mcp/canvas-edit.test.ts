// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginApiError, type PluginClient } from "@/plugin-sdk";
import { activityEntries } from "./activity";
import { editCanvas, type EditCanvasArgs } from "./canvas-edit";
import { CONNECTION_WRITE_MS } from "./plugin";
import { connect, mcpRequest, type McpAnswer } from "./test-support";

const START = Date.UTC(2026, 9, 20, 9, 0, 0);
const UPDATED_AT = Date.UTC(2026, 5, 4, 3, 2, 1);
const TOKEN = new Date(UPDATED_AT).toISOString();
const SENTINEL_TEXT = "ZEBRA-CANVAS-EDIT-TEXT";
const SENTINEL_HTML = "ZEBRA-CANVAS-EDIT-HTML";
const SENTINEL_TITLE = "ZEBRA-CANVAS-EDIT-TITLE";

type ToolResult = Awaited<ReturnType<typeof editCanvas>>;

function initializeBody(id: unknown = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "mcp-test", version: "0.0.0" },
    },
  };
}

function initializeFrom(name: string, id: unknown = 1) {
  const body = initializeBody(id);
  body.params.clientInfo.name = name;
  return body;
}

function toolsListBody(id: unknown = 2) {
  return { jsonrpc: "2.0", id, method: "tools/list", params: {} };
}

function toolsCall(name: string, args: unknown, id: unknown = 2) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } };
}

async function mcpToolNames(host: any, key: string): Promise<string[]> {
  const listed = await mcpRequest(host, key, toolsListBody());
  return listed.json.result.tools.map((tool: any) => tool.name);
}

function textOf(result: ToolResult): string {
  return result.content
    .map((block: any) => (typeof block.text === "string" ? block.text : ""))
    .join("\n");
}

function lastEditedOf(text: string): string {
  const line = text.split("\n").find((entry) => entry.startsWith("Last Edited: "));
  if (line === undefined) throw new Error(`No Last Edited line in ${JSON.stringify(text)}`);
  return line;
}

function lastEditedValueOf(text: string): string {
  return lastEditedOf(text).slice("Last Edited: ".length);
}

async function refusalOf(resultPromise: Promise<ToolResult>): Promise<string> {
  const result = await resultPromise;
  expect(result.isError).toBe(true);
  return textOf(result);
}

function isMcpError(answer: McpAnswer): boolean {
  return answer.json?.result?.isError === true || answer.json?.error !== undefined;
}

function makeCanvas(overrides: Record<string, unknown> = {}) {
  return {
    id: "canvasalpha1",
    bookId: null,
    title: "Plot Board",
    updatedAt: UPDATED_AT,
    nodes: [
      {
        id: "textnode01",
        kind: "text" as const,
        position: { x: 10, y: 20 },
        locked: false,
        text: "Opening beat",
        html: "<p>Opening beat</p>",
        width: 300,
      },
      {
        id: "labelnode1",
        kind: "label" as const,
        position: { x: 30, y: 40 },
        locked: false,
        text: "Act One",
        font: "Inter",
        size: 16,
        weight: "bold" as const,
        align: "left" as const,
        sizing: "auto" as const,
        width: 220,
        bend: 0,
        rotation: 0,
      },
      {
        id: "refnode001",
        kind: "reference" as const,
        position: { x: 50, y: 60 },
        locked: false,
        source: "book",
        targetId: "bookalpha1",
        label: "The Book",
      },
      {
        id: "imgnode001",
        kind: "image" as const,
        position: { x: 70, y: 80 },
        locked: false,
        width: 120,
        height: 90,
        alt: "Map sketch",
        fileName: "map.png",
        src: "data:image/png;base64,AAAA",
      },
      {
        id: "widgetnode1",
        kind: "widget" as const,
        position: { x: 90, y: 100 },
        locked: false,
        html: "<script>alert('widget')</script>",
        width: 320,
        height: 200,
        live: true,
        permissions: {
          network: false,
          forms: true,
          modals: false,
          popups: false,
          downloads: false,
        },
      },
    ],
    edges: [
      {
        id: "edge000001",
        source: "textnode01",
        target: "imgnode001",
        label: "Links to map",
        directed: true,
        color: "#123456",
        width: 2,
        lineStyle: "dashed",
      },
    ],
    ...overrides,
  };
}

function lockedCanvas() {
  const canvas = makeCanvas();
  canvas.nodes[0] = { ...canvas.nodes[0], locked: true };
  return canvas;
}

function textNode(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    kind: "text" as const,
    position: { x: 0, y: 0 },
    locked: false,
    text: "short",
    html: "<p>short</p>",
    width: 280,
    ...overrides,
  };
}

function stubCanvas(canvas: unknown) {
  const doc: any = structuredClone(canvas);
  let nodeCounter = 0;
  let edgeCounter = 0;
  let tick = 0;

  const bump = () => {
    tick += 1;
    doc.updatedAt = UPDATED_AT + tick * 1000;
    return doc.updatedAt;
  };

  const nodes = {
    add: vi.fn(async (input: any) => {
      nodeCounter += 1;
      const id = `newnode000${nodeCounter}`;
      const node: any = {
        id,
        kind: input.kind,
        position: input.position,
        locked: false,
      };
      if (input.kind === "text") {
        node.text = input.content?.text ?? "";
        node.html = input.content?.html ?? "";
        node.textColor = input.textColor;
        node.backgroundColor = input.backgroundColor;
        node.width = input.width;
      } else if (input.kind === "label") {
        node.text = input.text;
        node.font = input.font ?? "Inter";
        node.size = input.size ?? 16;
        node.weight = input.weight ?? "normal";
        node.align = input.align ?? "center";
        node.sizing = input.sizing ?? "auto";
        node.width = input.width ?? 220;
        node.bend = input.bend ?? 0;
        node.rotation = input.rotation ?? 0;
      }
      doc.nodes.push(node);
      return { id, updatedAt: bump() };
    }),
    update: vi.fn(async (input: any) => {
      const node = doc.nodes.find((entry: any) => entry.id === input.nodeId);
      if (node !== undefined) Object.assign(node, input.patch);
      return { id: input.nodeId, updatedAt: bump() };
    }),
    remove: vi.fn(async (input: any) => {
      doc.nodes = doc.nodes.filter((entry: any) => entry.id !== input.nodeId);
      doc.edges = doc.edges.filter(
        (edge: any) => edge.source !== input.nodeId && edge.target !== input.nodeId
      );
      return { id: input.nodeId, updatedAt: bump() };
    }),
  };

  const edges = {
    add: vi.fn(async (input: any) => {
      edgeCounter += 1;
      const id = `newedge000${edgeCounter}`;
      doc.edges.push({
        id,
        source: input.source,
        target: input.target,
        sourceHandle: input.sourceHandle,
        targetHandle: input.targetHandle,
        label: input.label,
        directed: input.directed,
        color: input.color,
        width: input.width,
        lineStyle: input.lineStyle,
      });
      return { id, updatedAt: bump() };
    }),
    update: vi.fn(async (input: any) => {
      const edge = doc.edges.find((entry: any) => entry.id === input.edgeId);
      if (edge !== undefined) Object.assign(edge, input.patch);
      return { id: input.edgeId, updatedAt: bump() };
    }),
    remove: vi.fn(async (input: any) => {
      doc.edges = doc.edges.filter((entry: any) => entry.id !== input.edgeId);
      return { id: input.edgeId, updatedAt: bump() };
    }),
  };

  const list = vi.fn(async () => [
    { id: doc.id, bookId: doc.bookId, title: doc.title, updatedAt: doc.updatedAt },
  ]);
  const get = vi.fn(async ({ canvasId }: { canvasId: string }) =>
    canvasId === doc.id ? structuredClone(doc) : null
  );

  const client = { library: { canvases: { list, get, nodes, edges } } } as unknown as PluginClient;
  return { client, doc: () => doc, list, get, nodes, edges };
}

function conflictError(message = "Canvas canvasalpha1 changed since it was read") {
  return new PluginApiError({ code: "conflict", message });
}

function freezeClock(at: number): void {
  vi.useFakeTimers({
    now: at,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
}

function storedEntries(storage: Map<string, unknown>): unknown[] {
  const value = storage.get("activity");
  return Array.isArray(value) ? value : [];
}

async function untilStored(storage: Map<string, unknown>, count: number): Promise<void> {
  for (let turn = 0; turn < 100 && storedEntries(storage).length !== count; turn += 1) {
    await vi.advanceTimersByTimeAsync(0);
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (storedEntries(storage).length !== count) {
    throw new Error("The Plugin's Activity log was not stored");
  }
}

describe("edit_canvas nodes", () => {
  it("adds a Text Box from text and returns the new id and Last Edited", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "text",
      text: "New scene",
      textColor: "#111111",
      backgroundColor: "#eeeeee",
      width: 260,
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Added Text Box newnode0");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.nodes.add).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      position: { x: 10, y: 340 },
      kind: "text",
      content: { text: "New scene" },
      textColor: "#111111",
      backgroundColor: "#eeeeee",
      width: 260,
    });
  });

  it("adds a Text Box from html", async () => {
    const stub = stubCanvas(makeCanvas({ nodes: [], edges: [] }));
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "text",
      html: "<p>From HTML</p>",
    });

    expect(result.isError).toBeUndefined();
    expect(stub.nodes.add).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      position: { x: 0, y: 0 },
      kind: "text",
      content: { html: "<p>From HTML</p>" },
    });
  });

  it("adds a Canvas Label with all of its fields", async () => {
    const stub = stubCanvas(makeCanvas({ nodes: [], edges: [] }));
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "Chapter Two",
      font: "Georgia",
      size: 22,
      color: "#000000",
      weight: "bold",
      align: "center",
      sizing: "fixed",
      width: 240,
      bend: 5,
      rotation: 15,
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Added Canvas Label newnode0");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.nodes.add).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      position: { x: 0, y: 0 },
      kind: "label",
      text: "Chapter Two",
      font: "Georgia",
      size: 22,
      color: "#000000",
      weight: "bold",
      align: "center",
      sizing: "fixed",
      width: 240,
      bend: 5,
      rotation: 15,
    });
  });

  it("updates a Text Box's colors and width", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      textColor: "#abcdef",
      backgroundColor: "#123123",
      width: 280,
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Updated Text Box textnode");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: {
        kind: "text",
        textColor: "#abcdef",
        backgroundColor: "#123123",
        width: 280,
      },
    });
  });

  it("updates a Text Box's content as text or html, and refuses both", async () => {
    const textStub = stubCanvas(makeCanvas());
    const textResult = await editCanvas(textStub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      text: "Replacement",
    });
    expect(textResult.isError).toBeUndefined();
    expect(textStub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: { kind: "text", content: { text: "Replacement" } },
    });

    const htmlStub = stubCanvas(makeCanvas());
    const htmlResult = await editCanvas(htmlStub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      html: "<p>Replacement</p>",
    });
    expect(htmlResult.isError).toBeUndefined();
    expect(htmlStub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: { kind: "text", content: { html: "<p>Replacement</p>" } },
    });

    const bothStub = stubCanvas(makeCanvas());
    const both = await refusalOf(
      editCanvas(bothStub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
        text: "One",
        html: "<p>Two</p>",
      })
    );
    expect(both).toContain("not both");
    expect(bothStub.nodes.update).not.toHaveBeenCalled();
  });

  it("adds a node only from text or html, not both, and not neither", async () => {
    const bothStub = stubCanvas(makeCanvas());
    const both = await refusalOf(
      editCanvas(bothStub.client, {
        canvas: "canvasalpha1",
        action: "add_node",
        expectedLastEdited: TOKEN,
        kind: "text",
        text: "One",
        html: "<p>Two</p>",
      })
    );
    expect(both).toContain("not both");
    expect(bothStub.nodes.add).not.toHaveBeenCalled();

    const neitherStub = stubCanvas(makeCanvas());
    const neither = await refusalOf(
      editCanvas(neitherStub.client, {
        canvas: "canvasalpha1",
        action: "add_node",
        expectedLastEdited: TOKEN,
        kind: "text",
      })
    );
    expect(neither).toContain("text or html");
    expect(neitherStub.nodes.add).not.toHaveBeenCalled();
  });

  it("updates a Canvas Label with all of its fields", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "labelnod",
      text: "Act Two",
      font: "Georgia",
      size: 18,
      color: "#222222",
      weight: "normal",
      align: "right",
      sizing: "fixed",
      width: 200,
      bend: 3,
      rotation: 45,
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Updated Canvas Label labelnod");
    expect(stub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "labelnode1",
      patch: {
        kind: "label",
        text: "Act Two",
        font: "Georgia",
        size: 18,
        color: "#222222",
        weight: "normal",
        align: "right",
        sizing: "fixed",
        width: 200,
        bend: 3,
        rotation: 45,
      },
    });
  });

  it("moves a Text Box with both x and y", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      x: 100,
      y: 200,
    });

    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toContain("Updated Text Box textnode");
    expect(stub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: { kind: "text", position: { x: 100, y: 200 } },
    });
  });

  it("moves a Text Box with one axis and keeps the other from the node", async () => {
    const xStub = stubCanvas(makeCanvas());
    const xResult = await editCanvas(xStub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      x: 50,
    });
    expect(xResult.isError).toBeUndefined();
    expect(xStub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: { kind: "text", position: { x: 50, y: 20 } },
    });

    const yStub = stubCanvas(makeCanvas());
    const yResult = await editCanvas(yStub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
      y: 70,
    });
    expect(yResult.isError).toBeUndefined();
    expect(yStub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
      patch: { kind: "text", position: { x: 10, y: 70 } },
    });
  });

  it("moves a Canvas Label with one axis and counts the move as a change", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: TOKEN,
      node: "labelnod",
      y: 90,
    });

    expect(result.isError).toBeUndefined();
    expect(stub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "labelnode1",
      patch: { kind: "label", position: { x: 30, y: 90 } },
    });
  });

  it("refuses an update kind that differs from the existing node", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
        kind: "label",
        text: "Wrong kind",
      })
    );
    expect(error).toContain("textnode");
    expect(error).toContain("text");
    expect(error).toContain("label");
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });

  it("removes a Text Box and a Canvas Label with their short ids", async () => {
    const textStub = stubCanvas(makeCanvas());
    const textResult = await editCanvas(textStub.client, {
      canvas: "canvasalpha1",
      action: "remove_node",
      expectedLastEdited: TOKEN,
      node: "textnode",
    });
    expect(textResult.isError).toBeUndefined();
    const text = textOf(textResult);
    expect(text).toContain("Removed Text Box textnode");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(textStub.nodes.remove).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "textnode01",
    });

    const labelStub = stubCanvas(makeCanvas());
    const labelResult = await editCanvas(labelStub.client, {
      canvas: "canvasalpha1",
      action: "remove_node",
      expectedLastEdited: TOKEN,
      node: "labelnod",
    });
    expect(labelResult.isError).toBeUndefined();
    expect(textOf(labelResult)).toContain("Removed Canvas Label labelnod");
    expect(labelStub.nodes.remove).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      nodeId: "labelnode1",
    });
  });

  it("refuses kinds not supported yet with a plain message", async () => {
    const addStub = stubCanvas(makeCanvas());
    const addError = await refusalOf(
      editCanvas(addStub.client, {
        canvas: "canvasalpha1",
        action: "add_node",
        expectedLastEdited: TOKEN,
        kind: "reference",
        text: "Not supported",
      })
    );
    expect(addError).toContain("reference");
    expect(addError).toContain("not supported");
    expect(addStub.nodes.add).not.toHaveBeenCalled();

    const updateStub = stubCanvas(makeCanvas());
    const updateError = await refusalOf(
      editCanvas(updateStub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "refnode0",
        label: "New label",
      })
    );
    expect(updateError).toContain("reference");
    expect(updateError).toContain("not supported");
    expect(updateStub.nodes.update).not.toHaveBeenCalled();

    const removeStub = stubCanvas(makeCanvas());
    const removeError = await refusalOf(
      editCanvas(removeStub.client, {
        canvas: "canvasalpha1",
        action: "remove_node",
        expectedLastEdited: TOKEN,
        node: "refnode0",
      })
    );
    expect(removeError).toContain("reference");
    expect(removeError).toContain("not supported");
    expect(removeStub.nodes.remove).not.toHaveBeenCalled();
  });

  it("refuses Text Box find, replace, and append until they are available", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
        find: "Opening",
        replace: "Closing",
      })
    );
    expect(error).toContain("not available yet");
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });
});

describe("edit_canvas connections", () => {
  it("adds a Connection and returns the new id and Last Edited", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_connection",
      expectedLastEdited: TOKEN,
      from: "textnode",
      to: "labelnod",
      sourceHandle: "right",
      targetHandle: "left",
      label: "flows to",
      directed: true,
      color: "#ff0000",
      thickness: 4,
      lineStyle: "dotted",
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Added Connection newedge0");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.edges.add).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      source: "textnode01",
      target: "labelnode1",
      sourceHandle: "right",
      targetHandle: "left",
      label: "flows to",
      directed: true,
      color: "#ff0000",
      width: 4,
      lineStyle: "dotted",
    });
  });

  it("requires from and to on add_connection", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "add_connection",
        expectedLastEdited: TOKEN,
        from: "textnode",
      })
    );
    expect(error).toContain("from and to");
    expect(stub.edges.add).not.toHaveBeenCalled();
  });

  it("updates a Connection with only the given fields", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_connection",
      expectedLastEdited: TOKEN,
      connection: "edge0000",
      from: "labelnod",
      label: "Back to the label",
      thickness: 6,
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Updated Connection edge0000");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.edges.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      edgeId: "edge000001",
      patch: { source: "labelnode1", label: "Back to the label", width: 6 },
    });
  });

  it("removes a Connection and returns Last Edited", async () => {
    const stub = stubCanvas(makeCanvas());
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "remove_connection",
      expectedLastEdited: TOKEN,
      connection: "edge0000",
    });

    expect(result.isError).toBeUndefined();
    const text = textOf(result);
    expect(text).toContain("Removed Connection edge0000");
    expect(lastEditedOf(text)).toBe(`Last Edited: ${new Date(UPDATED_AT + 1000).toISOString()}`);
    expect(stub.edges.remove).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT,
      edgeId: "edge000001",
    });
  });
});

describe("edit_canvas expectedLastEdited", () => {
  it("chains a second edit with the Last Edited returned by the first", async () => {
    const stub = stubCanvas(makeCanvas());
    const added = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "text",
      text: "First",
    });
    expect(added.isError).toBeUndefined();
    const firstToken = lastEditedValueOf(textOf(added));
    expect(firstToken).toBe(new Date(UPDATED_AT + 1000).toISOString());
    expect(textOf(added)).toContain("Added Text Box newnode0");

    const updated = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "update_node",
      expectedLastEdited: firstToken,
      node: "newnode0",
      text: "Second",
    });
    expect(updated.isError).toBeUndefined();
    expect(stub.nodes.update).toHaveBeenCalledWith({
      canvasId: "canvasalpha1",
      expectedUpdatedAt: UPDATED_AT + 1000,
      nodeId: "newnode0001",
      patch: { kind: "text", content: { text: "Second" } },
    });
    expect(lastEditedValueOf(textOf(updated))).toBe(new Date(UPDATED_AT + 2000).toISOString());
  });

  it("refuses a missing expectedLastEdited and writes nothing", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "add_node",
        kind: "text",
        text: "No token",
      })
    );
    expect(error).toContain("call read_canvas");
    expect(stub.nodes.add).not.toHaveBeenCalled();
  });

  it.each([
    "not-a-date",
    "2026-06-04",
  ])("refuses an unparseable expectedLastEdited %s and writes nothing", async (token) => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "add_node",
        expectedLastEdited: token,
        kind: "text",
        text: "Bad token",
      })
    );
    expect(error).toContain("call read_canvas");
    expect(stub.nodes.add).not.toHaveBeenCalled();
  });

  it("refuses a stale expectedLastEdited with changedSinceMessage and writes nothing", async () => {
    const stub = stubCanvas(makeCanvas());
    const stale = new Date(UPDATED_AT - 5000).toISOString();
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: stale,
        node: "textnode",
        textColor: "#000000",
      })
    );
    expect(error).toBe(
      `The Canvas changed since you read it (Last Edited is now ${TOKEN}); call read_canvas again and redo the change.`
    );
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });

  const conflictCases: Array<{
    name: string;
    args: EditCanvasArgs;
    reject: (stub: ReturnType<typeof stubCanvas>) => void;
  }> = [
    {
      name: "add_node",
      args: { action: "add_node", kind: "text", text: "Conflict" },
      reject: (stub) => stub.nodes.add.mockRejectedValueOnce(conflictError()),
    },
    {
      name: "update_node",
      args: { action: "update_node", node: "textnode", textColor: "#000000" },
      reject: (stub) => stub.nodes.update.mockRejectedValueOnce(conflictError()),
    },
    {
      name: "remove_node",
      args: { action: "remove_node", node: "textnode" },
      reject: (stub) => stub.nodes.remove.mockRejectedValueOnce(conflictError()),
    },
    {
      name: "add_connection",
      args: { action: "add_connection", from: "textnode", to: "labelnod" },
      reject: (stub) => stub.edges.add.mockRejectedValueOnce(conflictError()),
    },
    {
      name: "update_connection",
      args: { action: "update_connection", connection: "edge0000", label: "Conflict" },
      reject: (stub) => stub.edges.update.mockRejectedValueOnce(conflictError()),
    },
    {
      name: "remove_connection",
      args: { action: "remove_connection", connection: "edge0000" },
      reject: (stub) => stub.edges.remove.mockRejectedValueOnce(conflictError()),
    },
  ];

  it.each(conflictCases)("refuses a host conflict on $name and writes nothing", async ({
    args,
    reject,
  }) => {
    const stub = stubCanvas(makeCanvas());
    reject(stub);
    const before = JSON.stringify(stub.doc());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        expectedLastEdited: TOKEN,
        ...args,
      })
    );
    expect(error).toBe(
      `The Canvas changed since you read it (Last Edited is now ${TOKEN}); call read_canvas again and redo the change.`
    );
    expect(JSON.stringify(stub.doc())).toBe(before);
  });
});

describe("edit_canvas locked nodes", () => {
  it("refuses update_node on a locked node and tells the Agent to call read_canvas again", async () => {
    const stub = stubCanvas(lockedCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
        textColor: "#000000",
      })
    );
    expect(error).toContain("textnode");
    expect(error).toContain("locked");
    expect(error).toContain("call read_canvas again");
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });

  it("refuses remove_node on a locked node and tells the Agent to call read_canvas again", async () => {
    const stub = stubCanvas(lockedCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "remove_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
      })
    );
    expect(error).toContain("textnode");
    expect(error).toContain("locked");
    expect(error).toContain("call read_canvas again");
    expect(stub.nodes.remove).not.toHaveBeenCalled();
  });

  it("refuses a host locked conflict on a node write the same way", async () => {
    const stub = stubCanvas(makeCanvas());
    stub.nodes.update.mockRejectedValueOnce(conflictError("Node textnode01 is locked"));
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "textnode",
        textColor: "#000000",
      })
    );
    expect(error).toContain("textnode");
    expect(error).toContain("locked");
    expect(error).toContain("call read_canvas again");
  });
});

describe("edit_canvas placement", () => {
  function placementCanvas() {
    return makeCanvas({
      nodes: [
        textNode("textnode01", { position: { x: 100, y: 50 }, width: 280 }),
        {
          id: "labelnode1",
          kind: "label" as const,
          position: { x: 40, y: 200 },
          locked: false,
          text: "Act",
          font: "Inter",
          size: 20,
          weight: "normal" as const,
          align: "left" as const,
          sizing: "auto" as const,
          width: 200,
          bend: 0,
          rotation: 0,
        },
        {
          id: "refnode001",
          kind: "reference" as const,
          position: { x: 200, y: 10 },
          locked: false,
          source: "book",
          targetId: "bookalpha1",
        },
        {
          id: "imgnode001",
          kind: "image" as const,
          position: { x: 0, y: 100 },
          locked: false,
          width: 100,
          height: 80,
        },
        {
          id: "widgetnode1",
          kind: "widget" as const,
          position: { x: 50, y: 0 },
          locked: false,
          html: "<p>Widget</p>",
          width: 100,
          height: 30,
          live: false,
          permissions: {
            network: false,
            forms: false,
            modals: false,
            popups: false,
            downloads: false,
          },
        },
      ],
      edges: [],
    });
  }

  it("places omitted x and y below the lowest node, left-aligned and without overlap", async () => {
    const canvas = placementCanvas();
    const stub = stubCanvas(canvas);
    const result = await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "New label",
    });
    expect(result.isError).toBeUndefined();

    const input = stub.nodes.add.mock.calls[0]?.[0];
    expect(input.position).toEqual({ x: 0, y: 280 });
    const lowestBottom = Math.max(
      ...canvas.nodes.map((node: any) => {
        if (node.kind === "image" || node.kind === "widget") return node.position.y + node.height;
        if (node.kind === "label") return node.position.y + node.size * 2;
        if (node.kind === "reference") return node.position.y + 160;
        return node.position.y + 48 + 24;
      })
    );
    expect(input.position.y).toBeGreaterThanOrEqual(lowestBottom);
    expect(input.position.x).toBe(Math.min(...canvas.nodes.map((node: any) => node.position.x)));
  });

  it("places at 0,0 on an empty Canvas", async () => {
    const stub = stubCanvas(makeCanvas({ nodes: [], edges: [] }));
    await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "text",
      text: "First",
    });
    expect(stub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 0, y: 0 });
  });

  it("uses given x and y as given, independently", async () => {
    const bothStub = stubCanvas(makeCanvas({ nodes: [], edges: [] }));
    await editCanvas(bothStub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "Given both",
      x: 12.5,
      y: 33,
    });
    expect(bothStub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 12.5, y: 33 });

    const xStub = stubCanvas(placementCanvas());
    await editCanvas(xStub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "Given x",
      x: 12.5,
    });
    expect(xStub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 12.5, y: 280 });

    const yStub = stubCanvas(placementCanvas());
    await editCanvas(yStub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "Given y",
      y: 33,
    });
    expect(yStub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 0, y: 33 });
  });

  it("wraps a Text Box line at the width when estimating height", async () => {
    const stub = stubCanvas(
      makeCanvas({
        nodes: [textNode("textnode01", { width: 80, text: "a".repeat(21) })],
        edges: [],
      })
    );
    await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "After wrapped text",
    });
    expect(stub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 0, y: 160 });
  });

  it("counts newline-separated Text Box lines when estimating height", async () => {
    const stub = stubCanvas(
      makeCanvas({
        nodes: [textNode("textnode01", { width: 280, text: "a\nb" })],
        edges: [],
      })
    );
    await editCanvas(stub.client, {
      canvas: "canvasalpha1",
      action: "add_node",
      expectedLastEdited: TOKEN,
      kind: "label",
      text: "After two lines",
    });
    expect(stub.nodes.add.mock.calls[0]?.[0].position).toEqual({ x: 0, y: 136 });
  });
});

describe("edit_canvas short ids", () => {
  it("refuses an unknown node short id", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "zzzzzzzz",
        textColor: "#000000",
      })
    );
    expect(error).toContain("No Node has the id zzzzzzzz");
    expect(error).toContain("read_canvas");
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });

  it("refuses an unknown connection short id", async () => {
    const stub = stubCanvas(makeCanvas());
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "remove_connection",
        expectedLastEdited: TOKEN,
        connection: "zzzzzzzz",
      })
    );
    expect(error).toContain("No Connection has the id zzzzzzzz");
    expect(error).toContain("read_canvas");
    expect(stub.edges.remove).not.toHaveBeenCalled();
  });

  it("refuses an ambiguous node short id and lists the candidates", async () => {
    const canvas = makeCanvas({
      nodes: [
        textNode("sharedprefix1a", { position: { x: 1, y: 2 } }),
        textNode("sharedprefix1b", { position: { x: 3, y: 4 } }),
      ],
      edges: [],
    });
    const stub = stubCanvas(canvas);
    const error = await refusalOf(
      editCanvas(stub.client, {
        canvas: "canvasalpha1",
        action: "update_node",
        expectedLastEdited: TOKEN,
        node: "sharedpr",
        textColor: "#000000",
      })
    );
    expect(error).toContain("matches several Nodes");
    expect(error).toContain("sharedprefix1a");
    expect(error).toContain("sharedprefix1b");
    expect(stub.nodes.update).not.toHaveBeenCalled();
  });
});

describe("edit_canvas tool", () => {
  it("warns that remove_node is permanent and Version history cannot roll it back", async () => {
    const { host, key } = await connect();
    try {
      const listed = await mcpRequest(host, key, toolsListBody());
      const tool = listed.json.result.tools.find((entry: any) => entry.name === "edit_canvas");
      expect(tool).toBeDefined();
      const description = tool.description as string;
      expect(description).toContain("remove_node");
      expect(description).toContain("permanent");
      expect(description).toContain("nothing restores");
      expect(description).toContain("Version history");
      expect(description).not.toContain("\u2014");
      expect(tool.annotations).toEqual({
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      });
    } finally {
      await host.stop();
    }
  });

  it("lists edit_canvas for a write Agent and omits it for a read-only Agent", async () => {
    const { host, key } = await connect();
    try {
      expect(await mcpToolNames(host, key)).toContain("edit_canvas");
      host.setGranted(["serve", "library:read"]);
      await vi.waitFor(async () => {
        const names = await mcpToolNames(host, key);
        expect(names).toContain("read_canvas");
        expect(names).not.toContain("edit_canvas");
      });
    } finally {
      await host.stop();
    }
  });

  it("records only the tool, Canvas ref, and result in the Activity log", async () => {
    const canvases = [
      makeCanvas({
        title: SENTINEL_TITLE,
        nodes: [
          {
            id: "textnode01",
            kind: "text" as const,
            position: { x: 1, y: 2 },
            locked: false,
            text: SENTINEL_TEXT,
            html: `<p>${SENTINEL_TEXT}</p>`,
          },
        ],
        edges: [],
      }),
    ];
    const { host, storage, key } = await connect({ library: { canvases } as any });
    try {
      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));
      const answer = await mcpRequest(
        host,
        key,
        toolsCall(
          "edit_canvas",
          {
            canvas: "canvasalpha1",
            action: "add_node",
            kind: "text",
            text: SENTINEL_TEXT,
            html: SENTINEL_HTML,
          },
          2
        )
      );
      expect(isMcpError(answer)).toBe(true);
      expect(activityEntries()).toEqual([
        {
          at: START,
          agent: "Claude Code",
          tool: "edit_canvas",
          item: "canvasalpha1",
          result: "error",
        },
      ]);

      await vi.advanceTimersByTimeAsync(CONNECTION_WRITE_MS);
      await untilStored(storage, 1);
      for (const serialized of [
        JSON.stringify(activityEntries()),
        JSON.stringify(storedEntries(storage)),
      ]) {
        expect(serialized).toContain("canvasalpha1");
        expect(serialized).toContain("edit_canvas");
        expect(serialized).not.toContain(SENTINEL_TEXT);
        expect(serialized).not.toContain(SENTINEL_HTML);
        expect(serialized).not.toContain(SENTINEL_TITLE);
        expect(serialized).not.toContain("data:image");
        expect(serialized).not.toContain("base64");
      }
    } finally {
      await host.stop();
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
});
