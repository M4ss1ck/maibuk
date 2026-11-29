/** @jsxImportSource preact */
/* CodeBlock (#956): the one highlighting editor Custom Style (editable) and
   Code view (#957, read-only) share. Line numbers, wrapping off, JetBrains
   Mono 13/20. Editable, a transparent textarea lies exactly over the drawn
   tokens, so typing, selection, the caret, and the screen reader are the
   browser's own; the drawn lines only paint. */

import type { Ref } from "preact";
import { useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { type CodeMark, highlightCss, highlightHtml, type TokenKind, toLines } from "./highlight";

const INDENT = "  ";

const TOKEN_CLASS: Record<TokenKind, string> = {
  comment: "code-block__t--comment",
  selector: "code-block__t--selector",
  property: "code-block__t--property",
  value: "code-block__t--value",
  punctuation: "code-block__t--punctuation",
  text: "",
};

export interface CodeBlockProps {
  value: string;
  language: "css" | "html";
  /** The id of the element that names the code. */
  labelledBy: string;
  /** Read-only draws a focusable, selectable block with no input (Code view). */
  readOnly?: boolean;
  /** Source ranges drawn struck through, their lines tinted (the sanitizer's removals). */
  marks?: readonly CodeMark[];
  onChange?: (value: string) => void;
  inputRef?: Ref<HTMLTextAreaElement>;
}

/** A pending caret or selection to restore once the edited value is drawn. */
type Selection = [number, number];

/**
 * `value` with the lines `start..end` touches indented by two spaces, or
 * outdented by up to two, and the selection moved with the text.
 */
export function indentLines(
  value: string,
  start: number,
  end: number,
  outdent: boolean
): { value: string; selection: Selection } {
  const first = value.lastIndexOf("\n", start - 1) + 1;
  const stop = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const lines = value.slice(first, stop).split("\n");
  let startShift = 0;
  let total = 0;
  const changed = lines.map((line, index) => {
    const delta = outdent ? -Math.min(line.length - line.trimStart().length, INDENT.length) : 2;
    if (index === 0) startShift = Math.max(delta, first - start);
    total += delta;
    return delta < 0 ? line.slice(-delta) : INDENT + line;
  });
  const next = value.slice(0, first) + changed.join("\n") + value.slice(stop);
  return { value: next, selection: [start + startShift, end + total] };
}

export function CodeBlock(props: CodeBlockProps) {
  const { value, language, marks } = props;
  const lines = useMemo(
    () => toLines(language === "css" ? highlightCss(value) : highlightHtml(value), marks ?? []),
    [value, language, marks]
  );
  const input = useRef<HTMLTextAreaElement | null>(null);
  const pending = useRef<Selection | null>(null);

  useLayoutEffect(() => {
    const selection = pending.current;
    if (selection && input.current) input.current.setSelectionRange(selection[0], selection[1]);
    pending.current = null;
  }, [value]);

  function edit(next: string, selection: Selection) {
    pending.current = selection;
    props.onChange?.(next);
  }

  function onKeyDown(event: KeyboardEvent) {
    const area = event.currentTarget as HTMLTextAreaElement;
    const { selectionStart: start, selectionEnd: end } = area;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Tab") {
      // Tab indents and Shift+Tab outdents, as in any code editor; Esc first
      // moves focus out of the editor, so Tab still leaves it from there.
      event.preventDefault();
      if (start === end && !event.shiftKey) {
        edit(value.slice(0, start) + INDENT + value.slice(end), [start + 2, start + 2]);
        return;
      }
      const result = indentLines(value, start, end, event.shiftKey);
      if (result.value !== value) edit(result.value, result.selection);
    } else if (event.key === "Enter" && !event.shiftKey) {
      // A new line keeps the indent, one step deeper after an opening brace.
      event.preventDefault();
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const indent = /^[ \t]*/.exec(value.slice(lineStart, start))?.[0] ?? "";
      const deeper = value.slice(lineStart, start).trimEnd().endsWith("{") ? INDENT : "";
      const insert = `\n${indent}${deeper}`;
      const caret = start + insert.length;
      edit(value.slice(0, start) + insert + value.slice(end), [caret, caret]);
    }
  }

  const drawn = (
    <div class="code-block__lines" aria-hidden={props.readOnly ? undefined : "true"}>
      {lines.map((line, index) => (
        <div
          key={index}
          class={line.removed ? "code-block__line code-block__line--removed" : "code-block__line"}
        >
          <span class="code-block__number">{index + 1}</span>
          <span class="code-block__text">
            {line.tokens.map((token, at) => (
              <span
                key={at}
                class={
                  token.removed
                    ? `${TOKEN_CLASS[token.kind]} code-block__t--removed`.trim()
                    : TOKEN_CLASS[token.kind] || undefined
                }
              >
                {token.text}
              </span>
            ))}
            {line.tokens.length === 0 ? "​" : null}
          </span>
        </div>
      ))}
    </div>
  );

  if (props.readOnly) {
    return (
      <div class="code-block">
        {/* biome-ignore lint/a11y/useSemanticElements: read-only code is drawn tokens, not a form field. */}
        <div
          class="code-block__scroll"
          role="textbox"
          aria-multiline="true"
          aria-readonly="true"
          aria-labelledby={props.labelledBy}
          tabIndex={0}
        >
          <div class="code-block__inner">{drawn}</div>
        </div>
      </div>
    );
  }

  return (
    <div class="code-block">
      <div class="code-block__scroll">
        <div class="code-block__inner">
          {drawn}
          <textarea
            ref={(element) => {
              input.current = element;
              const ref = props.inputRef;
              if (typeof ref === "function") ref(element);
              else if (ref) ref.current = element;
            }}
            class="code-block__input"
            aria-labelledby={props.labelledBy}
            spellcheck={false}
            autocapitalize="off"
            autocomplete="off"
            wrap="off"
            value={value}
            onKeyDown={onKeyDown}
            onInput={(event) => {
              const area = event.currentTarget;
              edit(area.value, [area.selectionStart, area.selectionEnd]);
            }}
          />
        </div>
      </div>
    </div>
  );
}
