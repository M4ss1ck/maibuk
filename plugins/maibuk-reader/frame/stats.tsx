/** @jsxImportSource preact */
/* The Stats tab and Document stats (#964): Reading Stats drawn beside the
   Shelf. The Worker sends the stored record; everything here is arithmetic
   over it and the Shelf rows, so a removed Document's time still counts in
   the heatmap and totals while its row leaves the table. */

import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Button, Cover, Dialog, Icon, IconButton, Sheet } from "./kit";
import type { FrameReadingStats, FrameShelfEntry } from "./types";
import { useLayoutMode } from "./use-layout-mode";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY_MS = 24 * HOUR;
/** Below a minute counted, a speed says nothing (as Reading Stats decide). */
const SPEED_MIN_MS = MIN;

export type StatsLabels = Record<string, string>;
export type ShelfTab = "shelf" | "stats";

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? ""));
}

function label(labels: StatsLabels, key: string, values?: Record<string, string | number>) {
  const template = labels[key] ?? key;
  return values ? fill(template, values) : template;
}

/** A local day as Reading Stats key it, `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "31 h 12 min", "6 h", or "9 min", as the artboards write a duration. */
export function duration(labels: StatsLabels, ms: number): string {
  const minutes = Math.round(ms / MIN);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return label(labels, "minutes", { minutes });
  if (rest === 0) return label(labels, "hours", { hours });
  return label(labels, "hoursMinutes", { hours, minutes: String(rest).padStart(2, "0") });
}

/**
 * Words per minute over the pages Reading Stats counted words on, or null
 * until a minute of them is in (a Document read before Reader counted words
 * has none).
 */
function wordsPerMinute(words: number | undefined, wordMs: number | undefined): number | null {
  if (words === undefined || wordMs === undefined || !(wordMs >= SPEED_MIN_MS)) return null;
  return (words / wordMs) * MIN;
}

/** "248 wpm", as the artboards write a speed, or "Not yet". */
function speedText(labels: StatsLabels, words: number | undefined, wordMs: number | undefined) {
  const wpm = wordsPerMinute(words, wordMs);
  return wpm === null
    ? label(labels, "notYet")
    : label(labels, "speedValue", { wpm: Math.round(wpm) });
}

function dateText(language: string, ms: number, year = false): string {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  }).format(new Date(ms));
}

/** The shade a day's minutes take: none, up to 15, 30, 60, and more. */
function level(minutes: number): number {
  if (minutes <= 0) return 0;
  if (minutes <= 15) return 1;
  if (minutes <= 30) return 2;
  if (minutes <= 60) return 3;
  return 4;
}

interface HeatDay {
  key: string;
  level: number;
  title: string;
}

interface HeatWeek {
  month: string;
  days: (HeatDay | null)[];
}

/** One column per week from the Monday on or before 1 January; days outside the year or after today stay blank. */
function heatWeeks(
  stats: FrameReadingStats,
  year: number,
  today: Date,
  labels: StatsLabels,
  language: string
): HeatWeek[] {
  const first = new Date(year, 0, 1);
  const offset = (first.getDay() + 6) % 7;
  const monthName = new Intl.DateTimeFormat(language, { month: "short" });
  const todayKey = dayKey(today);
  const weeks: HeatWeek[] = [];
  for (let week = 0; week < 54; week++) {
    const days: (HeatDay | null)[] = [];
    let month = "";
    for (let weekday = 0; weekday < 7; weekday++) {
      const date = new Date(year, 0, 1 - offset + week * 7 + weekday);
      const key = dayKey(date);
      if (date.getFullYear() !== year || key > todayKey) {
        days.push(null);
        continue;
      }
      if (date.getDate() === 1) month = monthName.format(date);
      const minutes = Math.round((stats.days[key] ?? 0) / MIN);
      const when = dateText(language, date.getTime());
      days.push({
        key,
        level: level(minutes),
        title:
          minutes === 0
            ? label(labels, "dayNone", { date: when })
            : label(labels, "dayMinutes", { date: when, minutes }),
      });
    }
    if (
      days.every((day) => day === null) &&
      new Date(year, 0, 1 - offset + week * 7).getFullYear() > year
    )
      break;
    weeks.push({ month, days });
  }
  return weeks;
}

