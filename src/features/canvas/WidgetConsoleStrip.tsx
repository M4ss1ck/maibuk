import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CircleX, Info, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { Tooltip } from "@/components/ui";
import { useCanvasStore } from "@/features/canvas/store";
import type { WidgetConsoleLevel } from "@/features/canvas/widgetShim";

const LEVEL_ICONS: Record<WidgetConsoleLevel, LucideIcon> = {
  error: CircleX,
  warn: TriangleAlert,
  log: Info,
};

const LEVEL_CLASSES: Record<WidgetConsoleLevel, string> = {
  error: "text-destructive",
  warn: "text-warning-text",
  log: "text-muted-foreground",
};

const LEVEL_WORDS = {
  error: "canvas.widgetConsoleError",
  warn: "canvas.widgetConsoleWarn",
  log: "canvas.widgetConsoleLogLevel",
} as const satisfies Record<WidgetConsoleLevel, string>;

/** The forwarded console output of one Widget, below its code and tab panels. */
export function WidgetConsoleStrip({ nodeId }: { nodeId: string }) {
  const { t } = useTranslation();
  const consoleLogId = useId();
  const entries = useCanvasStore((state) => state.widgetConsole[nodeId]?.entries);
  const consoleLog = useCanvasStore((state) => state.widgetConsoleLog);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list !== null) list.scrollTop = list.scrollHeight;
  }, [entries]);

  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-t border-border px-4 py-2">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span>{t("canvas.widgetConsole")}</span>
        <div className="flex items-center gap-2">
          <Switch
            id={consoleLogId}
            checked={consoleLog}
            onChange={(on) => useCanvasStore.getState().setWidgetConsoleLog(on)}
          />
          <label htmlFor={consoleLogId}>{t("canvas.widgetConsoleLog")}</label>
          <Tooltip content={t("canvas.widgetConsoleClear")}>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => useCanvasStore.getState().clearWidgetConsole(nodeId)}
              disabled={!entries?.length}
              aria-label={t("canvas.widgetConsoleClear")}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </Tooltip>
        </div>
      </div>
      <div
        ref={listRef}
        role="log"
        aria-label={t("canvas.widgetConsole")}
        className="max-h-32 overflow-auto font-mono text-xs"
      >
        {entries?.length ? (
          entries.map((entry) => {
            const Icon = LEVEL_ICONS[entry.level];
            return (
              <div
                key={entry.id}
                className={`flex gap-1.5 whitespace-pre-wrap break-words py-0.5 ${LEVEL_CLASSES[entry.level]}`}
              >
                <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="sr-only">{t(LEVEL_WORDS[entry.level])}</span>
                <span>{entry.text}</span>
              </div>
            );
          })
        ) : (
          <p className="text-muted-foreground">{t("canvas.widgetConsoleEmpty")}</p>
        )}
      </div>
    </div>
  );
}
