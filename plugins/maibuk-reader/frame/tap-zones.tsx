/** @jsxImportSource preact */
/**
 * The Tap Zone Layout (#951): which cell of the page's three-by-three grid
 * goes back, which goes forward, and the picker that chooses a preset with a
 * preview drawn over the real page.
 */
import { createPortal, type TargetedKeyboardEvent } from "preact";
import { useRef } from "preact/hooks";
import { Button, Dialog, Icon, type IconName, Sheet } from "./kit";
import { useLayoutMode } from "./use-layout-mode";

export type TapZoneLayout = "sides" | "updown" | "right" | "left" | "off";

/** What a tap in one cell does: back, forward, the menu, or nothing. */
export type TapZoneAction = "back" | "forward" | "menu" | "none";

/** The presets in the order the picker draws them. */
export const TAP_ZONE_LAYOUTS: readonly TapZoneLayout[] = [
  "sides",
  "updown",
  "right",
  "left",
  "off",
];

/** The height of the top and bottom bands, whatever the page's height. */
export const TAP_BAND = 96;

const CODE: Record<string, TapZoneAction> = { b: "back", f: "forward", m: "menu", n: "none" };

/** Each preset's nine cells, rows top to bottom, as the spec draws them. */
const GRIDS: Record<TapZoneLayout, string> = {
  sides: "bbfbmfbff",
  updown: "bbbbmffff",
  right: "ffbfmbfff",
  left: "bffbmffff",
  off: "nnnnmnnnn",
};

/** The nine actions of a preset, rows top to bottom. */
export function tapZoneCells(layout: TapZoneLayout): TapZoneAction[] {
  return [...GRIDS[layout]].map((code) => CODE[code] ?? "none");
}

/** A stored value as a preset, or Sides when it is anything else. */
export function toTapZoneLayout(value: unknown): TapZoneLayout {
  return TAP_ZONE_LAYOUTS.includes(value as TapZoneLayout) ? (value as TapZoneLayout) : "sides";
}

/** The band height for a page this tall: 96 px, or a quarter of a very short page. */
export function tapBand(height: number): number {
  return Math.min(TAP_BAND, height / 4);
}

/** What a tap at (x, y) on a page of this size does in `layout`. */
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

/** The picker's localized strings. */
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
  done: string;
}

/** A preset's name in the picker. */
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

/** The preview over the real page: each cell tinted and named for its action. */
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
  labels: TapZoneLabels;
  onChange: (layout: TapZoneLayout) => void;
  onClose: () => void;
}

/**
 * The Tap Zone Layout picker: a Sheet on Narrow, a Dialog on Wide. The five
 * presets are one radio group (arrow keys move and choose, one Tab stop), and
 * the page behind shows what each zone does.
 */
export function TapZonePicker({ open, layout, labels, onChange, onClose }: PickerProps) {
  const { mode } = useLayoutMode();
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
      </ul>
    </>
  );

  return (
    <>
      <Preview layout={layout} labels={labels} />
      {mode === "narrow" ? (
        <Sheet
          open
          onClose={onClose}
          title={labels.tapZoneLayout}
          doneLabel={labels.done}
          class="tap-zone-picker"
        >
          {body}
        </Sheet>
      ) : (
        <Dialog
          open
          onClose={onClose}
          title={labels.tapZoneLayout}
          class="tap-zone-picker"
          actions={
            <Button variant="primary" onClick={onClose}>
              {labels.done}
            </Button>
          }
        >
          {body}
        </Dialog>
      )}
    </>
  );
}