/** The Shelf and Stats tabs, as the top bar draws them. */
export function ReaderTabs({
  tab,
  labels,
  onTab,
}: {
  tab: ShelfTab;
  labels: StatsLabels;
  onTab: (tab: ShelfTab) => void;
}) {
  const item = (id: ShelfTab, icon: "book" | "stats", text: string) => (
    <button
      type="button"
      class={tab === id ? "reader-tab reader-tab--on" : "reader-tab"}
      aria-current={tab === id ? "page" : undefined}
      onClick={() => onTab(id)}
    >
      <Icon name={icon} />
      {text}
    </button>
  );
  return (
    <nav class="reader-tabs" aria-label={label(labels, "nav")}>
      {item("shelf", "book", label(labels, "shelfTab"))}
      {item("stats", "stats", label(labels, "statsTab"))}
    </nav>
  );
}

type SortKey = "document" | "progress" | "time" | "sessions" | "speed" | "finished";

interface Row {
  entry: FrameShelfEntry;
  ms: number;
  sessions: number;
  read: number;
  finishedAt?: number;
  words?: number;
  wordMs?: number;
}

function sortValue(row: Row, key: SortKey): number | string {
  switch (key) {
    case "document":
      return row.entry.title.toLocaleLowerCase();
    case "progress":
      return row.entry.progress;
    case "time":
      return row.ms;
    case "sessions":
      return row.sessions;
    case "speed":
      return wordsPerMinute(row.words, row.wordMs) ?? -1;
    case "finished":
      return row.finishedAt ?? Number.POSITIVE_INFINITY;
  }
}

export interface StatsViewProps {
  /** undefined while loading; null when the Worker could not read them. */
  stats: FrameReadingStats | null | undefined;
  entries: readonly FrameShelfEntry[];
  labels: StatsLabels;
  language: string;
  tabs: ComponentChildren;
  onOpenDocument: (documentId: string) => void;
  /** Today, for tests; the clock otherwise. */
  now?: number;
}

