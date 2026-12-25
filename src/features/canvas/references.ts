import type { TFunction } from "i18next";
import type { ComponentType } from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { NavigateFunction } from "react-router-dom";
import { create } from "zustand";
import { bookReferenceSource } from "@/features/canvas/bookReferenceSource";
import { canvasReferenceSource } from "@/features/canvas/canvasReferenceSource";
import { chapterReferenceSource } from "@/features/canvas/chapterReferenceSource";
import { noteReferenceSource } from "@/features/canvas/noteReferenceSource";
import { pluginReferenceSource } from "@/features/canvas/pluginReferenceSource";
import { presentationReferenceSource } from "@/features/canvas/presentationReferenceSource";
import type { CanvasNode } from "@/features/canvas/types";
import {
  type PluginCanvasReferenceSourceDef,
  getKnownPluginName,
  getPluginCanvasReferenceSources,
  onPluginContributionsChange,
} from "@/features/plugins/contributions-registry";
import { pluginIdOfContribution } from "@/features/plugins/ids";
import type { LocaleStringKey } from "@/lib/locale-keys";

export type CanvasReferenceCardKind = "note" | "book" | "chapter" | "canvas" | "generic";

export const CANVAS_REFERENCE_CARD_SIZES: Record<
  CanvasReferenceCardKind,
  { width: number; height: number }
> = {
  note: { width: 224, height: 176 },
  book: { width: 192, height: 480 },
  chapter: { width: 224, height: 208 },
  canvas: { width: 240, height: 200 },
  generic: { width: 224, height: 160 },
};

export const CANVAS_REFERENCE_PREVIEW_SIZES: Record<
  "landscape" | "portrait",
  { width: number; height: number }
> = {
  landscape: { width: 240, height: 320 },
  portrait: { width: 192, height: 480 },
};

export interface CanvasReferenceRow {
  id: string;
  title: string;
  subtitle?: string;
}

export type CanvasReferenceResolution =
  { status: "present"; title: string; value: unknown } | { status: "missing" };

export type CanvasReferenceOpenResult = "opened" | "missing";

export interface CanvasReferenceOpenContext {
  canvasId: string;
  canvasTitle: string;
  navigate: NavigateFunction;
}

interface CanvasReferenceSourceBase {
  id: string;
  icon: ComponentType<{ className?: string }>;
  card: CanvasReferenceCardKind;
  preview?: "landscape" | "portrait";
  list(query: string, context: { canvasId: string }): Promise<CanvasReferenceRow[]>;
  resolve(ids: readonly string[]): Promise<Record<string, CanvasReferenceResolution>>;
  open(id: string, context: CanvasReferenceOpenContext): Promise<CanvasReferenceOpenResult>;
  subscribe?(listener: () => void): () => void;
}

export type CanvasReferenceSource =
  | (CanvasReferenceSourceBase & { label: LocaleStringKey; fromPlugin?: undefined })
  | (CanvasReferenceSourceBase & { label: string; fromPlugin: true });

export function canvasReferenceSourceLabel(source: CanvasReferenceSource, t: TFunction): string {
  return source.fromPlugin === true ? source.label : t(source.label);
}

export const CANVAS_REFERENCE_SOURCES: readonly CanvasReferenceSource[] = [
  noteReferenceSource,
  bookReferenceSource,
  chapterReferenceSource,
  canvasReferenceSource,
  presentationReferenceSource,
];

let cachedPluginDefs: readonly PluginCanvasReferenceSourceDef[] | null = null;
let cachedMergedSources: readonly CanvasReferenceSource[] | null = null;

const pluginSources = new WeakMap<PluginCanvasReferenceSourceDef, CanvasReferenceSource>();

function pluginSourceFor(def: PluginCanvasReferenceSourceDef): CanvasReferenceSource {
  let source = pluginSources.get(def);
  if (source === undefined) {
    source = pluginReferenceSource(def);
    pluginSources.set(def, source);
  }
  return source;
}

export function getCanvasReferenceSources(): readonly CanvasReferenceSource[] {
  const pluginDefs = getPluginCanvasReferenceSources();
  if (cachedMergedSources !== null && pluginDefs === cachedPluginDefs) return cachedMergedSources;
  cachedPluginDefs = pluginDefs;
  cachedMergedSources = [...CANVAS_REFERENCE_SOURCES, ...pluginDefs.map(pluginSourceFor)];
  return cachedMergedSources;
}

export function useCanvasReferenceSources(): readonly CanvasReferenceSource[] {
  return useSyncExternalStore(onPluginContributionsChange, getCanvasReferenceSources);
}

export function useCanvasReferenceSource(id: string): CanvasReferenceSource | undefined {
  return useCanvasReferenceSources().find((source) => source.id === id);
}

export function getCanvasReferenceSource(id: string): CanvasReferenceSource | undefined {
  return getCanvasReferenceSources().find((source) => source.id === id);
}

export function canvasReferencePluginName(sourceId: string): string | undefined {
  const pluginId = pluginIdOfContribution(sourceId);
  return pluginId === null ? undefined : getKnownPluginName(pluginId);
}

