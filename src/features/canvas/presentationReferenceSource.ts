import { Presentation } from "lucide-react";
import type {
  CanvasReferenceOpenResult,
  CanvasReferenceResolution,
  CanvasReferenceRow,
  CanvasReferenceSource,
} from "@/features/canvas/references";
import { usePresentationStore } from "@/features/presentations/store";

let loaded: Promise<void> | null = null;

function loadOnce(): Promise<void> {
  loaded ??= usePresentationStore
    .getState()
    .loadPresentations()
    .then(() => {
      const { error } = usePresentationStore.getState();
      if (error) throw new Error(error);
    })
    .catch((error: unknown) => {
      loaded = null;
      throw error;
    });
  return loaded;
}

function findPresentation(id: string) {
  return usePresentationStore.getState().presentations.find((item) => item.id === id);
}

export const presentationReferenceSource: CanvasReferenceSource = {
  id: "presentation",
  label: "canvas.referenceSources.presentation",
  icon: Presentation,
  card: "generic",

  async list(query): Promise<CanvasReferenceRow[]> {
    await loadOnce();
    const needle = query.trim().toLocaleLowerCase();
    return usePresentationStore
      .getState()
      .presentations.filter((item) => item.title.toLocaleLowerCase().includes(needle))
      .map((item) => ({ id: item.id, title: item.title }));
  },

  async resolve(ids): Promise<Record<string, CanvasReferenceResolution>> {
    await loadOnce();
    const answers: Record<string, CanvasReferenceResolution> = {};
    for (const id of ids) {
      const item = findPresentation(id);
      answers[id] = item
        ? { status: "present", title: item.title, value: item }
        : { status: "missing" };
    }
    return answers;
  },

  async open(id, { canvasId, canvasTitle, navigate }): Promise<CanvasReferenceOpenResult> {
    await loadOnce();
    if (!findPresentation(id)) return "missing";
    navigate(`/presentations/${id}`, {
      state: { returnTo: `/canvas/${canvasId}`, returnLabel: canvasTitle },
    });
    return "opened";
  },

  subscribe(listener) {
    return usePresentationStore.subscribe((state, previous) => {
      if (state.presentations !== previous.presentations) listener();
    });
  },
};
