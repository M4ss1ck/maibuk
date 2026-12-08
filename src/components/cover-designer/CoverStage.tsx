import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CoverEditor } from "@/features/covers/editor/cover-editor";
import type { CoverController } from "@/features/covers/stage/cover-controller";
import { coverFrameScene } from "@/features/covers/stage/cover-frame-scene";
import type { CoverStageStrings } from "@/features/covers/stage/cover-frame-scene";
import type { StagePort } from "@/features/covers/stage/frame-protocol";
import { browserCoverMeasure } from "@/features/covers/scene/svg";
import { createStageSurface, STAGE_CSS } from "@/features/covers/stage/surface";

export interface CoverStageProps {
  editor: CoverEditor;
  controller: CoverController;
  readOnly: boolean;
}

/**
 * The host for the ported Maps drawing surface. It owns neither gestures nor
 * the view: the surface sends intents to the controller, and the controller's
 * view plus the editor's scene become the next whole scene the surface paints.
 */
export function CoverStage({ editor, controller, readOnly }: CoverStageProps) {
  const { t, i18n } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const pushRef = useRef<() => void>(() => {});
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

  // Every template goes to the surface uninterpolated: it writes `{{count}}`,
  // `{{value}}` and the rest itself on each draft point and drag frame, so a
  // count given here would freeze the Pen's name at that number.
  const strings = {
    penLabel: {
      one: t("cover.stage.penLabel.one"),
      other: t("cover.stage.penLabel.other"),
    },
    readout: {
      size: t("cover.stage.readout.size"),
      angle: t("cover.stage.readout.angle"),
      shape: t("cover.stage.readout.shape"),
      label: t("cover.stage.readout.label"),
    },
    labelEditor: {
      label: t("cover.stage.labelEditor.label"),
      placeholder: t("cover.stage.labelEditor.placeholder"),
    },
    labelPlaceholder: t("cover.stage.labelEditor.placeholder"),
  } satisfies CoverStageStrings;
  // The surface redraws from a subscription, outside React render, so a
  // language change must not rebuild it: the new wording is read from here.
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const stageLabelRef = useRef(t("cover.svg.stageLabel"));
  stageLabelRef.current = t("cover.svg.stageLabel");
  const surfaceRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    // A StrictMode remount gets a fresh element: the surface clears and owns
    // whatever it is handed, and reusing a ref'd node loses the first root.
    // The surface element is the stage itself, as `#surface` is in map.html:
    // it takes focus, carries the name, and hears every key the surface
    // handles (arrows, Enter, Escape, Space), so it, not the host, is the
    // focusable application.
    const child = document.createElement("div");
    child.setAttribute("data-cover-surface", "");
    child.setAttribute("role", "application");
    child.setAttribute("tabindex", "0");
    child.setAttribute("aria-label", stageLabelRef.current);
    host.appendChild(child);
    surfaceRef.current = child;

    const port: StagePort = {
      onmessage: null,
      postMessage(message) {
        if (readOnlyRef.current) {
          if (message.kind !== "select" && message.kind !== "zoom" && message.kind !== "pan") {
            return;
          }
        }
        controller.handle(message);
      },
    };
    const cleanup = createStageSurface(child, port);

    // The Text tool's Enter places a Label at the view centre, as the Maps
    // page's insertLabel() does: the surface keeps Enter for the crosshair
    // tools (Pen, Bucket), and the keyboard still needs a way to add text.
    function onKeyDown(event: KeyboardEvent): void {
      if (event.target !== child || event.key !== "Enter") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (readOnlyRef.current || controller.view().tool !== "text") return;
      event.preventDefault();
      controller.insertAtViewCentre();
    }
    child.addEventListener("keydown", onKeyDown);

    function push() {
      // The text box request is one-shot: take it for this scene so a later
      // scene never reopens a box the author already closed.
      const requested = controller.takeEditLabel();
      const view = controller.view();
      port.onmessage?.({
        data: coverFrameScene(
          editor.scene,
          requested === null ? view : { ...view, editLabel: requested },
          stringsRef.current,
          browserCoverMeasure
        ),
      });
    }
    pushRef.current = push;

    const unsubscribeEditor = editor.subscribe(push);
    const unsubscribeController = controller.subscribe(push);
    // The surface needs its first scene after it has mounted its own root.
    queueMicrotask(push);

    return () => {
      child.removeEventListener("keydown", onKeyDown);
      unsubscribeEditor();
      unsubscribeController();
      pushRef.current = () => {};
      cleanup();
      child.remove();
      surfaceRef.current = null;
    };
  }, [editor, controller]);

  useEffect(() => {
    // The surface restores this name after a Pen draft, so it is set while idle.
    surfaceRef.current?.setAttribute("aria-label", stageLabelRef.current);
    queueMicrotask(() => pushRef.current());
  }, [i18n.language]);

  return (
    <div ref={hostRef} className="relative h-full w-full" data-testid="cover-stage">
      {/* The surface's stylesheet, map.html's in Maps: it sizes the svg to the
          stage and sets which paths take the pointer. The surface's own element
          is appended beside it in the effect. */}
      <style>{STAGE_CSS}</style>
    </div>
  );
}
