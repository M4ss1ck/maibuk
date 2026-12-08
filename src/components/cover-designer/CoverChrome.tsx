import type { ReactNode } from "react";

/**
 * The Cover editor's floating chrome, ported from the Maps editor's
 * `MAP_EDITOR_CSS` (`plugins/maibuk-maps/map-page.tsx`, #1121). The root keeps
 * the same eight slots in the same order Maps keeps them:
 *
 * 1. the top-left pill
 * 2. the tool belt
 * 3. the Insert card
 * 4. the Layers card
 * 5. the drawing
 * 6. the Properties card
 * 7. the top-right pill
 * 8. the zoom cluster
 *
 * A shut card keeps its slot and empties it, so a card's place never depends
 * on another card's state and the stage's box never changes when one opens or
 * closes. The narrow page's block is a `@container` query on this root's own
 * width, so a narrow editor inside a wide window gets the narrow chrome. The
 * Cover page is host code, so where Maps styles a Plugin tree by nth-child,
 * this stylesheet also names the host elements it owns with `data-cover-*`.
 */
export const COVER_CHROME_CSS = `
/* The chrome root fills the route, and the surround behind the page is the
   muted host colour, as it is in the Maps frame. */
[data-cover-ui] { position: relative; display: block; height: 100%; min-height: 0; overflow: hidden; container-type: inline-size; background: var(--color-muted); }
/* 5: the drawing fills the page body under the cards. */
[data-cover-ui] > :nth-child(5) { position: absolute; inset: 0; }

/* The pills: 1, 2, 7, 8 float over the drawing. */
[data-cover-ui] > :nth-child(1),
[data-cover-ui] > :nth-child(2),
[data-cover-ui] > :nth-child(7),
[data-cover-ui] > :nth-child(8) { position: absolute; z-index: 2; display: flex; align-items: center; gap: 0.25rem; padding: 0.25rem; border: 1px solid var(--color-border); border-radius: 0.5rem; background: var(--color-card); box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1); }
/* 2: the belt stacks its tools. */
[data-cover-ui] > :nth-child(2) { flex-direction: column; }

/* The cards: 3, 4 and 6. */
[data-cover-ui] > :nth-child(3),
[data-cover-ui] > :nth-child(4),
[data-cover-ui] > :nth-child(6) { position: absolute; z-index: 2; display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem; border: 1px solid var(--color-border); border-radius: 0.5rem; background: var(--color-card); box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1); max-height: calc(100% - 1.5rem); overflow-y: auto; }
[data-cover-ui] > :nth-child(3):empty,
[data-cover-ui] > :nth-child(4):empty,
[data-cover-ui] > :nth-child(6):empty { display: none; }

[data-cover-ui] > :nth-child(1) { top: 0.75rem; left: 0.75rem; }
[data-cover-ui] > :nth-child(2) { top: 50%; left: 0.75rem; transform: translateY(-50%); }
/* Insert and Layers sit beside the belt, in the same box: with both open they
   stack rather than cover each other (see the desktop block). */
[data-cover-ui] > :nth-child(3) { top: 50%; left: 3.75rem; width: 17rem; transform: translateY(-50%); max-height: calc(100% - 9rem); }
[data-cover-ui] > :nth-child(3) [data-cover-upload-grid] { display: grid; grid-template-columns: repeat(auto-fill, minmax(2.75rem, 1fr)); gap: 0.25rem; }
/* Properties sizes to what it holds and stops above the zoom cluster in the
   same corner, scrolling inside itself past that. */
[data-cover-ui] > :nth-child(4) { top: 50%; left: 3.75rem; width: 17rem; transform: translateY(-50%); }
[data-cover-ui] > :nth-child(6) { top: 4.5rem; right: 0.75rem; width: 18.5rem; max-height: calc(100% - 9.25rem); }
/* Minimised, Properties is its restore button alone, in a card that fits it. */
[data-cover-ui] > :nth-child(6):has(> button:only-child) { width: auto; padding: 0.25rem; }
[data-cover-ui] > :nth-child(7) { top: 0.75rem; right: 0.75rem; }
[data-cover-ui] > :nth-child(8) { right: 0.75rem; bottom: 0.75rem; }

/* The narrow page: the drawing still fills it, but the chrome turns into
   bars. The switch is on the editor's own container width, not the viewport's,
   so a narrow editor inside a wide window gets the narrow chrome too. */
@container (max-width: 639px) {
  /* The left pill spans the top bar; the right pill gives up its own box, so
     the bar shows through and the two read as one. */
  [data-cover-ui] > :nth-child(1) { top: 0; left: 0; right: 0; padding: 0.5rem 3.5rem 0.5rem 0.5rem; border-width: 0 0 1px; border-radius: 0; }
  [data-cover-ui] > :nth-child(1) > button { flex: 0 0 auto; white-space: nowrap; }
  /* The Book's name takes the room left and ends in an ellipsis. */
  [data-cover-ui] > :nth-child(1) > [data-cover-title] { display: block; flex: 1 1 auto; min-width: 2.75rem; overflow: hidden; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
  [data-cover-ui] > :nth-child(7) { top: 0; right: 0.5rem; left: auto; padding: 0.5rem 0; border-width: 0; border-radius: 0; background: none; box-shadow: none; }
  /* The belt lies along the bottom, one row that scrolls sideways. */
  [data-cover-ui] > :nth-child(2) { top: auto; bottom: 0; left: 0; right: 0; flex-direction: row; overflow-x: auto; overflow-y: hidden; transform: none; padding: 0.5rem; border-width: 1px 0 0; border-radius: 0; }
  /* Every tool stays its own width inside the scrolling row. */
  [data-cover-ui] > :nth-child(2) > * { flex: 0 0 auto; }
  /* The pill's controls give way to one overflow popover, so the bar keeps one
     row of icons the width of the page. */
  [data-cover-ui] > :nth-child(7) > .cover-pill-controls { display: none; }
  /* Insert, Layers and Properties are bottom regions, each at most half the
     page tall. */
  [data-cover-ui] > :nth-child(3) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; transform: none; max-height: calc(50% - 4.25rem); }
  [data-cover-ui] > :nth-child(4) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; transform: none; max-height: calc(50% - 4.25rem); }
  [data-cover-ui] > :nth-child(6) { top: auto; bottom: 4.25rem; left: 0.5rem; right: 0.5rem; width: auto; max-height: calc(50% - 4.25rem); }
  /* Minimised, its restore button sits under the top bar at the right. */
  [data-cover-ui] > :nth-child(6):has(> button:only-child) { top: 3.75rem; bottom: auto; left: auto; right: 0.5rem; max-height: none; }
  /* With Properties open too, the bottom half is split: Insert and Layers
     above, from the middle of the page down, and Properties below them. */
  [data-cover-ui]:has(> :nth-child(6) [data-cover-card="properties"]) > :nth-child(3),
  [data-cover-ui]:has(> :nth-child(6) [data-cover-card="properties"]) > :nth-child(4) { top: 50%; bottom: auto; max-height: calc(25% - 0.25rem); }
  [data-cover-ui]:has(> :nth-child(3):not(:empty)) > :nth-child(6):has([data-cover-card="properties"]),
  [data-cover-ui]:has(> :nth-child(4):not(:empty)) > :nth-child(6):has([data-cover-card="properties"]) { top: 75%; bottom: 4.25rem; max-height: calc(25% - 4.25rem); }
  /* The full-height toggle: whichever region holds a pressed toggle takes all
     the page but the bar and the belt. */
  [data-cover-ui]:has(> :nth-child(4) [data-cover-card="layers"][data-full-height="true"]) > :nth-child(4),
  [data-cover-ui]:has(> :nth-child(6) [data-cover-card="properties"][data-full-height="true"]) > :nth-child(6) { top: 3.25rem; bottom: 4.25rem; max-height: none; }
  /* The zoom cluster sits bottom right, just above the belt, or just above the
     bottom region that is open. */
  [data-cover-ui] > :nth-child(8) { top: auto; right: 0.5rem; bottom: 4.25rem; }
  [data-cover-ui]:has(> :nth-child(3):not(:empty)) > :nth-child(8),
  [data-cover-ui]:has(> :nth-child(4):not(:empty)) > :nth-child(8),
  [data-cover-ui]:has(> :nth-child(6) [data-cover-card="properties"]) > :nth-child(8) { bottom: calc(50% + 0.5rem); }
  /* A region at full height leaves no room above the middle, so the cluster
     moves under the top bar instead of hiding. */
  [data-cover-ui]:has(> :nth-child(4) [data-cover-card="layers"][data-full-height="true"]) > :nth-child(8),
  [data-cover-ui]:has(> :nth-child(6) [data-cover-card="properties"][data-full-height="true"]) > :nth-child(8) { top: 3.25rem; bottom: auto; }
}
@container (min-width: 640px) {
  [data-cover-ui] > :nth-child(7) > .cover-pill-overflow { display: none; }
  /* The full-height toggles only exist where a region can react to them. */
  [data-cover-ui] [data-cover-expand] { display: none; }
  /* Insert and Layers share one box beside the belt: Insert above the middle,
     Layers below it, each held to its own half. */
  [data-cover-ui]:has(> :nth-child(4):not(:empty)) > :nth-child(3) { transform: translateY(calc(-100% - 0.25rem)); max-height: calc(50% - 4.75rem); }
  [data-cover-ui]:has(> :nth-child(3):not(:empty)) > :nth-child(4) { transform: translateY(0.25rem); max-height: calc(50% - 1rem); }
}
/* A coarse pointer gets a thumb-sized target on every control, at any width. */
@media (pointer: coarse) {
  [data-cover-ui] button { min-width: 2.75rem; min-height: 2.75rem; }
}
`;

