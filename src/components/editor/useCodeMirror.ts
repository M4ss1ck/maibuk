import { useRef, useEffect, useState } from "react";
import type { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

export type CodeMirrorHandle = {
  getContent: () => string;
  setContent: (html: string) => void;
  prettify: () => Promise<void>;
  toggleWrap: () => void;
  isWrapped: () => boolean;
  highlightRange: (from: number, to: number) => void;
  getSelection: () => string;
  getWarningCount: () => number;
  setTheme: (themeExtension: Extension) => void;
};

type UseCodeMirrorOptions = {
  initialContent: string;
  onChange: (content: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onSelectionChange?: (hasSelection: boolean) => void;
  onDiagnosticsChange?: (count: number) => void;
  lint?: boolean;
  keys?: readonly { key: string; run: () => void }[];
  language?: "html" | "css" | "javascript";
  lockedRanges?: (doc: string) => readonly { from: number; to: number; label: string }[];
};

export async function loadCodeMirrorTheme(setting: string): Promise<Extension> {
  if (setting === "one-dark") return (await import("@uiw/codemirror-theme-atomone")).atomone;
  if (setting === "dracula") return (await import("@uiw/codemirror-theme-dracula")).dracula;
  if (setting === "one-light") return (await import("@uiw/codemirror-theme-github")).githubLight;
  return [];
}

export function useCodeMirror(options: UseCodeMirrorOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [handle, setHandle] = useState<CodeMirrorHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let destroyed = false;

    (async () => {
      const [
        {
          EditorView,
          keymap,
          lineNumbers,
          highlightActiveLineGutter,
          drawSelection,
          highlightSpecialChars,
          rectangularSelection,
          crosshairCursor,
          highlightActiveLine,
          Decoration,
          WidgetType,
        },
        { EditorState, Compartment, Prec, StateField },
        { defaultKeymap, history, historyKeymap },
        {
          syntaxHighlighting,
          defaultHighlightStyle,
          indentOnInput,
          bracketMatching,
          foldGutter,
          foldKeymap,
        },
        { closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap },
        { html },
        { linter, lintGutter, diagnosticCount },
        { searchKeymap, highlightSelectionMatches },
      ] = await Promise.all([
        import("@codemirror/view"),
        import("@codemirror/state"),
        import("@codemirror/commands"),
        import("@codemirror/language"),
        import("@codemirror/autocomplete"),
        import("@codemirror/lang-html"),
        import("@codemirror/lint"),
        import("@codemirror/search"),
      ]);

      if (destroyed) return;

      const language = optionsRef.current.language ?? "html";
      let languageExtension: Extension = html();
      if (language === "css") {
        const { css } = await import("@codemirror/lang-css");
        languageExtension = css();
      } else if (language === "javascript") {
        const { javascript } = await import("@codemirror/lang-javascript");
        languageExtension = javascript();
      }

      const lockedExtensions: Extension[] = [];
      if (optionsRef.current.lockedRanges) {
        type LockedRange = { from: number; to: number; label: string };

        class LockedRangeWidget extends WidgetType {
          constructor(private readonly text: string) {
            super();
          }
          toDOM(): HTMLElement {
            const span = document.createElement("span");
            span.className = "cm-locked-part";
            span.textContent = this.text;
            return span;
          }
          eq(other: LockedRangeWidget): boolean {
            return other.text === this.text;
          }
        }

        const readLockedRanges = (doc: string): readonly LockedRange[] =>
          optionsRef.current.lockedRanges?.(doc) ?? [];

        const lockedRangesField = StateField.define<readonly LockedRange[]>({
          create: (state) => readLockedRanges(state.doc.toString()),
          update: (ranges, tr) =>
            tr.docChanged ? readLockedRanges(tr.state.doc.toString()) : ranges,
        });

        lockedExtensions.push(
          lockedRangesField,
          EditorView.baseTheme({
            ".cm-locked-part": {
              padding: "0 4px",
              borderRadius: "3px",
              opacity: "0.7",
              outline: "1px solid currentColor",
            },
          }),
          EditorView.decorations.compute([lockedRangesField], (state) =>
            Decoration.set(
              state.field(lockedRangesField).map((range) => {
                const widget = new LockedRangeWidget(range.label);
                return range.from === range.to
                  ? Decoration.widget({ widget }).range(range.from)
                  : Decoration.replace({ widget }).range(range.from, range.to);
              }),
              true
            )
          ),
          EditorView.atomicRanges.of((view) =>
            Decoration.set(
              view.state
                .field(lockedRangesField)
                .map((range) => Decoration.mark({}).range(range.from, range.to)),
              true
            )
          ),
          EditorState.transactionFilter.of((tr) => {
            if (!tr.docChanged) return tr;
            const ranges = tr.startState.field(lockedRangesField);
            if (!ranges.length) return tr;
            let blocked = false;
            tr.changes.iterChanges((fromA, toA) => {
              if (ranges.some((range) => fromA <= range.to && toA >= range.from)) {
                blocked = true;
              }
            });
            return blocked ? [] : tr;
          })
        );
      }

      const wrapCompartment = new Compartment();
      const themeCompartment = new Compartment();
      let isWrapped = true;
      let warningCount = 0;

      const lintExtensions: Extension[] = [];
      if (optionsRef.current.lint !== false) {
        const { createHtmlLinter } = await import("@/components/editor/html-schema-validator");
        lintExtensions.push(lintGutter(), createHtmlLinter(linter));
      }

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          optionsRef.current.onChange(update.state.doc.toString());
        }
        if (update.focusChanged) {
          if (update.view.hasFocus) {
            optionsRef.current.onFocus();
          } else {
            optionsRef.current.onBlur();
          }
        }
        if (update.selectionSet) {
          optionsRef.current.onSelectionChange?.(!update.state.selection.main.empty);
        }
        const diagnostics = diagnosticCount(update.state);
        if (diagnostics !== warningCount) {
          warningCount = diagnostics;
          optionsRef.current.onDiagnosticsChange?.(diagnostics);
        }
      });

      const ownKeys = (optionsRef.current.keys ?? []).map(({ key }) => ({
        key,
        run: () => {
          optionsRef.current.keys?.find((binding) => binding.key === key)?.run();
          return true;
        },
      }));

      const extensions = [
        Prec.highest(keymap.of(ownKeys)),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        languageExtension,
        ...lockedExtensions,
        wrapCompartment.of(EditorView.lineWrapping),
        themeCompartment.of([]),
        ...lintExtensions,
        updateListener,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
        ]),
      ];

      if (language === "html" || language === "css") {
        try {
          const emmetMod = await import("@emmetio/codemirror6-plugin");
          const emmetExt = (emmetMod as any).default ?? (emmetMod as any).abbreviationTracker;
          if (typeof emmetExt === "function") {
            extensions.push(emmetExt());
          } else if (emmetExt) {
            extensions.push(emmetExt);
          }
        } catch {}
      }

      const state = EditorState.create({
        doc: optionsRef.current.initialContent,
        extensions,
      });

      const view = new EditorView({ state, parent: container });
      viewRef.current = view;

      const cmHandle: CodeMirrorHandle = {
        getContent: () => view.state.doc.toString(),

        setContent: (html: string) => {
          const currentContent = view.state.doc.toString();
          if (html === currentContent) return;
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: html },
            filter: false,
          });
        },

        prettify: async () => {
          const prettier = await import("prettier/standalone");
          const source = view.state.doc.toString();
          const formatOptions = { printWidth: 80, tabWidth: 2 };
          let formatted: string;
          if (optionsRef.current.language === "css") {
            const postcss = await import("prettier/plugins/postcss");
            formatted = await prettier.format(source, {
              parser: "css",
              plugins: [postcss.default ?? postcss],
              ...formatOptions,
            });
          } else if (optionsRef.current.language === "javascript") {
            const [babel, estree] = await Promise.all([
              import("prettier/plugins/babel"),
              import("prettier/plugins/estree"),
            ]);
            formatted = await prettier.format(source, {
              parser: "babel",
              plugins: [babel.default ?? babel, estree.default ?? estree],
              ...formatOptions,
            });
          } else {
            const [htmlPlugin, postcss, babel, estree] = await Promise.all([
              import("prettier/plugins/html"),
              import("prettier/plugins/postcss"),
              import("prettier/plugins/babel"),
              import("prettier/plugins/estree"),
            ]);
            formatted = await prettier.format(source, {
              parser: "html",
              plugins: [
                htmlPlugin.default ?? htmlPlugin,
                postcss.default ?? postcss,
                babel.default ?? babel,
                estree.default ?? estree,
              ],
              ...formatOptions,
              htmlWhitespaceSensitivity: "ignore",
              bracketSameLine: false,
            });
          }
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: formatted },
            filter: false,
          });
        },

        toggleWrap: () => {
          isWrapped = !isWrapped;
          view.dispatch({
            effects: wrapCompartment.reconfigure(isWrapped ? EditorView.lineWrapping : []),
          });
        },

        isWrapped: () => isWrapped,

        highlightRange: (from: number, to: number) => {
          const docLength = view.state.doc.length;
          const clampedFrom = Math.min(from, docLength);
          const clampedTo = Math.min(to, docLength);

          view.dispatch({
            selection: { anchor: clampedFrom, head: clampedTo },
            scrollIntoView: true,
          });
          view.focus();
        },

        getSelection: () => {
          const { from, to } = view.state.selection.main;
          return view.state.sliceDoc(from, to);
        },

        getWarningCount: () => warningCount,

        setTheme: (themeExtension: Extension) => {
          view.dispatch({
            effects: themeCompartment.reconfigure(themeExtension || []),
          });
        },
      };

      if (!destroyed) {
        setHandle(cmHandle);
        setIsLoading(false);
      }
    })();

    return () => {
      destroyed = true;
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, []);

  return { containerRef, isLoading, handle };
}
