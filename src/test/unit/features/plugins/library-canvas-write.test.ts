// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasNode } from "@/features/canvas/types";
import { isValidCanvasNode, parseCanvasDoc } from "@/features/canvas/serialization";
import {
  isEntityChange,
  onChange,
  resetChangeFeedForTests,
  type Change,
} from "@/features/sync/change-feed";
import {
  registerPendingEditsFlush,
  resetPendingEditsForTests,
} from "@/features/sync/pending-edits";
import { getTombstone } from "@/features/sync/tombstones";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";

const { mockGetDatabase, mockEncodeCanvasImage } = vi.hoisted(() => ({
  mockGetDatabase: vi.fn(),
  mockEncodeCanvasImage: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ getDatabase: mockGetDatabase }));
vi.mock("@/features/canvas/encodeCanvasImage", () => ({
  encodeCanvasImage: mockEncodeCanvasImage,
}));

const {
  addPluginCanvasEdge,
  addPluginCanvasNode,
  createPluginCanvas,
  deletePluginCanvas,
  getPluginCanvas,
  removePluginCanvasEdge,
  removePluginCanvasNode,
  updatePluginCanvas,
  updatePluginCanvasEdge,
  updatePluginCanvasNode,
} = await import("@/features/plugins/library");

function seedDoc(): string {
  return JSON.stringify({
    schemaVersion: 7,
    nodes: [
      {
        id: "text-node",
        kind: "text",
        position: { x: 10, y: 20 },
        html: "<p>Old</p>",
        textColor: "#111111",
        backgroundColor: "#222222",
        width: 300,
      },
      {
        id: "reference-node",
        kind: "reference",
        position: { x: 30, y: 40 },
        source: "note",
        targetId: "n1",
        label: "Old Label",
      },
      {
        id: "image-node",
        kind: "image",
        position: { x: 50, y: 60 },
        src: "data:image/png;base64,OLD",
        width: 4,
        height: 3,
        alt: "Old Alt",
        fileName: "old.png",
      },
      {
        id: "label-node",
        kind: "label",
        position: { x: 70, y: 80 },
        text: "Old",
        font: "Georgia",
        size: 32,
        color: "#333333",
        weight: "normal",
        align: "center",
        sizing: "auto",
        width: 240,
        bend: 0,
        rotation: 0,
      },
      {
        id: "widget-node",
        kind: "widget",
        position: { x: 90, y: 100 },
        html: "<p>old</p>",
        width: 320,
        height: 240,
        live: false,
        permissions: {
          network: false,
          forms: false,
          modals: false,
          popups: false,
          downloads: false,
        },
        storage: {},
      },
      {
        id: "locked-node",
        kind: "text",
        position: { x: 110, y: 120 },
        html: "<p>locked</p>",
        locked: true,
      },
    ],
    edges: [
      {
        id: "e1",
        source: "text-node",
        target: "reference-node",
        label: "See",
        directed: true,
        color: "#ef4444",
        width: 4,
        lineStyle: "dashed",
      },
      { id: "e2", source: "label-node", target: "text-node" },
    ],
    strokes: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  });
}

