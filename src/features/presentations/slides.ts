import { effectDefaults } from "@/features/presentations/effects/catalogue";
import {
  DESIGN_SCHEMA_VERSION,
  type DesignLabel,
  type DesignLayer,
  type DesignShape,
} from "@/features/design/scene/model";
import { getTheme, type PresentationTheme } from "@/features/presentations/themes";
import {
  PRESENTATION_SCHEMA_VERSION,
  SLIDE_SIZES,
  type PresentationDoc,
  type Slide,
  type SlideLayout,
  type SlideSize,
} from "@/features/presentations/types";

export interface LayoutNames {
  title: string;
  subtitle: string;
  body: string;
  quote: string;
  attribution: string;
  caption: string;
  frame: string;
}

export interface SlideText {
  title?: string;
  subtitle?: string;
  body?: string;
}

interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LabelSpec {
  name: string;
  text: string;
  size: number;
  role: "title" | "text" | "accent";
  align?: DesignLabel["align"];
  italic?: boolean;
  list?: DesignLabel["list"];
}

function label(theme: PresentationTheme, frame: Frame, spec: LabelSpec): DesignLabel {
  const isTitle = spec.role === "title";
  const lineHeight = 1.25;
  return {
    id: crypto.randomUUID(),
    kind: "label",
    name: spec.name,
    opacity: 1,
    locked: false,
    hidden: false,
    ...frame,
    rotation: 0,
    text: spec.text,
    font: isTitle ? theme.headingFont : theme.bodyFont,
    size: spec.size,
    weight: isTitle ? "bold" : "normal",
    italic: spec.italic ?? false,
    align: spec.align ?? "left",
    letterSpacing: 0,
    lineHeight,
    sizing: "fixed",
    bend: 0,
    fill: {
      type: "solid",
      color:
        spec.role === "title"
          ? theme.titleColor
          : spec.role === "accent"
            ? theme.accent
            : theme.textColor,
    },
    ...(spec.list === undefined ? {} : { list: spec.list }),
  };
}

function frameShape(theme: PresentationTheme, frame: Frame, name: string): DesignShape {
  return {
    id: crypto.randomUUID(),
    kind: "shape",
    name,
    opacity: 1,
    locked: false,
    hidden: false,
    ...frame,
    rotation: 0,
    shape: "rectangle",
    cornerRadius: 24,
    fill: { type: "solid", color: "transparent" },
    stroke: { color: theme.accent, width: 4 },
  };
}

function layoutLayers(
  layout: SlideLayout,
  theme: PresentationTheme,
  size: SlideSize,
  names: LayoutNames,
  text: SlideText
): DesignLayer[] {
  const { width, height } = SLIDE_SIZES[size];
  const margin = 120;
  const inner = width - margin * 2;
  const row = (y: number, h: number): Frame => ({ x: margin, y, width: inner, height: h });
  switch (layout) {
    case "title":
      return [
        label(theme, row(height * 0.34, 140), {
          name: names.title,
          text: text.title ?? names.title,
          size: 112,
          role: "title",
          align: "center",
        }),
        label(theme, row(height * 0.62, 70), {
          name: names.subtitle,
          text: text.subtitle ?? names.subtitle,
          size: 52,
          role: "accent",
          align: "center",
        }),
      ];
    case "titleBody":
      return [
        label(theme, row(margin, 100), {
          name: names.title,
          text: text.title ?? names.title,
          size: 80,
          role: "title",
        }),
        label(theme, row(margin + 200, height - margin * 2 - 200), {
          name: names.body,
          text: text.body ?? names.body,
          size: 48,
          role: "text",
          list: "bullet",
        }),
      ];
    case "image":
      return [
        label(theme, row(margin * 0.6, 90), {
          name: names.title,
          text: text.title ?? names.title,
          size: 72,
          role: "title",
        }),
        frameShape(theme, row(margin * 2, height - margin * 3.4), names.frame),
        label(theme, row(height - margin * 1.1, 55), {
          name: names.caption,
          text: names.caption,
          size: 40,
          role: "text",
          align: "center",
        }),
      ];
    case "quote":
      return [
        label(theme, row(height * 0.3, 280), {
          name: names.quote,
          text: names.quote,
          size: 72,
          role: "title",
          align: "center",
          italic: true,
        }),
        label(theme, row(height * 0.72, 60), {
          name: names.attribution,
          text: names.attribution,
          size: 44,
          role: "accent",
          align: "center",
        }),
      ];
    case "blank":
      return [];
  }
}

export function createSlide(
  layout: SlideLayout,
  themeId: string,
  size: SlideSize,
  names: LayoutNames,
  text: SlideText = {}
): Slide {
  const theme = getTheme(themeId);
  const { width, height } = SLIDE_SIZES[size];
  return {
    id: crypto.randomUUID(),
    notes: "",
    transition: effectDefaults("none"),
    builds: [],
    scene: {
      schemaVersion: DESIGN_SCHEMA_VERSION,
      doc: { width, height, dpi: 144, bleed: 0, safeMargin: 0 },
      background: { type: "solid", color: theme.background },
      images: {},
      layers: layoutLayers(layout, theme, size, names, text),
    },
  };
}

export function createPresentationDoc(
  themeId: string,
  size: SlideSize,
  slides: Slide[]
): PresentationDoc {
  return { schemaVersion: PRESENTATION_SCHEMA_VERSION, size, themeId, slides };
}
