import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({
  isWeb: true,
  downloadFile: vi.fn(),
  writeFile: vi.fn<(path: string, data: Uint8Array) => Promise<void>>(async () => {}),
  save: vi.fn<(options: unknown) => Promise<string | null>>(async () => null),
}));

vi.mock("@/lib/platform", () => ({
  get IS_WEB() {
    return platform.isWeb;
  },
  getFileSystem: vi.fn(async () => ({
    downloadFile: platform.downloadFile,
    writeFile: platform.writeFile,
  })),
  getDialog: vi.fn(async () => ({
    save: platform.save,
  })),
}));

import { saveCsvFile } from "@/features/data-table/save-csv-file";

const csv = "text\r\nAlpha";
const bytes = new TextEncoder().encode(csv);

describe("saveCsvFile", () => {
  beforeEach(() => {
    platform.isWeb = true;
    platform.downloadFile.mockClear();
    platform.writeFile.mockClear();
    platform.save.mockReset();
  });

  it("downloads the CSV on web", async () => {
    platform.isWeb = true;

    const saved = await saveCsvFile("books.csv", csv);

    expect(saved).toBe(true);
    expect(platform.downloadFile).toHaveBeenCalledWith("books.csv", bytes, "text/csv");
  });

  it("writes the file through the save dialog on desktop", async () => {
    platform.isWeb = false;
    platform.save.mockResolvedValueOnce("/tmp/books.csv");

    const saved = await saveCsvFile("books.csv", csv);

    expect(saved).toBe(true);
    expect(platform.save).toHaveBeenCalledWith({
      defaultPath: "books.csv",
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    expect(platform.writeFile).toHaveBeenCalledWith("/tmp/books.csv", bytes);
  });

  it("returns false and writes nothing when the save dialog is cancelled", async () => {
    platform.isWeb = false;
    platform.save.mockResolvedValueOnce(null);

    const saved = await saveCsvFile("books.csv", csv);

    expect(saved).toBe(false);
    expect(platform.writeFile).not.toHaveBeenCalled();
  });
});
