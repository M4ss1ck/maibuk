import { afterEach, describe, expect, it, vi } from "vitest";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { createPluginHandlers } from "@/features/plugins/handlers";
import { setPluginLifecycleInstance } from "@/features/plugins/lifecycle-instance";
import { readPluginManifest } from "@/features/plugins/runtime";
import type {
  PluginFolder,
  PluginLifecycle,
  PluginLifecycleState,
  PluginRuntime,
} from "@/features/plugins/types";
import { PLUGIN_TOOL_CALL_REQUEST, PluginApiError } from "@/plugin-sdk/protocol";
import { PLUGIN_MANIFEST, pluginFolder } from "@/test/support/plugin-fixtures";

const TOOL = {
  id: "findWords",
  summary: "Finds repeated words",
  description: "Returns the repeated words.",
  input: { type: "object", properties: { limit: { type: "integer" } } },
  writes: false,
};

function sampleFolder(): PluginFolder {
  return pluginFolder(
    {},
    { id: "sample", name: "Sample", platforms: ["desktop", "web"], contributes: { tools: [TOOL] } }
  );
}

function registerSample(): () => void {
  const result = readPluginManifest(sampleFolder());
  if (!result.ok)
    throw new Error(`fixture manifest is invalid: ${JSON.stringify(result.problems)}`);
  return registerPluginContributions({ manifest: result.manifest, folder: sampleFolder() });
}

function lifecycleWith(
  status: () => PluginLifecycleState,
  runtime: () => PluginRuntime | null,
  start: PluginLifecycle["start"]
): PluginLifecycle {
  return { state: status, runtime, start } as unknown as PluginLifecycle;
}

const ctx = { pluginId: PLUGIN_MANIFEST.id };

afterEach(() => {
  setPluginLifecycleInstance(null);
  resetPluginContributionsForTests();
});

describe("tools.list", () => {
  it("returns the registered Plugin Tools as their manifests declare them", async () => {
    const unregister = registerSample();
    const list = createPluginHandlers(PLUGIN_MANIFEST)["tools.list"];
    if (!list) throw new Error("tools.list is not wired");

    expect(list({}, ctx)).toEqual([
      {
        id: "plugin.sample.findWords",
        pluginId: "sample",
        pluginName: "Sample",
        summary: TOOL.summary,
        description: TOOL.description,
        input: TOOL.input,
        writes: false,
      },
    ]);
    unregister();
  });
});

describe("tools.call", () => {
  const callFor = () => {
    const call = createPluginHandlers(PLUGIN_MANIFEST)["tools.call"];
    if (!call) throw new Error("tools.call is not wired");
    return call;
  };

  it("starts a stopped owner through the lifecycle, then sends the call and returns its text", async () => {
    const unregister = registerSample();
    const request = vi.fn(async () => "found");
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    let status: PluginLifecycleState = { status: "stopped", reason: null, refusal: null };
    const start = vi.fn(async () => {
      status = { status: "ready", startReason: "warmStart" };
      return { ok: true as const, startReason: "warmStart" as const };
    });
    setPluginLifecycleInstance(
      lifecycleWith(
        () => status,
        () => runtime,
        start
      )
    );

    await expect(
      callFor()({ id: "plugin.sample.findWords", input: { limit: 2 } }, ctx)
    ).resolves.toEqual({ text: "found" });

    expect(start).toHaveBeenCalledWith("sample", "warmStart");
    expect(start.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]);
    expect(request).toHaveBeenCalledWith(PLUGIN_TOOL_CALL_REQUEST, {
      tool: "findWords",
      input: { limit: 2 },
    });
    unregister();
  });

  it("refuses with internal-error and sends nothing when the owner's start is refused", async () => {
    const unregister = registerSample();
    const request = vi.fn(async () => "found");
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const start = vi.fn(async () => ({
      ok: false as const,
      refusal: { code: "not-installed" as const },
    }));
    setPluginLifecycleInstance(
      lifecycleWith(
        () => ({ status: "stopped", reason: null, refusal: null }),
        () => runtime,
        start
      )
    );

    const attempt = callFor()({ id: "plugin.sample.findWords", input: {} }, ctx);
    await expect(attempt).rejects.toBeInstanceOf(PluginApiError);
    await expect(attempt).rejects.toMatchObject({
      code: "internal-error",
      message: "Sample could not run plugin.sample.findWords: it could not start",
    });
    expect(request).not.toHaveBeenCalled();
    unregister();
  });

  it("refuses with internal-error when there is no lifecycle", async () => {
    const unregister = registerSample();
    setPluginLifecycleInstance(null);

    const attempt = callFor()({ id: "plugin.sample.findWords", input: {} }, ctx);
    await expect(attempt).rejects.toBeInstanceOf(PluginApiError);
    await expect(attempt).rejects.toMatchObject({
      code: "internal-error",
      message: "Sample could not run plugin.sample.findWords: no Plugin is running",
    });
    unregister();
  });
});
