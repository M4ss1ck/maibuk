import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { useCanvasStore } from "@/features/canvas/store";
import type { WidgetCanvasNode, WidgetFitLimits } from "@/features/canvas/types";
import {
  fitWidgetSize,
  WIDGET_DEFAULT_FIT_LIMITS,
  WIDGET_PERMISSION_KEYS,
  widgetFitLimits,
} from "@/features/canvas/widget";
import { measureWidget } from "@/features/canvas/widgetMeasure";
import { WidgetRiskNotice } from "@/features/canvas/WidgetRiskNotice";
import { useSettingsStore } from "@/features/settings/store";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";

type PermissionKey = (typeof WIDGET_PERMISSION_KEYS)[number];
type LimitKey = keyof WidgetFitLimits;

/** The stored node, which is the source of truth after any settings write. */
function storedWidget(id: string, fallback: WidgetCanvasNode): WidgetCanvasNode {
  const found = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === id);
  return found?.kind === "widget" ? found : fallback;
}

/** A number field that writes on blur or Enter and then shows the stored value. */
function NumberSetting({
  label,
  value,
  onApply,
}: {
  label: string;
  value: number;
  onApply: (value: number) => number;
}) {
  const [text, setText] = useState(() => String(value));

  // Fit to content can change a stored size or limit while this field is mounted.
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const trimmed = text.trim();
    const parsed = trimmed === "" ? Number.NaN : Number(trimmed);
    setText(String(Number.isFinite(parsed) ? onApply(parsed) : value));
  };

  return (
    <Input
      label={label}
      type="number"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) {
          event.preventDefault();
          commit();
        }
      }}
    />
  );
}

function SettingRow({ label, help, control }: { label: string; help: string; control: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}

/** The Settings tab of a Widget's code view. Every write goes through the store. */
export function WidgetSettingsTab({ node }: { node: WidgetCanvasNode }) {
  const { t } = useTranslation();
  const tokens = useSandboxThemeTokens();
  const limitsId = useId();
  const active = useCanvasStore((state) => {
    const found = state.doc.nodes.find((candidate) => candidate.id === node.id);
    return found?.kind === "widget" ? found : node;
  });
  const networkNoticeDismissed = useSettingsStore((state) => state.widgetNetworkNoticeDismissed);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [networkNoticeOpen, setNetworkNoticeOpen] = useState(false);
  const limits = widgetFitLimits(active);

  const applyEdge = (edge: "width" | "height", value: number): number => {
    useCanvasStore.getState().updateWidgetSettings(node.id, { [edge]: value });
    return storedWidget(node.id, active)[edge];
  };

  const applyLimit = (key: LimitKey, value: number): number => {
    const defaults = WIDGET_DEFAULT_FIT_LIMITS;
    const bounds =
      key === "minWidth" || key === "maxWidth"
        ? { min: defaults.minWidth, max: defaults.maxWidth }
        : { min: defaults.minHeight, max: defaults.maxHeight };
    const clamped = Math.min(bounds.max, Math.max(bounds.min, Math.round(value)));
    const next: WidgetFitLimits = {
      ...widgetFitLimits(storedWidget(node.id, active)),
      [key]: clamped,
    };
    // A changed minimum raises a smaller maximum; a changed maximum lowers a
    // larger minimum, so a dimension never ends up with min > max.
    if (key === "minWidth") next.maxWidth = Math.max(next.maxWidth, clamped);
    else if (key === "maxWidth") next.minWidth = Math.min(next.minWidth, clamped);
    else if (key === "minHeight") next.maxHeight = Math.max(next.maxHeight, clamped);
    else next.minHeight = Math.min(next.minHeight, clamped);
    useCanvasStore.getState().updateWidgetSettings(node.id, { fitLimits: next });
    return widgetFitLimits(storedWidget(node.id, active))[key];
  };

  const setPermission = (key: PermissionKey, checked: boolean) => {
    const current = storedWidget(node.id, active);
    useCanvasStore.getState().updateWidgetSettings(node.id, {
      permissions: { ...current.permissions, [key]: checked },
    });
    if (key === "network" && checked && !current.permissions.network && !networkNoticeDismissed) {
      setNetworkNoticeOpen(true);
    }
  };

  const fitToContent = async () => {
    if (measuring) return;
    setMeasuring(true);
    try {
      const current = storedWidget(node.id, active);
      const preview = useCanvasStore.getState().widgetHtmlPreview;
      const html = preview?.nodeId === node.id ? preview.html : current.html;
      const fitLimits = widgetFitLimits(current);
      const size = await measureWidget(html, current.permissions, fitLimits, tokens);
      if (size !== null) {
        useCanvasStore.getState().updateWidgetSettings(node.id, fitWidgetSize(size, fitLimits));
      }
    } finally {
      setMeasuring(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 text-sm">
      <section>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberSetting
            label={t("canvas.widgetSettingsWidth")}
            value={active.width}
            onApply={(value) => applyEdge("width", value)}
          />
          <NumberSetting
            label={t("canvas.widgetSettingsHeight")}
            value={active.height}
            onApply={(value) => applyEdge("height", value)}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={measuring}
            onClick={() => void fitToContent()}
          >
            {t("canvas.widgetSettingsFit")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={limitsOpen}
            aria-controls={limitsId}
            onClick={() => setLimitsOpen((open) => !open)}
          >
            {t("canvas.widgetSettingsFitLimits")}
          </Button>
        </div>
        {limitsOpen && (
          <div id={limitsId} className="mt-3 grid gap-3 sm:grid-cols-2">
            <NumberSetting
              label={t("canvas.widgetSettingsMinWidth")}
              value={limits.minWidth}
              onApply={(value) => applyLimit("minWidth", value)}
            />
            <NumberSetting
              label={t("canvas.widgetSettingsMaxWidth")}
              value={limits.maxWidth}
              onApply={(value) => applyLimit("maxWidth", value)}
            />
            <NumberSetting
              label={t("canvas.widgetSettingsMinHeight")}
              value={limits.minHeight}
              onApply={(value) => applyLimit("minHeight", value)}
            />
            <NumberSetting
              label={t("canvas.widgetSettingsMaxHeight")}
              value={limits.maxHeight}
              onApply={(value) => applyLimit("maxHeight", value)}
            />
          </div>
        )}
      </section>

      <section className="border-t border-border pt-4">
        <div className="divide-y divide-border">
          <SettingRow
            label={t("canvas.widgetSettingsLive")}
            help={t("canvas.widgetSettingsLiveHelp")}
            control={
              <Switch
                checked={active.live}
                onChange={(checked) =>
                  useCanvasStore.getState().updateWidgetSettings(node.id, { live: checked })
                }
                label={t("canvas.widgetSettingsLive")}
              />
            }
          />
        </div>
        <h3 className="mb-1 mt-4 text-sm font-semibold">{t("canvas.widgetSettingsPermissions")}</h3>
        <div className="divide-y divide-border">
          {WIDGET_PERMISSION_KEYS.map((key) => (
            <SettingRow
              key={key}
              label={t(`canvas.widgetPermission.${key}`)}
              help={t(`canvas.widgetPermissionHelp.${key}`)}
              control={
                <Switch
                  checked={active.permissions[key]}
                  onChange={(checked) => setPermission(key, checked)}
                  label={t(`canvas.widgetPermission.${key}`)}
                />
              }
            />
          ))}
        </div>
      </section>

      <WidgetRiskNotice
        kind="network"
        isOpen={networkNoticeOpen}
        onClose={() => setNetworkNoticeOpen(false)}
      />
    </div>
  );
}
