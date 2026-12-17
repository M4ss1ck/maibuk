// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPluginApproval, savePluginApproval } from "@/features/plugins/approvals";
import {
  answerNetworkHostConsent,
  isLocalOrPrivateHost,
  requestNetworkHostConsent,
  usePluginHostConsentStore,
} from "@/features/plugins/host-consent";
import { usePluginManagementStore } from "@/features/plugins/management";
import type {
  PluginApproval,
  PluginManagementEntry,
  PluginManifest,
  PluginPermissionId,
  PluginReview,
} from "@/features/plugins/types";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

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

function manifestWith(
  permissions: PluginManifest["permissions"] = {
    required: ["library:read", "hosts:request"],
    optional: [],
  }
): PluginManifest {
  return { ...PLUGIN_MANIFEST, id: PLUGIN_ID, name: "Tracer", permissions };
}

function approval(granted: PluginPermissionId[]): PluginApproval {
  return {
    pluginId: PLUGIN_ID,
    pinnedHash: "h1:test",
    granted,
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: ["library:read", "hosts:request"], optional: [] },
    approvedFiles: {},
  };
}

function review(): PluginReview {
  return {
    status: "approved",
    files: { added: [], removed: [], changed: [] },
    permissions: { added: [], removed: [], nowRequired: [], nowOptional: [] },
    olderVersion: false,
  };
}

function entry(manifest: PluginManifest, record: PluginApproval): PluginManagementEntry {
  return {
    pluginId: PLUGIN_ID,
    manifest,
    approval: record,
    review: review(),
    running: false,
    builtIn: false,
    modified: false,
    updateAvailable: false,
    installed: true,
    removed: false,
    available: false,
    unsupported: false,
    duplicateFolders: [],
    stopped: null,
    locales: {},
  };
}

function setup(manifest = manifestWith(), record = approval(["library:read", "hosts:request"])) {
  savePluginApproval(record);
  usePluginManagementStore.setState({ plugins: { [PLUGIN_ID]: entry(manifest, record) } });
  const requestHost = createPluginHandlers(manifest)["network.requestHost"];
  if (!requestHost) throw new Error("network.requestHost is not wired");
  return { requestHost };
}

beforeEach(() => {
  localStorage.clear();
  usePluginHostConsentStore.setState({ requests: [] });
  usePluginManagementStore.setState({ plugins: {} });
});

afterEach(() => {
  localStorage.clear();
  usePluginHostConsentStore.setState({ requests: [] });
  usePluginManagementStore.setState({ plugins: {} });
});

