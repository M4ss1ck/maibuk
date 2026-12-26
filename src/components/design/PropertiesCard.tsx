import type { ReactNode } from "react";
import { ChevronsDown, Minus } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  BackgroundFields,
  ColorControl,
  FilterFields,
  NumberField,
  ShadowFields,
  paintColor,
} from "@/components/design/BackgroundFields";
import { PropertyField } from "@/components/design/PropertyField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import type {
  DesignAlignEdge,
  DesignEditor,
  DesignEditorSnapshot,
  DesignLayerPatch,
  DesignTool,
} from "@/features/design/editor/design-editor";
import { layerBounds } from "@/features/design/editor/design-editor";
import { DEFAULT_FILTERS, FONT_FAMILIES } from "@/features/design/scene/constants";
import type { DesignBox, DesignLayer, DesignLineShape } from "@/features/design/scene/model";

export interface DesignToolDefaults {
  strokeColor: string;
  strokeWidth: number;
  fillColor: string;
}

export interface PropertiesCardProps {
  editor: DesignEditor;
  snapshot: DesignEditorSnapshot;
  readOnly: boolean;
  tool: DesignTool;
  defaults: DesignToolDefaults;
  onDefaultsChange: (patch: Partial<DesignToolDefaults>) => void;
  fullHeight: boolean;
  onToggleFullHeight: () => void;
  onMinimise: () => void;
  listOption?: boolean;
  extraSection?: (layer: DesignLayer | undefined) => ReactNode;
}

const ALIGN_EDGES: readonly DesignAlignEdge[] = [
  "left",
  "hcenter",
  "right",
  "top",
  "vcenter",
  "bottom",
];

const ALIGNMENTS = [
  ["left", "alignLeft"],
  ["center", "alignCenter"],
  ["right", "alignRight"],
] as const;

