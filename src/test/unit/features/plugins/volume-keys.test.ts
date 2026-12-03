// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPluginHandlers } from "@/features/plugins/handlers";
import { createTestHost } from "@/features/plugins/test-kit";
import type { PluginManifest } from "@/features/plugins/types";
import {
  claimVolumeKeys,
  releaseVolumeKeys,
  showPluginPage,
  volumeKeysClaimant,
} from "@/features/plugins/volume-keys";
import { setVolumeKeysClaimed, VOLUME_KEY_EVENT } from "@/lib/platform/volume-keys";
import { createPluginClient } from "@/plugin-sdk";
import { PLUGIN_MANIFEST } from "@/test/support/plugin-fixtures";

const MANIFEST: PluginManifest = {
  ...PLUGIN_MANIFEST,
  contributes: {
    commands: [
      { id: "next", label: "Next", contexts: ["reading"] },
      { id: "previous", label: "Previous", contexts: ["reading"] },
    ],
  },
};

/** What MainActivity dispatches for a claimed key press. */
const press = (direction: "up" | "down") =>
  window.dispatchEvent(new CustomEvent(VOLUME_KEY_EVENT, { detail: direction }));

const setVisibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
};

const handlers = createPluginHandlers(MANIFEST);
const claim = async (up: string, down: string) =>
  handlers["keys.claimVolume"]?.({ up, down }, { pluginId: MANIFEST.id });
const release = async () => handlers["keys.releaseVolume"]?.({}, { pluginId: MANIFEST.id });

let bridge: { setClaimed: ReturnType<typeof vi.fn> };
let run: ReturnType<typeof vi.fn<(localId: string) => void>>;
let leave: () => void;

beforeEach(() => {
  bridge = { setClaimed: vi.fn() };
  (window as { MaibukVolumeKeys?: unknown }).MaibukVolumeKeys = bridge;
  run = vi.fn<(localId: string) => void>();
  leave = showPluginPage({ pluginId: MANIFEST.id, pageId: "reading", run });
});

afterEach(() => {
  leave();
  releaseVolumeKeys(MANIFEST.id);
  setVisibility("visible");
  delete (window as { MaibukVolumeKeys?: unknown }).MaibukVolumeKeys;
});

describe("keys.claimVolume and keys.releaseVolume", () => {
  it("claims the Android keys and runs the Plugin's Commands for each press", async () => {
    await expect(claim("previous", "next")).resolves.toEqual({ claimed: true, delivered: true });
    expect(bridge.setClaimed).toHaveBeenLastCalledWith(true);

    press("down");
    press("up");
    expect(run.mock.calls).toEqual([["next"], ["previous"]]);
  });

  it("gives the keys back on release, and later presses run nothing", async () => {
    await claim("previous", "next");
    await expect(release()).resolves.toBeNull();
    expect(bridge.setClaimed).toHaveBeenLastCalledWith(false);
    press("down");
    expect(run).not.toHaveBeenCalled();
  });

  it("releases when the claiming page leaves the screen", async () => {
    await claim("previous", "next");
    leave();
    expect(bridge.setClaimed).toHaveBeenLastCalledWith(false);
    expect(volumeKeysClaimant()).toBeNull();
    press("down");
    expect(run).not.toHaveBeenCalled();
  });

  it("releases when another page takes the screen", async () => {
    await claim("previous", "next");
    const other = vi.fn();
    const leaveOther = showPluginPage({ pluginId: MANIFEST.id, pageId: "shelf", run: other });
    expect(volumeKeysClaimant()).toBeNull();
    press("down");
    expect(other).not.toHaveBeenCalled();
    leaveOther();
  });

  it("gives the keys back while the app is hidden and claims them again when visible", async () => {
    await claim("previous", "next");
    setVisibility("hidden");
    expect(bridge.setClaimed).toHaveBeenLastCalledWith(false);
    press("down");
    expect(run).not.toHaveBeenCalled();
    setVisibility("visible");
    expect(bridge.setClaimed).toHaveBeenLastCalledWith(true);
    press("down");
    expect(run).toHaveBeenCalledWith("next");
  });

  it("claims nothing when no page of the Plugin is on screen", async () => {
    leave();
    await expect(claim("previous", "next")).resolves.toEqual({
      claimed: false,
      delivered: false,
    });
    expect(bridge.setClaimed).not.toHaveBeenCalled();
  });

  it("refuses a Command the manifest does not declare with invalid-params", async () => {
    await expect(claim("previous", "missing")).rejects.toMatchObject({
      code: "invalid-params",
      message: "No Command missing",
    });
    expect(volumeKeysClaimant()).toBeNull();
  });

  it("records the claim and does nothing more off Android", async () => {
    delete (window as { MaibukVolumeKeys?: unknown }).MaibukVolumeKeys;
    await expect(claim("previous", "next")).resolves.toEqual({ claimed: true, delivered: false });
    expect(setVolumeKeysClaimed(false)).toBe(false);
  });

  it("does not let one Plugin release another's claim", () => {
    expect(claimVolumeKeys(MANIFEST.id, "previous", "next").claimed).toBe(true);
    releaseVolumeKeys("someone-else");
    expect(volumeKeysClaimant()).toBe(MANIFEST.id);
  });
});

describe("createTestHost() keys", () => {
  it("records the claim through the real broker and refuses what the host refuses", async () => {
    const host = createTestHost({ manifest: MANIFEST });
    try {
      const client = createPluginClient(host.port);
      await expect(client.keys.claimVolume({ up: "previous", down: "next" })).resolves.toEqual({
        claimed: true,
        delivered: false,
      });
      expect(host.volumeKeys()).toEqual({ up: "previous", down: "next" });
      await expect(client.keys.claimVolume({ up: "x", down: "next" })).rejects.toMatchObject({
        code: "invalid-params",
      });
      await client.keys.releaseVolume({});
      expect(host.volumeKeys()).toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("simulates Android when volumeKeysDelivered is set", async () => {
    const host = createTestHost({ manifest: MANIFEST, volumeKeysDelivered: true });
    try {
      const client = createPluginClient(host.port);
      await expect(client.keys.claimVolume({ up: "previous", down: "next" })).resolves.toEqual({
        claimed: true,
        delivered: true,
      });
    } finally {
      await host.stop();
    }
  });
});
