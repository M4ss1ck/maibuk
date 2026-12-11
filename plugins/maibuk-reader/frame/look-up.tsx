/** @jsxImportSource preact */

import { createPortal } from "preact";
import type { ChromeLabels } from "./app";
import { Icon, useLayer } from "./kit";
import { fill } from "./shelf-query";
import { useLayoutMode } from "./use-layout-mode";

export interface LookUpState {
  word: string;
  language: string;
  source: "document" | "app";
  status: "loading" | "found" | "missing";
  definition: string | null;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function lookUpLanguage(
  documentLanguage: unknown,
  appLanguage: string
): { language: string; source: "document" | "app" } {
  const tags = Array.isArray(documentLanguage) ? documentLanguage : [documentLanguage];
  const tag = tags.find(
    (value): value is string => typeof value === "string" && value.trim() !== ""
  );
  return tag
    ? { language: tag.trim(), source: "document" }
    : { language: appLanguage, source: "app" };
}

export function languageName(tag: string, appLanguage: string): string {
  try {
    const name = new Intl.DisplayNames([appLanguage], { type: "language" }).of(tag);
    if (name) return name.charAt(0).toLocaleUpperCase(appLanguage) + name.slice(1);
  } catch {}
  return tag;
}

export function cleanDefinition(html: string, purify: unknown): string {
  const sanitizer = purify as { sanitize?: (html: string, options: object) => string } | null;
  if (sanitizer && typeof sanitizer.sanitize === "function") {
    return sanitizer.sanitize(html, {
      FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "link", "meta"],
      FORBID_ATTR: ["style"],
    });
  }
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const element of template.content.querySelectorAll(
    "script, style, iframe, object, embed, form, link, meta"
  )) {
    element.remove();
  }
  for (const element of template.content.querySelectorAll("*")) {
    for (const attribute of Array.from(element.attributes)) {
      const value = attribute.value.trim().toLowerCase();
      if (
        attribute.name.startsWith("on") ||
        attribute.name === "style" ||
        value.startsWith("javascript:")
      ) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  return template.innerHTML;
}

export function wiktionaryPage(word: string, language: string): string {
  const base = language.split(/[-_]/)[0]?.toLowerCase() ?? "";
  const host = /^[a-z]{2,3}$/.test(base) ? base : "en";
  return `https://${host}.wiktionary.org/wiki/${encodeURIComponent(word)}`;
}

const POPOVER_WIDTH = 360;
const GAP = 8;

interface LookUpProps {
  state: LookUpState | null;
  labels: ChromeLabels;
  appLanguage: string;
  onClose: () => void;
  onOpenPage: () => void;
  onCopy: () => void;
}

export function LookUp(props: LookUpProps) {
  const { mode } = useLayoutMode();
  const { state, labels } = props;
  const narrow = mode === "narrow";
  const { ref } = useLayer({ active: state !== null, modal: narrow, onEscape: props.onClose });
  if (state === null) return null;

  const name = languageName(state.language, props.appLanguage);
  const from = fill(
    state.source === "document" ? labels.lookUpFromDocument : labels.lookUpFromApp,
    {
      language: name,
    }
  );
  const below = state.bottom + GAP;
  const style = narrow
    ? undefined
    : {
        top: `${below + 320 > window.innerHeight ? Math.max(GAP, state.top - GAP - 320) : below}px`,
        left: `${Math.min(
          Math.max(GAP, (state.left + state.right) / 2 - POPOVER_WIDTH / 2),
          window.innerWidth - POPOVER_WIDTH - GAP
        )}px`,
        width: `${POPOVER_WIDTH}px`,
      };

  function onDefinitionClick(event: MouseEvent) {
    if ((event.target as Element | null)?.closest("a")) event.preventDefault();
  }

  const panel = (
    <section
      ref={ref}
      class={narrow ? "look-up look-up--sheet" : "look-up look-up--popover"}
      role="dialog"
      aria-modal={narrow ? "true" : undefined}
      aria-labelledby="look-up-title"
      tabIndex={-1}
      style={style}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {narrow ? <div class="kit-sheet__grab" aria-hidden="true" /> : null}
      <div class="look-up__head">
        <h2 id="look-up-title" class="look-up__title">
          {labels.lookUpTitle}
        </h2>
        <button
          type="button"
          class="look-up__icon"
          aria-label={labels.lookUpClose}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div class="look-up__body">
        <p class="look-up__word" lang={state.language}>
          {state.word}
        </p>
        <p class="look-up__from">{from}</p>
        {state.status === "loading" ? (
          <p class="look-up__status" role="status">
            {labels.lookUpLoading}
          </p>
        ) : state.status === "found" && state.definition !== null ? (
          <>
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the click only stops a link from navigating; keys never navigate the Frame either. */}
            <div
              class="look-up__definition"
              lang={state.language}
              onClick={onDefinitionClick}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by the host's Word Lookup and again by cleanDefinition.
              dangerouslySetInnerHTML={{ __html: state.definition }}
            />
            <p class="look-up__credit">{labels.lookUpAttribution}</p>
          </>
        ) : (
          <p class="look-up__status" role="status">
            {labels.lookUpNotFound}
          </p>
        )}
        <div class="look-up__actions">
          <a
            class="look-up__link"
            href={wiktionaryPage(state.word, state.language)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              props.onOpenPage();
            }}
          >
            <Icon name="export" />
            {labels.lookUpWiktionary}
          </a>
          <button
            type="button"
            class="look-up__icon"
            aria-label={labels.lookUpCopy}
            onClick={props.onCopy}
          >
            <Icon name="copy" />
          </button>
        </div>
      </div>
    </section>
  );

  return createPortal(
    narrow ? (
      <div class="kit-layer kit-layer--sheet look-up-layer">
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: a scrim tap is the pointer shortcut for Escape, which the layer stack handles. */}
        <div class="kit-scrim" onClick={props.onClose} />
        {panel}
      </div>
    ) : (
      panel
    ),
    document.body
  );
}