export function PropertiesCard({
  editor,
  snapshot,
  readOnly,
  tool,
  defaults,
  onDefaultsChange,
  fullHeight,
  onToggleFullHeight,
  onMinimise,
  listOption = false,
  extraSection,
}: PropertiesCardProps) {
  const { t } = useTranslation();
  const layer: DesignLayer | undefined = snapshot.scene.layers.find(
    (candidate) => candidate.id === snapshot.selectedId
  );
  const disabled = readOnly || layer?.locked === true;
  const { scene } = snapshot;

  function update(patch: DesignLayerPatch) {
    if (layer) editor.dispatch({ type: "update", id: layer.id, patch });
  }

  function setShape(patch: Partial<DesignLineShape>) {
    if (layer?.kind !== "line" || layer.shape === undefined) return;
    update({ shape: { ...layer.shape, ...patch } });
  }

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
      <NumberField
        key={`${layer.id}-stroke-width`}
        label={t("cover.svg.props.strokeWidth")}
        value={layer.stroke.width}
        min={0.5}
        step={0.5}
        isValid={(width) => Number.isFinite(width) && width >= 0.5}
        disabled={disabled}
        onCommit={(width) => update({ stroke: { ...layer.stroke, width } })}
      />
      <ColorControl
        label={t("cover.props.strokeColor")}
        color={layer.stroke.color}
        solid
        disabled={disabled}
        onCommit={(color) => update({ stroke: { ...layer.stroke, color } })}
      />
      {layer.shape && (
        <>
          <NumberField
            key={`${layer.id}-shape-width`}
            label={t("cover.svg.properties.width")}
            value={layer.shape.width}
            isValid={(width) => Number.isFinite(width) && width > 0}
            disabled={disabled}
            onCommit={(width) => setShape({ width })}
          />
          <NumberField
            key={`${layer.id}-shape-height`}
            label={t("cover.svg.properties.height")}
            value={layer.shape.height}
            isValid={(height) => Number.isFinite(height) && height > 0}
            disabled={disabled}
            onCommit={(height) => setShape({ height })}
          />
          <NumberField
            key={`${layer.id}-shape-rotation`}
            label={t("cover.svg.properties.rotation")}
            value={layer.shape.rotation}
            isValid={Number.isFinite}
            disabled={disabled}
            onCommit={(rotation) => setShape({ rotation })}
          />
          {layer.shape.kind === "rectangle" && (
            <NumberField
              key={`${layer.id}-shape-radius`}
              label={t("cover.props.radius")}
              value={layer.shape.cornerRadius}
              min={0}
              isValid={(radius) => Number.isFinite(radius) && radius >= 0}
              disabled={disabled}
              onCommit={(cornerRadius) => setShape({ cornerRadius })}
            />
          )}
          {layer.shape.kind === "polygon" && (
            <NumberField
              key={`${layer.id}-shape-sides`}
              label={t("cover.svg.props.sides")}
              value={layer.shape.sides}
              min={3}
              max={12}
              isValid={(sides) => Number.isInteger(sides) && sides >= 3 && sides <= 12}
              disabled={disabled}
              onCommit={(sides) => setShape({ sides })}
            />
          )}
        </>
      )}
    </>
  ) : layer.kind === "fill" ? (
    <ColorControl
      label={t("cover.props.fill")}
      color={layer.color}
      solid
      disabled={disabled}
      onCommit={(color) => update({ color })}
    />
  ) : (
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
      {layer.kind === "label" && (
        <>
          {listOption && (
            <PropertyField label={t("presentations.list.label")}>
              <Select
                ariaLabel={t("presentations.list.label")}
                value={layer.list ?? ""}
                onChange={(list) => update({ list: list === "" ? undefined : list })}
                options={[
                  { value: "", label: t("presentations.list.none") },
                  { value: "bullet", label: t("presentations.list.bullet") },
                  { value: "number", label: t("presentations.list.number") },
                ]}
                isDisabled={disabled}
              />
            </PropertyField>
          )}
          <PropertyField label={t("cover.props.fontFamily")}>
            <Select
              ariaLabel={t("cover.props.fontFamily")}
              value={layer.font}
              onChange={(font) => update({ font })}
              options={FONT_FAMILIES.map((font) => ({ value: font, label: font }))}
              isDisabled={disabled}
              className="w-full"
              minWidth="none"
            />
          </PropertyField>
          <NumberField
            key={`${layer.id}-size`}
            label={t("cover.props.size")}
            value={layer.size}
            min={1}
            isValid={(size) => Number.isFinite(size) && size >= 1}
            disabled={disabled}
            onCommit={(size) => update({ size })}
          />
          <NumberField
            key={`${layer.id}-letter-spacing`}
            label={t("cover.props.letterSpacing")}
            value={layer.letterSpacing}
            step={0.5}
            isValid={Number.isFinite}
            disabled={disabled}
            onCommit={(letterSpacing) => update({ letterSpacing })}
          />
          <ColorControl
            label={t("cover.props.fill")}
            color={paintColor(layer.fill)}
            solid={layer.fill.type === "solid"}
            disabled={disabled}
            onCommit={(color) => update({ fill: { type: "solid", color } })}
          />
          <button
            type="button"
            aria-label={t("cover.svg.props.bold")}
            aria-pressed={layer.weight === "bold"}
            disabled={disabled}
            className="rounded border border-border px-2 py-1 text-sm font-bold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => update({ weight: layer.weight === "bold" ? "normal" : "bold" })}
          >
            {t("cover.svg.props.bold")}
          </button>
          {ALIGNMENTS.map(([align, label]) => (
            <button
              key={align}
              type="button"
              aria-label={t(`cover.svg.props.${label}`)}
              aria-pressed={layer.align === align}
              disabled={disabled}
              className="rounded border border-border px-2 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => update({ align })}
            >
              {t(`cover.svg.props.${label}`)}
            </button>
          ))}
          <div className="col-span-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{t("cover.props.shadow")}</span>
            <span className="flex items-center gap-2">
              {layer.shadow === undefined ? null : (
                <ColorControl
                  label={t("cover.svg.props.shadowColor")}
                  color={layer.shadow.color}
                  solid
                  disabled={disabled}
                  showLabel={false}
                  onCommit={(color) =>
                    update({
                      shadow: layer.shadow === undefined ? undefined : { ...layer.shadow, color },
                    })
                  }
                />
              )}
              <Switch
                checked={layer.shadow !== undefined}
                onChange={(checked) =>
                  update({
                    shadow: checked
                      ? { color: "#000000", blur: 8, offsetX: 2, offsetY: 2 }
                      : undefined,
                  })
                }
                label={t("cover.props.shadow")}
                disabled={disabled}
              />
            </span>
          </div>
          {layer.shadow && (
            <ShadowFields
              shadow={layer.shadow}
              disabled={disabled}
              onCommit={(shadow) => update({ shadow })}
            />
          )}
        </>
      )}
      {layer.kind === "picture" && (
        <FilterFields
          filters={layer.filters ?? DEFAULT_FILTERS}
          disabled={disabled}
          onChange={(patch) =>
            update({
              filters: { ...(layer.filters ?? DEFAULT_FILTERS), ...patch },
            })
          }
        />
      )}
    </>
  );

  function setBox(
    layer: Exclude<DesignLayer, { kind: "line" | "fill" }>,
    patch: Partial<DesignBox>
  ) {
    const box: DesignBox = {
      x: layer.x,
      y: layer.y,
      width: layer.width,
      height: layer.height,
      rotation: layer.rotation,
      ...patch,
    };
    editor.dispatch({ type: "setBox", id: layer.id, box });
  }

  const title =
    layer?.name ??
    (tool === "select" ? t("cover.svg.properties.page") : t("cover.svg.properties.toolDefaults"));

  return (
    <section
      className="flex min-h-0 flex-col gap-3"
      aria-label={t("cover.svg.properties.title")}
      data-cover-card="properties"
      data-full-height={fullHeight}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h2>
        <button
          type="button"
          data-cover-expand=""
          aria-label={t("cover.svg.expandProperties")}
          aria-pressed={fullHeight}
          className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onToggleFullHeight}
        >
          <ChevronsDown className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t("cover.svg.minimiseProperties")}
          className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={onMinimise}
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {layer ? (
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
          {extraSection?.(layer)}
        </>
      ) : tool === "select" ? (
        <>
          <BackgroundFields
            scene={scene}
            editor={editor}
            readOnly={readOnly}
            keepAnimated={extraSection !== undefined}
          />
          {extraSection?.(undefined)}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <ColorControl
            label={t("cover.props.strokeColor")}
            color={defaults.strokeColor}
            solid
            disabled={readOnly}
            onCommit={(strokeColor) => onDefaultsChange({ strokeColor })}
          />
          <NumberField
            label={t("cover.svg.props.strokeWidth")}
            value={defaults.strokeWidth}
            min={0.5}
            step={0.5}
            isValid={(width) => Number.isFinite(width) && width >= 0.5}
            disabled={readOnly}
            onCommit={(strokeWidth) => onDefaultsChange({ strokeWidth })}
          />
          {tool === "bucket" || tool === "text" ? (
            <ColorControl
              label={t("cover.props.fill")}
              color={defaults.fillColor}
              solid
              disabled={readOnly}
              onCommit={(fillColor) => onDefaultsChange({ fillColor })}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}
