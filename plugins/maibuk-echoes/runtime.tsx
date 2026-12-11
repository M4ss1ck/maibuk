import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  PLUGIN_UI_LIMITS,
  ui,
  type HostRequestHandler,
  type PluginClient,
} from "@/plugin-sdk";
import {
  DEFAULT_ECHO_PALETTE,
  ECHO_PALETTE_IDS,
  ECHO_PALETTES,
  type EchoPaletteId,
  parseEchoPalette,
} from "./colors";
import { createEchoEditor, type EchoEditorController } from "./editor";
import {
  DEFAULT_ECHO_SETTINGS,
  type EchoKind,
  type EchoSettings,
  NEARBY_WINDOW_MAX,
  NEARBY_WINDOW_MIN,
} from "./find-echoes";
import { type EchoKey, format, translate } from "./i18n";
import { languageSupport } from "./language";
import { createReportCache, reportCacheKey, type ReportCache } from "./report-cache";
import {
  computeReport,
  clampText,
  ECHO_KINDS,
  EMPTY_REPORT,
  fitChapterTitles,
  fitOptions,
  occurrenceContext,
  ROW_DESCRIPTION_MAX,
  ROW_LABEL_MAX,
  type EchoReport,
  type EchoReportRow,
  type ReportChapter,
  type ReportProgress,
  type ReportScope,
  type ReportSource,
} from "./report";
import {
  clampNearbyWindow,
  DEFAULT_EDITOR_KINDS,
  readColorByEcho,
  readEchoPalette,
  readEchoesSettings,
  readEditorKinds,
  toggledEditorKind,
  writeColorByEcho,
  writeEchoPalette,
  writeEchoesSettings,
  writeEditorKinds,
} from "./settings";

export const REPORT_PAGE_ID = "report";

export const SETTINGS_ROW_ID = "detection";

export const OPEN_ECHOES = "openEchoes";
export const FIND_ECHOES = "findEchoes";
export const TOGGLE_HIGHLIGHTS = "toggleHighlights";
export const NEXT_ECHO = "nextEcho";
export const PREVIOUS_ECHO = "previousEcho";

export interface EchoScope {
  bookId: string;
  chapterId?: string;
}

export type EchoServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    settingsRows?: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

interface EchoCommandTarget {
  kind?: string;
  id?: string;
}

interface RememberedPage {
  settings: EchoSettings;
  books: LibraryBook[];
  chapters: LibraryChapter[];
  bookId: string | null;
  scopeKey: string;
  scopeSeen: EchoScope | null;
}

interface EchoRuntime {
  scope: EchoScope | null;
  reports: ReportCache;
  changes: Map<string, number>;
  page: RememberedPage | null;
}

export function startEchoes(client: PluginClient, serve: EchoServe): void {
  const runtime: EchoRuntime = {
    scope: null,
    reports: createReportCache(),
    changes: new Map(),
    page: null,
  };
  const editor = createEchoEditor(client);
  void client
    .on("library.changed", (payload) => {
      if ("scope" in payload) {
        for (const [bookId, count] of runtime.changes) runtime.changes.set(bookId, count + 1);
      } else if (payload.entity === "book") {
        runtime.changes.set(payload.id, (runtime.changes.get(payload.id) ?? 0) + 1);
      }
      for (const bookId of runtime.reports.bookIds()) {
        if (touchesBook(payload, bookId)) runtime.reports.markStale(bookId);
      }
    })
    .catch(() => {});
  serve(client, {
    pages: { [REPORT_PAGE_ID]: createReportPage(client, runtime) },
    settingsRows: { [SETTINGS_ROW_ID]: createDetectionSettings(client, editor) },
    onHostRequest: (method, params) => handleHostRequest(client, runtime, editor, method, params),
  });
}

function handleHostRequest(
  client: PluginClient,
  runtime: EchoRuntime,
  editor: EchoEditorController,
  method: string,
  params: unknown
): unknown {
  if (method === "health.check") return "pong";
  if (method === PLUGIN_COMMAND_RUN_REQUEST) return runEchoCommand(client, runtime, editor, params);
  throw new Error(`No handler for ${method}`);
}

