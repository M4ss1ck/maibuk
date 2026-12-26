import { createDesignEditor, type DesignEditor } from "@/features/design/editor/design-editor";
import { imageRefs, addToImagePool } from "@/features/design/image-ingest";
import { createHistory } from "@/features/design/editor/history";
import { applyTheme, getTheme } from "@/features/presentations/themes";
import { withEffect } from "@/features/presentations/builds";
import {
  effectDefaults,
  type EffectId,
  type EffectSettings,
  type EffectUse,
} from "@/features/presentations/effects/catalogue";
import type { Build, PresentationDoc, Slide, SlideVideo } from "@/features/presentations/types";

export interface DeckSnapshot {
  readonly doc: PresentationDoc;
  readonly slideId: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export interface DeckEditor {
  readonly design: DesignEditor;
  subscribe(listener: () => void): () => void;
  getSnapshot(): DeckSnapshot;
  selectSlide(id: string): void;
  addSlide(slide: Slide): void;
  duplicateSlide(id: string): void;
  removeSlide(id: string): void;
  moveSlide(id: string, toIndex: number): void;
  setNotes(id: string, notes: string): void;
  setTransition(id: string, transition: EffectSettings): void;
  setEffect(id: string, use: EffectUse, layerId: string | null, effect: EffectId | null): void;
  setBuilds(id: string, builds: Build[]): void;
  setVideo(id: string, video: Omit<SlideVideo, "poster"> | null, poster: string | null): void;
  setTheme(themeId: string): void;
  adopt(doc: PresentationDoc): void;
  undo(): void;
  redo(): void;
}

const withoutImages = (doc: PresentationDoc) =>
  JSON.stringify(doc, (key, value) => (key === "images" ? undefined : value));

function withArrivedImages(entry: PresentationDoc, arrived: PresentationDoc): PresentationDoc {
  const images = Object.assign({}, ...arrived.slides.map(({ scene }) => scene.images));
  return {
    ...entry,
    slides: entry.slides.map((slide) => {
      const own = { ...slide.scene.images };
      for (const id of imageRefs(slide.scene)) own[id] ??= images[id];
      return { ...slide, scene: { ...slide.scene, images: own } };
    }),
  };
}

export function createDeckEditor(initial: PresentationDoc): DeckEditor {
  const history = createHistory(initial);
  let slideId = initial.slides[0].id;
  let notesSlide: string | null = null;
  const listeners = new Set<() => void>();

  const makeSnapshot = (): DeckSnapshot => ({
    doc: history.current,
    slideId,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
  });
  let snapshot = makeSnapshot();

  const slideIn = (doc: PresentationDoc, id: string) => doc.slides.find((slide) => slide.id === id);
  const currentSlide = () => slideIn(history.current, slideId) ?? history.current.slides[0];

  function publish(): void {
    snapshot = makeSnapshot();
    for (const listener of [...listeners]) listener();
  }

  function commit(doc: PresentationDoc): void {
    notesSlide = null;
    history.commit(doc);
  }

  function withSlide(id: string, change: (slide: Slide) => Slide): PresentationDoc {
    const doc = history.current;
    const slide = slideIn(doc, id);
    if (!slide) return doc;
    const next = change(slide);
    if (next === slide) return doc;
    return { ...doc, slides: doc.slides.map((entry) => (entry === slide ? next : entry)) };
  }

  function followChange(before: PresentationDoc): void {
    const doc = history.current;
    const changed = doc.slides.filter((slide) => slideIn(before, slide.id) !== slide);
    if (changed.length === 1) slideId = changed[0].id;
    else if (!slideIn(doc, slideId)) {
      const index = before.slides.findIndex((slide) => slide.id === slideId);
      slideId = doc.slides[Math.min(Math.max(index, 0), doc.slides.length - 1)].id;
    }
    notesSlide = null;
  }

  function travel(direction: "undo" | "redo"): void {
    const before = history.current;
    history[direction]();
    if (history.current !== before) followChange(before);
    publish();
  }

  const design = createDesignEditor(currentSlide().scene, {
    get current() {
      return currentSlide().scene;
    },
    get canUndo() {
      return history.canUndo;
    },
    get canRedo() {
      return history.canRedo;
    },
    commit(scene) {
      commit(withSlide(slideId, (slide) => (slide.scene === scene ? slide : { ...slide, scene })));
      publish();
    },
    undo: () => travel("undo"),
    redo: () => travel("redo"),
  });

  function apply(doc: PresentationDoc, nextSlideId = slideId): void {
    if (doc === history.current && nextSlideId === slideId) return;
    commit(doc);
    slideId = nextSlideId;
    publish();
    design.refresh();
  }

  function insertAfterCurrent(slide: Slide, afterId: string): void {
    const doc = history.current;
    const index = doc.slides.findIndex((entry) => entry.id === afterId);
    const slides = doc.slides.slice();
    slides.splice(index + 1, 0, slide);
    apply({ ...doc, slides }, slide.id);
  }

  return {
    design,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    selectSlide(id) {
      if (id === slideId || !slideIn(history.current, id)) return;
      slideId = id;
      notesSlide = null;
      publish();
      design.dispatch({ type: "select", id: null });
      design.refresh();
    },
    addSlide(slide) {
      insertAfterCurrent(slide, slideId);
    },
    duplicateSlide(id) {
      const source = slideIn(history.current, id);
      if (source) insertAfterCurrent({ ...source, id: crypto.randomUUID() }, id);
    },
    removeSlide(id) {
      const doc = history.current;
      const index = doc.slides.findIndex((slide) => slide.id === id);
      if (index === -1 || doc.slides.length === 1) return;
      const slides = doc.slides.filter((slide) => slide.id !== id);
      const next = id === slideId ? slides[Math.min(index, slides.length - 1)].id : slideId;
      apply({ ...doc, slides }, next);
    },
    moveSlide(id, toIndex) {
      const doc = history.current;
      const from = doc.slides.findIndex((slide) => slide.id === id);
      const to = Math.min(Math.max(toIndex, 0), doc.slides.length - 1);
      if (from === -1 || from === to) return;
      const slides = doc.slides.slice();
      const [moved] = slides.splice(from, 1);
      slides.splice(to, 0, moved);
      apply({ ...doc, slides });
    },
    setNotes(id, notes) {
      const doc = withSlide(id, (slide) => (slide.notes === notes ? slide : { ...slide, notes }));
      if (doc === history.current) return;
      if (notesSlide === id) history.amend(doc);
      else {
        history.commit(doc);
        notesSlide = id;
      }
      publish();
      design.refresh();
    },
    setTransition(id, transition) {
      apply(
        withSlide(id, (slide) =>
          slide.transition === transition ? slide : { ...slide, transition }
        )
      );
    },
    setEffect(id, use, layerId, effect) {
      const settings = effect === null ? null : effectDefaults(effect, use);
      apply(
        withSlide(id, (slide) => {
          if (use === "slide") return { ...slide, transition: settings ?? effectDefaults("none") };
          if (layerId === null) return slide;
          return { ...slide, builds: withEffect(slide, layerId, use, settings) };
        })
      );
    },
    setBuilds(id, builds) {
      apply(withSlide(id, (slide) => ({ ...slide, builds })));
    },
    setVideo(id, video, poster) {
      apply(
        withSlide(id, ({ video: previous, ...slide }) => {
          const { scene } = slide;
          const shown = scene.background;
          const color = getTheme(history.current.themeId).background;
          if (video === null) {
            const isPoster = shown.type === "image" && shown.image === previous?.poster;
            return isPoster
              ? { ...slide, scene: { ...scene, background: { type: "solid", color } } }
              : slide;
          }
          if (poster === null) return { ...slide, video: { ...video, poster } };
          const { images, id: image } = addToImagePool(scene.images, poster, () =>
            crypto.randomUUID()
          );
          return {
            ...slide,
            video: { ...video, poster: image },
            scene: {
              ...scene,
              images,
              background: { type: "image", image, fit: "cover", opacity: 1 },
            },
          };
        })
      );
    },
    setTheme(themeId) {
      apply(applyTheme(history.current, themeId));
    },
    adopt(doc) {
      if (withoutImages(doc) === withoutImages(history.current)) {
        history.rewrite(doc, (entry) => withArrivedImages(entry, doc));
        publish();
        design.refresh();
        return;
      }
      apply(doc, slideIn(doc, slideId)?.id ?? doc.slides[0].id);
    },
    undo() {
      travel("undo");
      design.refresh();
    },
    redo() {
      travel("redo");
      design.refresh();
    },
  };
}
