// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savePluginApproval } from "@/features/plugins/approvals";
import type { PluginApproval, PluginManifest, PluginPermissionId } from "@/features/plugins/types";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

const library = vi.hoisted(() => ({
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
