import { describe, expect, it } from "vitest";
import { PRESETS, getPreset } from "@/features/covers/scene/defaults";
import {
  TEMPLATES,
  buildTemplateScene,
  buildTemplateSceneV2,
  withCoverPreset,
} from "@/features/covers/scene/templates";

const args = { title: "The Great Book", author: "Jane Doe", presetId: "6x9" };

describe("TEMPLATES", () => {
  it("exposes several templates with unique ids", () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(3);
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("buildTemplateScene", () => {
  it("produces a v1 scene containing the title and author text", () => {
    for (const tpl of TEMPLATES) {
      const scene = buildTemplateScene(tpl.id, args);
      expect(scene.schemaVersion).toBe(1);
      expect(scene.doc.width).toBe(1800);
      const texts = scene.layers.filter((l) => l.type === "text");
      const joined = texts.map((l) => (l.type === "text" ? l.text : "")).join(" ");
      expect(joined).toContain("The Great Book");
      expect(joined).toContain("Jane Doe");
    }
  });

  it("falls back to the first template for an unknown id", () => {
    const scene = buildTemplateScene("does-not-exist", args);
    expect(scene.schemaVersion).toBe(1);
    expect(scene.layers.length).toBeGreaterThan(0);
  });
});

describe("buildTemplateSceneV2", () => {
  it("produces a v2 scene with labelled title and author for every template", () => {
    const preset = getPreset(args.presetId);
    for (const tpl of TEMPLATES) {
      const scene = buildTemplateSceneV2(tpl.id, args);
      expect(scene.schemaVersion).toBe(2);
      expect(scene.doc).toEqual({
        width: preset.width,
        height: preset.height,
        dpi: preset.dpi,
        bleed: 0,
        safeMargin: Math.round(preset.width * 0.05),
        presetId: preset.id,
      });
      const labels = scene.layers.filter((l) => l.kind === "label");
      expect(labels.length).toBeGreaterThanOrEqual(2);
      const texts = labels.map((l) => l.text);
      expect(texts).toContain(args.title);
      expect(texts).toContain(args.author);
    }
  });

  it("sizes the doc to the requested preset", () => {
    for (const preset of PRESETS) {
      const scene = buildTemplateSceneV2(TEMPLATES[0].id, { ...args, presetId: preset.id });
      expect(scene.doc).toEqual({
        width: preset.width,
        height: preset.height,
        dpi: preset.dpi,
        bleed: 0,
        safeMargin: Math.round(preset.width * 0.05),
        presetId: preset.id,
      });
    }
  });
});

describe("withCoverPreset", () => {
  it("changes size, dpi and preset id, keeps bleed, and preserves the rest by reference", () => {
    const scene = buildTemplateSceneV2(TEMPLATES[0].id, args);
    scene.doc.bleed = 18;
    scene.images["img-1"] = "data:image/png;base64,AAA";
    scene.layers.push({
      id: "picture-1",
      name: "picture",
      kind: "picture",
      opacity: 1,
      locked: false,
      hidden: false,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      image: "img-1",
    });
    const before = structuredClone(scene);

    const next = withCoverPreset(scene, "8.5x11");
    const preset = getPreset("8.5x11");

    expect(next).not.toBe(scene);
    expect(next.doc).toEqual({
      width: preset.width,
      height: preset.height,
      dpi: preset.dpi,
      bleed: 18,
      safeMargin: Math.round(preset.width * 0.05),
      presetId: preset.id,
    });
    expect(next.layers).toBe(scene.layers);
    expect(next.images).toBe(scene.images);
    expect(next.background).toBe(scene.background);
    expect(scene).toEqual(before);
  });
});
