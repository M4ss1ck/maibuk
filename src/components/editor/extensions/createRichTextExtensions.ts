import StarterKit from "@tiptap/starter-kit";
import type { Extensions } from "@tiptap/core";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Typography from "@tiptap/extension-typography";
import { TextStyle } from "@tiptap/extension-text-style";
import { FontFamily } from "@tiptap/extension-font-family";
import { Color } from "@tiptap/extension-color";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { Link } from "@tiptap/extension-link";
import { CustomHighlight } from "@/components/editor/extensions/CustomHighlight";
import { ImageFigure } from "@/components/editor/extensions/ImageFigure";
import { SceneBreak } from "@/components/editor/extensions/SceneBreak";
import { FontSize } from "@/components/editor/extensions/FontSize";
import { LineHeight } from "@/components/editor/extensions/LineHeight";
import { Indent } from "@/components/editor/extensions/Indent";
import { PasteHandler } from "@/components/editor/extensions/PasteHandler";
import { CopyHandler } from "@/components/editor/extensions/CopyHandler";
import { TaskItemDeletion } from "@/components/editor/extensions/TaskItemDeletion";
import { CodeBlockWithCopy } from "@/components/editor/extensions/CodeBlock";
import { CustomCode } from "@/components/editor/extensions/CustomCode";
import { SmartItalic } from "@/components/editor/extensions/SmartItalic";
import { SpellCheck } from "@/components/editor/extensions/SpellCheck";
import { Footnote } from "@/components/editor/extensions/Footnote";
import { HeadingId } from "@/components/editor/extensions/HeadingId";
import { SymbolAutocomplete } from "@/components/editor/extensions/SymbolAutocomplete";
import { SelectionKept } from "@/components/editor/extensions/SelectionKept";
import { AutoClose } from "@/components/editor/extensions/AutoClose";
import { WritingQuotes } from "@/components/editor/extensions/WritingQuotes";
import { OpeningMarks } from "@/components/editor/extensions/OpeningMarks";
import { ShortcutOverrides } from "@/components/editor/extensions/ShortcutOverrides";
import { Dictation } from "@/components/editor/extensions/Dictation";
import { DomSelectionSync } from "@/components/editor/extensions/DomSelectionSync";
import type { WritingLanguage } from "@/lib/writing-language";

export interface RichTextExtensionsOptions {
  onMarkdownPaste?: (text: string) => void;
  footnoteStartIndex?: number;
  spellCheck?: { enabled: boolean; language: WritingLanguage };
  autoClose?: boolean;
  /** The editor's text language while Opening Marks are on, else null. Read per keystroke. */
  openingMarksLanguage?: () => string | null;
  /** The writing language for double quotes, read per keystroke. */
  writingLanguage?: () => string;
  dropcursor?: boolean;
  /** See `HeadingId`'s `nameOnOpen`. */
  nameHeadingsOnOpen?: boolean;
}

/**
 * Canonical rich-text schema and authoring behavior shared by the main editor,
 * Quick Note, and the canvas text nodes. Document- and runtime-only extensions
 * (Placeholder, CharacterCount, SearchReplace, MetricsObserver, …) stay with the
 * consumers that need them.
 */
export function createRichTextExtensions({
  onMarkdownPaste,
  footnoteStartIndex = 1,
  spellCheck,
  autoClose = false,
  openingMarksLanguage,
  writingLanguage = () => "en",
  dropcursor = true,
  nameHeadingsOnOpen = true,
}: RichTextExtensionsOptions = {}): Extensions {
  return [
    DomSelectionSync,
    ShortcutOverrides,
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: false,
      underline: false,
      codeBlock: false,
      italic: false,
      code: false,
      dropcursor: dropcursor ? {} : false,
    }),
    CodeBlockWithCopy,
    CustomCode,
    SmartItalic,
    autoClose
      ? AutoClose.configure({ getLanguage: writingLanguage })
      : WritingQuotes.configure({ getLanguage: writingLanguage }),
    ...(openingMarksLanguage
      ? [OpeningMarks.configure({ getLanguage: openingMarksLanguage })]
      : []),
    HeadingId.configure({ nameOnOpen: nameHeadingsOnOpen }),
    Underline,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    CustomHighlight.configure({ multicolor: true }),
    // One extension owns double quotes: AutoClose inserts a pair, WritingQuotes
    // curls each quote, and both read the writing language per keystroke. All
    // other Typography rules stay active.
    Typography.configure({ openDoubleQuote: false, closeDoubleQuote: false }),
    TextStyle,
    FontFamily,
    FontSize,
    LineHeight,
    Color,
    Subscript,
    Superscript,
    Table.configure({ resizable: true, HTMLAttributes: { class: "editor-table" } }),
    TableRow,
    TableCell,
    TableHeader,
    ImageFigure.configure({ allowBase64: true }),
    // TipTap makes the link mark inclusive whenever autolink is on, so the caret
    // at a link's trailing edge keeps the mark: typing there grows the label, and
    // the `exitable` ArrowRight escape only works at the end of a paragraph, so a
    // link followed by ")" traps the caret. Non-inclusive, like CustomCode:
    // typing after a link is plain text. Autolink only fires on whitespace and
    // does not need inclusivity.
    Link.extend({ inclusive: false }).configure({
      openOnClick: false,
      protocols: ["maibuk"],
      HTMLAttributes: { class: "editor-link" },
    }),
    SceneBreak,
    Indent,
    PasteHandler.configure({ onMarkdownPaste: onMarkdownPaste ?? null }),
    CopyHandler,
    TaskItemDeletion,
    SymbolAutocomplete,
    Footnote.configure({ startIndex: footnoteStartIndex }),
    SelectionKept,
    ...(spellCheck ? [SpellCheck.configure(spellCheck)] : []),
    Dictation,
  ];
}