describe("Plugin Library Canvas writes", () => {
  let testDb: DatabaseAdapter;
  let changes: Change[];

  async function canvasUpdatedAt(): Promise<number> {
    return (await getPluginCanvas("cv1"))?.updatedAt ?? 0;
  }

  async function storedNode(nodeId: string): Promise<CanvasNode | undefined> {
    const rows = await testDb.select<{ doc: string }[]>(
      "SELECT doc FROM canvases WHERE id = 'cv1'"
    );
    const doc = parseCanvasDoc(rows[0]?.doc ?? null).doc;
    return doc.nodes.find((node) => node.id === nodeId);
  }

  beforeEach(async () => {
    testDb = await createTestDatabase();
    mockGetDatabase.mockReset();
    mockGetDatabase.mockResolvedValue(testDb);
    resetChangeFeedForTests();
    resetPendingEditsForTests();
    changes = [];
    onChange((signal) => {
      if (isEntityChange(signal)) changes.push(signal);
    });
    mockEncodeCanvasImage.mockReset();
    mockEncodeCanvasImage.mockResolvedValue({
      src: "data:image/png;base64,AAAA",
      width: 4,
      height: 3,
    });
    await testDb.execute(
      `INSERT INTO canvases (id, title, doc, pinned, "order", created_at, updated_at, content_updated_at)
       VALUES ('cv1', 'Board', ?, 0, 0, 100, 5000, 5000)`,
      [seedDoc()]
    );
    await testDb.execute(
      `INSERT INTO search_text (item_kind, item_id, book_id, field, block_index, text, updated_at)
       VALUES ('canvas', 'cv1', NULL, 'title', 0, 'Board', 5000)`
    );
  });

  afterEach(() => {
    resetChangeFeedForTests();
    resetPendingEditsForTests();
  });

  it("adds a text node from a content fragment and returns its id and updatedAt", async () => {
    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "text",
        position: { x: 1, y: 2 },
        content: { text: "Hello" },
        textColor: "#abcdef",
        backgroundColor: "#123456",
        width: 200,
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(result.updatedAt).toBe(canvas?.updatedAt);
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      id: result.id,
      kind: "text",
      position: { x: 1, y: 2 },
      text: "Hello",
      html: "<p>Hello</p>",
      textColor: "#abcdef",
      backgroundColor: "#123456",
      width: 200,
      locked: false,
    });
    const stored = await storedNode(result.id);
    expect(stored && isValidCanvasNode(stored)).toBe(true);
  });

  it("adds a reference node with its source, target, and label", async () => {
    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "reference",
        position: { x: 5, y: 6 },
        source: "note",
        targetId: "n2",
        label: "Margin",
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      id: result.id,
      kind: "reference",
      position: { x: 5, y: 6 },
      source: "note",
      targetId: "n2",
      label: "Margin",
      locked: false,
    });
    const stored = await storedNode(result.id);
    expect(stored && isValidCanvasNode(stored)).toBe(true);
  });

  it("adds an image node by encoding its bytes", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    mockEncodeCanvasImage.mockResolvedValueOnce({
      src: "data:image/png;base64,NEW",
      width: 8,
      height: 6,
    });

    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "image",
        position: { x: 1, y: 1 },
        bytes,
        alt: "Pic",
        fileName: "pic.png",
      },
      false
    );

    expect(mockEncodeCanvasImage).toHaveBeenCalledTimes(1);
    const encodedInput = mockEncodeCanvasImage.mock.calls[0]?.[0];
    expect(encodedInput).toBeInstanceOf(Blob);
    expect((encodedInput as Blob).size).toBe(3);
    const canvas = await getPluginCanvas("cv1", { includeImageSrc: true });
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      id: result.id,
      kind: "image",
      position: { x: 1, y: 1 },
      src: "data:image/png;base64,NEW",
      width: 8,
      height: 6,
      alt: "Pic",
      fileName: "pic.png",
      locked: false,
    });
    const stored = await storedNode(result.id);
    expect(stored && isValidCanvasNode(stored)).toBe(true);
  });

  it("adds a label node with normalization defaults", async () => {
    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "label",
        position: { x: 2, y: 3 },
        text: "Title",
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      id: result.id,
      kind: "label",
      position: { x: 2, y: 3 },
      text: "Title",
      font: "Georgia",
      size: 32,
      weight: "normal",
      align: "center",
      sizing: "auto",
      width: 240,
      bend: 0,
      rotation: 0,
      locked: false,
    });
    const stored = await storedNode(result.id);
    expect(stored && isValidCanvasNode(stored)).toBe(true);
  });

  it("adds a widget node with normalization defaults", async () => {
    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "widget",
        position: { x: 4, y: 5 },
        html: "<p>widget</p>",
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      id: result.id,
      kind: "widget",
      position: { x: 4, y: 5 },
      html: "<p>widget</p>",
      width: 320,
      height: 240,
      live: false,
      permissions: {
        network: false,
        forms: false,
        modals: false,
        popups: false,
        downloads: false,
      },
      locked: false,
    });
    const stored = await storedNode(result.id);
    expect(stored && isValidCanvasNode(stored)).toBe(true);
  });

  it("updates a text node and sanitizes its content fragment", async () => {
    const result = await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "text-node",
        patch: {
          kind: "text",
          content: { html: "<p>New</p><script>alert(1)</script>" },
          position: { x: 11, y: 22 },
          textColor: "#aaaaaa",
        },
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(result.updatedAt).toBe(canvas?.updatedAt);
    const node = canvas?.nodes.find((entry) => entry.id === "text-node");
    expect(node).toMatchObject({
      kind: "text",
      position: { x: 11, y: 22 },
      text: "New",
      textColor: "#aaaaaa",
      backgroundColor: "#222222",
      width: 300,
    });
    expect(node?.kind === "text" ? node.html : "").not.toContain("<script");
  });

  it("updates a reference node", async () => {
    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "reference-node",
        patch: {
          kind: "reference",
          source: "chapter",
          targetId: "c9",
          label: "New Label",
          position: { x: 3, y: 4 },
        },
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((entry) => entry.id === "reference-node")).toMatchObject({
      kind: "reference",
      position: { x: 3, y: 4 },
      source: "chapter",
      targetId: "c9",
      label: "New Label",
    });
  });

  it("updates an image node's bytes by re-encoding them", async () => {
    mockEncodeCanvasImage.mockResolvedValueOnce({
      src: "data:image/png;base64,UPDATED",
      width: 10,
      height: 20,
    });

    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "image-node",
        patch: {
          kind: "image",
          bytes: new Uint8Array([9, 9]).buffer,
          alt: "New Alt",
        },
      },
      false
    );

    expect(mockEncodeCanvasImage).toHaveBeenCalledTimes(1);
    const canvas = await getPluginCanvas("cv1", { includeImageSrc: true });
    expect(canvas?.nodes.find((entry) => entry.id === "image-node")).toMatchObject({
      kind: "image",
      position: { x: 50, y: 60 },
      src: "data:image/png;base64,UPDATED",
      width: 10,
      height: 20,
      alt: "New Alt",
      fileName: "old.png",
    });
  });

  it("updates an image node's alt without re-encoding its bytes", async () => {
    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "image-node",
        patch: { kind: "image", alt: "Only Alt" },
      },
      false
    );

    expect(mockEncodeCanvasImage).not.toHaveBeenCalled();
    const canvas = await getPluginCanvas("cv1", { includeImageSrc: true });
    expect(canvas?.nodes.find((entry) => entry.id === "image-node")).toMatchObject({
      kind: "image",
      src: "data:image/png;base64,OLD",
      width: 4,
      height: 3,
      alt: "Only Alt",
      fileName: "old.png",
    });
  });

  it("updates a label node through normalization", async () => {
    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "label-node",
        patch: {
          kind: "label",
          text: "New",
          font: "Arial",
          size: 48,
          color: "#ffffff",
          weight: "bold",
          align: "left",
          sizing: "fixed",
          width: 300,
          bend: 5,
          rotation: 370,
          position: { x: 71, y: 82 },
        },
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((entry) => entry.id === "label-node")).toMatchObject({
      kind: "label",
      position: { x: 71, y: 82 },
      text: "New",
      font: "Arial",
      size: 48,
      color: "#ffffff",
      weight: "bold",
      align: "left",
      sizing: "fixed",
      width: 300,
      bend: 5,
      rotation: 10,
    });
  });

  it("updates a widget node and lets non-network permissions through", async () => {
    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "widget-node",
        patch: {
          kind: "widget",
          html: "<p>new</p>",
          width: 400,
          height: 300,
          live: true,
          permissions: { forms: true, modals: true, downloads: true },
          fitLimits: { minWidth: 160, maxWidth: 500, minHeight: 120, maxHeight: 400 },
          position: { x: 9, y: 9 },
        },
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((entry) => entry.id === "widget-node")).toMatchObject({
      kind: "widget",
      position: { x: 9, y: 9 },
      html: "<p>new</p>",
      width: 400,
      height: 300,
      live: true,
      permissions: {
        network: false,
        forms: true,
        modals: true,
        popups: false,
        downloads: true,
      },
      fitLimits: { minWidth: 160, maxWidth: 500, minHeight: 120, maxHeight: 400 },
    });
  });

  it.each(["text-node", "reference-node", "image-node", "label-node", "widget-node"])(
    "removes node %s",
    async (nodeId) => {
      const result = await removePluginCanvasNode({
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId,
      });

      const canvas = await getPluginCanvas("cv1");
      expect(result.id).toBe(nodeId);
      expect(result.updatedAt).toBe(canvas?.updatedAt);
      expect(canvas?.nodes.some((node) => node.id === nodeId)).toBe(false);
    }
  );

  it("drops every edge touching a removed node", async () => {
    await removePluginCanvasNode({
      canvasId: "cv1",
      expectedUpdatedAt: await canvasUpdatedAt(),
      nodeId: "text-node",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.edges.some((edge) => edge.id === "e1" || edge.id === "e2")).toBe(false);
  });

  it("adds an edge between two nodes on the Canvas", async () => {
    const result = await addPluginCanvasEdge({
      canvasId: "cv1",
      expectedUpdatedAt: await canvasUpdatedAt(),
      source: "text-node",
      target: "image-node",
      sourceHandle: "out",
      targetHandle: "in",
      label: "Link",
      directed: true,
      color: "#123456",
      width: 6,
      lineStyle: "dotted",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(result.updatedAt).toBe(canvas?.updatedAt);
    expect(canvas?.edges.find((edge) => edge.id === result.id)).toEqual({
      id: result.id,
      source: "text-node",
      target: "image-node",
      sourceHandle: "out",
      targetHandle: "in",
      label: "Link",
      directed: true,
      color: "#123456",
      width: 6,
      lineStyle: "dotted",
    });
  });

  it("updates an edge and validates its endpoints", async () => {
    const result = await updatePluginCanvasEdge({
      canvasId: "cv1",
      expectedUpdatedAt: await canvasUpdatedAt(),
      edgeId: "e1",
      patch: {
        target: "image-node",
        sourceHandle: "s",
        targetHandle: "t",
        label: "Changed",
        directed: false,
        color: "#000000",
        width: 2,
        lineStyle: "dotted",
      },
    });

    const canvas = await getPluginCanvas("cv1");
    expect(result.id).toBe("e1");
    expect(result.updatedAt).toBe(canvas?.updatedAt);
    expect(canvas?.edges.find((edge) => edge.id === "e1")).toEqual({
      id: "e1",
      source: "text-node",
      target: "image-node",
      sourceHandle: "s",
      targetHandle: "t",
      label: "Changed",
      directed: false,
      color: "#000000",
      width: 2,
      lineStyle: "dotted",
    });
  });

  it("removes an edge", async () => {
    const result = await removePluginCanvasEdge({
      canvasId: "cv1",
      expectedUpdatedAt: await canvasUpdatedAt(),
      edgeId: "e1",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(result.id).toBe("e1");
    expect(canvas?.edges.map((edge) => edge.id)).toEqual(["e2"]);
  });

  it("refuses a write with a stale expectedUpdatedAt and writes nothing", async () => {
    const read = await getPluginCanvas("cv1");
    await testDb.execute("UPDATE canvases SET updated_at = ? WHERE id = 'cv1'", [5001]);

    await expect(
      addPluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: read?.updatedAt ?? 0,
          kind: "text",
          position: { x: 0, y: 0 },
          content: { text: "No" },
        },
        false
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Canvas cv1 changed since it was read",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes).toHaveLength(6);
    expect(canvas?.updatedAt).toBe(5_001_000);
  });

  it("refuses with conflict when the flush changed the Canvas doc", async () => {
    const read = await getPluginCanvas("cv1");
    const off = registerPendingEditsFlush(async () => {
      const rows = await testDb.select<{ doc: string }[]>(
        "SELECT doc FROM canvases WHERE id = 'cv1'"
      );
      const raw = rows[0]?.doc;
      if (raw === undefined) throw new Error("missing Canvas row");
      const parsed = JSON.parse(raw) as { nodes: Array<Record<string, unknown>> };
      parsed.nodes.push({
        id: "intruder",
        kind: "text",
        position: { x: 0, y: 0 },
        html: "<p>x</p>",
      });
      await testDb.execute("UPDATE canvases SET doc = ? WHERE id = 'cv1'", [
        JSON.stringify(parsed),
      ]);
    });
    try {
      await expect(
        addPluginCanvasNode(
          {
            canvasId: "cv1",
            expectedUpdatedAt: read?.updatedAt ?? 0,
            kind: "text",
            position: { x: 0, y: 0 },
            content: { text: "No" },
          },
          false
        )
      ).rejects.toMatchObject({
        name: "PluginApiError",
        code: "conflict",
        message: "Canvas cv1 changed since it was read",
      });
    } finally {
      off();
    }

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes).toHaveLength(7);
  });

  it.each([
    ["an unreadable doc", "{not json"],
    ["a doc from a newer schema", JSON.stringify({ schemaVersion: 999, nodes: [], edges: [] })],
  ])("refuses to write %s and leaves it untouched", async (_name, stored) => {
    await testDb.execute("UPDATE canvases SET doc = ? WHERE id = 'cv1'", [stored]);
    await expect(
      addPluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: 5000 * 1000,
          kind: "text",
          position: { x: 0, y: 0 },
          content: { text: "x" },
        },
        false
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "conflict" });
    const rows = await testDb.select<{ doc: string }[]>(
      "SELECT doc FROM canvases WHERE id = 'cv1'"
    );
    expect(rows[0]?.doc).toBe(stored);
  });

  it("refuses a Tutorial Canvas id without writing", async () => {
    await expect(
      addPluginCanvasNode(
        {
          canvasId: "tutorial-canvas",
          expectedUpdatedAt: 1,
          kind: "text",
          position: { x: 0, y: 0 },
          content: { text: "x" },
        },
        false
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "library-unavailable" });
    await expect(
      updatePluginCanvasNode(
        {
          canvasId: "tutorial-canvas",
          expectedUpdatedAt: 1,
          nodeId: "n",
          patch: { kind: "text" },
        },
        false
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "library-unavailable" });
    await expect(
      removePluginCanvasEdge({
        canvasId: "tutorial-canvas",
        expectedUpdatedAt: 1,
        edgeId: "e",
      })
    ).rejects.toMatchObject({ name: "PluginApiError", code: "library-unavailable" });

    const rows = await testDb.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM canvases WHERE id = 'tutorial-canvas'"
    );
    expect(rows[0]?.count ?? 0).toBe(0);
  });

  it("refuses to update or remove a locked node with conflict", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      updatePluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: updatedAt,
          nodeId: "locked-node",
          patch: { kind: "text", content: { text: "Unlock" } },
        },
        false
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Node locked-node is locked",
    });
    await expect(
      removePluginCanvasNode({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        nodeId: "locked-node",
      })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Node locked-node is locked",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === "locked-node")).toMatchObject({
      locked: true,
      text: "locked",
    });
    expect(canvas?.updatedAt).toBe(updatedAt);
  });

  it("refuses every write on a missing Canvas with not-found", async () => {
    const target = { canvasId: "ghost", expectedUpdatedAt: 1 };
    await expect(
      addPluginCanvasNode(
        { ...target, kind: "text", position: { x: 0, y: 0 }, content: { text: "x" } },
        false
      )
    ).rejects.toMatchObject({ code: "invalid-params", message: "Canvas ghost does not exist" });
    await expect(
      updatePluginCanvasNode({ ...target, nodeId: "n", patch: { kind: "text" } }, false)
    ).rejects.toMatchObject({ code: "invalid-params", message: "Canvas ghost does not exist" });
    await expect(removePluginCanvasNode({ ...target, nodeId: "n" })).rejects.toMatchObject({
      code: "invalid-params",
      message: "Canvas ghost does not exist",
    });
    await expect(
      addPluginCanvasEdge({ ...target, source: "a", target: "b" })
    ).rejects.toMatchObject({ code: "invalid-params", message: "Canvas ghost does not exist" });
    await expect(
      updatePluginCanvasEdge({ ...target, edgeId: "e", patch: {} })
    ).rejects.toMatchObject({ code: "invalid-params", message: "Canvas ghost does not exist" });
    await expect(removePluginCanvasEdge({ ...target, edgeId: "e" })).rejects.toMatchObject({
      code: "invalid-params",
      message: "Canvas ghost does not exist",
    });
  });

  it("refuses a missing node on update and remove with not-found", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      updatePluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: updatedAt,
          nodeId: "ghost-node",
          patch: { kind: "text" },
        },
        false
      )
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-node does not exist",
    });
    await expect(
      removePluginCanvasNode({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        nodeId: "ghost-node",
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-node does not exist",
    });
  });

  it("refuses a missing edge on update and remove with not-found", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      updatePluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        edgeId: "ghost-edge",
        patch: { label: "x" },
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Edge ghost-edge does not exist",
    });
    await expect(
      removePluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        edgeId: "ghost-edge",
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Edge ghost-edge does not exist",
    });
  });

  it("refuses edges whose source or target is not a node on the Canvas", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      addPluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        source: "ghost-source",
        target: "text-node",
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-source does not exist",
    });
    await expect(
      addPluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        source: "text-node",
        target: "ghost-target",
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-target does not exist",
    });
    await expect(
      updatePluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        edgeId: "e1",
        patch: { source: "ghost-source" },
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-source does not exist",
    });
    await expect(
      updatePluginCanvasEdge({
        canvasId: "cv1",
        expectedUpdatedAt: updatedAt,
        edgeId: "e1",
        patch: { target: "ghost-target" },
      })
    ).rejects.toMatchObject({
      code: "invalid-params",
      message: "Node ghost-target does not exist",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.edges).toHaveLength(2);
    expect(canvas?.updatedAt).toBe(updatedAt);
  });

  it("refuses Widget Network permission without a network Permission on add and update", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      addPluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: updatedAt,
          kind: "widget",
          position: { x: 0, y: 0 },
          html: "<p>net</p>",
          permissions: { network: true },
        },
        false
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "permission-denied",
    });
    await expect(
      updatePluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: updatedAt,
          nodeId: "widget-node",
          patch: { kind: "widget", permissions: { network: true } },
        },
        false
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "permission-denied",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes).toHaveLength(6);
    expect(canvas?.updatedAt).toBe(updatedAt);
  });

  it("allows Widget Network permission when canSetWidgetNetwork is true", async () => {
    const added = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "widget",
        position: { x: 0, y: 0 },
        html: "<p>net</p>",
        permissions: { network: true, forms: true },
        fitLimits: { minWidth: 160, maxWidth: 500, minHeight: 120, maxHeight: 400 },
      },
      true
    );
    const canvasAfterAdd = await getPluginCanvas("cv1");
    expect(canvasAfterAdd?.nodes.find((node) => node.id === added.id)).toMatchObject({
      kind: "widget",
      permissions: {
        network: true,
        forms: true,
        modals: false,
        popups: false,
        downloads: false,
      },
      fitLimits: { minWidth: 160, maxWidth: 500, minHeight: 120, maxHeight: 400 },
    });

    await updatePluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        nodeId: "widget-node",
        patch: { kind: "widget", permissions: { network: true } },
      },
      true
    );
    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === "widget-node")).toMatchObject({
      permissions: {
        network: true,
        forms: false,
        modals: false,
        popups: false,
        downloads: false,
      },
    });
  });

  it("allows non-network Widget permissions without a network Permission", async () => {
    const result = await addPluginCanvasNode(
      {
        canvasId: "cv1",
        expectedUpdatedAt: await canvasUpdatedAt(),
        kind: "widget",
        position: { x: 0, y: 0 },
        html: "<p>forms</p>",
        permissions: { forms: true, popups: true },
      },
      false
    );

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === result.id)).toMatchObject({
      permissions: {
        network: false,
        forms: true,
        modals: false,
        popups: true,
        downloads: false,
      },
    });
  });

  it("refuses an update whose patch kind differs from the stored kind", async () => {
    const updatedAt = await canvasUpdatedAt();
    await expect(
      updatePluginCanvasNode(
        {
          canvasId: "cv1",
          expectedUpdatedAt: updatedAt,
          nodeId: "text-node",
          patch: { kind: "label", text: "No" },
        },
        false
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "invalid-params",
      message: "Node text-node is a text, not a label",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.nodes.find((node) => node.id === "text-node")).toMatchObject({
      kind: "text",
    });
    expect(canvas?.updatedAt).toBe(updatedAt);
  });

  it("creates a Canvas with the given or empty title and returns a token node writes accept", async () => {
    const titled = await createPluginCanvas({ title: "Sketch" });
    expect(titled.id).toBeTypeOf("string");
    expect(titled.updatedAt).toBeGreaterThan(0);
    expect(await getPluginCanvas(titled.id)).toMatchObject({
      id: titled.id,
      bookId: null,
      title: "Sketch",
      updatedAt: titled.updatedAt,
      nodes: [],
      edges: [],
    });
    expect(changes).toEqual([
      { entity: "canvas", id: titled.id, origin: "local", kind: "content" },
    ]);

    changes = [];
    const untitled = await createPluginCanvas({});
    expect((await getPluginCanvas(untitled.id))?.title).toBe("");
    expect(changes).toEqual([
      { entity: "canvas", id: untitled.id, origin: "local", kind: "content" },
    ]);

    changes = [];
    const added = await addPluginCanvasNode(
      {
        canvasId: untitled.id,
        expectedUpdatedAt: untitled.updatedAt,
        kind: "text",
        position: { x: 0, y: 0 },
        content: { text: "Hi" },
      },
      false
    );
    expect((await getPluginCanvas(untitled.id))?.nodes.map((node) => node.id)).toContain(added.id);
    expect(changes).toEqual([
      { entity: "canvas", id: untitled.id, origin: "local", kind: "content" },
    ]);
  });

  it("updates a Canvas's title and returns the new updatedAt", async () => {
    const read = await getPluginCanvas("cv1");
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(6_000_000);
    try {
      const result = await updatePluginCanvas({
        canvasId: "cv1",
        expectedUpdatedAt: read?.updatedAt ?? 0,
        title: "Renamed",
      });
      expect(result).toEqual({ id: "cv1", updatedAt: 6_000_000 });
    } finally {
      nowSpy.mockRestore();
    }

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.title).toBe("Renamed");
    expect(canvas?.updatedAt).toBe(6_000_000);
    expect(changes).toEqual([{ entity: "canvas", id: "cv1", origin: "local", kind: "content" }]);
  });

  it("refuses an update with a stale expectedUpdatedAt and leaves the title unchanged", async () => {
    const read = await getPluginCanvas("cv1");
    await testDb.execute("UPDATE canvases SET updated_at = ? WHERE id = 'cv1'", [5001]);

    await expect(
      updatePluginCanvas({
        canvasId: "cv1",
        expectedUpdatedAt: read?.updatedAt ?? 0,
        title: "No",
      })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Canvas cv1 changed since it was read",
    });

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.title).toBe("Board");
    expect(canvas?.updatedAt).toBe(5_001_000);
    expect(changes).toEqual([]);
  });

  it("refuses an update with conflict when the flush changed the Canvas doc", async () => {
    const read = await getPluginCanvas("cv1");
    const off = registerPendingEditsFlush(async () => {
      const rows = await testDb.select<{ doc: string }[]>(
        "SELECT doc FROM canvases WHERE id = 'cv1'"
      );
      const raw = rows[0]?.doc;
      if (raw === undefined) throw new Error("missing Canvas row");
      const parsed = JSON.parse(raw) as { nodes: Array<Record<string, unknown>> };
      parsed.nodes.push({
        id: "intruder",
        kind: "text",
        position: { x: 0, y: 0 },
        html: "<p>x</p>",
      });
      await testDb.execute("UPDATE canvases SET doc = ? WHERE id = 'cv1'", [
        JSON.stringify(parsed),
      ]);
    });
    try {
      await expect(
        updatePluginCanvas({
          canvasId: "cv1",
          expectedUpdatedAt: read?.updatedAt ?? 0,
          title: "No",
        })
      ).rejects.toMatchObject({
        name: "PluginApiError",
        code: "conflict",
        message: "Canvas cv1 changed since it was read",
      });
    } finally {
      off();
    }

    const canvas = await getPluginCanvas("cv1");
    expect(canvas?.title).toBe("Board");
    expect(canvas?.nodes).toHaveLength(7);
    expect(changes).toEqual([]);
  });

  it("refuses an update of a missing Canvas with invalid-params", async () => {
    await expect(
      updatePluginCanvas({ canvasId: "ghost", expectedUpdatedAt: 1, title: "No" })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "invalid-params",
      message: "Canvas ghost does not exist",
    });
    expect(changes).toEqual([]);
  });

  it("refuses an update on a Tutorial Canvas id without writing", async () => {
    await expect(
      updatePluginCanvas({ canvasId: "tutorial-canvas", expectedUpdatedAt: 1, title: "No" })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "library-unavailable",
    });
    expect(changes).toEqual([]);
  });

  it("deletes a Canvas, removes its search row, records a tombstone and emits one local Change", async () => {
    const read = await getPluginCanvas("cv1");
    const beforeSearch = await testDb.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM search_text WHERE item_kind = 'canvas' AND item_id = 'cv1'"
    );
    expect(beforeSearch[0]?.count).toBe(1);

    const result = await deletePluginCanvas({
      canvasId: "cv1",
      expectedUpdatedAt: read?.updatedAt ?? 0,
    });

    expect(result).toBeNull();
    expect(await getPluginCanvas("cv1")).toBeNull();
    const rows = await testDb.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM canvases WHERE id = 'cv1'"
    );
    expect(rows[0]?.count ?? 0).toBe(0);
    const searchRows = await testDb.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM search_text WHERE item_kind = 'canvas' AND item_id = 'cv1'"
    );
    expect(searchRows[0]?.count ?? 0).toBe(0);
    expect(await getTombstone("canvas", "cv1")).toMatchObject({
      entityType: "canvas",
      entityId: "cv1",
      title: "Board",
    });
    expect(changes).toEqual([{ entity: "canvas", id: "cv1", origin: "local", kind: "content" }]);
  });

  it("refuses a delete with a stale expectedUpdatedAt and leaves the Canvas", async () => {
    const read = await getPluginCanvas("cv1");
    await testDb.execute("UPDATE canvases SET updated_at = ? WHERE id = 'cv1'", [5001]);

    await expect(
      deletePluginCanvas({ canvasId: "cv1", expectedUpdatedAt: read?.updatedAt ?? 0 })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "conflict",
      message: "Canvas cv1 changed since it was read",
    });

    expect((await getPluginCanvas("cv1"))?.title).toBe("Board");
    expect(await getTombstone("canvas", "cv1")).toBeNull();
    expect(changes).toEqual([]);
  });

  it("refuses a delete of a missing or Tutorial Canvas without writing", async () => {
    await expect(
      deletePluginCanvas({ canvasId: "ghost", expectedUpdatedAt: 1 })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "invalid-params",
      message: "Canvas ghost does not exist",
    });
    await expect(
      deletePluginCanvas({ canvasId: "tutorial-canvas", expectedUpdatedAt: 1 })
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "library-unavailable",
    });
    expect(changes).toEqual([]);
    const rows = await testDb.select<{ count: number }[]>(
      "SELECT COUNT(*) AS count FROM canvases WHERE id IN ('ghost', 'tutorial-canvas')"
    );
    expect(rows[0]?.count ?? 0).toBe(0);
  });

  it("chains create, node add, title update and delete with each returned token", async () => {
    const created = await createPluginCanvas({ title: "Chain" });
    const added = await addPluginCanvasNode(
      {
        canvasId: created.id,
        expectedUpdatedAt: created.updatedAt,
        kind: "text",
        position: { x: 1, y: 2 },
        content: { text: "One" },
      },
      false
    );
    const updated = await updatePluginCanvas({
      canvasId: created.id,
      expectedUpdatedAt: added.updatedAt,
      title: "Chained",
    });
    await deletePluginCanvas({
      canvasId: created.id,
      expectedUpdatedAt: updated.updatedAt,
    });

    expect(await getPluginCanvas(created.id)).toBeNull();
    expect(await getTombstone("canvas", created.id)).not.toBeNull();
    expect(changes).toEqual([
      { entity: "canvas", id: created.id, origin: "local", kind: "content" },
      { entity: "canvas", id: created.id, origin: "local", kind: "content" },
      { entity: "canvas", id: created.id, origin: "local", kind: "content" },
      { entity: "canvas", id: created.id, origin: "local", kind: "content" },
    ]);
  });
});
