/** @jsxImportSource preact */
/* The Custom Style editor (#956): the author's own CSS for All Documents or
   This Document, starter snippets, and the sanitizer's report of what it
   removed. Wide draws a 600 px panel at the Frame's right with no scrim, so
   the page beside it is the live preview; Narrow draws it as a full-height
   sheet. `entry.ts` owns the text, its scope, and storing it. */

import { createPortal } from "preact";
import { useRef } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { CodeBlock } from "./code-block";
import { Button, Icon, IconButton, Segmented, useLayer, useOverlayId } from "./kit";
import { fill } from "./shelf-query";
import type { TextScope } from "./text-settings";
import type { CustomStyleResult } from "./types";
import { useLayoutMode } from "./use-layout-mode";

/** The starter snippets, in drawn order, and the CSS each inserts. */
export const SNIPPETS = [
  { label: "customStyleSnippetIndents", css: "p {\n  text-indent: 0;\n}" },
  { label: "customStyleSnippetLeft", css: "p, li, blockquote {\n  text-align: left;\n}" },
  {
    label: "customStyleSnippetDropCaps",
    css: ".dropcap, .drop-cap, p::first-letter {\n  float: none;\n  font-size: inherit;\n  line-height: inherit;\n  margin: 0;\n}",
  },
  { label: "customStyleSnippetFonts", css: "body * {\n  font-family: inherit;\n}" },
  { label: "customStyleSnippetLineHeight", css: "body, body * {\n  line-height: normal;\n}" },
] as const satisfies readonly { label: keyof ChromeLabels; css: string }[];

/** `css` with `snippet` added at its end, on a line of its own after a blank one. */
export function withSnippet(css: string, snippet: string): string {
  const trimmed = css.replace(/\s+$/, "");
  return trimmed === "" ? `${snippet}\n` : `${trimmed}\n\n${snippet}\n`;
}

interface CustomStyleProps {
  open: boolean;
  /** The open Document's title, for the file label. */
  title: string;
  scope: TextScope;
  /** The Custom Style in the scope shown. */
  css: string;
  /** What the sanitizer made of it. */
  report: CustomStyleResult;
  labels: ChromeLabels;
  onChange: (css: string) => void;
  onScope: (scope: TextScope) => void;
  onRevert: () => void;
  onClose: () => void;
}

export function CustomStyle(props: CustomStyleProps) {
  const { mode } = useLayoutMode();
  const titleId = useOverlayId();
  const fileId = `${titleId}-file`;
  const input = useRef<HTMLTextAreaElement | null>(null);
  // Esc in the editor leaves it for Done, keeping every character; Esc
  // anywhere else closes the layer.
  const { ref } = useLayer({
    active: props.open,
    modal: mode === "narrow",
    onEscape: () => {
      const done = ref.current?.querySelector<HTMLElement>(".custom-style__done");
      if (document.activeElement === input.current && done) done.focus();
      else props.onClose();
    },
  });
  if (!props.open) return null;
  const { labels, css, report } = props;
  const lineCount = css.split("\n").length;
  const removed = report.removed;
  const lines = [...new Set(removed.map((item) => item.line))];

  return createPortal(
    <div
      class={`kit-layer custom-style custom-style--${mode}`}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal={mode === "narrow" ? "true" : undefined}
      ref={ref}
      tabIndex={-1}
    >
      <div class="custom-style__header">
        <h2 id={titleId} class="custom-style__title">
          {labels.customStyle}
        </h2>
        <Segmented<TextScope>
          label={labels.textScope}
          value={props.scope}
          options={[
            { value: "all", label: labels.textScopeAll },
            { value: "document", label: labels.textScopeDocument },
          ]}
          onChange={props.onScope}
        />
        <IconButton label={labels.customStyleClose} icon="close" onClick={props.onClose} />
      </div>
      <div class="custom-style__snippets">
        <p class="custom-style__label">{labels.customStyleSnippets}</p>
        <div class="custom-style__chips">
          {SNIPPETS.map((snippet) => (
            <button
              key={snippet.label}
              type="button"
              class="kit-chip custom-style__chip"
              onClick={() => props.onChange(withSnippet(css, snippet.css))}
            >
              <Icon name="plus" />
              {labels[snippet.label]}
            </button>
          ))}
        </div>
      </div>
      <div class="custom-style__editor">
        <div class="custom-style__file">
          <span id={fileId}>
            {props.scope === "document"
              ? fill(labels.customStyleFileDocument, { title: props.title })
              : labels.customStyleFileAll}
          </span>
          <span>
            {fill(lineCount === 1 ? labels.customStyleLine : labels.customStyleLines, {
              count: String(lineCount),
            })}
          </span>
        </div>
        <CodeBlock
          value={css}
          language="css"
          labelledBy={fileId}
          marks={removed}
          inputRef={input}
          onChange={props.onChange}
        />
      </div>
      <div class="custom-style__report" role="status">
        {removed.length > 0 ? (
          <>
            <span class="custom-style__alert">
              <Icon name="alert" />
            </span>
            <span>
              <strong>
                {fill(
                  removed.length === 1 ? labels.customStyleRemoved : labels.customStyleRemovedMany,
                  { count: String(removed.length) }
                )}
              </strong>{" "}
              {fill(lines.length === 1 ? labels.customStyleOnLine : labels.customStyleOnLines, {
                lines: lines.join(", "),
              })}{" "}
              {labels.customStyleNetwork}
            </span>
          </>
        ) : null}
      </div>
      <p class="custom-style__order">{labels.customStyleOrder}</p>
      <div class="custom-style__actions">
        <Button onClick={props.onRevert}>{labels.customStyleRevert}</Button>
        <Button variant="primary" class="custom-style__done" onClick={props.onClose}>
          {labels.done}
        </Button>
      </div>
    </div>,
    document.body
  );
}
