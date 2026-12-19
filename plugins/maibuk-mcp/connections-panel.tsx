import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ui } from "@/plugin-sdk";
import { ACTIVITY_LIMIT, activityEntries, subscribeActivity, type Activity } from "./activity";
import { translate, type McpKey } from "./i18n";
import { liveConnections, subscribeConnections, type ConnectionRecord } from "./live";

export const RELATIVE_TICK_MS = 30_000;

function useNow(intervalMs: number): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return Date.now();
}

type Translate = (key: McpKey) => string;

function useLiveConnections(): readonly ConnectionRecord[] {
  return useSyncExternalStore(subscribeConnections, liveConnections, liveConnections);
}

function useActivity(): readonly Activity[] {
  return useSyncExternalStore(subscribeActivity, activityEntries, activityEntries);
}

function connectedText(language: string, count: number, t: Translate): string {
  const form = new Intl.PluralRules(language).select(count);
  if (form === "one") return t("connectedOne");
  return t("connectedMany").replace("{count}", String(count));
}

export function LiveIndicator({ language }: { language: string }): ReactNode {
  const connections = useLiveConnections();
  const t = (key: McpKey) => translate(language, key);
  return (
    <ui.Status tone={connections.length === 0 ? "info" : "success"}>
      {connections.length === 0
        ? t("noConnections")
        : connectedText(language, connections.length, t)}
    </ui.Status>
  );
}

export function LiveSections({ language }: { language: string }): ReactNode {
  return (
    <ui.View direction="column" gap="lg">
      <ConnectionsSection language={language} />
      <ActivitySection language={language} />
    </ui.View>
  );
}

function ConnectionsSection({ language }: { language: string }): ReactNode {
  const connections = useLiveConnections();
  const t = (key: McpKey) => translate(language, key);
  const now = useNow(RELATIVE_TICK_MS);

  return (
    <ui.View direction="column" gap="sm">
      <ui.Heading level={3}>{t("connectionsHeading")}</ui.Heading>
      {connections.length === 0 ? (
        <ui.EmptyState title={t("connectionsEmpty")} />
      ) : (
        <ui.Table
          label={t("connectionsLabel")}
          columns={[
            { value: "agent", label: t("agentColumn") },
            { value: "lastActivity", label: t("lastActivityColumn") },
          ]}
        >
          {connections.map((connection) => (
            <ui.TableRow
              key={connection.name}
              cells={[
                { value: "agent", label: connection.name },
                {
                  value: "lastActivity",
                  label: relativeTime(connection.lastActivityAt, language, now),
                },
              ]}
            />
          ))}
        </ui.Table>
      )}
    </ui.View>
  );
}

function ActivitySection({ language }: { language: string }): ReactNode {
  const entries = useActivity();
  const t = (key: McpKey) => translate(language, key);
  const newest = [...entries].reverse().slice(0, ACTIVITY_LIMIT);

  return (
    <ui.View direction="column" gap="sm">
      <ui.Heading level={3}>{t("activityHeading")}</ui.Heading>
      {newest.length === 0 ? (
        <ui.EmptyState title={t("activityEmpty")} />
      ) : (
        <ui.DataTable
          label={t("activityLabel")}
          columns={[
            {
              id: "time",
              header: t("timeColumn"),
              kind: "text",
              sortable: true,
              filterable: false,
            },
            { id: "agent", header: t("agentColumn"), sortable: true, filterable: true },
            { id: "tool", header: t("toolColumn"), sortable: true, filterable: true },
            { id: "item", header: t("itemColumn"), sortable: false, filterable: false },
            { id: "result", header: t("resultColumn"), sortable: true, filterable: true },
          ]}
          rows={newest.map((entry, index) => ({
            id: `${entry.at}:${index}`,
            time: shortTime(entry.at, language),
            agent: entry.agent ?? t("unnamedAgent"),
            tool: entry.tool,
            item: entry.item ?? t("emptyValue"),
            result: entry.result === "ok" ? t("resultOk") : t("resultError"),
          }))}
        />
      )}
    </ui.View>
  );
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function shortTime(at: number, language: string): string {
  let formatter = timeFormatters.get(language);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(language, { dateStyle: "short", timeStyle: "short" });
    timeFormatters.set(language, formatter);
  }
  return formatter.format(at);
}

const RELATIVE_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

function relativeTime(at: number, language: string, now: number): string {
  let formatter = relativeFormatters.get(language);
  if (formatter === undefined) {
    formatter = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
    relativeFormatters.set(language, formatter);
  }
  const seconds = Math.min(0, Math.round((at - now) / 1_000));
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(seconds, "second");
}
