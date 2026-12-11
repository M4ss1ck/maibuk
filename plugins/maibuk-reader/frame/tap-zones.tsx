/** @jsxImportSource preact */
import { createPortal, type TargetedKeyboardEvent } from "preact";
import { useRef } from "preact/hooks";
import { Icon, type IconName, ResponsiveLayer } from "./kit";

export type TapZoneLayout = "sides" | "updown" | "right" | "left" | "off";

export type TapZoneAction = "back" | "forward" | "menu" | "none";

export const TAP_ZONE_LAYOUTS: readonly TapZoneLayout[] = [
  "sides",
  "updown",
  "right",
  "left",
  "off",
];

export const TAP_BAND = 96;

const CODE: Record<string, TapZoneAction> = { b: "back", f: "forward", m: "menu", n: "none" };

const GRIDS: Record<TapZoneLayout, string> = {
  sides: "bbfbmfbff",
  updown: "bbbbmffff",
  right: "ffbfmbfff",
  left: "bffbmffff",
  off: "nnnnmnnnn",
};

export function tapZoneCells(layout: TapZoneLayout): TapZoneAction[] {
  return [...GRIDS[layout]].map((code) => CODE[code] ?? "none");
}

export function toTapZoneLayout(value: unknown): TapZoneLayout {
  return TAP_ZONE_LAYOUTS.includes(value as TapZoneLayout) ? (value as TapZoneLayout) : "sides";
}

export function tapBand(height: number): number {
  return Math.min(TAP_BAND, height / 4);
}

export function tapZoneAction(
  layout: TapZoneLayout,
  x: number,
  y: number,
  width: number,
  height: number
): TapZoneAction {
  const band = tapBand(height);
  const row = y < band ? 0 : y > height - band ? 2 : 1;
  const column = Math.min(2, Math.max(0, Math.floor((x / width) * 3)));
  return tapZoneCells(layout)[row * 3 + column] ?? "none";
}

export interface TapZoneLabels {
  tapZoneLayout: string;
  tapZoneHint: string;
  tapZonePreview: string;
  tapZoneSides: string;
  tapZoneUpDown: string;
  tapZoneRight: string;
  tapZoneLeft: string;
  tapZoneOff: string;
  tapZoneBack: string;
  tapZoneForward: string;
  tapZoneMenu: string;
  tapZoneSwipes: string;
  tapZoneOffNote: string;
  tapZoneVolumeKeys: string;
  done: string;
}

export function tapZoneName(layout: TapZoneLayout, labels: TapZoneLabels): string {
  const names: Record<TapZoneLayout, string> = {
    sides: labels.tapZoneSides,
    updown: labels.tapZoneUpDown,
    right: labels.tapZoneRight,
    left: labels.tapZoneLeft,
    off: labels.tapZoneOff,
  };
  return names[layout];
}

const ICONS: Record<TapZoneAction, IconName> = {
  back: "back",
  forward: "fwd",
  menu: "moreV",
  none: "back",
};

function Preview({ layout, labels }: { layout: TapZoneLayout; labels: TapZoneLabels }) {
  const names: Record<TapZoneAction, string> = {
    back: labels.tapZoneBack,
    forward: labels.tapZoneForward,
    menu: labels.tapZoneMenu,
    none: "",
  };
  return createPortal(
    <div class="tap-zone-preview" role="img" aria-label={labels.tapZonePreview}>
      {tapZoneCells(layout).map((action, index) => (
        <div key={index} class={`tap-zone tap-zone--${action}`}>
          {action === "none" ? null : (
            <>
              <Icon name={ICONS[action]} />
              <span>{names[action]}</span>
            </>
          )}
        </div>
      ))}
    </div>,
    document.body
  );
}

interface PickerProps {
  open: boolean;
  layout: TapZoneLayout;
  volumeKeys: boolean;
  labels: TapZoneLabels;
  onChange: (layout: TapZoneLayout) => void;
  onClose: () => void;
}

export function TapZonePicker({
  open,
  layout,
  volumeKeys,
  labels,
  onChange,
  onClose,
}: PickerProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  if (!open) return null;

  const select = (index: number) => {
    const count = TAP_ZONE_LAYOUTS.length;
    const next = TAP_ZONE_LAYOUTS[(index + count) % count] as TapZoneLayout;
    onChange(next);
    buttons.current[(index + count) % count]?.focus();
  };
  const onKeyDown = (event: TargetedKeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      Home: 0,
      End: TAP_ZONE_LAYOUTS.length - 1,
    };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  const body = (
    <>
      <p class="tap-zone-picker__hint">{labels.tapZoneHint}</p>
      <div role="radiogroup" aria-label={labels.tapZoneLayout} class="tap-zone-picker__layouts">
        {TAP_ZONE_LAYOUTS.map((value, index) => {
          const on = value === layout;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a Frame owns its roving radio group (ADR 0021).
            <button
              key={value}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              class="tap-zone-picker__layout"
              onClick={() => select(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span class="tap-zone-mini" aria-hidden="true">
                {tapZoneCells(value).map((action, cell) => (
                  <span key={cell} class={`tap-zone-mini--${action}`} />
                ))}
              </span>
              <span class="tap-zone-picker__name">{tapZoneName(value, labels)}</span>
            </button>
          );
        })}
      </div>
      <div class="tap-zone-picker__legend" aria-hidden="true">
        <span class="tap-zone-picker__key tap-zone-picker__key--back">{labels.tapZoneBack}</span>
        <span class="tap-zone-picker__key tap-zone-picker__key--forward">
          {labels.tapZoneForward}
        </span>
        <span class="tap-zone-picker__key tap-zone-picker__key--menu">{labels.tapZoneMenu}</span>
      </div>
      <ul class="tap-zone-picker__notes">
        <li>
          <Icon name="swap" />
          <span>{layout === "off" ? labels.tapZoneOffNote : labels.tapZoneSwipes}</span>
        </li>
        {volumeKeys && (
          <li>
            <Icon name="volume" />
            <span>{labels.tapZoneVolumeKeys}</span>
          </li>
        )}
      </ul>
    </>
  );

  return (
    <>
      <Preview layout={layout} labels={labels} />
      <ResponsiveLayer
        open
        onClose={onClose}
        title={labels.tapZoneLayout}
        doneLabel={labels.done}
        doneVariant="primary"
        class="tap-zone-picker"
      >
        {body}
      </ResponsiveLayer>
    </>
  );
}
