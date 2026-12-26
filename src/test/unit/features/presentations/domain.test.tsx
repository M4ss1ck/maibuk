import { describe, expect, it } from "vitest";
import type { DesignLabel } from "@/features/design/scene/model";
import { designLabelLayout, designSceneSvg } from "@/features/design/scene/svg";
import { buildSteps, revealAt } from "@/features/presentations/builds";
import { chapterHeadings, createFromBook } from "@/features/presentations/fromBook";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { createFromTemplate, PRESENTATION_TEMPLATES } from "@/features/presentations/templates";
import { applyTheme, PRESENTATION_THEMES, getTheme } from "@/features/presentations/themes";
import { SLIDE_LAYOUTS, type Slide } from "@/features/presentations/types";
import { build, slideNames } from "./support";

const measure = (line: string) => line.length * 10;
const labels = (slide: Slide) =>
  slide.scene.layers.filter((layer): layer is DesignLabel => layer.kind === "label");
const svg = (slide: Slide, step: number) =>
  designSceneSvg(slide.scene, () => measure, { reveal: revealAt(slide, step), idPrefix: "a-" });

describe("Slide Layouts", () => {
  it.each(SLIDE_LAYOUTS)("seeds a %s Slide inside the Slide", (layout) => {
    const slide = createSlide(layout, "paper", "4:3", slideNames);
    expect(slide.scene.doc).toMatchObject({ width: 1440, height: 1080 });
    expect(slide.scene.layers.length > 0).toBe(layout !== "blank");
    for (const layer of slide.scene.layers) {
      if (!("width" in layer)) continue;
      expect(layer.x + layer.width).toBeLessThanOrEqual(1440);
      expect(layer.y + layer.height).toBeLessThanOrEqual(1080);
    }
  });

  it("builds every template with the chosen size", () => {
    for (const template of PRESENTATION_TEMPLATES) {
      const doc = createFromTemplate(template, "16:9", slideNames);
      expect(doc.slides).toHaveLength(template.layouts.length);
      expect(doc.themeId).toBe(template.themeId);
    }
  });
});

describe("Presentation Themes", () => {
  it("keeps every role distinct, so a switch can tell them apart", () => {
    for (const theme of PRESENTATION_THEMES) {
      expect(theme.headingFont).not.toBe(theme.bodyFont);
      expect(new Set([theme.titleColor, theme.textColor, theme.accent]).size).toBe(3);
    }
  });

  it("restyles themed values and keeps what the author changed", () => {
    const slide = createSlide("title", "paper", "16:9", slideNames);
    const [title, subtitle] = labels(slide);
    subtitle.fill = { type: "solid", color: "#00ff00" };
    const doc = applyTheme(createPresentationDoc("paper", "16:9", [slide]), "ink");
    const ink = getTheme("ink");
    const [newTitle, newSubtitle] = labels(doc.slides[0]);
    expect(doc.slides[0].scene.background).toEqual({ type: "solid", color: ink.background });
    expect(newTitle).toMatchObject({
      id: title.id,
      font: ink.headingFont,
      fill: { color: ink.titleColor },
    });
    expect(newSubtitle).toMatchObject({ font: ink.bodyFont, fill: { color: "#00ff00" } });
  });
});

describe("Creating from a Book", () => {
  it("reads Headings and no prose", () => {
    expect(
      chapterHeadings("<h2>One  <em>two</em></h2><p>prose</p><h3> </h3><h1>Three</h1>")
    ).toEqual(["One two", "Three"]);
  });

  it("makes a title Slide, then one Slide per Chapter with its Headings as bullets", () => {
    const doc = createFromBook(
      { title: "Dune", authorName: "Frank" },
      [
        { title: "Arrakis", content: "<h2>Sand</h2><p>Long prose</p><h2>Spice</h2>" },
        { title: "Caladan", content: null },
      ],
      "paper",
      "16:9",
      slideNames
    );
    expect(doc.slides.map((slide) => labels(slide).map((label) => label.text))).toEqual([
      ["Dune", "Frank"],
      ["Arrakis", "Sand\nSpice"],
      ["Caladan"],
    ]);
    expect(labels(doc.slides[1])[1].list).toBe("bullet");
  });
});

describe("list Labels and Builds", () => {
  const listSlide = () => {
    const slide = createSlide("titleBody", "paper", "16:9", slideNames, { body: "a\nb\nc" });
    const [title, body] = labels(slide);
    slide.builds = [
      build(body.id, "appear", { byItem: true }),
      build(title.id, "fade"),
      build("gone", "fade"),
    ];
    return { slide, title, body };
  };

  it("prefixes each item with a bullet or its number", () => {
    const { body } = listSlide();
    expect(designLabelLayout(body, measure).lines).toEqual(["• a", "• b", "• c"]);
    expect(designLabelLayout({ ...body, list: "number" }, measure).lines).toEqual([
      "1. a",
      "2. b",
      "3. c",
    ]);
  });

  it("counts one click per list item, in the author's order", () => {
    const { slide } = listSlide();
    expect(buildSteps(slide).map(([action]) => action.item)).toEqual([0, 1, 2, null]);
  });

  it("reveals layers and items step by step without moving them", () => {
    const { slide, title, body } = listSlide();
    expect(svg(slide, 0)).not.toContain(title.id);
    expect(svg(slide, 0)).not.toContain(body.id);
    const second = svg(slide, 1);
    expect(second).toContain("• a</tspan>");
    expect(second).toMatch(/visibility="hidden">• b</);
    const last = svg(slide, 4);
    expect(last).not.toContain('visibility="hidden"');
    expect(last).toContain(`data-layer-id="${title.id}`);
  });

  it("lets a layer leave on the click that brings another in", () => {
    const { slide, title, body } = listSlide();
    slide.builds = [
      build(title.id, "fade", { phase: "exit" }),
      build(body.id, "fade", { withPrevious: true }),
      build(body.id, "fade", { phase: "exit" }),
    ];
    const shown = (step: number) =>
      [title, body].filter(({ id }) => !revealAt(slide, step).hidden.has(id)).map(({ id }) => id);
    expect(buildSteps(slide)).toHaveLength(2);
    expect([0, 1, 2].map(shown)).toEqual([[title.id], [body.id], []]);
  });

  it("starts the first item together with the previous Build and removes a list whole", () => {
    const { slide, title, body } = listSlide();
    slide.builds = [
      build(title.id),
      build(body.id, "fade", { byItem: true, withPrevious: true }),
      build(body.id, "fade", { phase: "exit", byItem: true }),
    ];
    expect(buildSteps(slide).map((step) => step.map((action) => action.item))).toEqual([
      [null, 0],
      [1],
      [2],
      [null],
    ]);
    expect(svg(slide, 1)).toContain("• a</tspan>");
    expect(svg(slide, 4)).not.toContain(body.id);
  });

  it("shows everything without a reveal, as exports do", () => {
    const { slide } = listSlide();
    const full = designSceneSvg(slide.scene, () => measure);
    expect(full).toContain("• c");
    expect(full).not.toContain("visibility");
  });
});