async function runEchoCommand(
  client: PluginClient,
  runtime: EchoRuntime,
  editor: EchoEditorController,
  params: unknown
): Promise<null> {
  const { id, target } = (params ?? {}) as { id?: string; target?: EchoCommandTarget };
  if (id === TOGGLE_HIGHLIGHTS) {
    await editor.toggleHighlights();
    return null;
  }
  if (id === NEXT_ECHO) {
    await editor.nextEcho();
    return null;
  }
  if (id === PREVIOUS_ECHO) {
    await editor.previousEcho();
    return null;
  }
  if (id !== FIND_ECHOES && id !== OPEN_ECHOES) return null;
  if (id === FIND_ECHOES) runtime.scope = await scopeForTarget(client, target);
  await client.navigation.openPage({ pageId: REPORT_PAGE_ID });
  return null;
}

async function scopeForTarget(
  client: PluginClient,
  target: EchoCommandTarget | undefined
): Promise<EchoScope | null> {
  if (target === undefined || typeof target.id !== "string") return null;
  if (target.kind !== "chapter") return null;
  try {
    const chapter = await client.library.chapters.get({ chapterId: target.id });
    return chapter === null ? null : { bookId: chapter.bookId, chapterId: chapter.id };
  } catch {
    return null;
  }
}

type LibraryBook = Awaited<ReturnType<PluginClient["library"]["books"]["list"]>>[number];

type LibraryChapter = Awaited<ReturnType<PluginClient["library"]["chapters"]["list"]>>[number];

const SCOPE_WHOLE = "whole";

const IGNORE_ACTION = "ignore";

const ROW_PAGE = 200;

const OCCURRENCE_PAGE = 50;

const DRAW_BUDGET = 5_000;

const PROGRESS_STEPS = 10;

export function offeredMore(page: number, left: number, room: number): number {
  return Math.max(0, Math.min(page, left, room));
}

const FIRST_PAGE: Readonly<Record<EchoKind, number>> = {
  nearby: ROW_PAGE,
  overused: ROW_PAGE,
  phrase: ROW_PAGE,
};

const KIND_UI: Readonly<
  Record<EchoKind, { tab: EchoKey; empty: EchoKey; enabled: "nearby" | "overused" | "phrases" }>
> = {
  nearby: { tab: "tab.nearby", empty: "empty.nearby", enabled: "nearby" },
  overused: { tab: "tab.overused", empty: "empty.overused", enabled: "overused" },
  phrase: { tab: "tab.phrase", empty: "empty.phrase", enabled: "phrases" },
};

const EDITOR_KIND_LABEL: Readonly<Record<EchoKind, EchoKey>> = {
  nearby: "settings.editor.nearby",
  overused: "settings.editor.overused",
  phrase: "settings.editor.phrase",
};

function withIgnored(ignore: readonly string[], word: string): string[] {
  const trimmed = word.trim();
  const key = trimmed.toLowerCase();
  if (key === "" || ignore.some((entry) => entry.trim().toLowerCase() === key)) {
    return [...ignore];
  }
  return [...ignore, trimmed];
}

async function loadChapter(client: PluginClient, chapterId: string): Promise<ReportChapter> {
  try {
    const chapter = await client.library.chapters.get({ chapterId });
    return { id: chapterId, text: chapter?.content.text ?? "" };
  } catch {
    return { id: chapterId, text: "" };
  }
}

function touchesBook(
  payload: { scope: "all" } | { entity: string; id: string },
  bookId: string
): boolean {
  if ("scope" in payload) return payload.scope === "all";
  return payload.entity === "book" && payload.id === bookId;
}

function selectionFor(
  books: readonly LibraryBook[],
  scope: EchoScope | null
): { bookId: string | null; scopeKey: string } {
  const bookId =
    scope !== null && books.some((book) => book.id === scope.bookId)
      ? scope.bookId
      : (books[0]?.id ?? null);
  return {
    bookId,
    scopeKey:
      scope !== null && scope.chapterId !== undefined && bookId === scope.bookId
        ? scope.chapterId
        : SCOPE_WHOLE,
  };
}

function sameSettings(a: EchoSettings, b: EchoSettings): boolean {
  return reportCacheKey("", "", a) === reportCacheKey("", "", b);
}

function sameBooks(a: readonly LibraryBook[], b: readonly LibraryBook[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (book, index) =>
        book.id === b[index].id &&
        book.title === b[index].title &&
        book.language === b[index].language
    )
  );
}

