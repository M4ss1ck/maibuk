// @vitest-environment jsdom
/**
 * Imported fonts (#955) through the Plugin test kit: the real broker and File
 * Grant fakes. An import keeps a File Grant and the font's name, never its
 * bytes, in Plugin storage; a gone file fails the read the Frame falls back on.
 */

import { createPluginClient } from "@/plugin-sdk";
import { createTestHost } from "@/features/plugins/test-kit";
import { describe, expect, it } from "vitest";
import { createFontStore, familyFromFileName } from "./fonts";
import { FONTS_KEY, type ImportedFont } from "./shelf";
import { fontBytes, pdfBytes, readerManifest } from "./test-support";

function setup() {
  const storage = new Map<string, unknown>();
  const host = createTestHost({ manifest: readerManifest(), storage });
  const client = createPluginClient(host.port);
  return { host, storage, client, fonts: createFontStore(client) };
}

describe("importing a font (#955)", () => {
  it("keeps a File Grant and the family name, and no font bytes in Plugin storage", async () => {
    const { host, storage, fonts } = setup();
    try {
      const bytes = fontBytes("EB Garamond");
      host.files.queuePick({ name: "EBGaramond-Regular.ttf", bytes });
      const font = await fonts.importFont();
      expect(font).toMatchObject({ name: "EB Garamond", fileName: "EBGaramond-Regular.ttf" });
      const grants = await host.files.grants();
      expect(grants).toHaveLength(1);
      const stored = storage.get(FONTS_KEY) as ImportedFont[];
      expect(stored).toEqual([font]);
      expect(stored[0].grant).toBe(grants[0].grant);
      expect([...storage.keys()]).toEqual([FONTS_KEY]);
      expect(JSON.stringify([...storage.values()]).length).toBeLessThan(bytes.length + 200);
      expect(JSON.stringify([...storage.values()])).not.toContain("bytes");
      expect(new Uint8Array(await fonts.read(font?.id ?? ""))).toEqual(bytes);
    } finally {
      await host.stop();
    }
  });

  it("refuses a file that is not a font and releases its grant", async () => {
    const { host, storage, fonts } = setup();
    try {
      host.files.queuePick({ name: "Dune.ttf", bytes: pdfBytes("not a font") });
      await expect(fonts.importFont()).rejects.toMatchObject({ code: "font-unreadable" });
      await expect(host.files.grants()).resolves.toHaveLength(0);
      expect(storage.has(FONTS_KEY)).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("does nothing when the author cancels the picker", async () => {
    const { host, storage, fonts } = setup();
    try {
      host.files.queuePick(null);
      await expect(fonts.importFont()).resolves.toBeNull();
      expect(storage.size).toBe(0);
    } finally {
      await host.stop();
    }
  });

  it("fails the read once the font file is gone", async () => {
    const { host, fonts } = setup();
    try {
      host.files.queuePick({ name: "Garamond.ttf", bytes: fontBytes("Garamond") });
      const font = await fonts.importFont();
      host.files.setMissing(font?.grant ?? "");
      await expect(fonts.read(font?.id ?? "")).rejects.toThrow();
    } finally {
      await host.stop();
    }
  });

  it("removing a font forgets it and releases its grant", async () => {
    const { host, fonts } = setup();
    try {
      host.files.queuePick({ name: "Garamond.ttf", bytes: fontBytes("Garamond") });
      const font = await fonts.importFont();
      await expect(fonts.remove(font?.id ?? "")).resolves.toEqual([]);
      await expect(fonts.list()).resolves.toEqual([]);
      await expect(host.files.grants()).resolves.toHaveLength(0);
    } finally {
      await host.stop();
    }
  });
});

describe("familyFromFileName()", () => {
  it("names a WOFF2 font after its file", () => {
    expect(familyFromFileName("EBGaramond-Regular.woff2")).toBe("EB Garamond");
    expect(familyFromFileName("my_font.otf")).toBe("my font");
  });
});