export interface CoverChromeSlots {
  /** 1: Back, the Book's name, undo and redo. */
  topLeft: ReactNode;
  /** 2: the tools, with the Layers toggle last. */
  belt: ReactNode;
  /** The tool belt's accessible name. */
  beltLabel: string;
  /** 3: the Insert card. */
  insert: ReactNode;
  /** 4: the Layers card. */
  layers: ReactNode;
  /** 5: the drawing. */
  stage: ReactNode;
  /** 6: the Properties card. */
  properties: ReactNode;
  /** 7: the Cover-only controls and their narrow overflow. */
  topRight: ReactNode;
  /** 8: the zoom cluster. */
  zoom: ReactNode;
}

/** The eight-slot chrome around the Cover stage. */
export function CoverChrome({ slots }: { slots: CoverChromeSlots }) {
  return (
    <>
      <style>{COVER_CHROME_CSS}</style>
      <div data-cover-ui="">
        <div>{slots.topLeft}</div>
        <fieldset aria-label={slots.beltLabel} className="m-0 min-w-0">
          {slots.belt}
        </fieldset>
        <div>{slots.insert}</div>
        <div>{slots.layers}</div>
        <div>{slots.stage}</div>
        <div>{slots.properties}</div>
        <div>{slots.topRight}</div>
        <div>{slots.zoom}</div>
      </div>
    </>
  );
}
