import { afterEach, describe, expect, it, vi } from "vitest";
import { createArchive } from "./archive";

function stubObjectUrls(): {
  createObjectURL: ReturnType<typeof vi.fn>;
  revokeObjectURL: ReturnType<typeof vi.fn>;
} {
  let next = 0;
  const createObjectURL = vi.fn(() => `blob:archive-${++next}`);
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: revokeObjectURL,
  });
  return { createObjectURL, revokeObjectURL };
}

function makeArchive() {
  return createArchive({
    requestZipList: vi.fn(async () => ({ entries: [{ name: "cover.png", size: 3 }] })),
    requestZipEntry: vi.fn(async () => ({
      buffer: new Uint8Array([1, 2, 3]).buffer as ArrayBuffer,
      deflated: false,
    })),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("createArchive revoke()", () => {
  it("revokes each URL minted through newObjectUrl and assetUrl once, and no other URL", async () => {
    const { createObjectURL, revokeObjectURL } = stubObjectUrls();
    const archive = makeArchive();
    const unowned = URL.createObjectURL(new Blob(["unowned"]));
    const first = archive.newObjectUrl(new Blob(["first"]));
    const minted = await archive.assetUrl("cover.png", "image/png");
    const second = archive.newObjectUrl(new Blob(["second"]));

    expect(createObjectURL).toHaveBeenCalledTimes(4);
    expect(minted).not.toBeNull();
    archive.revoke();

    expect(revokeObjectURL.mock.calls.map(([url]) => url)).toEqual([first, minted, second]);
    expect(revokeObjectURL).not.toHaveBeenCalledWith(unowned);
  });

  it("revokes nothing on a second call and does not throw", () => {
    const { revokeObjectURL } = stubObjectUrls();
    const archive = makeArchive();
    archive.newObjectUrl(new Blob(["first"]));

    archive.revoke();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(() => archive.revoke()).not.toThrow();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it("does not throw when no URL was minted", () => {
    const { revokeObjectURL } = stubObjectUrls();
    const archive = makeArchive();

    expect(() => archive.revoke()).not.toThrow();
    expect(revokeObjectURL).not.toHaveBeenCalled();
  });

  it("still revokes the remaining URLs and clears the set when one revoke throws", () => {
    const { revokeObjectURL } = stubObjectUrls();
    const archive = makeArchive();
    const first = archive.newObjectUrl(new Blob(["first"]));
    const failing = archive.newObjectUrl(new Blob(["failing"]));
    const last = archive.newObjectUrl(new Blob(["last"]));
    const failure = new Error("revoke failed");
    revokeObjectURL.mockImplementation((url: string) => {
      if (url === failing) throw failure;
    });

    expect(() => archive.revoke()).toThrow(failure);
    expect(revokeObjectURL.mock.calls.map(([url]) => url)).toEqual([first, failing, last]);
    expect(() => archive.revoke()).not.toThrow();
    expect(revokeObjectURL).toHaveBeenCalledTimes(3);
  });
});
