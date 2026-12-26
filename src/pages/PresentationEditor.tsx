import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Download, Clapperboard, Play } from "lucide-react";
import { BackgroundVideoSettings } from "@/components/presentations/BackgroundVideoSettings";
import { MediaSettings } from "@/components/presentations/MediaSettings";
import { importMedia, MEDIA_ACCEPT } from "@/features/presentations/media-import";
import { EffectPicker } from "@/components/presentations/EffectPicker";
import { BuildSettings, TransitionSettings } from "@/components/presentations/EffectSettingsFields";
import { type PreviewTarget, SlidePreview } from "@/components/presentations/SlidePreview";
import { toast } from "@/components/ui/Toast";
import { buildFor } from "@/features/presentations/builds";
import { type EffectId, EFFECTS, type EffectUse } from "@/features/presentations/effects/catalogue";
import { prefersReducedMotion } from "@/lib/motion";
import { DesignWorkspace } from "@/components/design/DesignWorkspace";
import { ExportSlidesDialog } from "@/components/presentations/ExportSlidesDialog";
import {
  layerActions,
  slideActions,
  type SlideEditMenuContext,
} from "@/components/presentations/slide-menu";
import { ReadOnlyPresentation } from "@/components/presentations/ReadOnlyPresentation";
import { SlidePanel } from "@/components/presentations/SlidePanel";
import { SlideSorter } from "@/components/presentations/SlideSorter";
import { useSlideNames } from "@/components/presentations/useSlideNames";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Tooltip } from "@/components/ui/Tooltip";
import { useEditSession } from "@/features/edit-session";
import { createDeckEditor, type DeckEditor } from "@/features/presentations/deck-editor";
import { COMPACT_SCREEN } from "@/features/design/units";
import { createSlide } from "@/features/presentations/slides";
import { getTheme, PRESENTATION_THEMES } from "@/features/presentations/themes";
import type { PresentationDoc, SlideLayout } from "@/features/presentations/types";
import {
  PresentationDocError,
  presentationWriteQueue,
  readPresentation,
  savePresentationEdit,
  type PresentationRecord,
} from "@/features/presentations/write";
import { isEntityChange, onChange } from "@/features/sync/change-feed";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcuts } from "@/lib/shortcuts";

type Loaded =
  | { state: "loading" }
  | { state: "missing" | "newer" | "unreadable" }
  | { state: "ready"; record: PresentationRecord; deck: DeckEditor };

async function open(id: string): Promise<Loaded> {
  try {
    const record = await presentationWriteQueue.enqueue(() => readPresentation(id));
    return record
      ? { state: "ready", record, deck: createDeckEditor(record.doc) }
      : { state: "missing" };
  } catch (error) {
    if (error instanceof PresentationDocError) return { state: error.code };
    throw error;
  }
}

export function PresentationEditor() {
  const { t } = useTranslation();
  const { presentationId = "" } = useParams<{ presentationId: string }>();
  const [loaded, setLoaded] = useState<{ id: string; value: Loaded }>({
    id: presentationId,
    value: { state: "loading" },
  });

  useEffect(() => {
    let stale = false;
    void open(presentationId).then((value) => {
      if (!stale) setLoaded({ id: presentationId, value });
    });
    return () => {
      stale = true;
    };
  }, [presentationId]);

  useEffect(
    () =>
      onChange(async (signal) => {
        if (!isEntityChange(signal) || signal.entity !== "presentation") return;
        if (signal.origin !== "remote" || signal.id !== presentationId) return;
        const next = await open(presentationId);
        setLoaded((current) => {
          if (current.id !== presentationId) return current;
          const shown = current.value;
          if (shown.state !== "ready" || next.state !== "ready" || shown.record.readOnly) {
            return { id: presentationId, value: next };
          }
          return { id: presentationId, value: { ...next, deck: shown.deck } };
        });
      }),
    [presentationId]
  );

  const value: Loaded = loaded.id === presentationId ? loaded.value : { state: "loading" };
  if (value.state === "ready" && value.record.readOnly) {
    return <ReadOnlyEditor key={presentationId} record={value.record} />;
  }
  if (value.state === "ready") {
    return <Editor key={presentationId} record={value.record} deck={value.deck} />;
  }
  return (
    <div className="flex h-full items-center justify-center p-6 text-center">
      <p role="status" className="text-muted-foreground">
        {value.state === "loading" ? t("common.loading") : t(`presentations.editor.${value.state}`)}
      </p>
    </div>
  );
}

