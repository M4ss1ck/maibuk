/** @jsxImportSource preact */
/* The Look up popover (#962): Word Lookup over the selected word, in the
   Reading Theme's colors, with the same content as the editor's Word lookup.
   Narrow draws it as the bottom sheet on the artboard, Wide as a popover 8 px
   from the selection. `entry.ts` owns the selection, the language, and the
   request to the Worker, which asks the host's `lookup.word`. */

import { createPortal } from "preact";
import type { ChromeLabels } from "./app";
import { Icon, useLayer } from "./kit";
import { fill } from "./shelf-query";
import { useLayoutMode } from "./use-layout-mode";

export interface LookUpState {
  word: string;
  /** The language tag the word was looked up in. */
  language: string;
  /** Where that language came from: the Document's own, or the app language. */
  source: "document" | "app";
  status: "loading" | "found" | "missing";
  /** Sanitized HTML; set when `status` is `found`. */
  definition: string | null;
  /** Where the selection sat on screen, for the Wide popover. */
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * The Document's language, else the app language (story 95). A Document's
 * metadata carries a tag or a list of them; the first non-empty one wins.
 */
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

/** The language's name in the app language, "English" for `en`; the tag when it has none. */
export function languageName(tag: string, appLanguage: string): string {
  try {
    const name = new Intl.DisplayNames([appLanguage], { type: "language" }).of(tag);
    if (name) return name.charAt(0).toLocaleUpperCase(appLanguage) + name.slice(1);
  } catch {
    // An invalid tag falls through to itself.
  }
  return tag;
}

/**
 * The host's sanitized definition, sanitized again in the Frame: nothing that
 * runs, loads, or styles itself survives. Uses DOMPurify when the Frame loaded
 * it, else strips the same things by hand.
 */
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

/** The word's page on its base language's Wiktionary, as the host's `lookup.openPage` opens it. */
export function wiktionaryPage(word: string, language: string): string {
  const base = language.split(/[-_]/)[0]?.toLowerCase() ?? "";
  const host = /^[a-z]{2,3}$/.test(base) ? base : "en";
  return `https://${host}.wiktionary.org/wiki/${encodeURIComponent(word)}`;
}

/** The Wide popover's width and its gap from the selection. */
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
  // Wide: below the selection, or above it when the popover would leave the Frame.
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

  /** Links inside a definition would navigate the sandboxed Frame; they stay text. */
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
              // The sandboxed Frame cannot open it; the host opens the system browser.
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
