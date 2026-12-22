import type { Editor } from "@tiptap/react";
import {
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  X,
} from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import {
  buildSearchRegExp,
  findMatches,
  type SearchMatch,
} from "@/components/editor/extensions/SearchReplace";
import type { SearchHandoff } from "@/features/search/types";
import { useSearchSwitchesStore } from "@/features/search/switches";
import { Tooltip, TooltipGroup } from "@/components/ui";
import type { CommandId } from "@/lib/shortcut-registry";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import { useShortcuts } from "@/lib/shortcuts";

interface FindReplaceProps {
  editor: Editor;
  isOpen: boolean;
  onClose: () => void;
  focusSignal?: number;
  handoff?: SearchHandoff | null;
}

function IconButton({
  onClick,
  disabled,
  active,
  label,
  shortcut,
  expanded,
  onMouseDown,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  label: string;
  shortcut?: CommandId;
  expanded?: boolean;
  onMouseDown?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label} shortcut={shortcut}>
      <button
        type="button"
        onClick={onClick}
        onMouseDown={onMouseDown}
        disabled={disabled}
        aria-label={label}
        aria-expanded={expanded}
        className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
          active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
        } ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function FindReplace({
  editor,
  isOpen,
  onClose,
  focusSignal = 0,
  handoff = null,
}: FindReplaceProps) {
  const { t } = useTranslation();
  useBoundShortcutIds(
    ["editor.findNext", "editor.findPrevious", "editor.closeFindReplace"],
    isOpen
  );

  const [searchTerm, setSearchTerm] = useState(handoff?.query ?? "");
  const [replaceTerm, setReplaceTerm] = useState("");
  const caseSensitive = useSearchSwitchesStore((state) => state.matchCase);
  const wholeWord = useSearchSwitchesStore((state) => state.wholeWord);
  const regex = useSearchSwitchesStore((state) => state.regex);
  const toggleMatchCase = useSearchSwitchesStore((state) => state.toggleMatchCase);
  const toggleWholeWord = useSearchSwitchesStore((state) => state.toggleWholeWord);
  const toggleRegex = useSearchSwitchesStore((state) => state.toggleRegex);
  const replaceOpen = useSearchSwitchesStore((state) => state.replaceOpen);
  const toggleReplace = useSearchSwitchesStore((state) => state.toggleReplace);

  const findInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusReplaceOnExpandRef = useRef(false);

  const toggleReplaceRow = useCallback(() => {
    if (replaceOpen) {
      if (document.activeElement === replaceInputRef.current) {
        findInputRef.current?.focus();
      }
    } else {
      focusReplaceOnExpandRef.current = true;
    }
    toggleReplace();
  }, [replaceOpen, toggleReplace]);

  useShortcuts(
    [
      { id: "common.matchCase", allowInInput: true, onTrigger: toggleMatchCase },
      { id: "common.wholeWord", allowInInput: true, onTrigger: toggleWholeWord },
      { id: "common.useRegex", allowInInput: true, onTrigger: toggleRegex },
      { id: "editor.toggleReplace", allowInInput: true, onTrigger: toggleReplaceRow },
    ],
    { enabled: isOpen }
  );
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [regexError, setRegexError] = useState(false);

  const options = useMemo(
    () => ({ caseSensitive, wholeWord, regex }),
    [caseSensitive, wholeWord, regex]
  );

  const scrollToMatch = useCallback(
    (match: SearchMatch) => {
      editor.commands.revealPosition?.(match.from);
      const { node } = editor.view.domAtPos(match.from);
      const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    [editor]
  );

  const recompute = useCallback(
    (preserveIndex: boolean): SearchMatch[] => {
      if (!searchTerm) {
        setRegexError(false);
        setMatches([]);
        setActiveIndex(0);
        return [];
      }

      try {
        buildSearchRegExp(searchTerm, options);
      } catch {
        setRegexError(true);
        setMatches([]);
        setActiveIndex(0);
        return [];
      }

      setRegexError(false);
      const found = findMatches(editor.state.doc, searchTerm, options);
      setMatches(found);
      setActiveIndex((prev) => {
        if (found.length === 0) return 0;
        return preserveIndex ? Math.min(prev, found.length - 1) : 0;
      });
      return found;
    },
    [editor, searchTerm, options]
  );

  const appliedHandoffRef = useRef<SearchHandoff | null>(null);
  const handedOffRef = useRef(false);
  useEffect(() => {
    if (!handoff || appliedHandoffRef.current === handoff) return;
    appliedHandoffRef.current = handoff;
    handedOffRef.current = true;
    setSearchTerm(handoff.query);
  }, [handoff]);

  useEffect(() => {
    if (!isOpen) return;
    if (handedOffRef.current) {
      handedOffRef.current = false;
      return;
    }
    const { from, to } = editor.state.selection;
    if (from !== to) {
      const selected = editor.state.doc.textBetween(from, to);
      if (selected && !selected.includes("\n")) {
        setSearchTerm(selected);
      }
    }
  }, [isOpen, editor]);

  useEffect(() => {
    if (!isOpen) return;
    findInputRef.current?.focus();
    findInputRef.current?.select();
  }, [isOpen, focusSignal]);

  useEffect(() => {
    if (!replaceOpen || !focusReplaceOnExpandRef.current) return;
    focusReplaceOnExpandRef.current = false;
    replaceInputRef.current?.focus();
  }, [replaceOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const found = recompute(false);
    if (found.length > 0) scrollToMatch(found[0]);
  }, [isOpen, recompute, scrollToMatch]);

  useEffect(() => {
    if (!isOpen || editor.isDestroyed) return;
    const handler = () => recompute(true);
    editor.on("update", handler);
    return () => {
      editor.off("update", handler);
    };
  }, [isOpen, editor, recompute]);

  useEffect(() => {
    if (!isOpen || editor.isDestroyed) return;
    if (matches.length === 0) {
      editor.commands.clearSearchHighlights();
      return;
    }
    editor.commands.setSearchHighlights({ matches, activeIndex });
  }, [isOpen, editor, matches, activeIndex]);

  useEffect(() => {
    if (isOpen || editor.isDestroyed) return;
    handedOffRef.current = false;
    editor.commands.clearSearchHighlights();
    setMatches([]);
  }, [isOpen, editor]);

  const goToMatch = useCallback(
    (index: number) => {
      if (matches.length === 0) return;
      const wrapped = (index + matches.length) % matches.length;
      setActiveIndex(wrapped);
      scrollToMatch(matches[wrapped]);
    },
    [matches, scrollToMatch]
  );

  const findNext = useCallback(() => goToMatch(activeIndex + 1), [goToMatch, activeIndex]);
  const findPrev = useCallback(() => goToMatch(activeIndex - 1), [goToMatch, activeIndex]);

  const closeAndReturnFocus = useCallback(() => {
    onClose();
    editor.commands.focus();
  }, [editor, onClose]);

  const replaceRange = useCallback(
    (match: SearchMatch) => {
      const tr = editor.state.tr;
      if (replaceTerm) {
        tr.insertText(replaceTerm, match.from, match.to);
      } else {
        tr.delete(match.from, match.to);
      }
      editor.view.dispatch(tr);
    },
    [editor, replaceTerm]
  );

  const replaceCurrent = useCallback(() => {
    if (matches.length === 0 || regexError) return;
    const index = activeIndex;
    replaceRange(matches[index]);
    const found = findMatches(editor.state.doc, searchTerm, options);
    setMatches(found);
    if (found.length === 0) {
      setActiveIndex(0);
      return;
    }
    const nextIndex = Math.min(index, found.length - 1);
    setActiveIndex(nextIndex);
    scrollToMatch(found[nextIndex]);
  }, [matches, regexError, activeIndex, replaceRange, editor, searchTerm, options, scrollToMatch]);

  const replaceAll = useCallback(() => {
    if (matches.length === 0 || regexError) return;
    const tr = editor.state.tr;
    for (const match of [...matches].sort((a, b) => b.from - a.from)) {
      if (replaceTerm) {
        tr.insertText(replaceTerm, match.from, match.to);
      } else {
        tr.delete(match.from, match.to);
      }
    }
    editor.view.dispatch(tr);
    setMatches(findMatches(editor.state.doc, searchTerm, options));
    setActiveIndex(0);
  }, [matches, regexError, replaceTerm, editor, searchTerm, options]);

  const handleUndoRedo = (e: KeyboardEvent<HTMLInputElement>): boolean => {
    if (!(e.ctrlKey || e.metaKey)) return false;
    const key = e.key.toLowerCase();
    if (key === "z") {
      e.preventDefault();
      if (e.shiftKey) editor.commands.redo();
      else editor.commands.undo();
      return true;
    }
    if (key === "y") {
      e.preventDefault();
      editor.commands.redo();
      return true;
    }
    return false;
  };

  const handleFindKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (handleUndoRedo(e)) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      closeAndReturnFocus();
    } else if (e.key === "Enter" && !isIgnoredKeyEvent(e.nativeEvent)) {
      e.preventDefault();
      if (e.shiftKey) findPrev();
      else findNext();
    }
  };

  const handleReplaceKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (handleUndoRedo(e)) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      closeAndReturnFocus();
    } else if (e.key === "Enter" && !isIgnoredKeyEvent(e.nativeEvent)) {
      e.preventDefault();
      replaceCurrent();
    }
  };

  if (!isOpen) return null;

  const hasMatches = matches.length > 0;
  const status = regexError
    ? t("editor.invalidRegex")
    : searchTerm
      ? hasMatches
        ? t("editor.matchesOf", {
            current: activeIndex + 1,
            total: matches.length,
          })
        : t("editor.noMatches")
      : "";

  return (
    <TooltipGroup>
      <div
        ref={panelRef}
        className="@container absolute top-2 right-2 z-50 flex w-[min(28rem,calc(100%_-_1rem))] flex-col gap-1 rounded-md border border-border bg-card p-1.5 shadow-lg"
      >
        <div className="flex flex-wrap items-center gap-1">
          <div className="relative min-w-0 flex-1 basis-full @xs:basis-0">
            <input
              ref={findInputRef}
              type="text"
              placeholder={t("editor.find")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleFindKeyDown}
              className={`h-7 w-full rounded border bg-background pr-[68px] pl-2 text-sm text-foreground outline-none focus:border-primary ${
                regexError ? "border-destructive" : "border-border"
              }`}
            />
            <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
              <IconButton
                active={caseSensitive}
                onClick={toggleMatchCase}
                label={t("editor.matchCase")}
                shortcut="common.matchCase"
              >
                <CaseSensitive className="h-4 w-4" />
              </IconButton>
              <IconButton
                active={wholeWord}
                onClick={toggleWholeWord}
                label={t("editor.matchWholeWord")}
                shortcut="common.wholeWord"
              >
                <WholeWord className="h-4 w-4" />
              </IconButton>
              <IconButton
                active={regex}
                onClick={toggleRegex}
                label={t("editor.useRegex")}
                shortcut="common.useRegex"
              >
                <Regex className="h-4 w-4" />
              </IconButton>
            </div>
          </div>

          <IconButton
            expanded={replaceOpen}
            onClick={toggleReplaceRow}
            onMouseDown={(event) => event.preventDefault()}
            label={replaceOpen ? t("editor.hideReplace") : t("editor.showReplace")}
            shortcut="editor.toggleReplace"
          >
            <ChevronRight
              className={`h-4 w-4 transition-transform ${replaceOpen ? "rotate-90" : ""}`}
            />
          </IconButton>

          <span className="min-w-[72px] text-center text-xs text-muted-foreground tabular-nums">
            {status}
          </span>

          <IconButton
            onClick={findPrev}
            disabled={!hasMatches}
            label={t("editor.findPrevious")}
            shortcut="editor.findPrevious"
          >
            <ChevronUp className="h-4 w-4" />
          </IconButton>
          <IconButton
            onClick={findNext}
            disabled={!hasMatches}
            label={t("editor.findNext")}
            shortcut="editor.findNext"
          >
            <ChevronDown className="h-4 w-4" />
          </IconButton>
          <IconButton
            onClick={closeAndReturnFocus}
            label={t("editor.closeFindReplace")}
            shortcut="editor.closeFindReplace"
          >
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        {replaceOpen ? (
          <div className="flex items-center gap-1">
            <input
              ref={replaceInputRef}
              type="text"
              placeholder={t("editor.replaceWith")}
              value={replaceTerm}
              onChange={(e) => setReplaceTerm(e.target.value)}
              onKeyDown={handleReplaceKeyDown}
              className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-sm text-foreground outline-none focus:border-primary"
            />
            <IconButton onClick={replaceCurrent} disabled={!hasMatches} label={t("editor.replace")}>
              <Replace className="h-4 w-4" />
            </IconButton>
            <IconButton onClick={replaceAll} disabled={!hasMatches} label={t("editor.replaceAll")}>
              <ReplaceAll className="h-4 w-4" />
            </IconButton>
          </div>
        ) : null}
      </div>
    </TooltipGroup>
  );
}
