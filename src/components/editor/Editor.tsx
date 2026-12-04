import { useEditor, EditorContent } from "@tiptap/react";
import type { Editor as TiptapEditor, Extensions } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import {
  useEffect,
  useLayoutEffect,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  useMemo,
  memo,
  type Ref,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { EditorToolbar } from "@/components/editor/EditorToolbar";
import { TaskListMenus } from "@/components/editor/TaskListMenus";
import { SelectionToolbar } from "@/components/editor/SelectionToolbar";
import { OutlineRail } from "@/components/editor/OutlineRail";
import { LinkClickHandler } from "@/components/editor/LinkClickHandler";
import { LinkPreviewLayer } from "@/components/editor/LinkPreviewLayer";
import { LinkDialog } from "@/components/editor/LinkDialog";
import { ImageContextMenu } from "@/components/editor/ImageContextMenu";
import { FootnoteList } from "@/components/editor/FootnoteList";
import { SearchReplace } from "@/components/editor/extensions/SearchReplace";
import { MetricsObserver } from "@/components/editor/extensions/MetricsObserver";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcuts } from "@/lib/shortcuts";
import { resolveWritingLanguage, type WritingLanguage } from "@/lib/writing-language";
import { useChapterStore } from "@/features/chapters/store";
import { useBookStore } from "@/features/books/store";
import { useNoteStore } from "@/features/notes/store";
import { useReadingPosition } from "@/features/reading-position/useReadingPosition";
import { useEditorZoomControls } from "@/components/editor/useEditorZoomControls";
import type { SearchHandoff } from "@/features/search/types";
import { assignHeadingIds } from "@/features/links/heading-ids";
import type { InternalTarget, InternalTargetChildrenLoader } from "@/components/editor/LinkDialog";
import { setContentSilently } from "@/features/metrics/programmatic";
import { countWords } from "@/features/metrics/word-count";
import { MarkdownPasteDialog } from "@/components/editor/MarkdownPasteDialog";
import { buildDropHtml } from "@/components/editor/file-drop-html";
import { textDropExtension } from "@/features/markdown/dropped-file";
import { dictationHub } from "@/features/dictation/hub";
import {
  flushPendingEditorReveal,
  registerPluginEditor,
  setPluginEditorLanguage,
} from "@/features/plugins/editor-host";
import type { PluginEditorEntity } from "@/features/plugins/types";
import { readDroppedWebFiles } from "@/hooks/useTextFileDrop";
import { useEditorFileDrop } from "@/components/editor/useEditorFileDrop";
import { IS_TAURI } from "@/lib/platform";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { editorKeymapShortcutIds } from "@/components/editor/keymap-shortcuts";
import { useEditorCommandSource } from "@/components/editor/editor-command-source";
import {
  useOpeningMarksLanguage,
  useWritingLanguageGetter,
} from "@/components/editor/opening-marks-language";
import { hasActiveSuggestion } from "@/components/editor/suggestion-state";

/**
 * How long typing must rest before a burst of keystrokes coalesces into one
 * serialization. Serializing the document and counting its words costs time
 * proportional to chapter length (~10ms per keystroke on a 150k-character
 * chapter on Android), so it is a trailing debounce: a continuous burst never
 * pauses mid-word to serialize, which on WebKit ran long enough to miss a
 * vsync every few hundred milliseconds (issue #556). Every consumer of that
 * work is already debounced far longer than this: the chapter store saves
 * after 1000ms and the word counter is display-only. Explicit flush points
 * (blur, unmount, chapter switch, app hidden) drain the pending work
 * synchronously, so nothing downstream ever reads a stale document.
 */
const EMIT_COALESCE_MS = 300;
const EMPTY_INTERNAL_TARGETS: InternalTarget[] = [];
// Parent statistics update while typing; toolbar state has its own subscriptions.
const MemoizedEditorToolbar = memo(EditorToolbar);

export interface EditorStats {
  words: number;
  characters: number;
  hasSelection: boolean;
}

