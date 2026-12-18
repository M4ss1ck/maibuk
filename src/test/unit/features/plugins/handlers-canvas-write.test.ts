// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savePluginApproval } from "@/features/plugins/approvals";
import type { PluginApproval, PluginManifest, PluginPermissionId } from "@/features/plugins/types";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

const library = vi.hoisted(() => ({
  createPluginCanvas: vi.fn(),
  updatePluginCanvas: vi.fn(),
  deletePluginCanvas: vi.fn(),
  addPluginCanvasNode: vi.fn(),
  updatePluginCanvasNode: vi.fn(),
  removePluginCanvasNode: vi.fn(),
  addPluginCanvasEdge: vi.fn(),
  updatePluginCanvasEdge: vi.fn(),
  removePluginCanvasEdge: vi.fn(),
}));

vi.mock("@/features/plugins/library", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/plugins/library")>()),
  ...library,
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  getSystemNotifications: async () =>
    (
      await import("@/features/plugins/system-notifications")
    ).createMemorySystemNotificationAdapter(),
}));

const { createPluginHandlers } = await import("@/features/plugins/handlers");

const PLUGIN_ID = "tracer";
const context = { pluginId: PLUGIN_ID };

function manifest(): PluginManifest {
  return {
    ...PLUGIN_MANIFEST,
    id: PLUGIN_ID,
    name: "Tracer",
    permissions: { required: ["library:write"], optional: [] },
  };
}

function approval(granted: PluginPermissionId[]): PluginApproval {
  return {
    pluginId: PLUGIN_ID,
    pinnedHash: "h1:test",
    granted,
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: ["library:write"], optional: [] },
    approvedFiles: {},
  };
}

function addHandler() {
  const add = createPluginHandlers(manifest())["library.canvases.nodes.add"];
  if (!add) throw new Error("library.canvases.nodes.add is not wired");
  return add;
}

function addInput() {
  return {
    canvasId: "cv1",
    expectedUpdatedAt: 1000,
    position: { x: 0, y: 0 },
    kind: "text" as const,
    content: { text: "Hi" },
  };
}

beforeEach(() => {
  localStorage.clear();
  for (const mock of Object.values(library)) mock.mockReset();
  library.addPluginCanvasNode.mockResolvedValue({ id: "node-1", updatedAt: 2000 });
});

afterEach(() => {
  localStorage.clear();
});

describe("library.canvases.nodes.add canSetWidgetNetwork", () => {
  it("passes true when the approval holds a network:<host> grant", async () => {
    savePluginApproval(approval(["library:write", "network:api.example.com"]));
    const add = addHandler();
    const input: Parameters<typeof add>[0] = addInput();

    await expect(add(input, context)).resolves.toEqual({ id: "node-1", updatedAt: 2000 });
    expect(library.addPluginCanvasNode).toHaveBeenCalledWith(input, true);
  });

  it("passes false when the approval holds no network grant", async () => {
    savePluginApproval(approval(["library:write"]));
    const add = addHandler();
    const input: Parameters<typeof add>[0] = addInput();

    await expect(add(input, context)).resolves.toEqual({ id: "node-1", updatedAt: 2000 });
    expect(library.addPluginCanvasNode).toHaveBeenCalledWith(input, false);
  });

  it("reads the approval for the plugin in the handler's second argument", async () => {
    savePluginApproval(approval(["library:write", "network:api.example.com"]));
    const add = addHandler();
    const input: Parameters<typeof add>[0] = addInput();

    await add(input, { pluginId: "other" });
    expect(library.addPluginCanvasNode).toHaveBeenCalledWith(input, false);
  });
});

describe("Canvas create, update, and delete handlers (#1483)", () => {
  const handlers = createPluginHandlers(manifest());

  it("wires library.canvases.create to createPluginCanvas and passes params through", async () => {
    const handler = handlers["library.canvases.create"];
    if (!handler) throw new Error("library.canvases.create is not wired");
    library.createPluginCanvas.mockResolvedValue({ id: "cv-created", updatedAt: 2000 });

    await expect(handler({ title: "Board" }, context)).resolves.toEqual({
      id: "cv-created",
      updatedAt: 2000,
    });
    expect(library.createPluginCanvas).toHaveBeenCalledWith({ title: "Board" });

    await handler({}, context);
    expect(library.createPluginCanvas).toHaveBeenLastCalledWith({ title: undefined });
  });

  it("wires library.canvases.update to updatePluginCanvas and passes params through", async () => {
    const handler = handlers["library.canvases.update"];
    if (!handler) throw new Error("library.canvases.update is not wired");
    const input = { canvasId: "cv1", expectedUpdatedAt: 1000, title: "Renamed" };
    library.updatePluginCanvas.mockResolvedValue({ id: "cv1", updatedAt: 2000 });

    await expect(handler(input, context)).resolves.toEqual({ id: "cv1", updatedAt: 2000 });
    expect(library.updatePluginCanvas).toHaveBeenCalledWith(input);
  });

  it("wires library.canvases.delete to deletePluginCanvas and passes params through", async () => {
    const handler = handlers["library.canvases.delete"];
    if (!handler) throw new Error("library.canvases.delete is not wired");
    const input = { canvasId: "cv1", expectedUpdatedAt: 1000 };
    library.deletePluginCanvas.mockResolvedValue(null);

    await expect(handler(input, context)).resolves.toBeNull();
    expect(library.deletePluginCanvas).toHaveBeenCalledWith(input);
  });
});
