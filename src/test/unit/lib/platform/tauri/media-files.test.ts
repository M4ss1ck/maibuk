import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTauriMediaFiles } from "@/lib/platform/tauri/media-files";

const disk = vi.hoisted(() => new Map<string, number[]>());
const failRename = vi.hoisted(() => ({ on: false }));

vi.mock("@tauri-apps/api/path", () => ({
  appConfigDir: async () => "/cfg",
  join: async (...parts: string[]) => parts.join("/"),
}));
vi.mock("@tauri-apps/plugin-fs", () => ({
  mkdir: vi.fn(async () => {}),
  readDir: async (dir: string) =>
    [...disk.keys()].map((path) => ({ name: path.slice(dir.length + 1) })),
  readFile: async (path: string) => new Uint8Array(disk.get(path) ?? []),
  remove: async (path: string) => void disk.delete(path),
  rename: async (from: string, to: string) => {
    if (failRename.on) throw new Error("crash");
    disk.set(to, disk.get(from) ?? []);
    disk.delete(from);
  },
  stat: async (path: string) => ({ size: disk.get(path)?.length ?? 0 }),
  writeFile: async (path: string, data: Uint8Array, options?: { append?: boolean }) => {
    disk.set(path, [...(options?.append ? (disk.get(path) ?? []) : []), ...data]);
  },
}));

const ID = "11111111-2222-4333-8444-555555555555";

describe("desktop Media Files", () => {
  beforeEach(() => {
    disk.clear();
    failRename.on = false;
  });

  it("keeps a file larger than one write, with its type, beside the Library", async () => {
    const files = await createTauriMediaFiles();
    const bytes = new Uint8Array(4 * 1024 * 1024 + 5).fill(7);
    await files.save(ID, new Blob([bytes], { type: "image/svg+xml" }));
    expect([...disk.keys()]).toEqual([`/cfg/media/${ID}.image_svg+xml`]);
    expect(await files.list()).toEqual([{ id: ID, size: bytes.length }]);
    const read = await files.read(ID);
    expect(read?.type).toBe("image/svg+xml");
    expect(read?.size).toBe(bytes.length);
    await files.remove(ID);
    expect(await files.read(ID)).toBeNull();
  });

  it("does not list a file whose write was interrupted", async () => {
    const files = await createTauriMediaFiles();
    failRename.on = true;
    await expect(files.save(ID, new Blob(["x"], { type: "video/mp4" }))).rejects.toThrow("crash");
    expect(await files.list()).toEqual([]);
  });

  it("refuses an id that could leave the folder", async () => {
    const files = await createTauriMediaFiles();
    await expect(files.save("../../x", new Blob(["x"]))).rejects.toThrow("Invalid");
  });
});
