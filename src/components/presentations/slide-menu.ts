import type { TFunction } from "i18next";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  Copy,
  Eye,
  EyeOff,
  List,
  Lock,
  LogIn,
  LogOut,
  Palette,
  Plus,
  SendToBack,
  SlidersHorizontal,
  Trash2,
  Unlock,
  WandSparkles,
} from "lucide-react";
import { parseColor } from "react-aria-components";
import { DEFAULT_COLOR_PRESETS } from "@/components/ui/ColorPickerControl";
import type { ItemAction } from "@/components/ui/ItemActionsMenu";
import type { DesignLayer, DesignScene } from "@/features/design/scene/model";
import { buildFor } from "@/features/presentations/builds";
import {
  effectsFor,
  type EffectId,
  type EffectUse,
} from "@/features/presentations/effects/catalogue";
import type { DeckEditor } from "@/features/presentations/deck-editor";
import { effectLabel } from "@/components/presentations/effect-label";
import { getTheme } from "@/features/presentations/themes";
import { SLIDE_LAYOUTS, type Slide, type SlideLayout } from "@/features/presentations/types";

export interface SlideMenuContext {
  t: TFunction;
  locale: string;
  deck: DeckEditor;
  slide: Slide;
  openProperties?: () => void;
  onPickEffect?: (use: EffectUse, layerId: string | null, effect: EffectId | null) => void;
}

export interface SlideEditMenuContext extends SlideMenuContext {
  addSlide: (layout: SlideLayout) => void;
  openProperties: () => void;
}

function pickEffect(
  { deck, slide, onPickEffect }: SlideMenuContext,
  use: EffectUse,
  layerId: string | null,
  effect: EffectId | null
): void {
  if (onPickEffect) onPickEffect(use, layerId, effect);
  else deck.setEffect(slide.id, use, layerId, effect);
}

type Paint = { type: string; color?: string };

const solidColor = (paint: Paint) => (paint.type === "solid" ? (paint.color ?? null) : null);

function colorAction(
  { t, locale, deck, openProperties }: SlideMenuContext,
  id: string,
  label: string,
  current: string | null,
  isDisabled: boolean,
  onPick: (color: string) => void
): ItemAction {
  const theme = getTheme(deck.getSnapshot().doc.themeId);
  const offered = [
    theme.titleColor,
    theme.textColor,
    theme.accent,
    theme.background,
    ...DEFAULT_COLOR_PRESETS,
  ].map((color) => color.toLowerCase());
  const names = new Set<string>();
  const swatches = [...new Set(offered)].map((color) => {
    const name = parseColor(color).getColorName(locale);
    const label = names.has(name) ? `${name} (${color})` : name;
    names.add(name);
    // command-exempt: a color is a value for the item under the menu, not an action of its own
    return {
      id: color,
      label,
      swatch: color,
      isCurrent: current?.toLowerCase() === color,
      onAction: () => onPick(color),
    };
  });
  // command-exempt: acts on the item under the menu
  return {
    id,
    label,
    icon: Palette,
    isDisabled,
    children: [
      ...swatches,
      ...(openProperties
        ? [
            // command-exempt: opens the panel for the item under the menu
            {
              id: "moreColors",
              label: t("presentations.editor.moreColors"),
              icon: SlidersHorizontal,
              onAction: openProperties,
            },
          ]
        : []),
    ],
  };
}

export function slideStyleActions(context: SlideMenuContext): ItemAction[] {
  const { t, deck, slide } = context;
  return [
    // command-exempt: a transition is a value of the Slide under the menu
    {
      id: "transition",
      label: t("presentations.editor.transition"),
      icon: WandSparkles,
      // command-exempt: a transition is a value of the Slide under the menu
      children: effectsFor("slide").map((transition) => ({
        id: transition,
        label: t(`presentations.effects.${transition}`),
        isCurrent: slide.transition.effect === transition,
        onAction: () => pickEffect(context, "slide", null, transition),
      })),
    },
    colorAction(
      context,
      "backgroundColor",
      t("presentations.editor.backgroundColor"),
      solidColor(slide.scene.background),
      false,
      (color) =>
        deck.design.dispatch({ type: "setBackground", background: { type: "solid", color } })
    ),
  ];
}

