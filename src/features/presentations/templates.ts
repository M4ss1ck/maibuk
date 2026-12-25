import {
  createPresentationDoc,
  createSlide,
  type LayoutNames,
} from "@/features/presentations/slides";
import type { PresentationDoc, SlideLayout, SlideSize } from "@/features/presentations/types";

export interface PresentationTemplate {
  id: "lecture" | "bookTalk" | "portfolio";
  themeId: string;
  layouts: readonly SlideLayout[];
}

export const PRESENTATION_TEMPLATES: readonly PresentationTemplate[] = [
  { id: "lecture", themeId: "paper", layouts: ["title", "titleBody", "titleBody", "quote"] },
  { id: "bookTalk", themeId: "ink", layouts: ["title", "image", "quote", "titleBody"] },
  { id: "portfolio", themeId: "slate", layouts: ["title", "image", "image", "blank"] },
];

export function createFromTemplate(
  template: PresentationTemplate,
  size: SlideSize,
  names: LayoutNames
): PresentationDoc {
  return createPresentationDoc(
    template.themeId,
    size,
    template.layouts.map((layout) => createSlide(layout, template.themeId, size, names))
  );
}
