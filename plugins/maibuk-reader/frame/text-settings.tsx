/** @jsxImportSource preact */

import { useLayoutEffect, useRef } from "preact/hooks";
import type { ChromeLabels } from "./app";
import { FontPicker, type FontPickerState } from "./font-picker";
import { fontName } from "./fonts";
import { Button, Icon, ResponsiveLayer, Segmented } from "./kit";
import { ReadingThemeControl, type ReadingTheme } from "./reading-theme";
import { fill } from "./shelf-query";
import type {
  ParagraphSpacing,
  ReaderSettings,
  TextAlignment,
  TextSettings as TextSettingsValue,
} from "./types";
import { useLayoutMode } from "./use-layout-mode";

export type TextScope = "all" | "document";

export function textSettingsOf(settings: Partial<ReaderSettings>): TextSettingsValue {
  const alignments: TextAlignment[] = ["publisher", "left", "justify"];
  const spacings: ParagraphSpacing[] = ["publisher", "none", "spaced"];
  return {
    fontSize: typeof settings.fontSize === "number" ? settings.fontSize : 100,
    lineHeight: typeof settings.lineHeight === "number" ? settings.lineHeight : 1.6,
    margins: typeof settings.margins === "number" ? settings.margins : 24,
    alignment: alignments.includes(settings.alignment as TextAlignment)
      ? (settings.alignment as TextAlignment)
      : "publisher",
    hyphenation: settings.hyphenation !== false,
    paragraphSpacing: spacings.includes(settings.paragraphSpacing as ParagraphSpacing)
      ? (settings.paragraphSpacing as ParagraphSpacing)
      : "publisher",
    publisherStyles: settings.publisherStyles !== false,
    font: typeof settings.font === "string" ? settings.font : "publisher",
    customStyle: typeof settings.customStyle === "string" ? settings.customStyle : "",
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface TextSettingsProps {
  open: boolean;
  title: string;
  reflowable: boolean;
  scope: TextScope;
  text: TextSettingsValue;
  theme: ReadingTheme;
  eink: boolean;
  labels: ChromeLabels;
  onTheme: (theme: ReadingTheme) => void;
  onChange: (patch: Partial<TextSettingsValue>) => void;
  onScope: (scope: TextScope) => void;
  onReset: () => void;
  onClose: () => void;
  fonts: FontPickerState;
  customStyleRules: number;
  onCustomStyle: () => void;
}

function SwitchRow(props: {
  id: string;
  label: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div class="text-settings__row">
      <span class="text-settings__key">
        <span id={props.id}>{props.label}</span>
        {props.note ? (
          <span class="text-settings__note" id={`${props.id}-note`}>
            {props.note}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-labelledby={props.id}
        aria-describedby={props.note ? `${props.id}-note` : undefined}
        class="text-settings__switch"
        onClick={() => props.onChange(!props.checked)}
      />
    </div>
  );
}

function RangeRow(props: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  shown: string;
  onChange: (value: number) => void;
}) {
  return (
    <div class="text-settings__row">
      <label class="text-settings__key" for={props.id}>
        {props.label}
      </label>
      <input
        id={props.id}
        class="text-settings__range"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        aria-valuetext={props.shown}
        onKeyDown={(event) => {
          const moves: Record<string, number> = {
            ArrowRight: props.value + props.step,
            ArrowUp: props.value + props.step,
            ArrowLeft: props.value - props.step,
            ArrowDown: props.value - props.step,
            Home: props.min,
            End: props.max,
          };
          const target = moves[event.key];
          if (target === undefined) return;
          event.preventDefault();
          const next = clamp(Math.round(target * 10) / 10, props.min, props.max);
          if (next !== props.value) props.onChange(next);
        }}
        onInput={(event) => {
          const next = Math.round(event.currentTarget.valueAsNumber * 10) / 10;
          if (Number.isFinite(next)) props.onChange(clamp(next, props.min, props.max));
        }}
      />
      <span class="text-settings__value">{props.shown}</span>
    </div>
  );
}

export function TextSettings(props: TextSettingsProps) {
  const { mode } = useLayoutMode();
  const fontRow = useRef<HTMLButtonElement>(null);
  const picker = props.open && props.fonts.picker;
  const wasPicker = useRef(picker);
  useLayoutEffect(() => {
    if (wasPicker.current && !picker) fontRow.current?.focus();
    wasPicker.current = picker;
  }, [picker]);
  if (!props.open) return null;
  const { labels, text, onChange, fonts } = props;
  const scopeLabel = props.scope === "document" ? labels.textScopeDocument : labels.textScopeAll;
  const shownFont = fonts.fallback ? null : fontName(text.font, fonts.list, labels);
  const base = mode === "narrow" ? 19 : 20;
  const rules = props.customStyleRules;
  const rulesText =
    rules === 0
      ? labels.customStyleNone
      : fill(rules === 1 ? labels.customStyleRule : labels.customStyleRules, {
          count: String(rules),
        });
  const px = (value: number) => fill(labels.textPixels, { value: String(value) });
  const size = Math.round((base * text.fontSize) / 100);
  const stepSize = (delta: number) => {
    const next = clamp(text.fontSize + delta, 60, 200);
    if (next !== text.fontSize) onChange({ fontSize: next });
  };

  const body = (
    <>
      <div class="text-settings__scope">
        <Segmented<TextScope>
          label={labels.textScope}
          value={props.scope}
          class="text-settings__segmented--fill"
          options={[
            { value: "all", label: labels.textScopeAll },
            { value: "document", label: labels.textScopeDocument },
          ]}
          onChange={props.onScope}
        />
        {props.scope === "document" ? (
          <div class="text-settings__scope-note">
            <span>{fill(labels.textScopeDocumentNote, { title: props.title })}</span>
            <Button onClick={props.onReset}>{labels.textScopeReset}</Button>
          </div>
        ) : (
          <p class="text-settings__scope-note">{labels.textScopeAllNote}</p>
        )}
      </div>
      <div class="text-settings__rows">
        <div class="text-settings__row">
          <span class="text-settings__key">
            {labels.readingTheme}
            <span class="text-settings__note">{labels.readingThemeScope}</span>
          </span>
          <ReadingThemeControl
            theme={props.theme}
            eink={props.eink}
            labels={labels}
            onChange={props.onTheme}
          />
        </div>
        {props.reflowable ? (
          <>
            <div class="text-settings__row">
              <span class="text-settings__key">{labels.textFont}</span>
              <button
                type="button"
                class="text-settings__link"
                ref={fontRow}
                aria-label={fill(labels.fontRow, { font: shownFont ?? labels.textPublisher })}
                onClick={() => fonts.onPicker(true)}
              >
                <span>{shownFont ?? labels.textPublisher}</span>
                <Icon name="fwd" />
              </button>
              {fonts.fallback ? (
                <p class="text-settings__font-fallback" role="status">
                  {labels.fontFallback}
                </p>
              ) : null}
            </div>
            <div class="text-settings__row">
              <span class="text-settings__key" id="text-size">
                {labels.textSize}
              </span>
              {/* biome-ignore lint/a11y/useSemanticElements: the drawn stepper is a plain row, not a fieldset. */}
              <div role="group" aria-labelledby="text-size" class="text-settings__stepper">
                <button
                  type="button"
                  class="text-settings__step"
                  aria-label={labels.textSizeSmaller}
                  disabled={text.fontSize <= 60}
                  onClick={() => stepSize(-10)}
                >
                  <span aria-hidden="true">−</span>
                </button>
                <output class="text-settings__size" aria-live="polite">
                  {px(size)}
                </output>
                <button
                  type="button"
                  class="text-settings__step"
                  aria-label={labels.textSizeLarger}
                  disabled={text.fontSize >= 200}
                  onClick={() => stepSize(10)}
                >
                  <span aria-hidden="true">+</span>
                </button>
              </div>
            </div>
            <RangeRow
              id="text-line-height"
              label={labels.textLineHeight}
              value={text.lineHeight}
              min={1.2}
              max={2.2}
              step={0.1}
              shown={text.lineHeight.toFixed(1)}
              onChange={(lineHeight) => onChange({ lineHeight })}
            />
            <RangeRow
              id="text-margins"
              label={labels.textMargins}
              value={text.margins}
              min={8}
              max={64}
              step={4}
              shown={px(text.margins)}
              onChange={(margins) => onChange({ margins })}
            />
            <div class="text-settings__row">
              <span class="text-settings__key">{labels.textAlignment}</span>
              <Segmented<TextAlignment>
                label={labels.textAlignment}
                value={text.alignment}
                options={[
                  { value: "publisher", label: labels.textPublisher },
                  { value: "left", label: labels.textAlignLeft },
                  { value: "justify", label: labels.textAlignJustify },
                ]}
                onChange={(alignment) => onChange({ alignment })}
              />
            </div>
            <SwitchRow
              id="text-hyphenation"
              label={labels.textHyphenation}
              checked={text.hyphenation}
              onChange={(hyphenation) => onChange({ hyphenation })}
            />
            <div class="text-settings__row">
              <span class="text-settings__key">{labels.textParagraphSpacing}</span>
              <Segmented<ParagraphSpacing>
                label={labels.textParagraphSpacing}
                value={text.paragraphSpacing}
                options={[
                  { value: "publisher", label: labels.textPublisher },
                  { value: "none", label: labels.textSpacingNone },
                  { value: "spaced", label: labels.textSpacingSpaced },
                ]}
                onChange={(paragraphSpacing) => onChange({ paragraphSpacing })}
              />
            </div>
            <SwitchRow
              id="text-publisher-styles"
              label={labels.publisherStyles}
              note={labels.publisherStylesNote}
              checked={text.publisherStyles}
              onChange={(publisherStyles) => onChange({ publisherStyles })}
            />
            <div class="text-settings__row">
              <span class="text-settings__key">{labels.customStyle}</span>
              <button
                type="button"
                class="text-settings__link"
                aria-label={fill(labels.customStyleRow, { rules: rulesText })}
                onClick={props.onCustomStyle}
              >
                <span>{rulesText}</span>
                <Icon name="fwd" />
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
  const page = picker ? (
    <FontPicker
      fonts={fonts}
      font={text.font}
      scopeLabel={scopeLabel}
      title={props.title}
      heading={mode === "narrow"}
      labels={labels}
      onPick={(font) => onChange({ font })}
    />
  ) : (
    body
  );
  const close = picker ? () => fonts.onPicker(false) : props.onClose;
  const title = picker ? labels.textFont : labels.textSettings;
  return (
    <ResponsiveLayer
      open
      onClose={close}
      title={title}
      doneLabel={picker ? undefined : labels.done}
      doneVariant="primary"
      sheet={{ titleHidden: picker }}
      class="text-settings"
    >
      {page}
    </ResponsiveLayer>
  );
}