export function slideActions(context: SlideEditMenuContext): ItemAction[] {
  const { t, deck, slide, addSlide } = context;
  const { slides } = deck.getSnapshot().doc;
  const index = slides.indexOf(slide);
  const background: SlideEditMenuContext = {
    ...context,
    openProperties: () => {
      deck.design.dispatch({ type: "select", id: null });
      context.openProperties();
    },
  };
  return [
    // command-exempt: each layout is a variant of the New Slide Command
    {
      id: "addSlide",
      label: t("presentations.editor.addSlide"),
      icon: Plus,
      // command-exempt: each layout is a variant of the New Slide Command
      children: SLIDE_LAYOUTS.map((layout) => ({
        id: layout,
        label: t(`presentations.layouts.${layout}`),
        onAction: () => addSlide(layout),
      })),
    },
    {
      id: "duplicateSlide",
      commandId: "presentationEditor.duplicateSlide",
      label: t("presentations.editor.duplicateSlide"),
      icon: Copy,
      onAction: () => deck.duplicateSlide(slide.id),
    },
    ...slideStyleActions(background),
    {
      id: "moveSlideUp",
      commandId: "presentationEditor.moveSlideUp",
      label: t("presentations.editor.moveSlideUp"),
      icon: ArrowUp,
      isDisabled: index === 0,
      onAction: () => deck.moveSlide(slide.id, index - 1),
    },
    {
      id: "moveSlideDown",
      commandId: "presentationEditor.moveSlideDown",
      label: t("presentations.editor.moveSlideDown"),
      icon: ArrowDown,
      isDisabled: index === slides.length - 1,
      onAction: () => deck.moveSlide(slide.id, index + 1),
    },
    {
      id: "deleteSlide",
      commandId: "presentationEditor.deleteSlide",
      label: t("presentations.editor.deleteSlide"),
      icon: Trash2,
      isDestructive: true,
      isDisabled: slides.length === 1,
      onAction: () => deck.removeSlide(slide.id),
    },
  ];
}

function layerColorActions(context: SlideMenuContext, layer: DesignLayer): ItemAction[] {
  const { t, deck } = context;
  const update = deck.design.dispatch;
  const { id, locked } = layer;
  const fill = t("presentations.editor.color");
  const stroke = t("cover.props.strokeColor");
  switch (layer.kind) {
    case "label":
      return [
        colorAction(context, "color", fill, solidColor(layer.fill), locked, (color) =>
          update({ type: "update", id, patch: { fill: { type: "solid", color } } })
        ),
      ];
    case "shape": {
      const outline = layer.stroke;
      return [
        colorAction(context, "color", fill, solidColor(layer.fill), locked, (color) =>
          update({ type: "update", id, patch: { fill: { type: "solid", color } } })
        ),
        ...(outline
          ? [
              colorAction(context, "strokeColor", stroke, outline.color, locked, (color) =>
                update({ type: "update", id, patch: { stroke: { ...outline, color } } })
              ),
            ]
          : []),
      ];
    }
    case "line":
      return [
        colorAction(context, "strokeColor", stroke, layer.stroke.color, locked, (color) =>
          update({ type: "update", id, patch: { stroke: { ...layer.stroke, color } } })
        ),
      ];
    case "fill":
      return [
        colorAction(context, "color", fill, layer.color, locked, (color) =>
          update({ type: "update", id, patch: { color } })
        ),
      ];
    case "picture":
    case "media":
      return [];
  }
}