function ReadOnlyEditor({ record }: { record: PresentationRecord }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const returnTo = (useLocation().state as { returnTo?: string } | null)?.returnTo;
  return (
    <ReadOnlyPresentation
      doc={record.doc}
      title={record.title || t("presentations.untitled")}
      onPresent={() => navigate(`/presentations/${record.id}/present`, { state: { returnTo } })}
    />
  );
}

function Editor({ record, deck }: { record: PresentationRecord; deck: DeckEditor }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { returnTo, slide: startSlide } =
    (useLocation().state as { returnTo?: string; slide?: number } | null) ?? {};
  useState(() => {
    const start = startSlide === undefined ? undefined : deck.getSnapshot().doc.slides[startSlide];
    if (start) deck.selectSlide(start.id);
  });
  const names = useSlideNames();
  const snapshot = useSyncExternalStore(deck.subscribe, deck.getSnapshot);
  const { doc, slideId } = snapshot;
  const index = Math.max(
    0,
    doc.slides.findIndex((slide) => slide.id === slideId)
  );
  const slide = doc.slides[index];
  const title = record.title || t("presentations.untitled");

  const basedOn = useRef(record.stored);
  const save = async (next: PresentationDoc, id: string): Promise<PresentationDoc> => {
    const { stored, copied } = await savePresentationEdit(id, next, basedOn.current, (name) =>
      t("presentations.copyOf", { title: name || t("presentations.untitled") })
    );
    basedOn.current = stored;
    if (copied) toast.info(t("presentations.editor.savedAsCopy"));
    return next;
  };
  const { sessionRef, status, editorContent } = useEditSession<PresentationDoc>({
    sessionKey: record.id,
    content: record.doc,
    save,
    queue: presentationWriteQueue,
  });

  useEffect(
    () =>
      deck.subscribe(() => {
        const next = deck.getSnapshot().doc;
        if (next !== sessionRef.current?.getContent()) sessionRef.current?.update(next);
      }),
    [deck, sessionRef]
  );

  const adopted = useRef(editorContent);
  useEffect(() => {
    if (adopted.current === editorContent) return;
    adopted.current = editorContent;
    if (editorContent === record.doc) basedOn.current = record.stored;
    deck.adopt(editorContent);
  }, [deck, editorContent, record]);

  const addSlide = useCallback(
    (layout: SlideLayout) => {
      const current = deck.getSnapshot().doc;
      deck.addSlide(createSlide(layout, current.themeId, current.size, names));
    },
    [deck, names]
  );
  const moveSlide = (delta: number) => deck.moveSlide(slideId, index + delta);
  const go = (delta: number) => {
    const next = doc.slides[index + delta];
    if (next) deck.selectSlide(next.id);
  };

  const present = () =>
    navigate(`/presentations/${record.id}/present?slide=${index}`, { state: { returnTo } });

  const insertMedia = useCallback(
    async (file: File) => {
      const target = deck.getSnapshot().slideId;
      try {
        const imported = await importMedia(file, deck.design.getSnapshot().scene.doc);
        if (!imported) return null;
        const { layer, poster, playable } = imported;
        deck.selectSlide(target);
        deck.design.dispatch({ type: "addMedia", layer, poster });
        return {
          inserted: true,
          notice: playable ? null : t("presentations.media.cannotPlayHere"),
        };
      } catch (error) {
        console.error("Could not insert a media file:", error);
        return { notice: t("presentations.media.insertFailed") };
      }
    },
    [deck, t]
  );

  const [exporting, setExporting] = useState(false);
  const [compact] = useState(() => window.matchMedia?.(COMPACT_SCREEN).matches === true);
  const propertiesOpen = useSettingsStore((state) => state.slidePropertiesOpen) ?? !compact;
  const setPropertiesOpen = useSettingsStore((state) => state.setSlidePropertiesOpen);
  const [picker, setPicker] = useState<EffectUse | null>(null);
  const [preview, setPreview] = useState<{ target: PreviewTarget; run: number } | null>(null);
  const play = useCallback(
    (target: PreviewTarget) => setPreview((last) => ({ target, run: (last?.run ?? 0) + 1 })),
    []
  );
  const closePreview = useCallback(() => setPreview(null), []);
  const pickEffect = useCallback(
    (use: EffectUse, layerId: string | null, effect: EffectId | null) => {
      deck.setEffect(deck.getSnapshot().slideId, use, layerId, effect);
      const lasts = effect !== null && EFFECTS[effect].duration > 0;
      if (lasts && !prefersReducedMotion()) play({ use, layerId });
    },
    [deck, play]
  );
  const selected = slide.scene.layers.find(
    (layer) => layer.id === deck.design.getSnapshot().selectedId
  );
  const openPicker = (use: EffectUse) => {
    const id = deck.design.getSnapshot().selectedId;
    const layer = slide.scene.layers.find((entry) => entry.id === id);
    if (use === "slide" || (layer && !layer.locked)) setPicker(use);
    else {
      toast.info(
        t(
          layer
            ? "presentations.effectPicker.lockedLayer"
            : "presentations.effectPicker.selectLayer"
        )
      );
    }
  };
  const menu: SlideEditMenuContext = {
    onPickEffect: pickEffect,
    t,
    locale: i18n.language,
    deck,
    slide,
    addSlide,
    openProperties: () => setPropertiesOpen(true),
  };

  useShortcuts([
    { id: "presentationEditor.addSlide", onTrigger: () => addSlide("titleBody") },
    {
      id: "presentationEditor.duplicateSlide",
      onTrigger: () => deck.duplicateSlide(slideId),
      preventDefault: true,
    },
    { id: "presentationEditor.deleteSlide", onTrigger: () => deck.removeSlide(slideId) },
    { id: "presentationEditor.moveSlideUp", onTrigger: () => moveSlide(-1), preventDefault: true },
    { id: "presentationEditor.moveSlideDown", onTrigger: () => moveSlide(1), preventDefault: true },
    { id: "presentationEditor.previousSlide", onTrigger: () => go(-1), preventDefault: true },
    { id: "presentationEditor.nextSlide", onTrigger: () => go(1), preventDefault: true },
    { id: "presentationEditor.present", onTrigger: present, preventDefault: true },
    {
      id: "presentationEditor.setTransition",
      onTrigger: () => openPicker("slide"),
      preventDefault: true,
    },
    {
      id: "presentationEditor.setEntrance",
      onTrigger: () => openPicker("entrance"),
      preventDefault: true,
    },
    { id: "presentationEditor.setExit", onTrigger: () => openPicker("exit"), preventDefault: true },
    { id: "presentationEditor.preview", onTrigger: () => play("slide"), preventDefault: true },
    { id: "presentationEditor.export", onTrigger: () => setExporting(true), preventDefault: true },
  ]);

  return (
    <div data-owns-arrows="" className="flex h-full min-h-0 w-full flex-col md:flex-row">
      <h1 data-route-heading className="sr-only">
        {title}
      </h1>
      <SlideSorter
        slides={doc.slides}
        slideId={slideId}
        onSelect={(id) => deck.selectSlide(id)}
        onAdd={addSlide}
        onDuplicate={() => deck.duplicateSlide(slideId)}
        onDelete={() => deck.removeSlide(slideId)}
        onMove={moveSlide}
        onReorder={(id, toIndex) => deck.moveSlide(id, toIndex)}
        menuActions={slideActions(menu)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">
          <DesignWorkspace
            editor={deck.design}
            readOnly={false}
            title={title}
            onBack={() => navigate(returnTo ?? "/presentations")}
            testIdPrefix="slide"
            subject="slide"
            newLayerStyle={getTheme(doc.themeId)}
            propertiesOpen={propertiesOpen}
            onPropertiesOpenChange={setPropertiesOpen}
            insertMedia={{
              accept: MEDIA_ACCEPT,
              label: t("presentations.media.insert"),
              insert: insertMedia,
            }}
            extraSection={(layer) =>
              layer === undefined ? (
                <>
                  <TransitionSettings deck={deck} slide={slide} onPick={pickEffect} />
                  <BackgroundVideoSettings deck={deck} slide={slide} />
                </>
              ) : (
                <>
                  {layer.kind === "media" && (
                    <MediaSettings deck={deck} slide={slide} layer={layer} />
                  )}
                  {(["entrance", "exit"] as const).map((phase) => (
                    <BuildSettings
                      key={phase}
                      deck={deck}
                      slide={slide}
                      layer={layer}
                      phase={phase}
                      onPick={pickEffect}
                    />
                  ))}
                </>
              )
            }
            stageMenu={{
              label: (layer) =>
                layer
                  ? t("cover.svg.layers.menu", { name: layer.name })
                  : t("presentations.editor.stageMenu"),
              actions: (layer) => (layer ? layerActions(menu, layer) : slideActions(menu)),
            }}
            controls={
              <>
                <Select
                  variant="chip-inline"
                  ariaLabel={t("presentations.theme")}
                  value={doc.themeId}
                  onChange={(themeId) => deck.setTheme(themeId)}
                  options={PRESENTATION_THEMES.map((theme) => ({
                    value: theme.id,
                    label: t(`presentations.themes.${theme.id}`),
                  }))}
                />
                <Tooltip content={t("presentations.editor.preview")}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.preview")}
                    onClick={() => play("slide")}
                  >
                    <Clapperboard className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Tooltip>
                <Tooltip content={t("presentations.editor.present")}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.present")}
                    onClick={present}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Tooltip>
                <Tooltip content={t("presentations.editor.export")}>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("presentations.editor.export")}
                    onClick={() => setExporting(true)}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Tooltip>
                <span role="status" className="px-1 text-xs text-muted-foreground">
                  {status === "saving"
                    ? t("presentations.editor.saving")
                    : status === "error"
                      ? t("presentations.editor.saveFailed")
                      : ""}
                </span>
              </>
            }
          />
          {preview && (
            <SlidePreview
              key={preview.run}
              doc={doc}
              index={index}
              target={preview.target}
              onClose={closePreview}
            />
          )}
        </div>
        <SlidePanel
          slide={slide}
          onNotes={(notes) => deck.setNotes(slide.id, notes)}
          onPickEffect={pickEffect}
          onBuilds={(builds) => deck.setBuilds(slide.id, builds)}
        />
      </div>
      {picker && (
        <EffectPicker
          use={picker}
          current={
            picker === "slide"
              ? slide.transition.effect
              : selected
                ? (buildFor(slide, selected.id, picker)?.settings.effect ?? null)
                : null
          }
          text={selected?.kind === "label"}
          onPick={(effect) =>
            pickEffect(picker, picker === "slide" ? null : (selected?.id ?? null), effect)
          }
          onClose={() => setPicker(null)}
        />
      )}
      {exporting && (
        <ExportSlidesDialog doc={doc} title={title} onClose={() => setExporting(false)} />
      )}
    </div>
  );
}