export interface EditorHandle {
  /** Hand the typing burst still being coalesced to `onUpdate`, synchronously. */
  flush: () => void;
  /** Return focus to the chapter text, keeping the current selection. */
  focus: () => void;
}

export interface EditorTutorialAnchors {
  toolbar?: string;
  text?: string;
}

interface EditorProps {
  /** Lets a parent drain pending keystrokes before it saves, e.g. for a sync Flush. */
  ref?: Ref<EditorHandle>;
  content: string | null;
  onUpdate: (content: string) => void;
  /**
   * Fired after a genuinely external `content` change (a sync pull, a version
   * restore) replaced the document. Parents that cache the latest HTML for
   * saving must adopt it here, and drop any save queued for the old text.
   */
  onExternalContent?: (content: string, wordCount: number) => void;
  onWordCountChange?: (count: number) => void;
  onStatsChange?: (stats: EditorStats) => void;
  onBlur?: () => void;
  placeholder?: string;
  editable?: boolean;
  focusMode?: boolean;
  footnoteStartIndex?: number;
  showInlineFootnotes?: boolean;
  bookId?: string | null;
  chapterId?: string | null;
  /** Namespaced reading-position key, e.g. `chapter:<id>` / `note:<id>`. */
  restoreKey?: string | null;
  /** Skip position restore when an explicit deep-link scroll is in play. */
  suppressRestore?: boolean;
  internalTargets?: InternalTarget[];
  loadInternalTargetChildren?: InternalTargetChildrenLoader;
  extraExtensions?: Extensions;
  headerContent?: React.ReactNode;
  onEditorReady?: (editor: TiptapEditor | null) => void;
  spellCheckLanguage?: WritingLanguage;
  onSpellCheckLanguageChange?: (language: WritingLanguage) => void;
  onExportMarkdown?: () => void;
  onExportPdf?: () => void;
  onExportImage?: () => void;
  onEscape?: () => void;
  /** Accessible name of the text area, e.g. "Text of Arrival". Defaults to "Text". */
  ariaLabel?: string;
  /**
   * Put the caret in the text on mount: `true` always (a Chapter just
   * created), `"if-unfocused"` only when focus was lost to <body> (a screen
   * just opened), so it never takes focus from a dialog or the Tutorial.
   */
  autoFocus?: boolean | "if-unfocused";
  /** Tutorial steps that point at this editor's toolbar and text, if any. */
  tutorialAnchors?: EditorTutorialAnchors;
  /**
   * The Chapter, Note, or Ephemeral this editor edits, so the Plugin editor API
   * can address it (#441). Other rich-text surfaces (the Embed editor) pass
   * nothing and are never a Plugin target.
   */
  pluginEntity?: PluginEditorEntity | null;
  /**
   * A Library Search text row opened this editor: open Find and Replace with
   * its query. One-shot per object identity (see EditorToolbar).
   */
  findHandoff?: SearchHandoff | null;
  /** The handoff above opened Find and Replace; the page clears it now. */
  onHandoffApplied?: () => void;
  /**
   * The language the text is written in, reported to Plugins with the content:
   * a Note's own else its Book's, or a Chapter's Book's. Omitted or blank, the
   * editor's Spell Check language stands in (the Ephemeral's case).
   */
  pluginLanguage?: string | null;
}

