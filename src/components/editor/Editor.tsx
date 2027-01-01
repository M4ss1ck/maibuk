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
import { storedHtmlParseOptions } from "@/components/editor/stored-html";
import { setContentSilently } from "@/features/metrics/programmatic";
import { countWords } from "@/features/metrics/word-count";
import { MarkdownPasteDialog } from "@/components/editor/MarkdownPasteDialog";
import { buildDropHtml } from "@/components/editor/file-drop-html";
import { textDropExtension } from "@/features/markdown/dropped-file";
import { dictationHub } from "@/features/dictation/hub";
import {
  commitPluginEditorTarget,
  flushPendingEditorReveal,
  hasPluginReveal,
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

const EMIT_COALESCE_MS = 300;
const EMPTY_INTERNAL_TARGETS: InternalTarget[] = [];
const MemoizedEditorToolbar = memo(EditorToolbar);

export interface EditorStats {
  words: number;
  characters: number;
  hasSelection: boolean;
}

export interface EditorHandle {
  flush: () => void;
  focus: () => void;
}

export interface EditorTutorialAnchors {
  toolbar?: string;
  text?: string;
}

interface EditorProps {
  ref?: Ref<EditorHandle>;
  content: string | null;
  onUpdate: (content: string) => void;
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
  restoreKey?: string | null;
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
  ariaLabel?: string;
  autoFocus?: boolean | "if-unfocused";
  tutorialAnchors?: EditorTutorialAnchors;
  pluginEntity?: PluginEditorEntity | null;
  findHandoff?: SearchHandoff | null;
  onHandoffApplied?: () => void;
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
  const appliedContentRef = useRef(content);
  const editorInstanceRef = useRef<TiptapEditor | null>(null);
  const pluginEditorIdRef = useRef<string | null>(null);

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

  useEffect(() => () => runEmit(), [runEmit]);

  useEffect(() => {
    const flushIfHidden = () => {
      if (document.visibilityState === "hidden") runEmit();
    };
    document.addEventListener("visibilitychange", flushIfHidden);
    return () => document.removeEventListener("visibilitychange", flushIfHidden);
  }, [runEmit]);

  const parseOptions = useMemo(() => storedHtmlParseOptions(content || ""), [content]);
  const createdEditor = useEditor({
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
    parseOptions,
    editable,
    autofocus: autoFocus === true ? "end" : false,
    editorProps: {
      attributes: {
        class: "editor-content outline-none min-h-[500px]",
        role: "textbox",
        "aria-multiline": "true",
        "data-focus-pane-entry": "",
        lang: activeSpellCheckLanguage,
      },
      handleKeyDown: (view, event) => {
        if (event.key !== "Escape") return false;
        if (hasActiveSuggestion(view.state)) return false;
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
  const editor = createdEditor?.isDestroyed ? null : createdEditor;
  editorInstanceRef.current = editor;
  useEditorCommandSource(editor);

  const keymapShortcutIds = useMemo(
    () => (editor ? editorKeymapShortcutIds(editor) : []),
    [editor]
  );
  useBoundShortcutIds(keymapShortcutIds, editable);

  useEffect(() => {
    onEditorReady?.(editor?.isDestroyed ? null : editor);
    return () => onEditorReady?.(null);
  }, [editor, onEditorReady]);

  useEditorFileDrop(editor, editable);

  useEffect(() => {
    if (!editor || editor.isDestroyed || content === null) return;
    if (appliedContentRef.current === content) return;
    if (contentDirtyRef.current) {
      if (editor.getHTML() === content) {
        runEmit();
        return;
      }
      contentDirtyRef.current = false;
    }

    setContentSilently(editor, content);
    appliedContentRef.current = content;
    onExternalContentRef.current?.(content, editor.storage.characterCount.words());
    if (pluginEditorIdRef.current) flushPendingEditorReveal(pluginEditorIdRef.current);
  }, [editor, content, runEmit]);

  const pluginEntityKind = pluginEntity?.kind ?? null;
  const pluginEntityId = pluginEntity?.id ?? null;
  const pluginReportedLanguage = pluginLanguage?.trim() || activeSpellCheckLanguage;
  const pluginLanguageRef = useRef(pluginReportedLanguage);
  pluginLanguageRef.current = pluginReportedLanguage;
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (pluginEntityKind === null || pluginEntityId === null) return;
    pluginEditorIdRef.current ??= crypto.randomUUID();
    return registerPluginEditor({
      id: pluginEditorIdRef.current,
      editor,
      entity: { kind: pluginEntityKind, id: pluginEntityId },
      language: pluginLanguageRef.current,
    });
  }, [editor, pluginEntityKind, pluginEntityId]);
  useEffect(() => {
    commitPluginEditorTarget();
    return () => {
      queueMicrotask(commitPluginEditorTarget);
    };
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

  const isReadingPositionSuperseded = useCallback(
    () =>
      editor !== null &&
      pluginEntityKind !== null &&
      pluginEntityId !== null &&
      hasPluginReveal(editor, { kind: pluginEntityKind, id: pluginEntityId }),
    [editor, pluginEntityKind, pluginEntityId]
  );
  useReadingPosition({
    editor,
    scrollEl: scrollContainerEl,
    storageKey: restoreKey,
    suppressRestore,
    isSuperseded: isReadingPositionSuperseded,
  });

  const autoFocusIfUnfocused = autoFocus === "if-unfocused";
  useEffect(() => {
    if (!autoFocusIfUnfocused || !editor || editor.isDestroyed) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    editor.view.focus();
  }, [editor, autoFocusIfUnfocused]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.commands.setSpellCheckEnabled) return;
    editor.commands.setSpellCheckEnabled(spellCheckEnabled);
  }, [editor, spellCheckEnabled]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !editor.commands.setSpellCheckLanguage) return;
    editor.commands.setSpellCheckLanguage(activeSpellCheckLanguage);
  }, [editor, activeSpellCheckLanguage]);

  useEffect(() => {
    if (editor && !editor.isDestroyed && onWordCountChange) {
      const words = editor.storage.characterCount.words();
      onWordCountChange(words);
    }
  }, [editor, onWordCountChange]);

  const handleEditorBlur = useCallback(() => {
    runEmit();
    onBlur?.();
  }, [runEmit, onBlur]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !onStatsChange) return;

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
      if (!(target instanceof Node) || !event.currentTarget.contains(target)) return;
      if (target instanceof Element && target.closest("[data-footnote-list]")) return;

      editor?.chain().focus().run();
    },
    [editor]
  );

  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);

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
        {showOutlineRail && isEditorEffectFlushed && scrollContainerEl && (
          <OutlineRail editor={editor} scrollContainer={scrollContainerEl} />
        )}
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
      </div>

      {isEditorEffectFlushed && (
        <>
          {!focusMode && <TaskListMenus editor={editor} />}
          <LinkClickHandler editor={editor} />
          <LinkPreviewLayer editor={editor} />
          <ImageContextMenu editor={editor} />

          {!focusMode && !isContextMenuOpen && (
            <SelectionToolbar editor={editor} onLinkClick={() => setShowBubbleLinkDialog(true)} />
          )}
        </>
      )}
      <LinkDialog
        editor={editor}
        isOpen={showBubbleLinkDialog}
        onClose={() => setShowBubbleLinkDialog(false)}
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
