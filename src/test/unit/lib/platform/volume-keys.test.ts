// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { onVolumeKey, setVolumeKeysClaimed, VOLUME_KEY_EVENT } from "@/lib/platform/volume-keys";

describe("setVolumeKeysClaimed", () => {
  it("hands the claim and its release to Android's bridge", () => {
    const setClaimed = vi.fn();
    expect(setVolumeKeysClaimed(true, () => ({ setClaimed }))).toBe(true);
    expect(setVolumeKeysClaimed(false, () => ({ setClaimed }))).toBe(true);
    expect(setClaimed.mock.calls).toEqual([[true], [false]]);
  });

  it("is a no-op where the bridge is absent (desktop and web)", () => {
    expect(setVolumeKeysClaimed(true)).toBe(false);
  });
});

describe("onVolumeKey", () => {
  it("hears each direction MainActivity dispatches and ignores anything else", () => {
    const listener = vi.fn();
    const stop = onVolumeKey(listener);
    for (const detail of ["down", "up", "sideways"]) {
      window.dispatchEvent(new CustomEvent(VOLUME_KEY_EVENT, { detail }));
    }
    stop();
    window.dispatchEvent(new CustomEvent(VOLUME_KEY_EVENT, { detail: "down" }));
    expect(listener.mock.calls).toEqual([["down"], ["up"]]);
  });
});