interface EchoOccurrenceRow {
  key: string;
  label: string;
  description: string;
  chapterId: string | null;
  from: number;
  to: number;
}

interface EchoRowGroupProps {
  row: EchoReportRow;
  rowId: string;
  isExpanded: boolean;
  occurrenceLimit: number;
  language: string;
  summary: string;
  chapters: readonly ReportChapter[];
  titleById: ReadonlyMap<string, string>;
  moreOccurrences: number;
  onToggle: (rowId: string, open: boolean) => void;
  onIgnore: (row: EchoReportRow) => void;
  onOpen: (chapterId: string, from: number, to: number) => void;
  onMoreOccurrences: (rowId: string, count: number) => void;
}

const EchoRowGroup = memo(function EchoRowGroup({
  row,
  rowId,
  isExpanded,
  occurrenceLimit,
  moreOccurrences,
  language,
  summary,
  chapters,
  titleById,
  onToggle,
  onIgnore,
  onOpen,
  onMoreOccurrences,
}: EchoRowGroupProps) {
  const menuItems = useMemo(
    () => [{ value: IGNORE_ACTION, label: translate(language, "ignore") }],
    [language]
  );
  const occurrences = useMemo((): EchoOccurrenceRow[] | undefined => {
    if (!isExpanded) return undefined;
    return row.occurrences.slice(0, occurrenceLimit).map((occurrence, index) => {
      const chapter = chapters[occurrence.chapter];
      return {
        key: String(index),
        label: clampText(occurrenceContext(chapter?.text ?? "", occurrence), ROW_LABEL_MAX),
        description:
          chapter === undefined
            ? ""
            : clampText(titleById.get(chapter.id) ?? "", ROW_DESCRIPTION_MAX),
        chapterId: chapter?.id ?? null,
        from: occurrence.from,
        to: occurrence.to,
      };
    });
  }, [isExpanded, row, occurrenceLimit, chapters, titleById]);
  const occurrencesLeft = row.occurrences.length - occurrenceLimit;
  return (
    <>
      <ui.CollectionRow
        id={rowId}
        label={clampText(row.label, ROW_LABEL_MAX)}
        description={summary}
        isExpandable
        isExpanded={isExpanded}
        onExpandedChange={(event) => onToggle(rowId, event.detail)}
        menuItems={menuItems}
        onMenuAction={() => onIgnore(row)}
      />
      {occurrences?.map((occurrence) => (
        <ui.CollectionRow
          key={`${rowId}:${occurrence.key}`}
          id={`${rowId}:${occurrence.key}`}
          label={occurrence.label}
          description={occurrence.description}
          onAction={() => {
            if (occurrence.chapterId !== null) {
              onOpen(occurrence.chapterId, occurrence.from, occurrence.to);
            }
          }}
        />
      ))}
      {isExpanded && moreOccurrences > 0 ? (
        <ui.CollectionRow
          id={`${rowId}:more`}
          label={format(translate(language, "report.showMoreOccurrences"), {
            count: moreOccurrences,
            left: occurrencesLeft,
          })}
          onAction={() => onMoreOccurrences(rowId, moreOccurrences)}
        />
      ) : null}
    </>
  );
});

