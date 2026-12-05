import { describe, expect, it } from "vitest";
import { widgetTitle } from "@/features/canvas/widget";
import { WIDGET_TEMPLATES } from "@/features/canvas/widgetTemplates";

describe("WIDGET_TEMPLATES", () => {
  it("offers Blank, Calculator and Dice roller with their spec sizes", () => {
    expect(
      WIDGET_TEMPLATES.map(({ id, width, height, live }) => ({ id, width, height, live }))
    ).toEqual([
      { id: "blank", width: 320, height: 240, live: false },
      { id: "calculator", width: 300, height: 480, live: true },
      { id: "dice", width: 360, height: 480, live: false },
    ]);
  });

  it("ships each template as a full HTML document", () => {
    for (const template of WIDGET_TEMPLATES) {
      expect(template.html.trimStart().toLowerCase().startsWith("<!doctype html>")).toBe(true);
    }
    expect(widgetTitle(WIDGET_TEMPLATES[1].html)).toBe("Calculator");
    expect(widgetTitle(WIDGET_TEMPLATES[2].html)).toBe("Dice");
  });
});