describe("network.requestHost", () => {
  it("asks and grants when Settings never loaded the management store", async () => {
    const manifest = manifestWith();
    savePluginApproval(approval(["library:read", "hosts:request"]));
    const requestHost = createPluginHandlers(manifest)["network.requestHost"];
    if (!requestHost) throw new Error("network.requestHost is not wired");

    const pending = requestHost({ host: "self.example.com" }, context);
    await vi.waitFor(() => expect(usePluginHostConsentStore.getState().requests).toHaveLength(1));
    answerNetworkHostConsent(usePluginHostConsentStore.getState().requests[0].id, true);

    await expect(pending).resolves.toEqual({ approved: true });
    expect(getPluginApproval(PLUGIN_ID)?.granted).toContain("network:self.example.com");
  });

  it("refuses a scheme, port, path, or wildcard with invalid-params and asks nothing", async () => {
    const { requestHost } = setup();

    for (const host of [
      "https://self.example.com",
      "self.example.com:8080",
      "self.example.com/path",
      "*.example.com",
    ]) {
      await expect(requestHost({ host }, context)).rejects.toMatchObject({
        code: "invalid-params",
      });
    }
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });

  it("resolves approved true without asking when the host is already held", async () => {
    const { requestHost } = setup(
      manifestWith({ required: ["library:read", "hosts:request"], optional: [] }),
      approval(["library:read", "hosts:request", "network:*.self.example.com"])
    );

    await expect(requestHost({ host: "api.self.example.com" }, context)).resolves.toEqual({
      approved: true,
    });
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });

  it("resolves approved false without asking for a declared host the author revoked", async () => {
    const { requestHost } = setup(
      manifestWith({
        required: ["library:read", "hosts:request"],
        optional: ["network:api.example.com"],
      })
    );

    await expect(requestHost({ host: "API.example.com" }, context)).resolves.toEqual({
      approved: false,
    });
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });

  it("refuses one more host over the 20-host cap with conflict naming the cap", async () => {
    const runtimeHosts = Array.from(
      { length: 20 },
      (_, index) => `network:host${index}.example.com` as PluginPermissionId
    );
    const { requestHost } = setup(
      manifestWith(),
      approval(["library:read", "hosts:request", ...runtimeHosts])
    );

    await expect(requestHost({ host: "one-more.example.com" }, context)).rejects.toMatchObject({
      code: "conflict",
      message: expect.stringMatching(/20/),
    });
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });

  it("asks the author and grants the runtime host when approved", async () => {
    const { requestHost } = setup();

    const pending = requestHost({ host: "Self.Example.com" }, context);
    await vi.waitFor(() => expect(usePluginHostConsentStore.getState().requests).toHaveLength(1));
    const [request] = usePluginHostConsentStore.getState().requests;
    expect(request).toMatchObject({
      pluginId: PLUGIN_ID,
      pluginName: "Tracer",
      host: "self.example.com",
    });

    answerNetworkHostConsent(request.id, true);

    await expect(pending).resolves.toEqual({ approved: true });
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
    expect(getPluginApproval(PLUGIN_ID)?.granted).toContain("network:self.example.com");
    expect(usePluginManagementStore.getState().plugins[PLUGIN_ID].approval?.granted).toContain(
      "network:self.example.com"
    );
  });

  it("resolves approved false and grants nothing when the author declines", async () => {
    const { requestHost } = setup();

    const pending = requestHost({ host: "self.example.com" }, context);
    await vi.waitFor(() => expect(usePluginHostConsentStore.getState().requests).toHaveLength(1));
    const [request] = usePluginHostConsentStore.getState().requests;

    answerNetworkHostConsent(request.id, false);

    await expect(pending).resolves.toEqual({ approved: false });
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
    expect(getPluginApproval(PLUGIN_ID)?.granted).toEqual(["library:read", "hosts:request"]);
  });
});

describe("requestNetworkHostConsent()", () => {
  it("queues requests FIFO and resolves each when answered", async () => {
    const first = requestNetworkHostConsent({
      pluginId: "alpha",
      pluginName: "Alpha",
      host: "a.example.com",
    });
    const second = requestNetworkHostConsent({
      pluginId: "beta",
      pluginName: "Beta",
      host: "b.example.com",
    });
    const queued = usePluginHostConsentStore.getState().requests;
    expect(queued.map((request) => request.host)).toEqual(["a.example.com", "b.example.com"]);

    answerNetworkHostConsent(queued[0].id, false);
    await expect(first).resolves.toBe(false);
    expect(usePluginHostConsentStore.getState().requests.map((request) => request.host)).toEqual([
      "b.example.com",
    ]);

    answerNetworkHostConsent(queued[1].id, true);
    await expect(second).resolves.toBe(true);
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });
});

describe("isLocalOrPrivateHost()", () => {
  it("flags localhost, .local, and private IPv4 ranges", () => {
    for (const host of [
      "localhost",
      "api.localhost",
      "printer.local",
      "127.0.0.1",
      "127.5.5.5",
      "10.0.0.1",
      "10.255.255.255",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.10",
      "169.254.1.1",
    ]) {
      expect(isLocalOrPrivateHost(host), host).toBe(true);
    }

    for (const host of [
      "example.com",
      "172.15.0.1",
      "172.32.0.1",
      "192.167.1.1",
      "11.0.0.1",
      "8.8.8.8",
      "128.0.0.1",
      "localhost.example.com",
      "notlocal",
    ]) {
      expect(isLocalOrPrivateHost(host), host).toBe(false);
    }
  });
});