function createReportPage(client: PluginClient, runtime: EchoRuntime): ComponentType {
  function ReportPage() {
    const language = useEchoLanguage(client);

    const [initial] = useState(() => {
      const remembered = runtime.page;
      const books = remembered?.books ?? [];
      const reuse = remembered !== null && runtime.scope === remembered.scopeSeen;
      const selection = reuse
        ? { bookId: remembered.bookId, scopeKey: remembered.scopeKey }
        : selectionFor(books, runtime.scope);
      const settings = remembered?.settings ?? { ...DEFAULT_ECHO_SETTINGS, ignore: [] };
      const kept =
        selection.bookId === null
          ? undefined
          : runtime.reports.get(reportCacheKey(selection.bookId, selection.scopeKey, settings));
      return {
        remembered: remembered !== null,
        scopeSeen: runtime.scope,
        books,
        chapters: remembered?.chapters ?? [],
        bookId: selection.bookId,
        scopeKey: selection.scopeKey,
        settings,
        kept,
      };
    });

    const [initialized, setInitialized] = useState(() => initial.remembered);
    const [books, setBooks] = useState<LibraryBook[]>(() => initial.books);
    const [bookId, setBookId] = useState<string | null>(() => initial.bookId);
    const [chapters, setChapters] = useState<LibraryChapter[]>(() => initial.chapters);
    const [scopeKey, setScopeKey] = useState<string>(() => initial.scopeKey);
    const [settings, setSettings] = useState<EchoSettings>(() => initial.settings);
    const [report, setReport] = useState<EchoReport | null>(() => initial.kept?.report ?? null);
    const [computing, setComputing] = useState(false);
    const [progress, setProgress] = useState<ReportProgress>({ done: 0, total: 0 });
    const [stale, setStale] = useState(() => initial.kept?.stale ?? false);
    const [tab, setTab] = useState<EchoKind>("nearby");
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
    const [settingsVersion, setSettingsVersion] = useState(0);
    const [reloadToken, setReloadToken] = useState(0);
    const [shown, setShown] = useState<Readonly<Record<EchoKind, number>>>(FIRST_PAGE);
    const [occurrenceLimits, setOccurrenceLimits] = useState<Readonly<Record<string, number>>>({});

    const bookIdRef = useRef<string | null>(initial.bookId);
    const scopeKeyRef = useRef<string>(initial.scopeKey);
    const settingsRef = useRef<EchoSettings>(initial.settings);
    const booksRef = useRef<LibraryBook[]>(initial.books);
    const chapterListRef = useRef<LibraryChapter[]>(initial.chapters);
    const chaptersRef = useRef<readonly ReportChapter[]>(initial.kept?.chapters ?? []);
    const lastReloadToken = useRef(0);
    const displayed = useRef<{ key: string; bookId: string; scopeKey: string } | null>(null);

    const rememberPage = useCallback(() => {
      runtime.page = {
        settings: settingsRef.current,
        books: booksRef.current,
        chapters: chapterListRef.current,
        bookId: bookIdRef.current,
        scopeKey: scopeKeyRef.current,
        scopeSeen: runtime.scope,
      };
    }, [runtime]);

    useEffect(() => {
      let cancelled = false;
      void (async () => {
        const [stored, list] = await Promise.all([
          readEchoesSettings(client),
          client.library.books.list().catch((): LibraryBook[] => []),
        ]);
        if (cancelled) return;
        if (!sameSettings(settingsRef.current, stored)) {
          settingsRef.current = stored;
          setSettings(stored);
          setSettingsVersion((version) => version + 1);
        }
        if (!sameBooks(booksRef.current, list)) {
          booksRef.current = list;
          setBooks(list);
        }
        const scope = runtime.scope;
        const keep =
          initial.remembered &&
          scope === initial.scopeSeen &&
          initial.bookId !== null &&
          list.some((book) => book.id === initial.bookId);
        if (!keep) {
          const selection = selectionFor(list, scope);
          bookIdRef.current = selection.bookId;
          scopeKeyRef.current = selection.scopeKey;
          setBookId(selection.bookId);
          setScopeKey(selection.scopeKey);
        }
        rememberPage();
        setInitialized(true);
      })();
      return () => {
        cancelled = true;
      };
    }, [client, runtime, initial, rememberPage]);

    useEffect(() => {
      if (!initialized || bookId === null) {
        setChapters([]);
        return;
      }
      let cancelled = false;
      void client.library.chapters
        .list({ bookId })
        .then((list) => {
          if (cancelled) return;
          chapterListRef.current = list;
          setChapters(list);
          rememberPage();
        })
        .catch(() => {
          if (!cancelled) setChapters([]);
        });
      return () => {
        cancelled = true;
      };
    }, [client, initialized, bookId, rememberPage]);

    useEffect(() => {
      if (!initialized || bookId === null) return;
      const scope: ReportScope = scopeKey === SCOPE_WHOLE ? "book" : "chapter";
      const bookLanguage = booksRef.current.find((book) => book.id === bookId)?.language ?? "en";
      const key = reportCacheKey(bookId, scopeKey, settingsRef.current);
      const refreshed = lastReloadToken.current !== reloadToken;
      lastReloadToken.current = reloadToken;
      const kept = refreshed ? undefined : runtime.reports.get(key);
      displayed.current = { key, bookId, scopeKey };
      let cancelled = false;
      setStale(false);
      setExpanded(new Set());
      setShown(FIRST_PAGE);
      setOccurrenceLimits({});
      if (kept !== undefined) {
        chaptersRef.current = kept.chapters;
        setReport(kept.report);
        setStale(kept.stale);
        setComputing(false);
        return () => {
          cancelled = true;
        };
      }
      setComputing(true);
      if (!runtime.changes.has(bookId)) runtime.changes.set(bookId, 0);
      const changesBefore = runtime.changes.get(bookId);
      void (async () => {
        try {
          const source: ReportSource =
            scope === "book"
              ? await bookSource(client, bookId)
              : { count: 1, load: () => loadChapter(client, scopeKey) };
          if (cancelled) return;
          const step = Math.max(1, Math.ceil(source.count / PROGRESS_STEPS));
          let bucket = -1;
          const result = await computeReport(source, bookLanguage, settingsRef.current, {
            scope,
            onProgress: (next) => {
              if (cancelled) return;
              const nextBucket = Math.floor((next.done - 1) / step);
              if (next.done >= next.total || nextBucket !== bucket) {
                bucket = nextBucket;
                setProgress(next);
              }
            },
          });
          if (cancelled) return;
          chaptersRef.current = result.chapters;
          setReport(result.report);
          runtime.reports.set(key, {
            bookId,
            report: result.report,
            chapters: result.chapters,
            stale: runtime.changes.get(bookId) !== changesBefore,
          });
        } catch {
          if (!cancelled) setReport(EMPTY_REPORT);
        } finally {
          if (!cancelled) setComputing(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [client, runtime, initialized, bookId, scopeKey, settingsVersion, reloadToken]);

    useEffect(() => {
      let active = true;
      let unsubscribe: (() => Promise<void>) | null = null;
      void client
        .on("library.changed", (payload) => {
          const current = bookIdRef.current;
          if (current !== null && touchesBook(payload, current)) {
            setStale(true);
            runtime.reports.markStale(current);
          }
        })
        .then((off) => {
          if (active) unsubscribe = off;
          else void off();
        })
        .catch(() => {});
      return () => {
        active = false;
        if (unsubscribe !== null) void unsubscribe();
      };
    }, [client, runtime]);

    const selectBook = useCallback(
      (id: string) => {
        bookIdRef.current = id;
        scopeKeyRef.current = SCOPE_WHOLE;
        setBookId(id);
        setScopeKey(SCOPE_WHOLE);
        setExpanded(new Set());
        setShown(FIRST_PAGE);
        setOccurrenceLimits({});
        rememberPage();
      },
      [rememberPage]
    );

    const selectScope = useCallback(
      (key: string) => {
        scopeKeyRef.current = key;
        setScopeKey(key);
        rememberPage();
      },
      [rememberPage]
    );

    const toggleRow = useCallback((rowId: string, open: boolean) => {
      setExpanded(open ? new Set([rowId]) : new Set());
      if (open) {
        setOccurrenceLimits((current) => {
          const kept = current[rowId];
          if (kept === undefined) return Object.keys(current).length === 0 ? current : {};
          return { [rowId]: kept };
        });
      }
    }, []);

    const ignoreRow = useCallback(
      (row: EchoReportRow) => {
        const next = {
          ...settingsRef.current,
          ignore: withIgnored(settingsRef.current.ignore, row.label),
        };
        const shown = displayed.current;
        const kept = shown === null ? undefined : runtime.reports.get(shown.key);
        settingsRef.current = next;
        setSettings(next);
        rememberPage();
        void writeEchoesSettings(client, next);
        const filter = (report: EchoReport): EchoReport => ({
          ...report,
          [row.kind]: report[row.kind].filter((entry) => entry.key !== row.key),
        });
        if (shown !== null && kept !== undefined) {
          const nextKey = reportCacheKey(shown.bookId, shown.scopeKey, next);
          const filtered = filter(kept.report);
          runtime.reports.delete(shown.key);
          runtime.reports.set(nextKey, { ...kept, report: filtered });
          displayed.current = { ...shown, key: nextKey };
          setReport(filtered);
        } else {
          setReport((current) => (current === null ? current : filter(current)));
        }
      },
      [client, runtime, rememberPage]
    );

    const refresh = useCallback(() => setReloadToken((token) => token + 1), []);

    const shownTab = useDeferredValue(tab);

    const titleById = useMemo(
      () => new Map(chapters.map((chapter) => [chapter.id, chapter.title])),
      [chapters]
    );

    const openOccurrence = useCallback(
      (chapterId: string, from: number, to: number) => {
        void client.navigation.openEntity({
          entity: { kind: "chapter", id: chapterId },
          reveal: { from, to },
        });
      },
      [client]
    );

    const showMoreRows = useCallback((kind: EchoKind, count: number) => {
      setShown((current) => ({ ...current, [kind]: current[kind] + count }));
    }, []);

    const showMoreOccurrences = useCallback((rowId: string, count: number) => {
      setOccurrenceLimits((current) => ({
        ...current,
        [rowId]: (current[rowId] ?? OCCURRENCE_PAGE) + count,
      }));
    }, []);

    if (!initialized) {
      return (
        <ui.View direction="column" gap="md">
          <ui.ProgressBar label={translate(language, "report.loading")} isIndeterminate />
        </ui.View>
      );
    }

    if (books.length === 0) {
      return (
        <ui.View direction="column" gap="md">
          <ui.Text>{translate(language, "report.noBook")}</ui.Text>
        </ui.View>
      );
    }

    const rows = report?.[shownTab] ?? [];
    const chapterTitles = (indexes: readonly number[]): string[] =>
      indexes.map((index) => {
        const id = chaptersRef.current[index]?.id;
        const title = id === undefined ? undefined : titleById.get(id);
        return title !== undefined && title.trim() !== "" ? title : String(index + 1);
      });
    const rowSummary = (row: EchoReportRow): string => {
      const template = translate(language, "report.summary", row.count);
      return fitChapterTitles(
        chapterTitles(row.chapterIndexes),
        (chapters) => format(template, { count: row.count, chapters }),
        (hidden) => format(translate(language, "report.moreChapters"), { count: hidden }),
        ROW_DESCRIPTION_MAX
      );
    };
    const scopeOptions = [
      { value: SCOPE_WHOLE, label: translate(language, "wholeBook") },
      ...chapters.map((chapter) => ({ value: chapter.id, label: chapter.title })),
    ];
    const tabItems = ECHO_KINDS.map((kind) => ({
      value: kind,
      label: translate(language, KIND_UI[kind].tab),
    }));

    const bookLanguage = books.find((book) => book.id === bookId)?.language ?? "en";
    const limitedLanguage = languageSupport(bookLanguage) === "limited" ? bookLanguage : null;
    const activeKind = shownTab;
    const kindEnabled = settings[KIND_UI[activeKind].enabled];
    const rowsLeft = Math.max(0, rows.length - shown[activeKind]);
    const topMore = offeredMore(
      ROW_PAGE,
      rowsLeft,
      DRAW_BUDGET - OCCURRENCE_PAGE - 1 - shown[activeKind]
    );

    const activeChildren: ReactNode[] = rows.slice(0, shown[activeKind]).map((row) => {
      const rowId = `${activeKind}:${row.key}`;
      const isExpanded = expanded.has(rowId);
      const occurrenceLimit = occurrenceLimits[rowId] ?? OCCURRENCE_PAGE;
      const moreOccurrences = isExpanded
        ? offeredMore(
            OCCURRENCE_PAGE,
            row.occurrences.length - occurrenceLimit,
            DRAW_BUDGET - shown[activeKind] - 1 - occurrenceLimit
          )
        : 0;
      return (
        <EchoRowGroup
          key={rowId}
          row={row}
          rowId={rowId}
          isExpanded={isExpanded}
          occurrenceLimit={occurrenceLimit}
          moreOccurrences={moreOccurrences}
          language={language}
          summary={rowSummary(row)}
          chapters={chaptersRef.current}
          titleById={titleById}
          onToggle={toggleRow}
          onIgnore={ignoreRow}
          onOpen={openOccurrence}
          onMoreOccurrences={showMoreOccurrences}
        />
      );
    });

    return (
      <ui.View direction="column" gap="md">
        <ui.View direction="row" gap="md" align="end">
          <ui.Select
            label={translate(language, "report.book")}
            options={fitOptions(
              books.map((book) => ({ value: book.id, label: book.title })),
              bookId ?? "",
              PLUGIN_UI_LIMITS.maxOptions
            )}
            selectedKey={bookId ?? ""}
            onChange={(event) => {
              if (event.detail !== "") selectBook(event.detail);
            }}
          />
          <ui.Select
            label={translate(language, "report.scope")}
            options={fitOptions(scopeOptions, scopeKey, PLUGIN_UI_LIMITS.maxOptions)}
            selectedKey={scopeKey}
            onChange={(event) => selectScope(event.detail)}
          />
        </ui.View>

        {limitedLanguage !== null ? (
          <ui.Text tone="muted">
            {format(translate(language, "report.limitedSupport"), { language: limitedLanguage })}
          </ui.Text>
        ) : null}

        {stale ? (
          <ui.View direction="row" gap="sm" align="center">
            <ui.Text tone="muted">{translate(language, "stale")}</ui.Text>
            <ui.Button variant="secondary" onPress={refresh}>
              {translate(language, "refresh")}
            </ui.Button>
          </ui.View>
        ) : null}

        {computing && report !== null ? (
          <ui.ProgressBar
            label={translate(language, "report.computing")}
            value={progress.done}
            maxValue={Math.max(1, progress.total)}
          />
        ) : null}

        {report === null ? (
          computing ? (
            <ui.ProgressBar
              label={translate(language, "report.computing")}
              value={progress.done}
              maxValue={Math.max(1, progress.total)}
            />
          ) : null
        ) : (
          <ui.Tabs
            label={translate(language, "report.tabs")}
            items={tabItems}
            selectedKey={tab}
            onChange={(event) => setTab(event.detail as EchoKind)}
          >
            {rows.length === 0 ? (
              <ui.Text tone="muted">
                {kindEnabled
                  ? translate(language, KIND_UI[activeKind].empty)
                  : translate(language, "kind.off")}
              </ui.Text>
            ) : (
              <ui.View direction="column" gap="sm">
                <ui.Collection
                  label={translate(language, KIND_UI[activeKind].tab)}
                  selectionMode="none"
                >
                  {activeChildren}
                </ui.Collection>
                {topMore > 0 ? (
                  <ui.Button variant="secondary" onPress={() => showMoreRows(activeKind, topMore)}>
                    {format(translate(language, "report.showMore"), {
                      count: topMore,
                      left: rowsLeft,
                    })}
                  </ui.Button>
                ) : null}
              </ui.View>
            )}
          </ui.Tabs>
        )}
      </ui.View>
    );
  }
  return ReportPage;
}

async function bookSource(client: PluginClient, bookId: string): Promise<ReportSource> {
  const list = await client.library.chapters.list({ bookId });
  return {
    count: list.length,
    load: (index) => loadChapter(client, list[index].id),
  };
}

function useEchoLanguage(client: PluginClient): string {
  const [language, setLanguage] = useState("en");
  useEffect(() => {
    let active = true;
    const apply = (next: string) => {
      if (active) setLanguage(next);
    };
    void client.language
      .get()
      .then((value) => apply(value.language))
      .catch(() => {});
    let unsubscribe: (() => Promise<void>) | null = null;
    void client
      .on("language.changed", (payload) => apply(payload.language))
      .then((off) => {
        unsubscribe = off;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unsubscribe !== null) void unsubscribe();
    };
  }, [client]);
  return language;
}

const PALETTE_LABEL: Readonly<Record<EchoPaletteId, EchoKey>> = {
  "okabe-ito": "palette.okabe-ito",
  vivid: "palette.vivid",
  soft: "palette.soft",
};

function createDetectionSettings(
  client: PluginClient,
  editor: Pick<EchoEditorController, "refresh">
): ComponentType {
  function DetectionSettings() {
    const language = useEchoLanguage(client);
    const [settings, setSettings] = useState<EchoSettings>(() => ({
      ...DEFAULT_ECHO_SETTINGS,
      ignore: [],
    }));
    const [editorKinds, setEditorKinds] = useState<readonly EchoKind[]>(DEFAULT_EDITOR_KINDS);
    const [colorByEcho, setColorByEcho] = useState(false);
    const [palette, setPalette] = useState<EchoPaletteId>(DEFAULT_ECHO_PALETTE);
    const hydrated = useRef(false);

    useEffect(() => {
      let cancelled = false;
      void Promise.all([
        readEchoesSettings(client),
        readEditorKinds(client),
        readColorByEcho(client),
        readEchoPalette(client),
      ]).then(([stored, kinds, color, storedPalette]) => {
        if (cancelled) return;
        hydrated.current = true;
        setSettings(stored);
        setEditorKinds(kinds);
        setColorByEcho(color);
        setPalette(storedPalette);
      });
      return () => {
        cancelled = true;
      };
    }, [client]);

    useEffect(() => {
      if (!hydrated.current) return;
      void writeEchoesSettings(client, settings);
    }, [client, settings]);

    useEffect(() => {
      if (!hydrated.current) return;
      void writeEditorKinds(client, editorKinds).then(() => editor.refresh());
    }, [client, editor, editorKinds]);

    const update = useCallback((patch: Partial<EchoSettings>) => {
      setSettings((current) => ({ ...current, ...patch }));
    }, []);

    const toggleKind = useCallback((kind: EchoKind) => {
      setEditorKinds((current) => toggledEditorKind(current, kind));
    }, []);

    useEffect(() => {
      if (!hydrated.current) return;
      void Promise.all([
        writeColorByEcho(client, colorByEcho),
        writeEchoPalette(client, palette),
      ]).then(() => editor.refresh());
    }, [client, editor, colorByEcho, palette]);

    return (
      <ui.View direction="column" gap="md">
        <ui.Switch
          label={translate(language, "settings.nearby")}
          isSelected={settings.nearby}
          onChange={(event) => update({ nearby: event.detail })}
        />
        <ui.Switch
          label={translate(language, "settings.overused")}
          isSelected={settings.overused}
          onChange={(event) => update({ overused: event.detail })}
        />
        <ui.Switch
          label={translate(language, "settings.phrase")}
          isSelected={settings.phrases}
          onChange={(event) => update({ phrases: event.detail })}
        />
        <ui.Switch
          label={translate(language, "settings.stemming")}
          isSelected={settings.stemming}
          onChange={(event) => update({ stemming: event.detail })}
        />
        <ui.NumberField
          label={translate(language, "settings.nearbyWindow")}
          value={settings.nearbyWindow}
          minValue={NEARBY_WINDOW_MIN}
          maxValue={NEARBY_WINDOW_MAX}
          onChange={(event) => update({ nearbyWindow: clampNearbyWindow(event.detail) })}
        />
        <ui.MultiSelectCombobox
          label={translate(language, "settings.ignoreList")}
          options={[]}
          selectedKeys={settings.ignore}
          allowsCustomValue
          onChange={(event) => update({ ignore: [...event.detail] })}
        />
        <ui.Heading level={3}>{translate(language, "settings.editor.title")}</ui.Heading>
        <ui.Switch
          label={translate(language, EDITOR_KIND_LABEL.nearby)}
          isSelected={editorKinds.includes("nearby")}
          onChange={() => toggleKind("nearby")}
        />
        <ui.Switch
          label={translate(language, EDITOR_KIND_LABEL.overused)}
          isSelected={editorKinds.includes("overused")}
          onChange={() => toggleKind("overused")}
        />
        <ui.Switch
          label={translate(language, EDITOR_KIND_LABEL.phrase)}
          isSelected={editorKinds.includes("phrase")}
          onChange={() => toggleKind("phrase")}
        />
        <ui.Switch
          label={translate(language, "settings.editor.color")}
          isSelected={colorByEcho}
          onChange={(event) => setColorByEcho(event.detail)}
        />
        <ui.Select
          label={translate(language, "settings.editor.palette")}
          isDisabled={!colorByEcho}
          selectedKey={palette}
          options={ECHO_PALETTE_IDS.map((id) => ({
            value: id,
            label: translate(language, PALETTE_LABEL[id]),
            swatches: [...ECHO_PALETTES[id]],
          }))}
          onChange={(event) => setPalette(parseEchoPalette(event.detail))}
        />
      </ui.View>
    );
  }
  return DetectionSettings;
}
