/** @jsxImportSource preact */
/* Code view (#957): a read-only look at how the section on screen is built,
   as the file has it and as Reader draws it after the sanitizer. Wide draws a
   600 px panel at the Frame's right, the page beside it, as Custom Style does;
   Narrow draws it as a full-height sheet. `entry.ts` reads the section and
   follows it as pages turn; copying goes through the Worker's clipboard. */

import { createPortal } from "preact";
import { useRef, useState } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { CodeBlock } from "./code-block";
import { Button, Icon, IconButton, Segmented, useLayer, useOverlayId } from "./kit";
import { fill } from "./shelf-query";
import type { CodeViewSource } from "./types";
import { useLayoutMode } from "./use-layout-mode";

type Version = "file" | "shown";
type Tab = "markup" | "styles";

const TABS: readonly Tab[] = ["markup", "styles"];

interface CodeViewProps {
  open: boolean;
  /** The section on screen, or null while it is read. */
  source: CodeViewSource | null;
  labels: ChromeLabels;
  onCopy: (text: string) => void;
  onClose: () => void;
}

/** The text one version and tab shows. */
export function codeText(source: CodeViewSource | null, version: Version, tab: Tab): string {
  if (!source) return "";
  if (tab === "markup") return version === "file" ? source.markupFile : source.markupShown;
  return version === "file" ? source.stylesFile : source.stylesShown;
}

export function CodeView(props: CodeViewProps) {
  const { mode } = useLayoutMode();
  const titleId = useOverlayId();
  const codeId = `${titleId}-code`;
  const [version, setVersion] = useState<Version>("file");
  const [tab, setTab] = useState<Tab>("markup");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const block = useRef<HTMLDivElement | null>(null);
  const { ref } = useLayer({
    active: props.open,
    modal: mode === "narrow",
    onEscape: props.onClose,
  });
  if (!props.open) return null;
  const { labels, source } = props;
  const text = codeText(source, version, tab);
  const sourceLabel = tab === "markup" ? labels.codeViewMarkup : labels.codeViewStyles;
  const fileName = source ? (tab === "markup" ? source.markupPath : source.stylesPath) : "";

  /** Copies the author's selection inside the code, or else the version shown. */
  function copy() {
    const selection = window.getSelection();
    const inside =
      selection &&
      !selection.isCollapsed &&
      block.current &&
      selection.anchorNode &&
      block.current.contains(selection.anchorNode);
    props.onCopy(inside ? selection.toString() : text);
  }

  /** Arrow keys move between the two tabs, Home and End to the first and last. */
  function onTabKey(event: KeyboardEvent) {
    const current = TABS.indexOf(tab);
    const moves: Record<string, number> = {
      ArrowLeft: (current + TABS.length - 1) % TABS.length,
      ArrowRight: (current + 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(TABS[next]);
    tabs.current[next]?.focus();
  }

  return createPortal(
    <div
      class={`kit-layer code-view code-view--${mode}`}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal={mode === "narrow" ? "true" : undefined}
      ref={ref}
      tabIndex={-1}
    >
      <div class="code-view__header">
        <Icon name="code" />
        <div class="code-view__heading">
          <h2 id={titleId} class="code-view__title">
            {labels.codeView}
          </h2>
          <p class="code-view__file">{fileName}</p>
        </div>
        <span class="code-view__badge">
          <Icon name="eye" />
          {labels.codeViewReadOnly}
        </span>
        <IconButton label={labels.codeViewClose} icon="close" onClick={props.onClose} />
      </div>
      <div class="code-view__controls">
        <Segmented<Version>
          label={labels.codeViewVersion}
          value={version}
          options={[
            { value: "file", label: labels.codeViewFile },
            { value: "shown", label: labels.codeViewShown },
          ]}
          onChange={setVersion}
        />
        <Button onClick={copy}>
          <Icon name="copy" />
          {labels.codeViewCopy}
        </Button>
      </div>
      <div class="code-view__tabs" role="tablist" aria-label={labels.codeViewSource}>
        {TABS.map((id, index) => (
          <button
            key={id}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            class="code-view__tab"
            id={`${titleId}-${id}`}
            aria-selected={tab === id ? "true" : "false"}
            aria-controls={`${titleId}-panel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            onKeyDown={onTabKey}
          >
            {id === "markup" ? labels.codeViewMarkup : labels.codeViewStyles}
          </button>
        ))}
      </div>
      <p class="code-view__caption">
        {version === "file" ? labels.codeViewFileCaption : labels.codeViewShownCaption}
      </p>
      <div
        class="code-view__panel"
        role="tabpanel"
        id={`${titleId}-panel`}
        aria-labelledby={`${titleId}-${tab}`}
        ref={block}
      >
        <span id={codeId} class="code-view__label">
          {fill(version === "file" ? labels.codeViewFileLabel : labels.codeViewShownLabel, {
            source: sourceLabel,
          })}
        </span>
        <CodeBlock
          value={text}
          language={tab === "markup" ? "html" : "css"}
          labelledBy={codeId}
          readOnly
        />
      </div>
    </div>,
    document.body
  );
}
