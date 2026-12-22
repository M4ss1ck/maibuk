// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { createElement } from "react";
import { PluginIcon } from "@/components/plugins/PluginIcon";
import {
  listPluginCanvasReferences,
  openPluginCanvasReference,
  resolvePluginCanvasReferences,
} from "@/features/plugins/canvas-reference-requests";
import type { PluginCanvasReferenceSourceDef } from "@/features/plugins/contributions-registry";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { withPluginReturnTarget } from "@/features/plugins/navigation";
import type { CanvasReferenceSource } from "@/features/canvas/references";

function pluginSourceIcon(def: PluginCanvasReferenceSourceDef): CanvasReferenceSource["icon"] {
  function PluginSourceIcon({ className }: { className?: string }) {
    return createElement(PluginIcon, { icon: def.icon, className });
  }
  return PluginSourceIcon;
}

export function pluginReferenceSource(def: PluginCanvasReferenceSourceDef): CanvasReferenceSource {
  return {
    id: def.id,
    label: def.label,
    icon: pluginSourceIcon(def),
    card: "generic",
    ...(def.preview === undefined ? {} : { preview: def.preview }),
    fromPlugin: true,

    list(query) {
      return listPluginCanvasReferences(getPluginLifecycle(), def, query);
    },

    resolve(ids) {
      return resolvePluginCanvasReferences(getPluginLifecycle(), def, ids);
    },

    open(id, { canvasId, canvasTitle }) {
      return withPluginReturnTarget(
        def.pluginId,
        { to: `/canvas/${canvasId}`, label: canvasTitle },
        () => openPluginCanvasReference(getPluginLifecycle(), def, id)
      );
    },
  };
}