export function canvasReferenceKey(source: string, targetId: string): string {
  return `${source}:${targetId}`;
}

interface CanvasReferenceResolutionsStore {
  resolutions: Record<string, CanvasReferenceResolution>;
  mergeAnswers(source: string, answers: Record<string, CanvasReferenceResolution>): void;
  markMissing(source: string, targetId: string): void;
  clear(): void;
}

export const useCanvasReferenceResolutions = create<CanvasReferenceResolutionsStore>((set) => ({
  resolutions: {},

  mergeAnswers: (source, answers) =>
    set((state) => {
      const resolutions = { ...state.resolutions };
      for (const [targetId, resolution] of Object.entries(answers)) {
        resolutions[canvasReferenceKey(source, targetId)] = resolution;
      }
      return { resolutions };
    }),

  markMissing: (source, targetId) =>
    set((state) => ({
      resolutions: {
        ...state.resolutions,
        [canvasReferenceKey(source, targetId)]: { status: "missing" },
      },
    })),

  clear: () => set({ resolutions: {} }),
}));

export function useCanvasReferenceResolution(
  source: string,
  targetId: string
): CanvasReferenceResolution | undefined {
  return useCanvasReferenceResolutions(
    (state) => state.resolutions[canvasReferenceKey(source, targetId)]
  );
}

export function markCanvasReferenceMissing(source: string, targetId: string): void {
  useCanvasReferenceResolutions.getState().markMissing(source, targetId);
}

interface CanvasReferenceGroup {
  source: CanvasReferenceSource;
  ids: string[];
}

function referenceGroups(
  nodes: readonly CanvasNode[],
  sources: readonly CanvasReferenceSource[]
): CanvasReferenceGroup[] {
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const idsBySource = new Map<string, Set<string>>();
  for (const node of nodes) {
    if (node.kind !== "reference") continue;
    if (!sourcesById.has(node.source)) continue;
    const ids = idsBySource.get(node.source) ?? new Set<string>();
    ids.add(node.targetId);
    idsBySource.set(node.source, ids);
  }

  const groups: CanvasReferenceGroup[] = [];
  for (const [id, ids] of idsBySource) {
    const source = sourcesById.get(id);
    if (source) groups.push({ source, ids: [...ids] });
  }
  return groups;
}

function referenceGroupsKey(groups: readonly CanvasReferenceGroup[]): string {
  return groups
    .map((group) => group.ids.map((id) => canvasReferenceKey(group.source.id, id)).join("|"))
    .join(";");
}

export function useResolveCanvasReferences(nodes: readonly CanvasNode[]): void {
  const sources = useCanvasReferenceSources();
  const groups = referenceGroups(nodes, sources);
  const groupsKey = referenceGroupsKey(groups);
  const askedThrough = useRef(new Map<string, CanvasReferenceSource>());

  useEffect(() => {
    let live = true;
    const unsubscribes: Array<() => void> = [];

    function merge(
      source: CanvasReferenceSource,
      answers: Record<string, CanvasReferenceResolution>
    ) {
      if (!live || Object.keys(answers).length === 0) return;
      useCanvasReferenceResolutions.getState().mergeAnswers(source.id, answers);
    }

    function resolveNow(source: CanvasReferenceSource, ids: readonly string[]): void {
      source.resolve(ids).then(
        (answers) => merge(source, answers),
        (error: unknown) => {
          if (!live) return;
          console.warn("[canvas] reference resolve failed", { source: source.id, error });
        }
      );
    }

    for (const { source, ids } of groups) {
      const seenBefore = askedThrough.current.get(source.id);
      askedThrough.current.set(source.id, source);
      const { resolutions } = useCanvasReferenceResolutions.getState();
      const toAsk =
        seenBefore !== undefined && seenBefore !== source
          ? ids
          : ids.filter((id) => resolutions[canvasReferenceKey(source.id, id)] === undefined);
      if (toAsk.length > 0) resolveNow(source, toAsk);

      const { subscribe } = source;
      if (subscribe) unsubscribes.push(subscribe(() => resolveNow(source, ids)));
    }

    return () => {
      live = false;
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [groupsKey, sources]);

  useEffect(
    () => () => {
      useCanvasReferenceResolutions.getState().clear();
    },
    []
  );
}

export async function openCanvasReference(
  node: { source: string; targetId: string },
  context: CanvasReferenceOpenContext
): Promise<CanvasReferenceOpenResult | "unavailable" | "failed"> {
  const source = getCanvasReferenceSource(node.source);
  let result: CanvasReferenceOpenResult | "unavailable" | "failed" = "unavailable";
  if (source) {
    try {
      result = await source.open(node.targetId, context);
    } catch {
      result = "failed";
    }
  }
  if (result === "missing") markCanvasReferenceMissing(node.source, node.targetId);
  console.debug("[canvas] reference open", { source: node.source, result });
  return result;
}

export function logCanvasReferencePlaced(source: string): void {
  console.debug("[canvas] reference placed", { source, result: "placed" });
}