function listAction({ t, deck }: SlideMenuContext, layer: DesignLayer): ItemAction[] {
  if (layer.kind !== "label") return [];
  return [
    // command-exempt: a list style is a value of the Label under the menu
    {
      id: "list",
      label: t("presentations.list.label"),
      icon: List,
      isDisabled: layer.locked,
      // command-exempt: a list style is a value of the Label under the menu
      children: ([undefined, "bullet", "number"] as const).map((list) => ({
        id: list ?? "none",
        label: t(`presentations.list.${list ?? "none"}`),
        isCurrent: layer.list === list,
        onAction: () => deck.design.dispatch({ type: "update", id: layer.id, patch: { list } }),
      })),
    },
  ];
}

function buildAction(
  context: SlideMenuContext,
  layer: DesignLayer,
  phase: "entrance" | "exit"
): ItemAction {
  const { t, slide } = context;
  const build = buildFor(slide, layer.id, phase);
  const choose = (effect: EffectId | null) => pickEffect(context, phase, layer.id, effect);
  // command-exempt: a Build is a value of the layer under the menu
  return {
    id: phase,
    label: t(`presentations.editor.${phase}`),
    icon: phase === "entrance" ? LogIn : LogOut,
    children: [
      // command-exempt: a Build is a value of the layer under the menu
      {
        id: "none",
        label: t("presentations.effects.none"),
        isCurrent: build === undefined,
        onAction: () => choose(null),
      },
      // command-exempt: a Build is a value of the layer under the menu
      ...effectsFor(phase, { text: layer.kind === "label" }).map((effect) => ({
        id: effect,
        label: effectLabel(t, effect, phase),
        isCurrent: build?.settings.effect === effect,
        onAction: () => choose(effect),
      })),
    ],
  };
}

export function layerStyleActions(context: SlideMenuContext, layer: DesignLayer): ItemAction[] {
  return [
    ...layerColorActions(context, layer),
    ...listAction(context, layer),
    buildAction(context, layer, "entrance"),
    buildAction(context, layer, "exit"),
  ];
}

export function layerActions(context: SlideEditMenuContext, layer: DesignLayer): ItemAction[] {
  const { t, deck, openProperties } = context;
  const { layers }: DesignScene = context.slide.scene;
  const index = layers.findIndex((entry) => entry.id === layer.id);
  const { dispatch } = deck.design;
  const { id, locked } = layer;
  return [
    ...layerStyleActions(context, layer),
    {
      id: "duplicate",
      commandId: "coverDesigner.duplicate",
      label: t("cover.duplicate"),
      icon: Copy,
      onAction: () => dispatch({ type: "duplicate", id }),
    },
    {
      id: "bringForward",
      commandId: "coverDesigner.bringForward",
      label: t("presentations.editor.bringForward"),
      icon: BringToFront,
      isDisabled: index === layers.length - 1,
      onAction: () => dispatch({ type: "moveUp", id }),
    },
    {
      id: "sendBackward",
      commandId: "coverDesigner.sendBackward",
      label: t("presentations.editor.sendBackward"),
      icon: SendToBack,
      isDisabled: index === 0,
      onAction: () => dispatch({ type: "moveDown", id }),
    },
    // command-exempt: acts on the layer under the menu
    {
      id: "hide",
      label: t(layer.hidden ? "cover.svg.layers.showAction" : "cover.svg.layers.hideAction"),
      icon: layer.hidden ? Eye : EyeOff,
      onAction: () => dispatch({ type: "toggleHidden", id }),
    },
    // command-exempt: acts on the layer under the menu
    {
      id: "lock",
      label: t(locked ? "cover.svg.layers.unlockAction" : "cover.svg.layers.lockAction"),
      icon: locked ? Unlock : Lock,
      onAction: () => dispatch({ type: "toggleLocked", id }),
    },
    // command-exempt: opens the panel for the layer under the menu
    {
      id: "properties",
      label: t("cover.svg.layers.properties"),
      icon: SlidersHorizontal,
      onAction: openProperties,
    },
    {
      id: "delete",
      commandId: "common.delete",
      label: t("cover.svg.layers.delete"),
      icon: Trash2,
      isDestructive: true,
      onAction: () => dispatch({ type: "remove", id }),
    },
  ];
}