/** The Stats tab: totals, a calendar heatmap of daily reading, and the per-Document table. */
export function StatsView({
  stats,
  entries,
  labels,
  language,
  tabs,
  onOpenDocument,
  now,
}: StatsViewProps) {
  const { mode } = useLayoutMode();
  const today = new Date(now ?? Date.now());
  const thisYear = today.getFullYear();
  const [year, setYear] = useState(thisYear);
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({
    key: "time",
    descending: true,
  });
  const header = <header class="shelf__header stats__header">{tabs}</header>;
  if (stats === undefined || stats === null) {
    return (
      <div class={`shelf stats stats--${mode}`}>
        {header}
        <div class="stats__body">
          <p class="stats__state" role={stats === null ? "alert" : "status"}>
            {label(labels, stats === null ? "error" : "loading")}
          </p>
        </div>
      </div>
    );
  }

  const yearKeys = Object.keys(stats.days).filter((key) => key.startsWith(`${year}-`));
  const yearMs = yearKeys.reduce((sum, key) => sum + (stats.days[key] ?? 0), 0);
  const daysRead = yearKeys.filter((key) => (stats.days[key] ?? 0) >= MIN / 2).length;
  const firstYear = Object.keys(stats.days).reduce(
    (min, key) => Math.min(min, Number(key.slice(0, 4)) || min),
    thisYear
  );
  const documents = Object.values(stats.documents);
  const empty = documents.length === 0 && !Object.values(stats.days).some((ms) => ms > 0);
  const finishedIn = (from: Date, to: Date) =>
    documents.filter(
      (doc) =>
        doc.finishedAt !== undefined &&
        doc.finishedAt >= from.getTime() &&
        doc.finishedAt < to.getTime()
    ).length;
  const finished = finishedIn(new Date(year, 0, 1), new Date(year + 1, 0, 1));
  // Every Document's counted words over the time spent on them, removed ones included.
  const totalWords = documents.reduce((sum, doc) => sum + (doc.words ?? 0), 0);
  const totalWordMs = documents.reduce((sum, doc) => sum + (doc.wordMs ?? 0), 0);
  const elapsed =
    year === thisYear
      ? Math.round(
          (new Date(year, today.getMonth(), today.getDate()).getTime() -
            new Date(year, 0, 1).getTime()) /
            DAY_MS
        ) + 1
      : Math.round((new Date(year + 1, 0, 1).getTime() - new Date(year, 0, 1).getTime()) / DAY_MS);
  const totals = [
    {
      key: label(labels, "timeRead"),
      value:
        yearMs >= HOUR
          ? label(labels, "hours", { hours: Math.floor(yearMs / HOUR) })
          : label(labels, "minutes", { minutes: Math.round(yearMs / MIN) }),
      sub: label(labels, "inYear", { year }),
    },
    {
      key: label(labels, "documentsFinished"),
      value: String(finished),
      sub:
        year === thisYear
          ? label(labels, "thisMonth", {
              count: finishedIn(
                new Date(year, today.getMonth(), 1),
                new Date(year, today.getMonth() + 1, 1)
              ),
            })
          : label(labels, "inYear", { year }),
    },
    {
      key: label(labels, "averageSpeed"),
      value: speedText(labels, totalWords, totalWordMs),
      sub: label(labels, "speedUnit"),
    },
    {
      key: label(labels, "daysRead"),
      value: String(daysRead),
      sub: label(labels, "daysOf", { count: elapsed }),
    },
  ];

  const weeks = heatWeeks(stats, year, today, labels, language);
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  // 2024-01-01 was a Monday; rows run Monday to Sunday, and Mon, Wed, Fri, Sun are named.
  const weekdayNames = [0, 1, 2, 3, 4, 5, 6].map((index) =>
    index % 2 === 0 ? weekday.format(new Date(2024, 0, 1 + index)) : ""
  );

  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const rows: Row[] = [];
  for (const [id, doc] of Object.entries(stats.documents)) {
    const entry = byId.get(id);
    if (entry) rows.push({ entry, ...doc });
  }
  rows.sort((a, b) => {
    const left = sortValue(a, sort.key);
    const right = sortValue(b, sort.key);
    const order = left < right ? -1 : left > right ? 1 : 0;
    return sort.descending ? -order : order;
  });
  const column = (key: SortKey) => {
    const on = sort.key === key;
    return (
      <th aria-sort={on ? (sort.descending ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          class={on ? "stats-table__sort stats-table__sort--on" : "stats-table__sort"}
          onClick={() =>
            setSort(
              on ? { key, descending: !sort.descending } : { key, descending: key !== "document" }
            )
          }
        >
          {label(labels, key === "time" ? "timeSpent" : key)}
          {on ? <Icon name={sort.descending ? "down" : "up"} /> : null}
        </button>
      </th>
    );
  };

  return (
    <div class={`shelf stats stats--${mode}`}>
      {header}
      <div class="stats__body">
        <div class="stats__title-row">
          <h1 class="stats__title">{label(labels, "title")}</h1>
          <IconButton
            label={label(labels, "previousYear")}
            icon="back"
            disabled={year <= firstYear}
            onClick={() => setYear(year - 1)}
          />
          <span class="stats__year">{year}</span>
          <IconButton
            label={label(labels, "nextYear")}
            icon="fwd"
            disabled={year >= thisYear}
            onClick={() => setYear(year + 1)}
          />
        </div>

        {empty ? null : (
          <div class="stats__totals">
            {totals.map((total) => (
              <div class="stats-card stats-total" key={total.key}>
                <div class="stats__label">{total.key}</div>
                <div class="stats-total__value">{total.value}</div>
                <div class="stats-total__sub">{total.sub}</div>
              </div>
            ))}
          </div>
        )}

        <section class="stats-card stats-heatmap" aria-labelledby="stats-heatmap-title">
          <div class="stats-heatmap__head">
            <h2 id="stats-heatmap-title" class="stats__heading">
              {label(labels, "heatmapTitle")}
            </h2>
            <div class="stats-heatmap__legend" aria-hidden="true">
              {label(labels, "less")}
              {[0, 1, 2, 3, 4].map((shade) => (
                <span key={shade} class={`stats-cell stats-cell--${shade}`} />
              ))}
              {label(labels, "more")}
            </div>
          </div>
          <div class="stats-heatmap__scroll">
            <div
              class="stats-heatmap__grid"
              role="img"
              aria-label={label(labels, "heatmapLabel", {
                year,
                days: daysRead,
                hours: Math.floor(yearMs / HOUR),
              })}
            >
              <div class="stats-heatmap__weekdays" aria-hidden="true">
                <span />
                {weekdayNames.map((name, index) => (
                  <span key={index}>{name}</span>
                ))}
              </div>
              {weeks.map((week, index) => (
                <div class="stats-heatmap__week" key={index} aria-hidden="true">
                  <span class="stats-heatmap__month">{week.month}</span>
                  {week.days.map((day, dayIndex) =>
                    day === null ? (
                      <span key={dayIndex} class="stats-cell stats-cell--blank" />
                    ) : (
                      <span
                        key={day.key}
                        class={`stats-cell stats-cell--${day.level}`}
                        title={day.title}
                        data-day={day.key}
                      />
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
          <p class="stats__note">{label(labels, empty ? "empty" : "heatmapNote")}</p>
        </section>

        {rows.length === 0 ? null : (
          <section class="stats-card stats-table" aria-labelledby="stats-table-title">
            <h2 id="stats-table-title" class="stats__heading stats-table__title">
              {label(labels, "byDocument")}
            </h2>
            <div class="stats-table__scroll">
              <table>
                <thead>
                  <tr>
                    {column("document")}
                    {column("progress")}
                    {column("time")}
                    {column("sessions")}
                    {column("speed")}
                    {column("finished")}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const percent = Math.round(row.entry.progress * 100);
                    return (
                      <tr key={row.entry.id}>
                        <td>
                          <button
                            type="button"
                            class="stats-table__document"
                            onClick={() => onOpenDocument(row.entry.id)}
                          >
                            <Cover
                              width={32}
                              title={row.entry.title}
                              author={row.entry.author}
                              format={row.entry.format}
                              tone={row.entry.tone}
                              src={row.entry.coverDataUrl}
                            />
                            <span>
                              <span class="stats-table__name">{row.entry.title}</span>
                              <span class="stats-table__author">{row.entry.author}</span>
                            </span>
                          </button>
                        </td>
                        <td>
                          <span class="stats-bar" aria-hidden="true">
                            <span style={{ width: `${percent}%` }} />
                          </span>
                          {percent}%
                        </td>
                        <td>{duration(labels, row.ms)}</td>
                        <td>{row.sessions}</td>
                        <td>{speedText(labels, row.words, row.wordMs)}</td>
                        <td class="stats-table__meta">
                          {row.finishedAt === undefined
                            ? label(labels, "reading")
                            : dateText(language, row.finishedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export interface DocumentStatsProps {
  entry: FrameShelfEntry;
  stats: FrameReadingStats | null | undefined;
  labels: StatsLabels;
  language: string;
  /** Minutes left in the chapter, when this Document is open and has one ahead. */
  chapterMinutes: number | null;
  onClose: () => void;
  now?: number;
}

/** Per-Document stats: time left, totals, and the last 14 days; a sheet on Narrow, a dialog on Wide. */
export function DocumentStats({
  entry,
  stats,
  labels,
  language,
  chapterMinutes,
  onClose,
  now,
}: DocumentStatsProps) {
  const { mode } = useLayoutMode();
  const doc = stats?.documents[entry.id];
  const ms = doc?.ms ?? 0;
  const sessions = doc?.sessions ?? 0;
  const percent = Math.round(entry.progress * 100);
  const speed = doc && ms >= SPEED_MIN_MS && doc.read > 0 ? doc.read / ms : null;
  const bookMinutes =
    speed === null || entry.progress >= 0.99
      ? null
      : Math.max(1, Math.ceil((1 - entry.progress) / speed / MIN));
  const own = (stats?.sessions ?? []).filter((session) => session.documentId === entry.id);
  const started = own.reduce(
    (min, session) => Math.min(min, session.start),
    Number.POSITIVE_INFINITY
  );

  const today = new Date(now ?? Date.now());
  const perDay = new Map<string, number>();
  for (const session of own) {
    const key = dayKey(new Date(session.start));
    perDay.set(key, (perDay.get(key) ?? 0) + session.ms);
  }
  const narrowDay = new Intl.DateTimeFormat(language, { weekday: "narrow" });
  const bars = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13 + index);
    const minutes = Math.round((perDay.get(dayKey(date)) ?? 0) / MIN);
    return { date, minutes };
  });
  const max = Math.max(1, ...bars.map((bar) => bar.minutes));
  const barTotal = bars.reduce((sum, bar) => sum + bar.minutes, 0);
  const first = bars[0] as { date: Date };
  const last = bars[13] as { date: Date };

  const rows = [
    [label(labels, "timeSpent"), duration(labels, ms)],
    [label(labels, "sessions"), String(sessions)],
    [label(labels, "speed"), speedText(labels, doc?.words, doc?.wordMs)],
    [
      label(labels, "averageSession"),
      sessions > 0 ? duration(labels, ms / sessions) : label(labels, "notYet"),
    ],
    [
      label(labels, "started"),
      Number.isFinite(started) ? dateText(language, started, true) : label(labels, "notYet"),
    ],
    [
      label(labels, "finished"),
      doc?.finishedAt === undefined
        ? label(labels, "notYet")
        : dateText(language, doc.finishedAt, true),
    ],
  ];

  const body = (
    <div class="doc-stats">
      <div class="doc-stats__summary">
        <Cover
          width={56}
          title={entry.title}
          author={entry.author}
          format={entry.format}
          tone={entry.tone}
          src={entry.coverDataUrl}
        />
        <div class="doc-stats__text">
          <p class="doc-stats__title">{entry.title}</p>
          <p class="doc-stats__author">{entry.author}</p>
          <div class="doc-stats__progress">
            <div
              class="doc-stats__track"
              role="progressbar"
              aria-label={label(labels, "progress")}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div style={{ width: `${percent}%` }} />
            </div>
            <span>{percent}%</span>
          </div>
        </div>
      </div>

      {bookMinutes === null ? null : (
        <div class="doc-stats__left">
          <p class="stats__label">{label(labels, "timeLeft")}</p>
          <div class="doc-stats__left-row">
            {chapterMinutes === null ? null : (
              <div>
                <p class="doc-stats__left-value">{duration(labels, chapterMinutes * MIN)}</p>
                <p class="doc-stats__left-scope">{label(labels, "inChapter")}</p>
              </div>
            )}
            <div>
              <p class="doc-stats__left-value">{duration(labels, bookMinutes * MIN)}</p>
              <p class="doc-stats__left-scope">{label(labels, "inBook")}</p>
            </div>
          </div>
          <p class="doc-stats__estimate">{label(labels, "estimate")}</p>
        </div>
      )}

      <dl class="doc-stats__grid">
        {rows.map(([term, value]) => (
          <div class="doc-stats__stat" key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <section class="doc-stats__days" aria-labelledby="doc-stats-days">
        <div class="doc-stats__days-head">
          <h3 id="doc-stats-days" class="stats__label">
            {label(labels, "lastDays")}
          </h3>
          <span>{label(labels, "perDay")}</span>
        </div>
        <div
          class="doc-stats__bars"
          role="img"
          aria-label={label(labels, "barsLabel", {
            from: dateText(language, first.date.getTime()),
            to: dateText(language, last.date.getTime()),
            minutes: barTotal,
          })}
        >
          {bars.map((bar, index) => (
            <span
              key={dayKey(bar.date)}
              class={
                bar.minutes === 0
                  ? "doc-stats__bar doc-stats__bar--none"
                  : index === 13
                    ? "doc-stats__bar doc-stats__bar--today"
                    : "doc-stats__bar"
              }
              title={
                bar.minutes === 0
                  ? label(labels, "dayNone", { date: dateText(language, bar.date.getTime()) })
                  : label(labels, "dayMinutes", {
                      date: dateText(language, bar.date.getTime()),
                      minutes: bar.minutes,
                    })
              }
              style={{
                height: `${Math.max(bar.minutes ? 4 : 2, Math.round((bar.minutes / max) * 92))}px`,
              }}
            />
          ))}
        </div>
        <div class="doc-stats__day-names" aria-hidden="true">
          {bars.map((bar) => (
            <span key={dayKey(bar.date)}>{narrowDay.format(bar.date)}</span>
          ))}
        </div>
      </section>
    </div>
  );

  const title = label(labels, "documentStats");
  return mode === "wide" ? (
    <Dialog
      open
      onClose={onClose}
      title={title}
      actions={
        <Button variant="ghost" onClick={onClose}>
          {label(labels, "done")}
        </Button>
      }
    >
      {body}
    </Dialog>
  ) : (
    <Sheet open onClose={onClose} title={title} doneLabel={label(labels, "done")}>
      {body}
    </Sheet>
  );
}
