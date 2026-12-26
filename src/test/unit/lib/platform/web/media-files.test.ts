import "fake-indexeddb/auto";
import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it } from "vitest";
import { createWebMediaFiles } from "@/lib/platform/web/media-files";

const ID = "11111111-2222-4333-8444-555555555555";
const file = (text: string) => new NodeBlob([text], { type: "video/mp4" }) as Blob;

describe("web Media Files", () => {
  beforeEach(() => {
    indexedDB.deleteDatabase("maibuk-media");
  });

  it("keeps a file with its type until it is removed", async () => {
    const files = createWebMediaFiles();
    await files.save(ID, file("abc"));
    expect(await files.list()).toEqual([{ id: ID, size: 3 }]);
    const read = await createWebMediaFiles().read(ID);
    expect(read?.type).toBe("video/mp4");
    expect(await read?.text()).toBe("abc");
    await files.remove(ID);
    expect(await files.read(ID)).toBeNull();
    expect(await files.list()).toEqual([]);
  });

  it("refuses an id that is not a Media File id", async () => {
    await expect(createWebMediaFiles().save("../x", file("a"))).rejects.toThrow("Invalid");
  });
});