export function Editor({
  ref,
  content,
  onUpdate,
  onExternalContent,
  onWordCountChange,
  onStatsChange,
  onBlur,
  placeholder = "Start writing your chapter...",
  editable = true,
  focusMode = false,
  footnoteStartIndex = 1,
  showInlineFootnotes = true,
  bookId = null,
  chapterId = null,
  restoreKey = null,
  suppressRestore = false,
  internalTargets: providedInternalTargets = EMPTY_INTERNAL_TARGETS,
  loadInternalTargetChildren: providedLoadInternalTargetChildren,
  extraExtensions,
  headerContent,
  onEditorReady,
  spellCheckLanguage,
  onSpellCheckLanguageChange,
  onExportMarkdown,
  onExportPdf,
  onExportImage,
  onEscape,
  autoFocus = false,
  ariaLabel,
  tutorialAnchors,
  pluginEntity = null,
  pluginLanguage = null,
  findHandoff = null,
  onHandoffApplied,
}: EditorProps) {
  const { t } = useTranslation();
  const spellCheckEnabled = useSettingsStore((state) => state.spellCheckEnabled);
  const settingsLanguage = useSettingsStore((state) => state.language);
  // A host with no language of its own still gets one source of truth: the
  // language menu, Spell Check, and Opening Marks all read this value.
  const [pickedLanguage, setPickedLanguage] = useState<WritingLanguage | null>(null);
  const activeSpellCheckLanguage = resolveWritingLanguage({
    own: spellCheckLanguage ?? pickedLanguage,
    app: settingsLanguage,
  });
  const writingLanguage = useWritingLanguageGetter(activeSpellCheckLanguage);
  const handleSpellCheckLanguageChange = useCallback(
    (language: WritingLanguage) => {
      setPickedLanguage(language);
      onSpellCheckLanguageChange?.(language);
    },
    [onSpellCheckLanguageChange]
  );
  const openingMarksLanguage = useOpeningMarksLanguage(
    pluginLanguage?.trim() || activeSpellCheckLanguage
  );
  const editorShowBorder = useSettingsStore((state) => state.editorShowBorder);
  const editorAutoClose = useSettingsStore((state) => state.editorAutoClose);
  const showOutlineRail = useSettingsStore((state) => state.showOutlineRail);
  const setShowOutlineRail = useSettingsStore((state) => state.setShowOutlineRail);
  const [showBubbleLinkDialog, setShowBubbleLinkDialog] = useState(false);
  const [pendingMarkdownPaste, setPendingMarkdownPaste] = useState<string | null>(null);
  const [scrollContainerEl, setScrollContainerEl] = useState<HTMLDivElement | null>(null);
  const showBubbleLinkDialogRef = useRef(showBubbleLinkDialog);
  const pendingMarkdownPasteRef = useRef(pendingMarkdownPaste);
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    showBubbleLinkDialogRef.current = showBubbleLinkDialog;
  }, [showBubbleLinkDialog]);

  useEffect(() => {
    pendingMarkdownPasteRef.current = pendingMarkdownPaste;
  }, [pendingMarkdownPaste]);

  useEffect(() => {
    onEscapeRef.current = onEscape;
  }, [onEscape]);
  const handleExitToolbar = useCallback(() => onEscapeRef.current?.(), []);
  useEditorZoomControls(scrollContainerEl);
  useShortcuts([
    { id: "editor.toggleOutlineRail", onTrigger: () => setShowOutlineRail(!showOutlineRail) },
  ]);
  const handleMarkdownPaste = useCallback((text: string) => {
    setPendingMarkdownPaste(text);
  }, []);
  const chapters = useChapterStore((s) => s.chapters);
  const books = useBookStore((s) => s.books);
  const notes = useNoteStore((s) => s.notes);
  const internalTargets = useMemo<InternalTarget[]>(
    () => [
      ...providedInternalTargets,
      ...(bookId
        ? [
            ...books.map((b) => ({
              type: "book" as const,
              bookId: b.id,
              title: b.title,
            })),
            ...notes.map((n) => ({
              type: "note" as const,
              noteId: n.id,
              title: n.title,
            })),
            ...chapters.map((c) => ({
              type: "chapter" as const,
              chapterId: c.id,
              title: c.title,
              headingId: null,
            })),
          ]
        : []),
    ],
    [providedInternalTargets, bookId, books, notes, chapters]
  );
  const loadInternalTargetChildren = useCallback<InternalTargetChildrenLoader>(
    async (target) => {
      if (providedLoadInternalTargetChildren) {
        return providedLoadInternalTargetChildren(target);
      }

      if (target.type !== "chapter") return [];
      const chapter = chapters.find((candidate) => candidate.id === target.chapterId);
      if (!chapter) return [];

      return assignHeadingIds(chapter.content).headings.map((heading) => ({
        type: "heading" as const,
        chapterId: chapter.id,
        title: heading.text,
        headingId: heading.id,
      }));
    },
    [chapters, providedLoadInternalTargetChildren]
  );
  // The document as last emitted or applied. A `content` prop equal to it is the
  // parent handing back what the editor already shows.
  const appliedContentRef = useRef(content);
  const editorInstanceRef = useRef<TiptapEditor | null>(null);
  // Stable across entity changes, so re-registering (a Note switch) replaces
  // the same focused-editor entry instead of leaking one.
  const pluginEditorIdRef = useRef<string | null>(null);

  // The coalesced emitter runs from a timer, so it reads the callbacks through
  // refs rather than capturing whichever render scheduled it.
  const onUpdateRef = useRef(onUpdate);
  const onExternalContentRef = useRef(onExternalContent);
  const onWordCountChangeRef = useRef(onWordCountChange);
  const onStatsChangeRef = useRef(onStatsChange);
  onUpdateRef.current = onUpdate;
  onExternalContentRef.current = onExternalContent;
  onWordCountChangeRef.current = onWordCountChange;
  onStatsChangeRef.current = onStatsChange;

  const emitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contentDirtyRef = useRef(false);
  const statsDirtyRef = useRef(false);

  /**
   * Serialize the document, count its words, and hand both to the parent. This
   * is everything on the edit path whose cost grows with chapter length, which
   * is why it runs once per burst instead of once per keystroke.
   */
  const runEmit = useCallback(() => {
    if (emitTimerRef.current !== null) {
      clearTimeout(emitTimerRef.current);
      emitTimerRef.current = null;
    }
    const editor = editorInstanceRef.current;
    if (!editor || editor.isDestroyed) {
      contentDirtyRef.current = false;
      statsDirtyRef.current = false;
      return;
    }

    // Counting the whole document is the expensive half; both consumers below
    // want the same number, so it is counted at most once per burst.
    let documentWords: number | null = null;
    const documentWordCount = () => {
      documentWords ??= editor.storage.characterCount.words();
      return documentWords;
    };

    if (contentDirtyRef.current) {
      contentDirtyRef.current = false;
      const html = editor.getHTML();
      appliedContentRef.current = html;
      onUpdateRef.current(html);
      onWordCountChangeRef.current?.(documentWordCount());
    }

    if (statsDirtyRef.current) {
      statsDirtyRef.current = false;
      const onStatsChange = onStatsChangeRef.current;
      if (onStatsChange) {
        const { from, to } = editor.state.selection;
        if (from !== to) {
          const selectedText = editor.state.doc.textBetween(from, to, " ");
          // The leaf separator matches the document count, so a hard break
          // separates words in both.
          const words = countWords(editor.state.doc.textBetween(from, to, " ", " "));
          onStatsChange({ words, characters: selectedText.length, hasSelection: true });
        } else {
          onStatsChange({
            words: documentWordCount(),
            characters: editor.storage.characterCount.characters(),
            hasSelection: false,
          });
        }
      }
    }
  }, []);

  const scheduleEmit = useCallback(
    (kind: "content" | "stats") => {
      if (kind === "content") contentDirtyRef.current = true;
      statsDirtyRef.current = true;
      // Restart the wait on every event: serializing mid-burst is what put a
      // long Chapter's typing frames over budget on WebKit.
      if (emitTimerRef.current !== null) clearTimeout(emitTimerRef.current);
      emitTimerRef.current = setTimeout(runEmit, EMIT_COALESCE_MS);
    },
    [runEmit]
  );

  useImperativeHandle(
    ref,
    () => ({
      flush: runEmit,
      focus: () => {
        const editor = editorInstanceRef.current;
        if (!editor || editor.isDestroyed) return;
        editor.commands.focus();
      },
    }),
    [runEmit]
  );

  // Anything that reads the saved document must see the newest keystrokes, so
  // drain the pending burst before the editor goes away or loses focus.
  useEffect(() => () => runEmit(), [runEmit]);

  // Android kills backgrounded apps without warning, and coalescing would
  // otherwise hold the last keystrokes of a burst past that point.
  useEffect(() => {
    const flushIfHidden = () => {
      if (document.visibilityState === "hidden") runEmit();
    };
    document.addEventListener("visibilitychange", flushIfHidden);
    return () => document.removeEventListener("visibilitychange", flushIfHidden);
  }, [runEmit]);

  const editor = useEditor({
    extensions: [
      ...createRichTextExtensions({
        onMarkdownPaste: handleMarkdownPaste,
        footnoteStartIndex,
        spellCheck: { enabled: spellCheckEnabled, language: activeSpellCheckLanguage },
        autoClose: editorAutoClose,
        openingMarksLanguage,
        writingLanguage,
        dropcursor: !IS_TAURI,
      }),
      Placeholder.configure({
        placeholder,
        emptyEditorClass: "is-editor-empty",
      }),
      CharacterCount.configure({ wordCounter: countWords }),
      SearchReplace,
      MetricsObserver.configure({
        workId: bookId,
        chapterId,
      }),
      ...(extraExtensions ?? []),
    ],
    content: content || "",
    editable,
    autofocus: autoFocus === true ? "end" : false,
    editorProps: {
      attributes: {
        class: "editor-content outline-none min-h-[500px]",
        // A bare contenteditable has no role or name for assistive tech.
        role: "textbox",
        "aria-multiline": "true",
        // F6 into the editor's Pane, or an arrow crossing into it, lands in
        // the text rather than on the toolbar's first control (ADR 0025).
        "data-focus-pane-entry": "",
        lang: activeSpellCheckLanguage,
      },
      handleKeyDown: (view, event) => {
        if (event.key !== "Escape") return false;
        // Editor props run before plugin key handlers, so an open suggestion
        // popup (Wikilink, symbols) would never see the Escape that dismisses
        // it. Let the plugin have it.
        if (hasActiveSuggestion(view.state)) return false;
        // Same for the Dictation extension's Escape (dictation.stop).
        if (dictationHub.isListening()) return false;
        if (showBubbleLinkDialogRef.current || pendingMarkdownPasteRef.current) {
          return false;
        }
        const handler = onEscapeRef.current;
        if (handler) {
          handler();
          return true;
        }
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !editable) return false;
        const all = Array.from(event.dataTransfer?.files ?? []);
        const supported = all.filter((file) => textDropExtension(file.name) !== null);
        if (supported.length === 0) return false;

        event.preventDefault();
        const coords = { left: event.clientX, top: event.clientY };
        void (async () => {
          const files = await readDroppedWebFiles(all);
          const html = buildDropHtml(files);
          if (!html) return;
          const editorInstance = editorInstanceRef.current;
          if (!editorInstance) return;
          const pos = view.posAtCoords(coords)?.pos ?? editorInstance.state.selection.to;
          editorInstance.chain().focus().insertContentAt(pos, html).run();
        })();
        return true;
      },
    },
    onUpdate: () => scheduleEmit("content"),
  });
  editorInstanceRef.current = editor;
  useEditorCommandSource(editor);

  // Formatting keys belong to TipTap; list the ones this editor's extensions bind.
  const keymapShortcutIds = useMemo(
    () => (editor ? editorKeymapShortcutIds(editor) : []),
    [editor]
  );
  useBoundShortcutIds(keymapShortcutIds, editable);

  // Expose the editor instance to parents (e.g. the table-of-contents panel)
  useEffect(() => {
    onEditorReady?.(editor ?? null);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  useEditorFileDrop(editor, editable);

  // A changed `content` prop is something new to show: an outside change the
  // parent's Edit Session adopted, or controlled state (Ephemeral) moving on. The
  // parent decides what is an echo (ADR 0002); the editor only skips a value it
  // already shows.
  useEffect(() => {
    if (!editor || content === null) return;
    if (appliedContentRef.current === content) return;
    if (contentDirtyRef.current) {
      // A queued burst may already hold this exact document.
      if (editor.getHTML() === content) {
        runEmit();
        return;
      }
      // Outside content replaces keystrokes not yet handed over; emitting them
      // now would queue a save of the text being replaced.
      contentDirtyRef.current = false;
    }

    setContentSilently(editor, content);
    appliedContentRef.current = content;
    // setContentSilently suppresses onUpdate, so tell the parent explicitly.
    onExternalContentRef.current?.(content, editor.storage.characterCount.words());
    // A reveal queued for this entity is applied against the content just
    // loaded, not the one it replaced.
    if (pluginEditorIdRef.current) flushPendingEditorReveal(pluginEditorIdRef.current);
  }, [editor, content, runEmit]);

  // The Plugin editor API addresses the target Chapter, Note, or Ephemeral
  // editor. The id is stable across entity changes; a changed entity
  // re-registers, which drops the previous editor's highlights. A changed
  // language only updates the registration, so highlights stay put.
  const pluginEntityKind = pluginEntity?.kind ?? null;
  const pluginEntityId = pluginEntity?.id ?? null;
  const pluginReportedLanguage = pluginLanguage?.trim() || activeSpellCheckLanguage;
  const pluginLanguageRef = useRef(pluginReportedLanguage);
  pluginLanguageRef.current = pluginReportedLanguage;
  useEffect(() => {
    if (!editor || pluginEntityKind === null || pluginEntityId === null) return;
    pluginEditorIdRef.current ??= crypto.randomUUID();
    return registerPluginEditor({
      id: pluginEditorIdRef.current,
      editor,
      entity: { kind: pluginEntityKind, id: pluginEntityId },
      language: pluginLanguageRef.current,
    });
  }, [editor, pluginEntityKind, pluginEntityId]);
  useEffect(() => {
    if (pluginEditorIdRef.current) {
      setPluginEditorLanguage(pluginEditorIdRef.current, pluginReportedLanguage);
    }
  }, [pluginReportedLanguage]);

  const textLabel = ariaLabel ?? t("editor.textLabel");
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dom.setAttribute("aria-label", textLabel);
  }, [editor, textLabel]);

  useReadingPosition({
    editor,
    scrollEl: scrollContainerEl,
    storageKey: restoreKey,
    suppressRestore,
  });

  const autoFocusIfUnfocused = autoFocus === "if-unfocused";
  useEffect(() => {
    if (!autoFocusIfUnfocused || !editor || editor.isDestroyed) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    // view.focus keeps the selection the Reading Position just restored.
    editor.view.focus();
  }, [editor, autoFocusIfUnfocused]);

  useEffect(() => {
    if (!editor?.commands?.setSpellCheckEnabled) return;
    editor.commands.setSpellCheckEnabled(spellCheckEnabled);
  }, [editor, spellCheckEnabled]);

  useEffect(() => {
    if (!editor?.commands?.setSpellCheckLanguage) return;
    editor.commands.setSpellCheckLanguage(activeSpellCheckLanguage);
  }, [editor, activeSpellCheckLanguage]);

  // Update word count on initial load
  useEffect(() => {
    if (editor && onWordCountChange) {
      const words = editor.storage.characterCount.words();
      onWordCountChange(words);
    }
  }, [editor, onWordCountChange]);

  // A pending burst must reach the parent before anything reads the saved
  // document, and losing focus is when exports, saves and compares happen.
  const handleEditorBlur = useCallback(() => {
    runEmit();
    onBlur?.();
  }, [runEmit, onBlur]);

  // Track selection changes and update stats. Counting words over the whole
  // document costs milliseconds on a long chapter, so it goes through the same
  // coalescing as content emission rather than running per keystroke.
  useEffect(() => {
    if (!editor || !onStatsChange) return;

    const markStatsDirty = () => scheduleEmit("stats");
    runEmit();
    markStatsDirty();

    editor.on("selectionUpdate", markStatsDirty);
    return () => {
      editor.off("selectionUpdate", markStatsDirty);
    };
  }, [editor, onStatsChange, scheduleEmit, runEmit]);

  const handleFocus = useCallback(
    (event: ReactMouseEvent | ReactKeyboardEvent) => {
      const target = event.target;
      if (editor && target instanceof Node && editor.view.dom.contains(target)) {
        return;
      }
      // Portaled dialogs and menus bubble through React, and the Footnotes
      // list after the text is operated in place: neither hands focus back.
      if (!(target instanceof Node) || !event.currentTarget.contains(target)) return;
      if (target instanceof Element && target.closest("[data-footnote-list]")) return;

      editor?.chain().focus().run();
    },
    [editor]
  );

  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);

  // useEditor destroys a new editor on a 1 ms timer unless its effect has run.
  // A time-sliced render (a lazy route's Suspense retry) lets that timer fire
  // first, and a child's effects run before useEditor's, so one reading `view`
  // would hit a dead editor and take the app down. The children that do mount
  // from this layout effect, which runs useEditor's effect first and renders
  // them synchronously before anything is painted. EditorContent stays in the
  // first commit: a parent's effect may focus the text on open.
  const [isEditorEffectFlushed, setIsEditorEffectFlushed] = useState(false);
  useLayoutEffect(() => setIsEditorEffectFlushed(true), []);

  if (!editor) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">{t("editor.loadingEditor")}</div>
      </div>
    );
  }

  return (
    <div className={`flex-1 flex flex-col min-h-0 ${focusMode ? "focus-mode" : ""}`}>
      {!focusMode && isEditorEffectFlushed && (
        <MemoizedEditorToolbar
          editor={editor}
          onContextMenuOpenChange={setIsContextMenuOpen}
          onExitToolbar={handleExitToolbar}
          bookId={bookId}
          spellCheckLanguage={activeSpellCheckLanguage}
          onSpellCheckLanguageChange={handleSpellCheckLanguageChange}
          internalTargets={internalTargets}
          loadInternalTargetChildren={loadInternalTargetChildren}
          onExportMarkdown={onExportMarkdown}
          onExportPdf={onExportPdf}
          onExportImage={onExportImage}
          tutorialAnchor={tutorialAnchors?.toolbar}
          findHandoff={findHandoff}
          onHandoffApplied={onHandoffApplied}
        />
      )}

      {headerContent}

      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={setScrollContainerEl}
          data-tutorial={tutorialAnchors?.text}
          className="flex-1 overflow-auto min-h-0"
          onClick={handleFocus}
          onKeyDown={handleFocus}
          onBlur={handleEditorBlur}
        >
          <div
            className={`editor-content-surface mx-auto editor-zoom-surface${
              editorShowBorder ? " editor-show-border" : ""
            }`}
          >
            <EditorContent editor={editor} />
            {showInlineFootnotes && isEditorEffectFlushed && (
              <FootnoteList editor={editor} startIndex={footnoteStartIndex} readOnly={!editable} />
            )}
          </div>
        </div>
        {showOutlineRail && isEditorEffectFlushed && scrollContainerEl && (
          <OutlineRail editor={editor} scrollContainer={scrollContainerEl} />
        )}
      </div>

      {isEditorEffectFlushed && (
        <>
          {!focusMode && <TaskListMenus editor={editor} />}
          <LinkClickHandler editor={editor} />
          <LinkPreviewLayer editor={editor} />
          <ImageContextMenu editor={editor} />

          {/* Floating selection toolbar — hidden when the context menu is open */}
          {!focusMode && !isContextMenuOpen && (
            <SelectionToolbar editor={editor} onLinkClick={() => setShowBubbleLinkDialog(true)} />
          )}
        </>
      )}
      <LinkDialog
        editor={editor}
        isOpen={showBubbleLinkDialog}
        onClose={() => setShowBubbleLinkDialog(false)}
        // The bubble's Link command is one step out of the text, so closing its
        // dialog must land back on the selection it was acting on.
        restoreFocusTarget={() => editor?.view?.dom ?? null}
        bookId={bookId}
        internalTargets={internalTargets}
        loadInternalTargetChildren={loadInternalTargetChildren}
      />
      <MarkdownPasteDialog
        editor={editor}
        markdown={pendingMarkdownPaste}
        onClose={() => setPendingMarkdownPaste(null)}
      />
    </div>
  );
}
