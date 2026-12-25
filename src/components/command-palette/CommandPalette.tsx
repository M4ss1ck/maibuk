import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useMatch } from "react-router-dom";
import {
  Autocomplete,
  Header,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  ListLayout,
  SearchField,
  Text,
  ToggleButton,
  Virtualizer,
} from "react-aria-components";
import {
  NotebookPen,
  Workflow,
  X,
  CaseSensitive,
  Regex,
  WholeWord,
  Presentation,
} from "lucide-react";
import { ChapterIcon, ProjectsIcon, SettingsIcon } from "@/components/icons";
import { Modal } from "@/components/ui/Modal";
import { KeyboardShortcut } from "@/components/ui/KeyboardShortcut";
import { toast } from "@/components/ui/Toast";
import { useModalStore, waitForModalClosed } from "@/components/ui/modal-store";
import {
  buildCommandItems,
  buildEntityItems,
  buildPageItems,
  buildSettingsItems,
  buildTextResults,
  isTextScanQuery,
  liveRecentKeys,
  loadPaletteEntities,
  paletteModeOf,
  paletteQueryText,
  PALETTE_COMMAND_PREFIX,
  preparePaletteIndex,
  searchLibrary,
  searchPalette,
  textSearchKinds,
  TEXT_SEARCH_DEBOUNCE_MS,
  TEXT_SEARCH_LIMIT,
  useCommandPaletteRecentStore,
  useCommandPaletteStore,
} from "@/features/command-palette";
import type {
  PaletteItem,
  PaletteItemKind,
  PaletteMode,
  PalettePage,
  PaletteResult,
  PaletteSection,
  PaletteTranslate,
} from "@/features/command-palette/palette-index";
import type {
  SearchHandoff,
  SearchItemKind,
  SearchLibraryResult,
  SearchResult,
} from "@/features/search/types";
import { searchLibrary as searchLibraryIndex } from "@/features/search";
import { isSearchIndexRebuilding, subscribeSearchIndexStatus } from "@/features/search/rebuild";
import { getDatabase } from "@/lib/db";
import { useDebouncedCallback } from "@/hooks/useAutoSave";
import type { SettingsRowId } from "@/components/settings/settings-sections";
import { focusSettingsRow } from "@/features/settings/focus-row";
import { currentSettingsPlatform } from "@/features/settings/rows";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { useSearchSwitchesStore } from "@/features/search/switches";
import { normalizeLanguage } from "@/features/settings/types";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { pressRunsCommand, useCommandKeys } from "@/lib/command-keys";
import { runCommand, waitForCommandBindingOrSettle } from "@/lib/command-runner";
import { isMac } from "@/lib/platform/detect";
import { formatShortcut } from "@/lib/shortcut-keys";
import type { CommandId } from "@/lib/shortcut-registry";
import { asKeyTranslate } from "@/lib/locale-keys";

export function restoreOpenerFocus(opener: HTMLElement | null): boolean {
  if (useCommandPaletteStore.getState().isOpen) return false;
  if (!opener?.isConnected) return false;
  opener.focus();
  return document.activeElement === opener;
}

export function CommandPalette() {
  const isOpen = useCommandPaletteStore((state) => state.isOpen);
  if (!isOpen) return null;
  return <OpenCommandPalette />;
}

const FINE_POINTER_LAYOUT = { rowSize: 32, estimatedHeadingSize: 22, padding: 4 };
const COARSE_POINTER_LAYOUT = { estimatedRowSize: 44, estimatedHeadingSize: 22, padding: 4 };

