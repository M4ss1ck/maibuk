import type { DesignLayer, DesignScene } from "@/features/design/scene/model";
import type { PresentationDoc } from "@/features/presentations/types";

export type ThemeId = "paper" | "ink" | "slate" | "sunrise";

export interface PresentationTheme {
  id: ThemeId;
  background: string;
  headingFont: string;
  bodyFont: string;
  titleColor: string;
  textColor: string;
  accent: string;
}

export const PRESENTATION_THEMES: readonly PresentationTheme[] = [
  {
    id: "paper",
    background: "#faf7f0",
    headingFont: "Georgia",
    bodyFont: "Palatino",
    titleColor: "#1f1a14",
    textColor: "#3b332a",
    accent: "#9a4f24",
  },
  {
    id: "ink",
    background: "#14161c",
    headingFont: "Trebuchet MS",
    bodyFont: "Verdana",
    titleColor: "#ffffff",
    textColor: "#d5d9e2",
    accent: "#e8b04a",
  },
  {
    id: "slate",
    background: "#1f3a4d",
    headingFont: "Arial",
    bodyFont: "Helvetica",
    titleColor: "#f2f7fa",
    textColor: "#c9dbe6",
    accent: "#63c7b2",
  },
  {
    id: "sunrise",
    background: "#fff1e6",
    headingFont: "Garamond",
    bodyFont: "Times New Roman",
    titleColor: "#7a1f3d",
    textColor: "#4a2a33",
    accent: "#e4572e",
  },
];

export const DEFAULT_THEME_ID = PRESENTATION_THEMES[0].id;

export function getTheme(id: string): PresentationTheme {
  return PRESENTATION_THEMES.find((theme) => theme.id === id) ?? PRESENTATION_THEMES[0];
}

const COLOR_ROLES = ["titleColor", "textColor", "accent"] as const;
const FONT_ROLES = ["headingFont", "bodyFont"] as const;

function mapValue<K extends keyof PresentationTheme>(
  value: string,
  roles: readonly K[],
  from: PresentationTheme,
  to: PresentationTheme
): string {
  const role = roles.find((candidate) => from[candidate] === value);
  return role === undefined ? value : (to[role] as string);
}

function rethemeLayer(
  layer: DesignLayer,
  from: PresentationTheme,
  to: PresentationTheme
): DesignLayer {
  const color = (value: string) => mapValue(value, COLOR_ROLES, from, to);
  if (layer.kind === "label" || layer.kind === "shape") {
    const fill =
      layer.fill.type === "solid"
        ? { type: "solid" as const, color: color(layer.fill.color) }
        : layer.fill;
    const stroke = layer.stroke && { ...layer.stroke, color: color(layer.stroke.color) };
    const painted = stroke === undefined ? { ...layer, fill } : { ...layer, fill, stroke };
    return painted.kind === "label"
      ? { ...painted, font: mapValue(painted.font, FONT_ROLES, from, to) }
      : painted;
  }
  if (layer.kind === "line") {
    return { ...layer, stroke: { ...layer.stroke, color: color(layer.stroke.color) } };
  }
  return layer.kind === "fill" ? { ...layer, color: color(layer.color) } : layer;
}

export function rethemeScene(
  scene: DesignScene,
  from: PresentationTheme,
  to: PresentationTheme
): DesignScene {
  const background =
    scene.background.type === "solid" && scene.background.color === from.background
      ? { type: "solid" as const, color: to.background }
      : scene.background;
  return { ...scene, background, layers: scene.layers.map((l) => rethemeLayer(l, from, to)) };
}

export function applyTheme(doc: PresentationDoc, themeId: string): PresentationDoc {
  const from = getTheme(doc.themeId);
  const to = getTheme(themeId);
  if (from === to) return doc;
  return {
    ...doc,
    themeId: to.id,
    slides: doc.slides.map((slide) => ({ ...slide, scene: rethemeScene(slide.scene, from, to) })),
  };
}
