import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { DesignEditor } from "@/features/design/editor/design-editor";
import type { DesignController } from "@/features/design/stage/design-controller";
import { designFrameScene } from "@/features/design/stage/frame-scene";
import type { DesignStageStrings } from "@/features/design/stage/frame-scene";
import type { StagePort } from "@/features/design/stage/frame-protocol";
import { browserDesignMeasure } from "@/features/design/scene/svg";
import { createStageSurface, STAGE_CSS } from "@/features/design/stage/surface";

export interface DesignStageProps {
  editor: DesignEditor;
  controller: DesignController;
  readOnly: boolean;
  subject?: "slide";
}

export function DesignStage({ editor, controller, readOnly, subject }: DesignStageProps) {
  const { t, i18n } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const pushRef = useRef<() => void>(() => {});
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;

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
      label: t("cover.stage.labelEditor.label", { context: subject }),
      placeholder: t("cover.stage.labelEditor.placeholder"),
    },
    labelPlaceholder: t("cover.stage.labelEditor.placeholder"),
  } satisfies DesignStageStrings;
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  const stageLabelRef = useRef(t("cover.svg.stageLabel", { context: subject }));
  stageLabelRef.current = t("cover.svg.stageLabel", { context: subject });
  const surfaceRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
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

    function onKeyDown(event: KeyboardEvent): void {
      if (event.target !== child || event.key !== "Enter") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (readOnlyRef.current || controller.view().tool !== "text") return;
      event.preventDefault();
      controller.insertAtViewCentre();
    }
    child.addEventListener("keydown", onKeyDown);

    function push() {
      const requested = controller.takeEditLabel();
      const view = controller.view();
      port.onmessage?.({
        data: designFrameScene(
          editor.scene,
          requested === null ? view : { ...view, editLabel: requested },
          stringsRef.current,
          browserDesignMeasure
        ),
      });
    }
    pushRef.current = push;

    const unsubscribeEditor = editor.subscribe(push);
    const unsubscribeController = controller.subscribe(push);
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
    surfaceRef.current?.setAttribute("aria-label", stageLabelRef.current);
    queueMicrotask(() => pushRef.current());
  }, [i18n.language]);

  return (
    <div ref={hostRef} className="relative h-full w-full" data-testid="cover-stage">
      <style>{STAGE_CSS}</style>
    </div>
  );
}