function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true
  );
  useEffect(() => {
    const query = window.matchMedia?.("(pointer: coarse)");
    if (!query) return;
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return coarse;
}

function OpenCommandPalette() {
  const { t, i18n } = useTranslation();
  const coarsePointer = useCoarsePointer();
  const layoutOptions = coarsePointer ? COARSE_POINTER_LAYOUT : FINE_POINTER_LAYOUT;
  const close = useCommandPaletteStore((state) => state.close);
  const snapshot = useCommandPaletteStore((state) => state.snapshot);
  const toggleMatchCase = useSearchSwitchesStore((state) => state.toggleMatchCase);
  const toggleWholeWord = useSearchSwitchesStore((state) => state.toggleWholeWord);
  const toggleRegex = useSearchSwitchesStore((state) => state.toggleRegex);
  const customVoice = useShortcutSettingsStore((state) => state.shortcuts.voice);
  const recentKeys = useCommandPaletteRecentStore((state) => state.keys);
  const recordRecent = useCommandPaletteRecentStore((state) => state.record);
  const removeRecent = useCommandPaletteRecentStore((state) => state.remove);
  const pruneRecent = useCommandPaletteRecentStore((state) => state.prune);
  const [query, setQuery] = useState(() => useCommandPaletteStore.getState().initialQuery);
  const [page, setPage] = useState<PalettePage>("root");
  const matchCase = useSearchSwitchesStore((state) => state.matchCase);
  const wholeWord = useSearchSwitchesStore((state) => state.wholeWord);
  const regex = useSearchSwitchesStore((state) => state.regex);
  const [activeKeyIsRecent, setActiveKeyIsRecent] = useState(false);
  const [entities, setEntities] = useState<Awaited<ReturnType<typeof loadPaletteEntities>> | null>(
    null
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const announcementRef = useRef<HTMLDivElement>(null);
  const activeKeyRef = useRef<string | null>(null);
  const removalRef = useRef(false);
  const previousCountRef = useRef(-1);
  const previousModeRef = useRef<PaletteMode | null>(null);
  const mac = isMac();
  const navigate = useNavigate();
  const location = useLocation();
  const openBookId = useMatch("/book/:bookId")?.params.bookId ?? null;
  const announce = useCallback((message: string) => {
    if (announcementRef.current) announcementRef.current.textContent = message;
  }, []);

  const translate: PaletteTranslate = useMemo(() => asKeyTranslate(t), [t]);

  const commandItems = useMemo(
    () =>
      buildCommandItems({
        snapshot,
        t: translate,
        language: normalizeLanguage(i18n.language),
        customVoice,
      }),
    [snapshot, translate, i18n.language, customVoice]
  );

  useEffect(() => {
    let cancelled = false;
    void loadPaletteEntities().then((loaded) => {
      if (!cancelled) setEntities(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pageItems = useMemo(() => buildPageItems({ t: translate }), [translate]);
  const settingsItems = useMemo(
    () =>
      buildSettingsItems({
        t: translate,
        platform: currentSettingsPlatform(),
      }),
    [translate]
  );
  const entityItems = useMemo(
    () =>
      entities
        ? buildEntityItems({
            books: entities.books,
            chapters: entities.chapters,
            notes: entities.notes,
            canvases: entities.canvases,
            presentations: entities.presentations,
            t: translate,
          })
        : [],
    [entities, translate]
  );

  const items = useMemo(
    () => [...commandItems, ...pageItems, ...settingsItems, ...entityItems],
    [commandItems, pageItems, settingsItems, entityItems]
  );
  const index = useMemo(() => preparePaletteIndex(items), [items]);

  const entitiesLoaded = entities !== null;
  useEffect(() => {
    if (!entitiesLoaded) return;
    pruneRecent(liveRecentKeys(index, recentKeys));
  }, [entitiesLoaded, index, pruneRecent, recentKeys]);

  const deferredQuery = useDeferredValue(query);
  const mode: PaletteMode = paletteModeOf(deferredQuery);
  const searchText = paletteQueryText(deferredQuery);
  const libraryField = paletteModeOf(query) === "library";
  const queryEmpty = paletteQueryText(query) === "";
  const titleSections = useMemo(
    () =>
      mode === "commands"
        ? searchPalette(index, {
            mode,
            query: searchText,
            page: "root",
            recent: recentKeys,
            openBookId,
          })
        : searchLibrary({
            index,
            query: searchText,
            page,
            recent: recentKeys,
            openBookId,
            matchCase,
            wholeWord,
            regex,
          }),
    [index, mode, searchText, page, recentKeys, openBookId, matchCase, wholeWord, regex]
  );

  const [textResults, setTextResults] = useState<readonly SearchResult[]>([]);
  const textHandoffRef = useRef<SearchHandoff | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [textCapped, setTextCapped] = useState(false);
  const [indexing, setIndexing] = useState<boolean>(() => isSearchIndexRebuilding());
  useEffect(() => subscribeSearchIndexStatus(() => setIndexing(isSearchIndexRebuilding())), []);
  const searchSeqRef = useRef(0);
  const runTextSearch = useCallback(
    async (args: {
      query: string;
      kinds: readonly SearchItemKind[] | undefined;
      openBookId: string | null;
      matchCase: boolean;
      wholeWord: boolean;
      regex: boolean;
      seq: number;
    }) => {
      if (searchSeqRef.current !== args.seq) return;
      let outcome: SearchLibraryResult;
      try {
        const db = await getDatabase();
        if (searchSeqRef.current !== args.seq) return;
        outcome = await searchLibraryIndex(db, {
          query: args.query,
          kinds: args.kinds,
          openBookId: args.openBookId,
          matchCase: args.matchCase,
          wholeWord: args.wholeWord,
          regex: args.regex,
          limit: TEXT_SEARCH_LIMIT,
        });
      } catch {
        return;
      }
      if (searchSeqRef.current !== args.seq) return;
      if ("error" in outcome) {
        setTextError(outcome.message);
        setTextResults([]);
        setTextCapped(false);
      } else {
        setTextError(null);
        setTextResults(outcome.results);
        setTextCapped(outcome.nextCursor !== undefined);
        textHandoffRef.current = {
          query: args.query,
          matchCase: args.matchCase,
          wholeWord: args.wholeWord,
          regex: args.regex,
        };
      }
    },
    []
  );
  const debouncedTextSearch = useDebouncedCallback(runTextSearch, TEXT_SEARCH_DEBOUNCE_MS);
  useEffect(() => {
    if (mode !== "library" || searchText.trim() === "") {
      searchSeqRef.current += 1;
      debouncedTextSearch.cancel();
      setTextResults([]);
      setTextError(null);
      setTextCapped(false);
      textHandoffRef.current = null;
      return;
    }
    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    const args = {
      query: searchText,
      kinds: textSearchKinds(page),
      openBookId,
      matchCase,
      wholeWord,
      regex,
      seq,
    };
    if (isTextScanQuery(searchText, regex)) {
      debouncedTextSearch(args);
    } else {
      debouncedTextSearch.cancel();
      void runTextSearch(args);
    }
  }, [
    mode,
    searchText,
    page,
    openBookId,
    matchCase,
    wholeWord,
    regex,
    indexing,
    debouncedTextSearch,
    runTextSearch,
  ]);

  const bookTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const book of entities?.books ?? []) map.set(book.id, book.title);
    return map;
  }, [entities]);
  const textPaletteResults = useMemo(
    () =>
      textResults.length === 0
        ? []
        : buildTextResults({ results: textResults, bookTitles, t: translate }),
    [textResults, bookTitles, translate]
  );
  const textSections = useMemo<PaletteSection[]>(
    () =>
      mode !== "library" || searchText.trim() === "" || textError !== null
        ? []
        : textPaletteResults.length === 0
          ? []
          : [{ id: "text", results: textPaletteResults }],
    [mode, searchText, textError, textPaletteResults]
  );
  const sections = useMemo(
    () => [...titleSections, ...textSections],
    [titleSections, textSections]
  );
  const flatResults = useMemo(() => sections.flatMap((section) => section.results), [sections]);
  const count = flatResults.length;
  const recentKeySet = useMemo(() => new Set(recentKeys), [recentKeys]);

  useEffect(() => {
    if (previousCountRef.current === count) return;
    previousCountRef.current = count;
    if (removalRef.current) {
      removalRef.current = false;
      return;
    }
    if (page !== "root" && searchText === "") return;
    announce(t("commandPalette.resultCount", { count }));
  }, [count, t, page, searchText, announce]);

  useEffect(() => {
    if (page === "root") return;
    announce(t("commandPalette.pageAnnouncement", { page: t(`commandPalette.chips.${page}`) }));
  }, [page, t, announce]);

  useEffect(() => {
    const previous = previousModeRef.current;
    previousModeRef.current = mode;
    if (previous === null || previous === mode) return;
    announce(t(`commandPalette.modes.${mode}`));
  }, [mode, t, announce]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const sync = () => {
      const id = input.getAttribute("aria-activedescendant");
      const key = (id ? document.getElementById(id)?.getAttribute("data-key") : null) ?? null;
      activeKeyRef.current = key;
      const isRecent = key !== null && recentKeySet.has(key);
      setActiveKeyIsRecent((previous) => (previous === isRecent ? previous : isRecent));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(input, { attributes: true, attributeFilter: ["aria-activedescendant"] });
    return () => observer.disconnect();
  }, [recentKeySet]);

  useBoundShortcutIds(["commandPalette.removeRecent"], activeKeyIsRecent);
  useBoundShortcutIds(["common.matchCase", "common.wholeWord", "common.useRegex"], libraryField);

  const removeByKey = useCallback(
    (key: string) => {
      removalRef.current = true;
      announce(t("commandPalette.removedFromRecent"));
      removeRecent(key);
    },
    [announce, t, removeRecent]
  );

  const changeQuery = useCallback(
    (value: string) => {
      removalRef.current = false;
      if (paletteModeOf(value) === "commands" && page !== "root") setPage("root");
      setQuery(value);
    },
    [page]
  );

  const removeActiveRecent = () => {
    const activeKey = activeKeyRef.current;
    if (activeKey === null || !recentKeySet.has(activeKey)) return;
    const inRecent = sections.some(
      (section) =>
        section.id === "recent" && section.results.some((result) => result.item.key === activeKey)
    );
    if (inRecent) removeByKey(activeKey);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Delete" && event.shiftKey) {
      event.preventDefault();
      removeActiveRecent();
      return;
    }
    const native = event.nativeEvent;
    if (libraryField && pressRunsCommand(native, "common.matchCase")) {
      event.preventDefault();
      useSearchSwitchesStore.getState().toggleMatchCase();
      return;
    }
    if (libraryField && pressRunsCommand(native, "common.wholeWord")) {
      event.preventDefault();
      useSearchSwitchesStore.getState().toggleWholeWord();
      return;
    }
    if (libraryField && pressRunsCommand(native, "common.useRegex")) {
      event.preventDefault();
      useSearchSwitchesStore.getState().toggleRegex();
      return;
    }
    if (event.key === "Backspace" && page === "root" && query === PALETTE_COMMAND_PREFIX) {
      const input = inputRef.current;
      const caretAfterPrefix =
        input !== null && input.selectionStart === 1 && input.selectionEnd === 1;
      if (caretAfterPrefix) {
        event.preventDefault();
        changeQuery("");
        return;
      }
    }
    if (event.key === "Backspace" && page !== "root" && query === "") {
      event.preventDefault();
      setPage("root");
    }
    if (event.key === "Tab") {
      (event as unknown as { continuePropagation?: () => void }).continuePropagation?.();
    }
  };

  const handleSearchEscapeCapture = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  const enterPage = useCallback((next: PalettePage) => {
    setPage(next);
    setQuery("");
  }, []);

  const openResult = useCallback(
    (item: PaletteItem) => {
      const recentKey = item.key.startsWith("text:") ? item.key.slice("text:".length) : item.key;
      const isTextRow = item.snippet !== undefined;
      const handoff: SearchHandoff | null = isTextRow
        ? (textHandoffRef.current ?? {
            query: searchText,
            matchCase,
            wholeWord,
            regex,
          })
        : null;
      recordRecent(recentKey);
      const modalId = useModalStore.getState().modalIds.at(-1);
      close();
      void (async () => {
        await waitForModalClosed(modalId);
        try {
          await flushPendingEdits();
        } catch {
          toast.info(t("commandPalette.saveFailed"));
          return;
        }
        if (item.kind === "settingsRow") {
          focusSettingsRow(item.id as SettingsRowId);
          if (location.pathname !== "/settings") navigate("/settings");
          return;
        }
        if (item.kind === "book") {
          navigate(`/book/${item.id}`);
          return;
        }
        if (item.kind === "chapter") {
          navigate(`/book/${item.bookId}`, {
            state: {
              openChapterId: item.id,
              ...(handoff ? { searchHandoff: handoff } : {}),
            },
          });
          return;
        }
        if (item.kind === "note") {
          if (handoff) navigate(`/notes/${item.id}`, { state: { searchHandoff: handoff } });
          else navigate(`/notes/${item.id}`);
          return;
        }
        if (item.kind === "presentation") {
          navigate(`/presentations/${item.id}`);
          return;
        }
        if (item.kind === "canvas") {
          if (handoff && item.cardId) {
            navigate(`/canvas/${item.id}`, { state: { focusCardId: item.cardId } });
          } else {
            navigate(`/canvas/${item.id}`);
          }
        }
      })();
    },
    [recordRecent, close, t, navigate, location.pathname, searchText, matchCase, wholeWord, regex]
  );

  const choose = useCallback(
    (item: PaletteItem) => {
      if (item.state === "disabled") return;
      if (item.kind === "page") {
        if (item.targetPage) enterPage(item.targetPage);
        return;
      }
      if (item.kind !== "command") {
        openResult(item);
        return;
      }
      const id = item.id as CommandId;
      const opener = useCommandPaletteStore.getState().opener;
      recordRecent(item.key);
      const modalId = useModalStore.getState().modalIds.at(-1);
      close();
      void (async () => {
        await waitForModalClosed(modalId);
        if (restoreOpenerFocus(opener)) await waitForCommandBindingOrSettle(id);
        if (useCommandPaletteStore.getState().isOpen) return;
        const outcome = await runCommand(id, { source: "palette" });
        if (outcome !== "ran") toast.info(t("commandPalette.unavailable"));
      })();
    },
    [enterPage, openResult, recordRecent, close, t]
  );

  const renderedSections = useMemo(
    () =>
      sections.map((section, sectionIndex) => (
        <ListBoxSection key={section.id} id={section.id}>
          <Header
            className={`mx-1.5 px-2 pt-0.5 text-right text-[11px] text-muted-foreground ${
              sectionIndex === 0 ? "" : "mt-1 border-t border-border"
            }`}
          >
            {t(`commandPalette.sections.${section.id}`)}
          </Header>
          {section.results.map((result) => (
            <PaletteRow
              key={result.item.key}
              result={result}
              isRecent={section.id === "recent"}
              mac={mac}
              onChoose={choose}
              onRemoveRecent={removeByKey}
            />
          ))}
        </ListBoxSection>
      )),
    [sections, mac, choose, removeByKey, t]
  );

  const chipLabel = page === "root" ? null : t(`commandPalette.chips.${page}`);

  return (
    <Modal
      isOpen
      onClose={close}
      title={t("commandPalette.title")}
      placement="top"
      unstyled
      panelClassName="relative mt-2 flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl modal-panel-drop"
    >
      <Autocomplete inputValue={query} onInputChange={changeQuery}>
        <SearchField
          onKeyDown={handleSearchKeyDown}
          className="flex shrink-0 items-center gap-2 p-1.5"
        >
          <Label className="sr-only">{t("commandPalette.searchLabel")}</Label>
          {chipLabel && (
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-sm text-foreground">
              {chipLabel}
            </span>
          )}
          <div className="relative min-w-0 flex-1">
            <Input
              ref={inputRef}
              data-autofocus
              onKeyDown={handleSearchEscapeCapture}
              placeholder={t("commandPalette.placeholder")}
              className={`h-8 w-full rounded-md border border-primary bg-background pl-2 text-sm text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden ${
                libraryField ? `${queryEmpty ? "pr-56" : "pr-24"} pointer-coarse:pr-36` : "pr-2"
              }`}
            />
            {libraryField && (
              <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
                <SearchSwitchButton
                  id="common.matchCase"
                  label={t("editor.matchCase")}
                  pressed={matchCase}
                  onToggle={toggleMatchCase}
                  showShortcut={queryEmpty}
                  mac={mac}
                  Icon={CaseSensitive}
                />
                <SearchSwitchButton
                  id="common.wholeWord"
                  label={t("editor.matchWholeWord")}
                  pressed={wholeWord}
                  onToggle={toggleWholeWord}
                  showShortcut={queryEmpty}
                  mac={mac}
                  Icon={WholeWord}
                />
                <SearchSwitchButton
                  id="common.useRegex"
                  label={t("editor.useRegex")}
                  pressed={regex}
                  onToggle={toggleRegex}
                  showShortcut={queryEmpty}
                  mac={mac}
                  Icon={Regex}
                />
              </div>
            )}
          </div>
        </SearchField>
        {count === 0 ? (
          searchText.trim() !== "" && (
            <p className="px-3 pb-3 pt-1 text-sm text-muted-foreground">
              {t("commandPalette.noResults")}
            </p>
          )
        ) : (
          <Virtualizer layout={ListLayout} layoutOptions={layoutOptions}>
            <ListBox
              aria-label={t("commandPalette.resultsLabel")}
              className="max-h-[min(60dvh,26rem)] min-h-0 pointer-coarse:max-h-[70dvh] overflow-y-auto outline-none"
            >
              {renderedSections}
            </ListBox>
          </Virtualizer>
        )}
        {mode === "library" && searchText.trim() !== "" && textError !== null && (
          <p className="px-3 pb-3 pt-1 text-sm text-destructive">
            {t("commandPalette.textInvalidRegex")}: {textError}
          </p>
        )}
        {mode === "library" && searchText.trim() !== "" && textError === null && textCapped && (
          <p className="px-3 pb-3 pt-1 text-sm text-muted-foreground">
            {t("commandPalette.textRefine")}
          </p>
        )}
        {mode === "library" && indexing && (
          <p className="px-3 pb-3 pt-1 text-xs text-muted-foreground">
            {t("commandPalette.textIndexing")}
          </p>
        )}
      </Autocomplete>
      <div ref={announcementRef} aria-live="polite" role="status" className="sr-only" />
    </Modal>
  );
}

function renderHighlightedLabel(label: string, result: PaletteResult): ReactNode {
  if (result.highlights.length === 0) return label;
  const parts: ReactNode[] = [];
  let at = 0;
  result.highlights.forEach(([start, end], index) => {
    if (start > at) parts.push(label.slice(at, start));
    parts.push(
      <mark key={`mark-${index}`} className="rounded-sm bg-primary/20 text-foreground">
        {label.slice(start, end)}
      </mark>
    );
    at = end;
  });
  if (at < label.length) parts.push(label.slice(at));
  return parts;
}

function renderSnippetText(
  text: string,
  highlights: readonly (readonly [number, number])[]
): ReactNode {
  if (highlights.length === 0) return text;
  const parts: ReactNode[] = [];
  let at = 0;
  highlights.forEach(([start, end], index) => {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={`snippet-${index}`} className="rounded-sm bg-primary/20 text-foreground">
        {text.slice(start, end)}
      </mark>
    );
    at = end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

function renderTextLabel(item: PaletteItem): ReactNode {
  if (!item.snippet) return item.label;
  return (
    <>
      {item.label}
      <span className="text-muted-foreground"> — </span>
      {renderSnippetText(item.snippet.text, item.snippet.highlights)}
    </>
  );
}
const KIND_ICONS: Partial<Record<PaletteItemKind, ComponentType<{ className?: string }>>> = {
  book: ProjectsIcon,
  chapter: ChapterIcon,
  note: NotebookPen,
  canvas: Workflow,
  presentation: Presentation,
  settingsRow: SettingsIcon,
};

interface SearchSwitchButtonProps {
  id: CommandId;
  label: string;
  pressed: boolean;
  onToggle: () => void;
  showShortcut: boolean;
  mac: boolean;
  Icon: ComponentType<{ className?: string }>;
}

function SearchSwitchButton({
  id,
  label,
  pressed,
  onToggle,
  showShortcut,
  mac,
  Icon,
}: SearchSwitchButtonProps) {
  const shortcuts = useCommandKeys(id);
  const hint = showShortcut ? shortcuts[0] : undefined;
  return (
    <ToggleButton
      aria-label={label}
      isSelected={pressed}
      onPress={onToggle}
      data-command={id}
      className={({ isSelected, isFocusVisible }) =>
        `flex h-6 min-w-6 items-center justify-center gap-1 rounded px-1 outline-none pointer-coarse:h-11 pointer-coarse:min-w-11 ${
          isSelected
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        } ${isFocusVisible ? "ring-2 ring-primary ring-inset" : ""}`
      }
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {hint && (
        <span className="pointer-coarse:hidden">
          <KeyboardShortcut shortcut={formatShortcut(hint, mac)} />
        </span>
      )}
    </ToggleButton>
  );
}

function PaletteShortcuts({ id, mac }: { id: CommandId; mac: boolean }) {
  const shortcuts = useCommandKeys(id);
  return (
    <>
      {shortcuts.map((shortcut) => (
        <KeyboardShortcut
          key={shortcut.join(" ")}
          shortcut={formatShortcut(shortcut, mac)}
          className="shrink-0"
        />
      ))}
    </>
  );
}

interface PaletteRowProps {
  result: PaletteResult;
  isRecent: boolean;
  mac: boolean;
  onChoose: (item: PaletteItem) => void;
  onRemoveRecent: (key: string) => void;
}

const PaletteRow = memo(function PaletteRow({
  result,
  isRecent,
  mac,
  onChoose,
  onRemoveRecent,
}: PaletteRowProps) {
  const { t } = useTranslation();
  const item = result.item;
  const unavailable = item.state === "disabled";
  const Icon = KIND_ICONS[item.kind];
  const isTextRow = item.snippet !== undefined;
  const markUnavailable = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      if (unavailable) node.setAttribute("aria-disabled", "true");
      else node.removeAttribute("aria-disabled");
    },
    [unavailable]
  );
  return (
    <ListBoxItem
      id={item.key}
      ref={markUnavailable}
      textValue={item.accessibleName ?? item.label}
      aria-label={item.accessibleName}
      onAction={() => onChoose(item)}
      className={`mx-1 flex min-h-8 items-center gap-2 rounded-md px-2 text-sm text-foreground outline-none pointer-coarse:min-h-11 data-focused:bg-primary/15 data-focus-visible:ring-1 data-focus-visible:ring-inset data-focus-visible:ring-primary ${
        unavailable ? "cursor-default opacity-60" : "cursor-pointer"
      }`}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
      <Text slot="label" className="min-w-0 flex-1 truncate">
        {isTextRow ? renderTextLabel(item) : renderHighlightedLabel(item.label, result)}
      </Text>
      <Text slot="description" className="flex shrink-0 items-center gap-2">
        {item.detail && (
          <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
        )}
        {isTextRow && (item.matchCount ?? 0) > 1 && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {t("commandPalette.textMore", { count: (item.matchCount ?? 0) - 1 })}
          </span>
        )}
        {item.kind === "command" && <PaletteShortcuts id={item.id as CommandId} mac={mac} />}
      </Text>
      {isRecent && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t("commandPalette.removeItem", { label: item.label })}
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onRemoveRecent(item.key);
          }}
          className="shrink-0 rounded p-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </ListBoxItem>
  );
});
