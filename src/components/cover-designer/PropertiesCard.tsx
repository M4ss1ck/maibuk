import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/Input";
import type {
  CoverAlignEdge,
  CoverEditor,
  CoverEditorSnapshot,
} from "@/features/covers/editor/cover-editor";
import { layerBounds } from "@/features/covers/editor/cover-editor";
import type { CoverBox, CoverLayer } from "@/features/covers/scene/v2";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

export interface PropertiesCardProps {
  editor: CoverEditor;
  snapshot: CoverEditorSnapshot;
  readOnly: boolean;
}

/** Edit freely in a local draft; commit once on Enter or blur, like the Canvas cards. */
function useNumberDraft(
  value: number,
  isValid: (candidate: number) => boolean,
  commit: (candidate: number) => void
) {
  const [draft, setDraft] = useState(String(value));
  const committedDraft = useRef<string | null>(null);

  useEffect(() => {
    setDraft(String(value));
    committedDraft.current = null;
  }, [value]);

  const commitDraft = () => {
    const text = draft.trim();
    const candidate = Number(text);
    if (!text || !isValid(candidate)) {
      setDraft(String(value));
      committedDraft.current = null;
      return;
    }
    if (candidate === value || committedDraft.current === text) return;
    committedDraft.current = text;
    setDraft(String(candidate));
    commit(candidate);
  };

  return { draft, setDraft, commitDraft };
}

function NumberField({
  label,
  value,
  isValid,
  onCommit,
  disabled,
}: {
  label: string;
  value: number;
  isValid: (candidate: number) => boolean;
  onCommit: (candidate: number) => void;
  disabled: boolean;
}) {
  const { draft, setDraft, commitDraft } = useNumberDraft(value, isValid, onCommit);
  return (
    <Input
      label={label}
      type="number"
      value={draft}
      disabled={disabled}
      className="px-2 py-1 text-right text-sm"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commitDraft}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
          event.preventDefault();
          commitDraft();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setDraft(String(value));
        }
      }}
    />
  );
}

const ALIGN_EDGES: readonly CoverAlignEdge[] = [
  "left",
  "hcenter",
  "right",
  "top",
  "vcenter",
  "bottom",
];

export function PropertiesCard({ editor, snapshot, readOnly }: PropertiesCardProps) {
  const { t } = useTranslation();
  const layer: CoverLayer | undefined = snapshot.scene.layers.find(
    (candidate) => candidate.id === snapshot.selectedId
  );
  const disabled = readOnly || layer?.locked === true;

  const fields = !layer ? null : layer.kind === "line" ? (
    <>
      <NumberField
        key={`${layer.id}-x`}
        label={t("cover.svg.properties.x")}
        value={layerBounds(layer).x}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(x) => {
          const bounds = layerBounds(layer);
          editor.dispatch({ type: "moveBy", id: layer.id, dx: x - bounds.x, dy: 0 });
        }}
      />
      <NumberField
        key={`${layer.id}-y`}
        label={t("cover.svg.properties.y")}
        value={layerBounds(layer).y}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(y) => {
          const bounds = layerBounds(layer);
          editor.dispatch({ type: "moveBy", id: layer.id, dx: 0, dy: y - bounds.y });
        }}
      />
    </>
  ) : layer.kind === "fill" ? null : (
    <>
      <NumberField
        key={`${layer.id}-x`}
        label={t("cover.svg.properties.x")}
        value={layer.x}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(x) => setBox(layer, { x })}
      />
      <NumberField
        key={`${layer.id}-y`}
        label={t("cover.svg.properties.y")}
        value={layer.y}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(y) => setBox(layer, { y })}
      />
      <NumberField
        key={`${layer.id}-width`}
        label={t("cover.svg.properties.width")}
        value={layer.width}
        isValid={(width) => Number.isFinite(width) && width > 0}
        disabled={disabled}
        onCommit={(width) => setBox(layer, { width })}
      />
      <NumberField
        key={`${layer.id}-height`}
        label={t("cover.svg.properties.height")}
        value={layer.height}
        isValid={(height) => Number.isFinite(height) && height > 0}
        disabled={disabled}
        onCommit={(height) => setBox(layer, { height })}
      />
      <NumberField
        key={`${layer.id}-rotation`}
        label={t("cover.svg.properties.rotation")}
        value={layer.rotation}
        isValid={Number.isFinite}
        disabled={disabled}
        onCommit={(rotation) => setBox(layer, { rotation })}
      />
      <NumberField
        key={`${layer.id}-opacity`}
        label={t("cover.svg.properties.opacity")}
        value={Math.round(layer.opacity * 1000) / 10}
        isValid={(opacity) => Number.isFinite(opacity) && opacity >= 0 && opacity <= 100}
        disabled={disabled}
        onCommit={(opacity) =>
          editor.dispatch({ type: "setOpacity", id: layer.id, opacity: opacity / 100 })
        }
      />
    </>
  );

  function setBox(layer: Exclude<CoverLayer, { kind: "line" | "fill" }>, patch: Partial<CoverBox>) {
    const box: CoverBox = {
      x: layer.x,
      y: layer.y,
      width: layer.width,
      height: layer.height,
      rotation: layer.rotation,
      ...patch,
    };
    editor.dispatch({ type: "setBox", id: layer.id, box });
  }

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3"
      aria-label={t("cover.svg.properties.title")}
    >
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t("cover.svg.properties.title")}
      </h2>
      {!layer ? (
        <p className="text-sm text-muted-foreground">{t("cover.svg.properties.noSelection")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">{fields}</div>
          <div className="grid grid-cols-3 gap-1 border-t border-border pt-2">
            {ALIGN_EDGES.map((edge) => (
              <button
                key={edge}
                type="button"
                aria-label={t(`cover.align.${edge}`)}
                disabled={disabled}
                className="rounded p-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => editor.dispatch({ type: "align", edge })}
              >
                {t(`cover.align.${edge}`)}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
