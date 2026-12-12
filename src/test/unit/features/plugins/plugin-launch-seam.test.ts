import { afterEach, describe, expect, it, vi } from "vitest";
import type { PluginLaunchSeam } from "@/features/plugins/launch-seam";

type LaunchSeamModule = typeof import("@/features/plugins/launch-seam");

async function freshLaunchSeam(): Promise<LaunchSeamModule> {
  vi.resetModules();
  return import("@/features/plugins/launch-seam");
}

function seamGlobal(): PluginLaunchSeam | undefined {
  return (globalThis as unknown as Window).__maibukPluginLaunchSeam;
}

afterEach(() => {
  delete (globalThis as unknown as Window).__maibukPluginLaunchSeam;
});

describe("the Plugin launch seam marker", () => {
  it("is unset before the launch load runs", async () => {
    const { installPluginLaunchSeam } = await freshLaunchSeam();
    const seam = installPluginLaunchSeam();
    let settled = false;
    void seam.done.then(() => {
      settled = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(seam.completed).toBe(false);
    expect(seamGlobal()).toBe(seam);
    expect(seamGlobal()?.completed).toBe(false);
    expect(settled).toBe(false);
  });

  it("is set on the global when the tracked launch load completes", async () => {
    const { installPluginLaunchSeam, trackPluginLaunch } = await freshLaunchSeam();
    const seam = installPluginLaunchSeam();
    let settled = false;
    void seam.done.then(() => {
      settled = true;
    });

    await trackPluginLaunch(async () => {});

    expect(seam.completed).toBe(true);
    expect(seamGlobal()?.completed).toBe(true);
    await seam.done;
    expect(settled).toBe(true);
  });

  it("is set when the tracked launch load fails, and the failure still throws", async () => {
    const { installPluginLaunchSeam, trackPluginLaunch } = await freshLaunchSeam();
    const seam = installPluginLaunchSeam();
    const failure = new Error("launch load failed");

    await expect(
      trackPluginLaunch(async () => {
        throw failure;
      })
    ).rejects.toBe(failure);

    expect(seam.completed).toBe(true);
    expect(seamGlobal()?.completed).toBe(true);
  });
});
