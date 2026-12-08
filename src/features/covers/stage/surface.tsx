/* The Cover stage's drawing surface (#1113), copied from the Maps Built-in
   Plugin's `plugins/maibuk-maps/assets/ui/map.js` (#745, #746, #748, #749,
   #750, #766, #751, #756, #777, #795, #796, #800) under ADR 0044: the Cover
   ports the Map editor, and the host may not import a Plugin, so the two
   copies can drift. A fix in one is checked against the other, so every
   function keeps its map.js name and its map.js order, and reads side by side
   with it.

   The surface's only channel is a `StagePort`: the controller sends the whole
   `scene` on every change, and the surface answers a finished Pencil stroke, a
   finished Pen line, a finished Area Fill outline, an Eraser drag, a drawn
   Shape, a Bucket pour, a dropped insert, the Layer the author picked, a
   Select drag that moved one, a transform handle drag that resized or turned
   one, a Cover Label's bend dragged from its handle, one step of a pointer
   zoom, and a finished pointer pan. Points cross the port in page
   millimetres, the same space as the page's `widthMm`/`heightMm`, so the
   pointer's own screen pixels are converted through the svg's `getScreenCTM`;
   the surface's own pixel size says how many page millimetres a screen pixel
   spans, so a transform handle keeps its size on screen at every zoom (#795).

   Adapted from map.js:
   - `createStageSurface(surface, port, hooks)` replaces the IIFE and returns
     the cleanup map.js handed to `hooks.onReady`. The hooks are the same test
     seam as `globalThis.__mapTestHooks`, passed in; production passes none.
   - Preact and htm are React: `createRoot(surface)` once, and `draw()` renders
     through `flushSync`, so it stays synchronous and `positionLabelEditor`
     reads the DOM it just wrote. Every node in a list carries a stable key, so
     a redraw never remounts a Layer's art.
   - The surface shares the host's document, so pointer, wheel, double click,
     and key listeners sit on the stage element instead of the Frame's
     document. The window keeps `pointerup`/`pointercancel` (a finger lifted
     off the stage) and `blur`, which also releases a held Space, as does focus
     leaving the stage: its keyup would never reach the stage.
   - The on-stage text box is appended to the stage, not to `document.body`,
     so a press, wheel, or double click inside it is the text box's own and
     never a stage gesture. It also takes the Cover Label's alignment, weight,
     and slant (`FrameLabelLayout.align`, `weight`, `italic`).
   - The Pen's accessible name gives the stage back the name the host gave it
     instead of removing the attribute, and cleanup restores it.
   - A scene shape may be `markup` (MarkupShape): a Layer's export SVG drawn in
     a memoized group, so an unchanged string never reaches the DOM again and a
     drag adds no `<image>`. The scene's `<defs>` are memoized the same way.
   - A text shape's `style` string is written as the attribute, as htm did:
     React takes only an object.
   - DOM hooks carry the Cover's names: `data-layer-id`, `data-cover-handle`
     with `data-testid="cover-handle-<name>"`, `data-cover-handle-hit`,
     `data-testid="cover-selection"` and `"cover-page"`, classes `cover-*`, and
     the clip id `cover-page-clip`.
   - Cleanup also unhooks the port and unmounts the React root.

   Dropped, since a Cover needs none of it: `registerFont` and the font
   message (Cover fonts are page fonts), `rasterize`, `loadImage`,
   `canvasBlob`, `answerRasterize`, `readRasterize`, and `rasterUrl` (a Cover
   export rasterizes itself), `readIngestAsset`, `answerIngest`, `ingestSvg`,
   `ingestRaster`, `svgSize`, `readLength`, `decodeBase64`, and `encodeBase64`
   (a Cover ingests its own pictures), and `keepAsset`, `assetSources`,
   `liveUrl`, `withAssetHrefs`, and `ASSET_IMAGE_TAG` (a Cover Picture's bytes
   travel inside its markup). The ImageShape and its drawing (`readImageShape`,
   `isImageShape`, `imagePath`, `imageRotation`, `tintFilterId`, `imageNode`)
   go with them: the protocol has no ImageShape, and markup takes its place. */

import {
  Fragment,
  memo,
  type ReactElement,
  type ReactNode,
  type RefCallback,
  useMemo,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type {
  ElementHandleSet,
  ElementTransformBox,
  FrameLabelLayout,
  FrameSceneElement,
  FrameSceneMessage,
  FrameToControllerMessage,
  LabelEditorStrings,
  LineShape,
  MarkupShape,
  PenDraftLabel,
  ShapeKind,
  StagePoint,
  StagePort,
  StageTool,
  TextHalo,
  TextPathShape,
  TextShape,
  TransformReadout,
} from "@/features/covers/stage/frame-protocol";
import { snapBox, type SnapBox } from "@/lib/snap";

/**
 * A text shape as the surface reads it: the font is optional, as in map.js,
 * so a shape with none draws in the renderer's own face.
 */
type SurfaceTextShape = Omit<TextShape, "font"> & { font?: string };
type SurfaceShape = LineShape | SurfaceTextShape | MarkupShape;
/** The handles' box; `minSize` is optional, as in map.js. */
interface SurfaceTransform {
  box: ElementTransformBox;
  handles: ElementHandleSet;
  minSize?: number;
}
type SurfaceElement = Omit<FrameSceneElement, "shapes" | "transform"> & {
  shapes: SurfaceShape[];
  transform?: SurfaceTransform;
};
/** The scene as the surface keeps it: its definitions already joined into one `<defs>` body. */
type SurfaceScene = Omit<FrameSceneMessage, "defs" | "elements"> & {
  defs: string;
  elements: SurfaceElement[];
};
interface LabelEdit {
  id: string;
  field: HTMLTextAreaElement;
  original: string;
}
interface Drawing {
  pointerId: number;
  points: StagePoint[];
}
interface PenDraft {
  points: StagePoint[];
  curves: boolean[];
}
interface ShapeDraft {
  pointerId: number;
  kind: ShapeKind;
  start: StagePoint;
  end: StagePoint;
  constrain: boolean;
}
export interface ClientPoint {
  clientX: number;
  clientY: number;
}
interface MoveDrag {
  pointerId: number;
  id: string;
  press: ClientPoint;
  client: ClientPoint;
  travel: StagePoint;
  constrain: boolean;
  moved: boolean;
  offset: StagePoint;
  /** The target lines the snapped offset lands on, or null on that axis. */
  guideX: number | null;
  guideY: number | null;
}
interface PendingMove {
  id: string;
  offset: StagePoint;
}
interface BendDrag {
  pointerId: number;
  id: string;
  press: ClientPoint;
  label: FrameLabelLayout;
  moved: boolean;
  bend: number;
}
interface PendingBend {
  id: string;
  bend: number;
}
/** One handle gesture the handle maths answers, as `geometry.ts` takes it. */
export interface TransformGesture {
  box: ElementTransformBox;
  handle: string;
  start: StagePoint;
  point: StagePoint;
  aspect?: boolean;
  fromCentre?: boolean;
  snap?: boolean;
  minWidth?: number;
  minHeight?: number;
}
interface TransformDrag {
  pointerId: number;
  id: string;
  handle: string;
  handles: ElementHandleSet;
  press: ClientPoint;
  start: StagePoint;
  point: StagePoint;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  minSize: number;
  snap: boolean;
  moved: boolean;
}
interface PendingTransform {
  id: string;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  holdArt?: boolean;
}
interface HoverGrip {
  id: string;
  handle: string;
}
interface PinchDrag {
  pointers: number[];
  id: string;
  handles: ElementHandleSet;
  startBox: ElementTransformBox;
  box: ElementTransformBox;
  minSize: number;
  startDistance: number;
  startAngle: number;
  startMid: StagePoint;
  mid: StagePoint;
  moved: boolean;
}
interface PinchCandidate {
  pointerId: number;
  id: string;
}
interface PanDrag {
  pointers: number[];
  client: ClientPoint;
  offset: StagePoint;
  /** How far apart a pair of fingers was at the last step, in screen px; null for one pointer. */
  spread: number | null;
  /** Where the spread began, and whether it has grown past a pan's wobble into a pinch. */
  startSpread: number | null;
  pinching: boolean;
}
interface PointerPlace {
  clientX: number;
  clientY: number;
  touch: boolean;
}
interface BendGeometry {
  start: StagePoint;
  control: StagePoint;
  apex: StagePoint;
  end: StagePoint;
}

/**
 * The seam tests drive the surface through, as `globalThis.__mapTestHooks` is
 * for map.js: a point converter and a screen scale, because jsdom has no
 * layout, and the handle maths for the parity test. Production passes none.
 */
export interface StageSurfaceHooks {
  pagePoint?(event: ClientPoint): StagePoint | null;
  pxPerMm?(): number | null;
  onTransformBox?(resolve: (gesture: TransformGesture) => ElementTransformBox): void;
}

/**
 * A number for a markup group's scale: page millimetres per doc px, at six
 * decimals. Three, as `n3` writes, would round 25.4 / 300 to 0.085 and move
 * the far edge of a 300 mm Cover by more than a millimetre.
 */
function n6(value: number): string {
  return String(Math.round(value * 1_000_000) / 1_000_000);
}

/**
 * One Layer's export markup, scaled from doc px into page millimetres and
 * placed by its offset (#1113). React compares `dangerouslySetInnerHTML` by
 * the object it is handed, so a fresh `{ __html }` on every draw would parse
 * the markup again and rebuild every `<image>` in it, which blinks a picture
 * under a drag. The HTML object keeps memoized on the string, so a move only
 * writes the group's transform and leaves the picture's DOM nodes in place.
 */
const MarkupArt = memo(function MarkupArt({
  svg,
  scale,
  offset,
}: {
  svg: string;
  scale: number;
  offset?: [number, number];
}) {
  const html = useMemo(() => ({ __html: svg }), [svg]);
  const transform =
    offset === undefined
      ? `scale(${n6(scale)})`
      : `scale(${n6(scale)}) translate(${n6(offset[0])} ${n6(offset[1])})`;
  return (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: the controller writes this markup with the export's own serializer (`scene/svg.ts`), never from raw input.
    <g className="cover-markup" transform={transform} dangerouslySetInnerHTML={html} />
  );
});

/** The scene's `<defs>`, memoized as a Layer's markup is, for the patterns and pictures it holds. */
const SceneDefs = memo(function SceneDefs({ markup }: { markup: string }) {
  const html = useMemo(() => ({ __html: markup }), [markup]);
  // biome-ignore lint/security/noDangerouslySetInnerHtml: the controller writes the definitions with the export's own serializer.
  return <defs dangerouslySetInnerHTML={html} />;
});

/**
 * Writes a text shape's `style` string as the attribute, as htm wrote it:
 * React takes a style object only, and the shape's string is the export's own.
 */
function styleAttribute(css: string | undefined): RefCallback<SVGTextElement> {
  return (node) => {
    if (node === null) return;
    if (css === undefined) node.removeAttribute("style");
    else node.setAttribute("style", css);
  };
}

/**
 * Mounts the drawing surface on `surface`, an empty element the surface owns
 * (React clears it), and returns the cleanup that takes it away again.
 */
export function createStageSurface(
  surface: HTMLElement,
  port: StagePort,
  hooks?: StageSurfaceHooks
): () => void {
  /** The React root the scene draws into; null once cleaned up. */
  let root: Root | null = createRoot(surface);
  /** The name the host gave the stage, which the Pen's draft name stands in for. */
  const hostLabel = surface.getAttribute("aria-label");

  /** How close two pointer samples must be to count as the same point, in mm. */
  const MIN_POINT_STEP_MM = 0.05;

  /** How close a Pen click must land to the first point to close the line, in mm. */
  const CLOSE_DISTANCE_MM = 2;

  /** How far one keyboard crosshair step moves, in page millimetres. */
  const CROSSHAIR_STEP_MM = 1;
  const CROSSHAIR_FAR_STEP_MM = 10;

  /** How far the Eraser reaches at zoom 1, in page millimetres. */
  const ERASER_RADIUS_MM = 2;

  /** The crosshair's arm length, in page millimetres. */
  const CROSSHAIR_ARM_MM = 1.5;

  /**
   * How many points the Shape preview samples an ellipse at, and how many
   * sides its polygon has: `geometry.ts` draws 64 samples and
   * `DEFAULT_POLYGON_SIDES` sides, and the preview only has to agree with it.
   */
  const PREVIEW_ELLIPSE_SAMPLES = 64;
  const PREVIEW_POLYGON_SIDES = 6;

  /**
   * How far a Select press must travel before it moves the Layer, in screen
   * pixels (#766), so a press with a shaky hand only selects. It is measured
   * on screen, so neither the zoom nor the panel's size changes how far a
   * hand must go.
   */
  const DRAG_THRESHOLD_PX = 4;

  /**
   * How near, in screen pixels, a dragged Layer's edge or centre must come to a
   * guide line before it snaps to it, as the Maps editor's own threshold is.
   * Measured on screen, so a zoomed Cover feels the same.
   */
  const SNAP_THRESHOLD_PX = 8;

  /** The guide line's width, in screen pixels, drawn in the theme's primary ink. */
  const SNAP_GUIDE_PX = 1;

  /** A Shape drag is too small to keep when either side is under this, in mm. */
  const MIN_SHAPE_SIZE_MM = 1;

  /**
   * A Cover Label's bend handle (#751), in page millimetres: the radius of the
   * circle the pointer grips, and the smallest bend that is not snapped back
   * to straight, which mirrors `BEND_SNAP_MM` in `maps.ts`.
   */
  const BEND_HANDLE_RADIUS_MM = 2;
  const BEND_SNAP_MM = 0.5;

  /**
   * A transform handle's size and hit target (#795), in screen pixels: a 9 px
   * square inside a 24 px target is easy to see and, with a mouse, easy to
   * grab. A finger needs more room, so a coarse pointer draws a larger square
   * and gives it a 44 px target. The turn handle is a circle on a stalk above
   * the box's top edge. A grip the pointer rests on grows, so the one a press
   * would take stands out.
   */
  const HANDLE_PX = 9;
  const HANDLE_HIT_PX = 24;
  const TURN_HANDLE_PX = 12;
  const TURN_STALK_PX = 20;
  const COARSE_HANDLE_PX = 13;
  const COARSE_HANDLE_HIT_PX = 44;
  const COARSE_TURN_HANDLE_PX = 18;
  const COARSE_TURN_STALK_PX = 26;
  const HOVER_GROW = 1.4;

  /** The padlock badge a locked Layer's box carries (#795), in screen pixels. */
  const LOCK_BADGE_PX = 14;

  /**
   * The readout chip and the Shift turn's tick ring (#795), in screen pixels, so
   * both keep their size at every zoom. The chip sits just down and right of the
   * pointer; its text is drawn at a small size, and each glyph is taken as
   * `CHIP_ADVANCE` of that size because the surface does not measure text. The
   * ticks stand a few pixels outside the box's corners.
   */
  const CHIP_FONT_PX = 12;
  const CHIP_PAD_X_PX = 6;
  const CHIP_PAD_Y_PX = 4;
  const CHIP_GAP_PX = 14;
  const CHIP_RADIUS_PX = 3;
  const CHIP_ADVANCE = 0.6;
  const TURN_TICK_PX = 5;
  const TURN_TICK_GAP_PX = 8;

  /**
   * How the handle maths turns and grows a box (#795), mirroring `geometry.ts`
   * so the surface's preview obeys the rules the controller writes: a turn
   * within 2° of a right angle sticks to it, Shift snaps to 15° steps, and a
   * side never reaches zero.
   */
  const RIGHT_ANGLE_STICK_DEGREES = 2;
  const TURN_SNAP_DEGREES = 15;
  const MIN_TRANSFORM_SIZE_MM = 0.01;

  /** The turn steps a Shift turn marks, from the box's upright round one circle (#795). */
  const TURN_STEPS = Array.from(
    { length: 360 / TURN_SNAP_DEGREES },
    (_step, index) => index * TURN_SNAP_DEGREES
  );

  /** The cursor the turn handle shows: no browser has a rotate arrow of its own. */
  const TURN_CURSOR = "grab";

  /**
   * The resize cursor a grip takes, by the direction it points on screen, in
   * 45° steps from due east. The box's turn carries a corner's arrow round with
   * it, so a turned Layer still shows the cursor a drag would follow.
   */
  const RESIZE_CURSORS = [
    "e-resize",
    "nwse-resize",
    "s-resize",
    "nesw-resize",
    "w-resize",
    "nwse-resize",
    "n-resize",
    "nesw-resize",
  ];

  /** The box's four corners: the handle each names, and its signs from the centre. */
  const CORNER_HANDLES: Array<[string, number, number]> = [
    ["nw", -1, -1],
    ["ne", 1, -1],
    ["se", 1, 1],
    ["sw", -1, 1],
  ];

  /** A Shape's four side midpoints (#796): the handle each names, and its signs from the centre. */
  const SIDE_HANDLES: Array<[string, number, number]> = [
    ["n", 0, -1],
    ["e", 1, 0],
    ["s", 0, 1],
    ["w", -1, 0],
  ];

  /**
   * A Cover Label's two side midpoints (#796): the left and the right alone.
   * The top and bottom middles stay empty, so the bend handle at the label's
   * middle never shares its place with a transform grip.
   */
  const LABEL_SIDE_HANDLES: Array<[string, number, number]> = [
    ["e", 1, 0],
    ["w", -1, 0],
  ];

  /** The characters a definitions id may hold, so a scene cannot write an attribute of its own. */
  const FILTER_ID = /^[A-Za-z0-9_-]+$/;

  /**
   * The Clip Path that keeps the drawing inside the page, as an export crops
   * it: the view pans and zooms past the page edge, and art beyond it would
   * show here yet never reach the picture. Overlays, handles, and the live
   * stroke sit outside it, so the author still sees what the hand is doing.
   */
  const PAGE_CLIP_ID = "cover-page-clip";

  /**
   * How hard one wheel notch zooms (#777): a 100-pixel notch multiplies the
   * zoom by about 1.22, near the 1.25 a zoom Command steps by. The most one
   * event may zoom by is capped, so a fling cannot jump the view.
   */
  const WHEEL_ZOOM_RATE = 0.002;
  /** The smallest change in finger spread, as a ratio, that zooms: smaller is a pan's jitter. */
  const PINCH_ZOOM_EPSILON = 0.01;
  /** How far, as a ratio, two fingers must spread or close from their landing before they zoom. */
  const PINCH_START = 0.08;
  const MAX_WHEEL_FACTOR = 2;
  /** What one line of a wheel that counts lines rather than pixels is worth, in pixels. */
  const WHEEL_LINE_PX = 16;
  /** A pan shorter than this on both axes, in page millimetres, is no pan at all. */
  const PAN_EPSILON_MM = 1e-6;

  /** The Shape tools, which draw an exact Shape by dragging (#747). */
  const SHAPE_KINDS: readonly string[] = ["ellipse", "rectangle", "polygon"];

  /** The preview rectangle's four corners, as their signs from the box's centre. */
  const PREVIEW_CORNER_SIGNS: StagePoint[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  /** The scene the controller last sent, or null before the first one. */
  let scene: SurfaceScene | null = null;
  /** The stroke in progress, or null. */
  let drawing: Drawing | null = null;
  /** The Pen line in progress, or null. */
  let penDraft: PenDraft | null = null;
  /** The keyboard crosshair, in page millimetres, or null when the Pen, the Bucket, and the Area tool are all inactive. */
  let crosshair: StagePoint | null = null;
  /** Where the pointer last hovered with the Pen, for the draft's preview segment. */
  let penPointer: StagePoint | null = null;
  /** The Eraser drag in progress, or null. */
  let erasing: Drawing | null = null;
  /** The Shape drag in progress, or null. */
  let shapeDraft: ShapeDraft | null = null;
  /** The Select drag in progress, or null. */
  let moveDrag: MoveDrag | null = null;
  /**
   * A finished Select drag the controller has not answered yet, or null. Its
   * preview stays until the next scene arrives, so the Layer never jumps
   * back to its start between the release and the controller's redraw; the
   * controller answers every move with a scene, a refused one included.
   */
  let pendingMove: PendingMove | null = null;
  /**
   * The bend handle drag in progress, or null (#751): the label whose curve is
   * being shaped and the bend the pointer asks for right now.
   */
  let bendDrag: BendDrag | null = null;
  /**
   * A finished bend drag the controller has not answered yet, or null. Its
   * preview stays until the next scene, as a move's does, so the curve never
   * jumps back between the release and the controller's redraw.
   */
  let pendingBend: PendingBend | null = null;
  /**
   * The transform handle drag in progress, or null (#795): the Layer, the
   * handle the pointer grips, where the press landed, and the box the drag asks
   * for right now. The surface previews the box and the Layer's own art while
   * the drag lasts, and tells the controller once, on release.
   */
  let transformDrag: TransformDrag | null = null;
  /**
   * A finished transform drag the controller has not answered yet, or null.
   * Its preview stays until the next scene, as a move's does, so the Layer
   * never jumps back between the release and the controller's redraw.
   */
  let pendingTransform: PendingTransform | null = null;
  /**
   * The on-stage text box a Cover Label is being written in (#800), or null:
   * the label's id, the textarea, and the text it opened with.
   */
  let labelEdit: LabelEdit | null = null;
  /**
   * A label whose committed text the controller has not answered yet, or null.
   * Its ink stays hidden until the next scene, so the old text never flashes back.
   */
  let pendingLabelText: string | null = null;
  /**
   * The grip the pointer rests on (#795), the Layer and handle it names, or
   * null. That grip fills and grows, so the author sees the one a press would
   * take. A touch screen has no hover, so nothing rests and no grip grows.
   */
  let hoverGrip: HoverGrip | null = null;

  /**
   * The pinch-and-twist gesture in progress (#796): the two fingers, the
   * selected Layer they size and turn, the box it started from and the one
   * the fingers ask for right now, and the distance, angle, and midpoint the
   * gesture started from. The preview reuses the handle drag's own path, and
   * the controller hears once, on release. A null `moved` drag never shaped
   * anything, so its release posts nothing.
   */
  let pinchDrag: PinchDrag | null = null;
  /**
   * The first finger of what may become a pinch (#796): its pointer id and the
   * selected, unlocked Layer with handles it landed on. The second finger
   * landing turns the pair into a pinch; anything else turns it into a pan.
   */
  let pinchCandidate: PinchCandidate | null = null;

  /**
   * The pan gesture in progress, or null (#777): the pointers it follows,
   * where their average sat when its last step was measured, and how far it
   * has slid the view so far, in page millimetres. The surface slides its own
   * view while the drag lasts and tells the controller once, on release: a
   * round-trip per pointermove rebuilt and redrew the whole scene sixty times
   * a second, which a large scene could not keep up with. A pan never draws and
   * never edits, so it holds no draft of its own.
   */
  let panDrag: PanDrag | null = null;
  /**
   * The pans sent to the controller that no scene has answered yet, oldest
   * first. The view keeps showing them, so a release never snaps back for the
   * one round-trip it takes the controller's pan to catch up. The controller
   * answers every pan with a scene whose pan moved, so each such scene settles
   * the oldest.
   */
  const unansweredPans: StagePoint[] = [];
  /** Whether Space is held, which turns every press into a pan (#777). */
  let spacePan = false;
  /**
   * Where each pointer down on the surface sits, by pointer id (#777), so a
   * two-finger pan follows the average of its two fingers, and a finger that
   * lands while a mouse or a stylus is down is not mistaken for one.
   */
  const pointerClients = new Map<number, PointerPlace>();

  /** The rendered svg, which React keeps across draws. */
  function svgElement(): SVGSVGElement | null {
    const svg = surface.querySelector("svg");
    return svg instanceof SVGSVGElement ? svg : null;
  }

  function isNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  function isShapeKind(value: unknown): value is ShapeKind {
    return typeof value === "string" && SHAPE_KINDS.includes(value);
  }

  /**
   * The tool the author picked, or Select when the controller sent one this
   * surface does not know: a surface drawn with a stale tool beats one drawn
   * with none.
   */
  function readTool(raw: unknown): StageTool {
    if (
      raw === "hand" ||
      raw === "pencil" ||
      raw === "pen" ||
      raw === "bucket" ||
      raw === "area" ||
      raw === "eraser" ||
      raw === "insert" ||
      raw === "text"
    ) {
      return raw;
    }
    if (isShapeKind(raw)) return raw;
    return "select";
  }

  /** A number for SVG, with two decimals at most. */
  function n(value: number): string {
    return String(Math.round(value * 100) / 100);
  }

  /** Whether a shape is text rather than a path. */
  function isTextShape(shape: SurfaceShape): shape is SurfaceTextShape {
    return typeof (shape as SurfaceTextShape).text === "string";
  }

  /** Whether a shape is a Layer's export markup rather than a path or text (#1113). */
  function isMarkupShape(shape: SurfaceShape): shape is MarkupShape {
    return (shape as MarkupShape).kind === "markup";
  }

  /**
   * Reads the baseline a piece of text follows, or null when it follows none.
   * Its id has to be as safe as a definitions id, because the text names it in
   * an href, and it needs a path lines can follow.
   */
  function readTextPath(raw: unknown): TextPathShape | null {
    if (typeof raw !== "object" || raw === null) return null;
    const path = raw as Record<string, unknown>;
    if (typeof path.id !== "string" || !FILTER_ID.test(path.id)) return null;
    if (typeof path.d !== "string" || path.d === "") return null;
    return { id: path.id, d: path.d };
  }

  /**
   * Reads the halo behind a piece of text, or null when it draws none: no
   * colour or no width is no halo, not an invisible stroke.
   */
  function readTextHalo(raw: unknown): TextHalo | null {
    if (typeof raw !== "object" || raw === null) return null;
    const halo = raw as Record<string, unknown>;
    if (typeof halo.color !== "string" || halo.color === "") return null;
    if (!isNumber(halo.width) || halo.width <= 0) return null;
    return { color: halo.color, width: halo.width };
  }

  /**
   * Reads one piece of text, or null when it cannot be drawn: one with no
   * place, no height, or no colour would paint an invisible nothing. The font
   * arrives with the shape, so the surface draws the face an export does rather
   * than whatever the renderer defaults to, and the baseline it follows travels
   * with it too, so a label reads along its own curve.
   */
  function readTextShape(shape: Record<string, unknown>): SurfaceTextShape | null {
    if (!isNumber(shape.x) || !isNumber(shape.y)) return null;
    if (!isNumber(shape.size) || shape.size <= 0) return null;
    if (typeof shape.fill !== "string") return null;
    const anchor =
      shape.anchor === "start" || shape.anchor === "middle" || shape.anchor === "end"
        ? shape.anchor
        : "start";
    const path = readTextPath(shape.path);
    const halo = readTextHalo(shape.halo);
    return {
      text: String(shape.text),
      x: shape.x,
      y: shape.y,
      size: shape.size,
      fill: shape.fill,
      ...(typeof shape.font === "string" && shape.font !== "" ? { font: shape.font } : {}),
      ...(isNumber(shape.letterSpacing) ? { letterSpacing: shape.letterSpacing } : {}),
      ...(path === null ? {} : { path }),
      ...(halo === null ? {} : { halo }),
      anchor,
      ...(typeof shape.transform === "string" ? { transform: shape.transform } : {}),
      ...(shape.placeholder === true ? { placeholder: true as const } : {}),
      ...(isNumber(shape.opacity) && shape.opacity >= 0 && shape.opacity < 1
        ? { opacity: shape.opacity }
        : {}),
      // A multi-line label's lines (#800), drawn one under the other.
      ...(Array.isArray(shape.lines) &&
      shape.lines.length > 0 &&
      shape.lines.every((line) => typeof line === "string") &&
      isNumber(shape.lineHeight) &&
      shape.lineHeight > 0
        ? { lines: shape.lines as string[], lineHeight: shape.lineHeight }
        : {}),
      ...(typeof shape.style === "string" && shape.style !== "" ? { style: shape.style } : {}),
    };
  }

  /**
   * Reads one Layer's export markup (#1113), or null when it cannot be drawn:
   * no markup, or no scale to bring its doc px into page millimetres, would
   * paint nothing or paint it at the wrong size. An offset only counts when it
   * is a pair of finite numbers; a malformed one leaves the markup where it
   * was written.
   */
  function readMarkupShape(shape: Record<string, unknown>): MarkupShape | null {
    if (typeof shape.svg !== "string" || shape.svg === "") return null;
    if (!isNumber(shape.scale) || shape.scale <= 0) return null;
    const raw = shape.offset;
    const offset =
      Array.isArray(raw) && raw.length === 2 && raw.every(isNumber)
        ? ([raw[0], raw[1]] as [number, number])
        : undefined;
    return {
      kind: "markup",
      svg: shape.svg,
      scale: shape.scale,
      ...(offset === undefined ? {} : { offset }),
    };
  }

  /**
   * Reads one render primitive, or null when it has no path, text, or markup to
   * draw. A path without a usable stroke colour is a fill; without a usable fill,
   * a stroke. The controller sends every path's width, so one without it is
   * malformed, and its `fillRule` only when the fill has to cut holes in itself.
   */
  function readShape(raw: unknown): SurfaceShape | null {
    if (typeof raw !== "object" || raw === null) return null;
    const shape = raw as Record<string, unknown>;
    if (typeof shape.text === "string") return readTextShape(shape);
    if (shape.kind === "markup") return readMarkupShape(shape);
    if (typeof shape.d !== "string" || shape.d === "") return null;
    if (!isNumber(shape.strokeWidth) || shape.strokeWidth < 0) return null;
    return {
      d: shape.d,
      stroke: typeof shape.stroke === "string" ? shape.stroke : null,
      strokeWidth: shape.strokeWidth,
      dash: typeof shape.dash === "string" ? shape.dash : null,
      fill: typeof shape.fill === "string" ? shape.fill : null,
      ...(shape.fillRule === "evenodd" ? { fillRule: "evenodd" as const } : {}),
      opacity: isNumber(shape.opacity) ? Math.max(0, Math.min(1, shape.opacity)) : 1,
      ...(typeof shape.transform === "string" ? { transform: shape.transform } : {}),
      // A Clip Path id is only as safe as a definitions id, so it takes the same check.
      ...(typeof shape.clip === "string" && FILTER_ID.test(shape.clip) ? { clip: shape.clip } : {}),
      // A hit-only path marks where its Layer can be picked; it paints no ink.
      ...(shape.hitOnly === true ? { hitOnly: true as const } : {}),
    };
  }

  /**
   * Reads the Pen draft label's two forms; an unreadable one leaves both empty,
   * which keeps the surface unnamed instead of falling back to English.
   */
  function readLabel(raw: unknown): PenDraftLabel {
    const label = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      one: typeof label.one === "string" ? label.one : "",
      other: typeof label.other === "string" ? label.other : "",
    };
  }

  /**
   * Reads the transform drag's readout templates (#795, #796); an unreadable
   * one leaves each empty, which draws no chip instead of falling back to
   * English. A scene with no label template draws no chip for a label drag
   * rather than a wrong one.
   */
  function readReadout(raw: unknown): TransformReadout {
    const readout = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      size: typeof readout.size === "string" ? readout.size : "",
      angle: typeof readout.angle === "string" ? readout.angle : "",
      shape: typeof readout.shape === "string" ? readout.shape : "",
      label: typeof readout.label === "string" ? readout.label : "",
    };
  }

  /**
   * Reads the SVG definitions the shapes reference, joined into the one
   * `<defs>` body the surface draws (#750): the controller writes them exactly
   * as the exported SVG does, so the surface and the export share one
   * definition of every gradient, pattern, Clip Path, and filter.
   */
  function readDefs(raw: unknown): string {
    if (!Array.isArray(raw)) return "";
    return raw.filter((entry) => typeof entry === "string" && entry !== "").join("");
  }

  /**
   * Reads a Cover Label's baseline fields (#751), or null when it carries none
   * or they are malformed: a handle with no known curve to sit on would be a
   * grip that shapes nothing.
   */
  function readLabelLayout(raw: unknown): FrameLabelLayout | null {
    if (typeof raw !== "object" || raw === null) return null;
    const label = raw as Record<string, unknown>;
    if (!isNumber(label.x) || !isNumber(label.y) || !isNumber(label.rotation)) return null;
    if (!isNumber(label.width) || label.width <= 0) return null;
    if (!isNumber(label.bend)) return null;
    // The text box's type (#800): a field the scene leaves out falls back to
    // one plain, centred line, so the bend handle and the box still work.
    const size = isNumber(label.size) && label.size > 0 ? label.size : 1;
    return {
      x: label.x,
      y: label.y,
      rotation: label.rotation,
      width: label.width,
      bend: label.bend,
      text: typeof label.text === "string" ? label.text : "",
      lines: isNumber(label.lines) && label.lines >= 1 ? Math.floor(label.lines) : 1,
      sizing: label.sizing === "auto" ? "auto" : "fixed",
      font: typeof label.font === "string" ? label.font : "",
      fill: typeof label.fill === "string" ? label.fill : "currentColor",
      size,
      letterSpacing: isNumber(label.letterSpacing) ? label.letterSpacing : 0,
      lineHeight:
        isNumber(label.lineHeight) && label.lineHeight > 0 ? label.lineHeight : size * 1.2,
      ascent: isNumber(label.ascent) && label.ascent > 0 ? label.ascent : 0.8,
      descent: isNumber(label.descent) && label.descent >= 0 ? label.descent : 0.2,
      // A Cover Label's own alignment and type (#1113).
      align: label.align === "left" || label.align === "right" ? label.align : "center",
      weight: label.weight === "bold" ? "bold" : "normal",
      italic: label.italic === true,
    };
  }

  /**
   * Reads the on-stage text box's strings (#800); an unreadable one is empty,
   * so the box goes unnamed rather than named in English.
   */
  function readLabelEditor(raw: unknown): LabelEditorStrings {
    const strings = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
      label: typeof strings.label === "string" ? strings.label : "",
      placeholder: typeof strings.placeholder === "string" ? strings.placeholder : "",
    };
  }

  /**
   * Reads the box a selected Layer's transform handles sit on (#795), or
   * null when it carries none or is malformed: a handle with no box to sit on
   * would grip nothing, and a handle set this surface does not know would draw
   * the wrong grips. `minSize` is the smallest size the controller keeps; a
   * scene without one lets the drag reach the handle maths' own floor.
   */
  function readTransform(raw: unknown): SurfaceTransform | null {
    if (typeof raw !== "object" || raw === null) return null;
    const transform = raw as Record<string, unknown>;
    const handles = transform.handles;
    if (handles !== "corners" && handles !== "all" && handles !== "label") return null;
    if (typeof transform.box !== "object" || transform.box === null) return null;
    const box = transform.box as Record<string, unknown>;
    if (!isNumber(box.x) || !isNumber(box.y)) return null;
    if (!isNumber(box.width) || box.width <= 0) return null;
    if (!isNumber(box.height) || box.height <= 0) return null;
    if (!isNumber(box.rotation)) return null;
    return {
      box: { x: box.x, y: box.y, width: box.width, height: box.height, rotation: box.rotation },
      handles,
      ...(isNumber(transform.minSize) && transform.minSize > 0
        ? { minSize: transform.minSize }
        : {}),
    };
  }

  /**
   * Reads the box a Layer draws in, or null when it carries none or a
   * malformed one: a negative side is no box, and a box with no extent on
   * either axis would pull a drag onto a line nothing is drawn on.
   */
  function readBounds(raw: unknown): SnapBox | null {
    if (typeof raw !== "object" || raw === null) return null;
    const box = raw as Record<string, unknown>;
    if (!isNumber(box.x) || !isNumber(box.y)) return null;
    if (!isNumber(box.width) || !isNumber(box.height)) return null;
    if (box.width < 0 || box.height < 0) return null;
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  }

  /**
   * Reads one scene message, or null when it is malformed and must be dropped.
   * A message needs a positive page size; everything else falls back to a
   * usable default, because a surface with no picture is worse than one drawn
   * with the previous tool or view.
   */
  function readScene(data: unknown): SurfaceScene | null {
    if (typeof data !== "object" || data === null) return null;
    const message = data as Record<string, unknown>;
    if (message.kind !== "scene") return null;
    if (!isNumber(message.widthMm) || message.widthMm <= 0) return null;
    if (!isNumber(message.heightMm) || message.heightMm <= 0) return null;

    const elements: SurfaceElement[] = [];
    if (Array.isArray(message.elements)) {
      for (const raw of message.elements) {
        if (typeof raw !== "object" || raw === null) continue;
        const element = raw as Record<string, unknown>;
        if (typeof element.id !== "string" || !Array.isArray(element.shapes)) continue;
        const shapes: SurfaceShape[] = [];
        for (const rawShape of element.shapes) {
          const shape = readShape(rawShape);
          if (shape !== null) shapes.push(shape);
        }
        const label = readLabelLayout(element.label);
        const transform = readTransform(element.transform);
        const bounds = readBounds(element.bounds);
        elements.push({
          id: element.id,
          shapes,
          filter:
            typeof element.filter === "string" && FILTER_ID.test(element.filter)
              ? element.filter
              : null,
          hidden: element.hidden === true,
          locked: element.locked === true,
          selected: element.selected === true,
          // A locked Layer never moves, whatever else the scene says.
          movable: element.movable === true && element.locked !== true,
          ...(bounds === null ? {} : { bounds }),
          ...(label === null ? {} : { label }),
          ...(transform === null ? {} : { transform }),
        });
      }
    }

    return {
      kind: "scene",
      widthMm: message.widthMm,
      heightMm: message.heightMm,
      background: typeof message.background === "string" ? message.background : "transparent",
      elements,
      defs: readDefs(message.defs),
      tool: readTool(message.tool),
      zoom: isNumber(message.zoom) && message.zoom > 0 ? message.zoom : 1,
      panX: isNumber(message.panX) ? message.panX : 0,
      panY: isNumber(message.panY) ? message.panY : 0,
      // The controller sends the label in the app's language; the surface
      // picks the plural form and fills in the count alone.
      penLabel: readLabel(message.penLabel),
      // The chip's size and angle text arrive the same way (#795).
      readout: readReadout(message.readout),
      labelEditor: readLabelEditor(message.labelEditor),
      ...(typeof message.editLabel === "string" && message.editLabel !== ""
        ? { editLabel: message.editLabel }
        : {}),
    };
  }

  /**
   * How far the surface's own pans slide the view past the controller's pan:
   * the drag in progress plus every pan the controller has not answered yet.
   */
  function localPan(): StagePoint {
    let x = panDrag === null ? 0 : panDrag.offset[0];
    let y = panDrag === null ? 0 : panDrag.offset[1];
    for (const [dx, dy] of unansweredPans) {
      x += dx;
      y += dy;
    }
    return [x, y];
  }

  /**
   * The page rectangle the view shows, in page millimetres: zoom crops around
   * the page's centre, and pan slides the page under the view.
   */
  function viewRect(current: SurfaceScene) {
    const width = current.widthMm / current.zoom;
    const height = current.heightMm / current.zoom;
    const [slideX, slideY] = localPan();
    return {
      x: (current.widthMm - width) / 2 + current.panX + slideX,
      y: (current.heightMm - height) / 2 + current.panY + slideY,
      width,
      height,
    };
  }

  /**
   * A polyline through `points`, for the live stroke. The controller answers
   * with the smoothed spline, so this only has to show where the hand went.
   */
  function polyline(points: readonly StagePoint[]): string {
    if (points.length === 0) return "";
    let d = `M ${n(points[0][0])} ${n(points[0][1])}`;
    for (let index = 1; index < points.length; index += 1) {
      d += ` L ${n(points[index][0])} ${n(points[index][1])}`;
    }
    return d;
  }

  /** Whether two page points are within the close distance of each other. */
  function near(a: StagePoint, b: StagePoint): boolean {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) <= CLOSE_DISTANCE_MM;
  }

  /**
   * The Pen draft plus the segment to where the next point would land: the
   * pointer when it hovers, the keyboard crosshair otherwise.
   */
  function penDraftPath(): string {
    if (penDraft === null) return "";
    const points = [...penDraft.points];
    const preview = penPointer ?? crosshair;
    if (preview !== null && !near(preview, points[points.length - 1])) points.push(preview);
    return polyline(points);
  }

  /** The keyboard crosshair: a small plus at the next point's place. */
  function crosshairPath(): string {
    if (crosshair === null) return "";
    const [x, y] = crosshair;
    return `M ${n(x - CROSSHAIR_ARM_MM)} ${n(y)} L ${n(x + CROSSHAIR_ARM_MM)} ${n(y)} M ${n(
      x
    )} ${n(y - CROSSHAIR_ARM_MM)} L ${n(x)} ${n(y + CROSSHAIR_ARM_MM)}`;
  }

  /**
   * The box a Shape drag makes, mirroring `shapeFromCorners` in `geometry.ts`:
   * the drag's two corners, or with Shift a square on the longer side, growing
   * the way the drag went.
   */
  function shapeBox(
    start: StagePoint,
    end: StagePoint,
    constrain: boolean
  ): { cx: number; cy: number; width: number; height: number } {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    const width = constrain ? side : Math.abs(dx);
    const height = constrain ? side : Math.abs(dy);
    return {
      cx: constrain ? start[0] + (dx < 0 ? -width : width) / 2 : start[0] + dx / 2,
      cy: constrain ? start[1] + (dy < 0 ? -height : height) / 2 : start[1] + dy / 2,
      width,
      height,
    };
  }

  /**
   * The outline the Shape drag would draw, as one closed path: the ellipse, the
   * rectangle, or a six-sided polygon inscribed in its box, unrotated and with
   * square corners, which is what the controller's `shapeOutline` starts from.
   * The box maths mirrors `shapeFromCorners`; the controller builds the Shape
   * itself, so this only shows where its ink will land.
   */
  function shapePreviewPath(): string {
    if (shapeDraft === null) return "";
    const { kind, start, end, constrain } = shapeDraft;
    const { cx, cy, width, height } = shapeBox(start, end, constrain);
    if (width <= 0 || height <= 0) return "";
    const radiusX = width / 2;
    const radiusY = height / 2;
    const points: StagePoint[] = [];
    if (kind === "rectangle") {
      for (const [signX, signY] of PREVIEW_CORNER_SIGNS) {
        points.push([cx + signX * radiusX, cy + signY * radiusY]);
      }
    } else {
      const sides = kind === "ellipse" ? PREVIEW_ELLIPSE_SAMPLES : PREVIEW_POLYGON_SIDES;
      for (let index = 0; index < sides; index += 1) {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / sides;
        points.push([cx + radiusX * Math.cos(angle), cy + radiusY * Math.sin(angle)]);
      }
    }
    return `${polyline(points)} Z`;
  }

  /**
   * Gives the stage back the name the host gave it, or none when it gave none:
   * the Pen's draft name only stands in while a line is in progress.
   */
  function clearLabel(): void {
    if (hostLabel === null) surface.removeAttribute("aria-label");
    else surface.setAttribute("aria-label", hostLabel);
  }

  /**
   * The surface's accessible name while a Pen line is in progress, from the
   * localized label the controller sends with the scene: the plural form the
   * count selects, with the count filled in. The svg is `aria-hidden`, so this
   * is the only count a screen reader gets. A scene without a label leaves the
   * host's own name rather than falling back to English.
   */
  function updateLabel(): void {
    // Only the Pen names the surface: the Area tool adds points too, but its
    // outline is not a Pen line, and the host's name beats a wrong one.
    if (penDraft === null || scene === null || scene.tool !== "pen") {
      clearLabel();
      return;
    }
    const count = penDraft.points.length;
    const label = count === 1 ? scene.penLabel.one : scene.penLabel.other;
    if (label === "") {
      clearLabel();
      return;
    }
    surface.setAttribute("aria-label", label.replace("{{count}}", String(count)));
  }

  /** Drops every gesture in progress and the crosshair, on a tool change. */
  function resetGestures(): void {
    drawing = null;
    penDraft = null;
    penPointer = null;
    crosshair = null;
    erasing = null;
    shapeDraft = null;
    moveDrag = null;
    pendingMove = null;
    bendDrag = null;
    pendingBend = null;
    transformDrag = null;
    pendingTransform = null;
    pinchDrag = null;
    pinchCandidate = null;
    // The view a pan already slid stays where it is, so the controller hears of it.
    commitPan();
    panDrag = null;
  }

  /**
   * Keeps the keyboard crosshair at the page centre while the Pen, the Bucket,
   * or the Area tool is active: each aims with it, the Pen and the Area tool to
   * add a point and the Bucket to pour.
   */
  function syncCrosshair(): void {
    if (
      scene === null ||
      (scene.tool !== "pen" && scene.tool !== "bucket" && scene.tool !== "area")
    ) {
      crosshair = null;
      return;
    }
    if (crosshair === null) crosshair = [scene.widthMm / 2, scene.heightMm / 2];
  }

  /**
   * The nodes `shapes` draw, with each run of shapes that share a Clip Path
   * drawn inside one `<g clip-path="url(#…)">` (#750).
   *
   * The Clip Path belongs on the group, never on the shape: SVG applies a Clip
   * Path in the user space of the element that references it, so a scattered
   * shape's own `transform` would carry the clip off with the art it should
   * cut. The group has no transform, so the clip keeps the page millimetres the
   * controller wrote, and cuts whichever shape it holds.
   *
   * Each node is keyed by its shape's index, and each clip group by its first
   * shape's, so a redraw of the same shapes never remounts one.
   */
  function clippedArt(
    shapes: readonly SurfaceShape[],
    draw: (shape: SurfaceShape) => ReactNode
  ): ReactNode[] {
    const nodes: ReactNode[] = [];
    let run: ReactNode[] = [];
    let runStart = 0;
    let clip: string | undefined;
    const flush = () => {
      if (run.length === 0) return;
      if (clip === undefined) nodes.push(...run);
      else
        nodes.push(
          <g key={`clip-${runStart}`} clipPath={`url(#${clip})`}>
            {run}
          </g>
        );
      run = [];
    };
    for (const [index, shape] of shapes.entries()) {
      const next = isTextShape(shape) || isMarkupShape(shape) ? undefined : shape.clip;
      if (next !== clip) {
        flush();
        clip = next;
        runStart = index;
      }
      run.push(<Fragment key={`shape-${index}`}>{draw(shape)}</Fragment>);
    }
    flush();
    return nodes;
  }

  /**
   * The nodes one piece of text draws (#751): its halo first, when it has one,
   * and then the text itself. Both run along the baseline the shape carries, so
   * a label's halo follows the same curve its ink does, and both sit at the
   * shape's own point when it carries no baseline.
   */
  function textNodes(shape: SurfaceTextShape): ReactNode[] {
    const { lines, lineHeight } = shape;
    const content = (): ReactNode => {
      // A multi-line label (#800) draws a tspan per line, each centred on
      // the label's point and one line height below the one before.
      if (lines !== undefined && lineHeight !== undefined) {
        return lines.map((line, index) => (
          <tspan key={index} x={n(shape.x)} y={n(shape.y + index * lineHeight)}>
            {line}
          </tspan>
        ));
      }
      return shape.path === undefined ? (
        shape.text
      ) : (
        <textPath href={`#${shape.path.id}`} startOffset="50%">
          {shape.text}
        </textPath>
      );
    };
    // A text on a path starts where its textPath's startOffset puts it: Chromium
    // drops the textPath when the same <text> also carries an `x`, lays the run
    // out at the origin, and paints nothing (#751). So only a text drawn at a
    // point writes them.
    const point = shape.path === undefined ? n(shape.x) : undefined;
    const baseline = shape.path === undefined ? n(shape.y) : undefined;
    const node = (halo: TextHalo | undefined): ReactElement => (
      <text
        className="cover-line"
        x={point}
        y={baseline}
        fontSize={n(shape.size)}
        fontFamily={shape.font ?? undefined}
        letterSpacing={shape.letterSpacing === undefined ? undefined : n(shape.letterSpacing)}
        fill={halo === undefined ? shape.fill : "none"}
        stroke={halo === undefined ? undefined : halo.color}
        strokeWidth={halo === undefined ? undefined : n(halo.width)}
        strokeLinejoin={halo === undefined ? undefined : "round"}
        textAnchor={shape.anchor}
        transform={shape.transform ?? undefined}
        fontStyle={shape.placeholder === true ? "italic" : undefined}
        opacity={shape.opacity === undefined ? undefined : n(shape.opacity)}
        ref={styleAttribute(shape.style)}
      >
        {content()}
      </text>
    );
    if (shape.halo === undefined) return [<Fragment key="ink">{node(undefined)}</Fragment>];
    return [
      <Fragment key="halo">{node(shape.halo)}</Fragment>,
      <Fragment key="ink">{node(undefined)}</Fragment>,
    ];
  }

  /**
   * The paths, text, and markup one Layer draws, under the filter the scene
   * gave it (#750). The selection outline stays outside the filter, so it keeps
   * its crisp edge while the art fades.
   *
   * Markup has no hit path of its own: the controller sends a hit-only path
   * beside it, which is where the Layer is picked (#1113).
   */
  function elementArt(element: SurfaceElement): ReactNode {
    const art = [
      <Fragment key="hit">
        {clippedArt(
          element.shapes.filter((shape) => !isTextShape(shape) && !isMarkupShape(shape)),
          (shape) =>
            isTextShape(shape) || isMarkupShape(shape) ? null : (
              <path
                className="cover-hit"
                d={shape.d}
                fillRule={shape.fillRule ?? undefined}
                data-fill={shape.fill === null ? undefined : "true"}
                transform={shape.transform ?? undefined}
              />
            )
        )}
      </Fragment>,
      // The ink: every path the Layer paints, its text, and its markup. A
      // hit-only path, such as a label's baseline, is a target and never ink
      // of its own.
      <Fragment key="ink">
        {clippedArt(
          element.shapes.filter(
            (shape) => isTextShape(shape) || isMarkupShape(shape) || !shape.hitOnly
          ),
          (shape) => {
            if (isTextShape(shape)) return textNodes(shape);
            if (isMarkupShape(shape))
              return <MarkupArt svg={shape.svg} scale={shape.scale} offset={shape.offset} />;
            return (
              <path
                className="cover-line"
                d={shape.d}
                stroke={shape.stroke ?? "none"}
                strokeWidth={shape.stroke === null ? undefined : n(shape.strokeWidth)}
                fill={shape.fill ?? "none"}
                fillRule={shape.fillRule ?? undefined}
                strokeDasharray={shape.dash ?? undefined}
                opacity={shape.opacity === 1 ? undefined : n(shape.opacity)}
                transform={shape.transform ?? undefined}
              />
            );
          }
        )}
      </Fragment>,
    ];
    if (element.filter === null) return art;
    return <g filter={`url(#${element.filter})`}>{art}</g>;
  }

  /**
   * The shapes a selected Layer's highlight traces (#750): the paths it drew,
   * without the clipped shapes it scatters, which are content painted inside its
   * area rather than the outline that marks it. Shapes that draw the same path
   * trace one outline. Markup is traced by the hit-only path the controller
   * sends beside it, never by its own nodes (#1113).
   */
  function highlightShapes(element: SurfaceElement): Array<{ d: string; transform?: string }> {
    const seen = new Set<string>();
    const shapes: Array<{ d: string; transform?: string }> = [];
    for (const shape of element.shapes) {
      if (isTextShape(shape) || isMarkupShape(shape) || shape.clip !== undefined) continue;
      const traced = {
        d: shape.d,
        ...(shape.transform === undefined ? {} : { transform: shape.transform }),
      };
      const key = `${traced.transform ?? ""}\n${traced.d}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shapes.push(traced);
    }
    return shapes;
  }

  /**
   * The baseline a label of these fields and this bend draws, mirroring
   * `labelBaselinePath` in `maps.ts`: its chord's two ends, the quadratic's
   * control point, and its apex, the middle of the curve, where the bend handle
   * sits. A quadratic reaches only half way to its control point, so the
   * control sits twice the bend off the chord.
   */
  function bendGeometry(label: FrameLabelLayout, bend: number): BendGeometry {
    const angle = (label.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const half = label.width / 2;
    return {
      start: [label.x - half * cos, label.y - half * sin],
      control: [label.x + 2 * bend * sin, label.y - 2 * bend * cos],
      apex: [label.x + bend * sin, label.y - bend * cos],
      end: [label.x + half * cos, label.y + half * sin],
    };
  }

  /**
   * The bend a pointer at `point` asks for, mirroring `bendFromPoint` in
   * `maps.ts`: how far the point sits from the chord toward the label's top, in
   * page millimetres, rounded to a tenth of one, with anything under
   * `BEND_SNAP_MM` snapped straight.
   */
  function bendAt(label: FrameLabelLayout, point: StagePoint): number {
    const angle = (label.rotation * Math.PI) / 180;
    const dx = point[0] - label.x;
    const dy = point[1] - label.y;
    const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
    const rounded = Math.round(bend * 10) / 10;
    return Math.abs(rounded) < BEND_SNAP_MM ? 0 : rounded;
  }

  /** One quadratic baseline as an SVG path. */
  function quadraticPath(geometry: BendGeometry): string {
    const { start, control, end } = geometry;
    return `M ${n(start[0])} ${n(start[1])} Q ${n(control[0])} ${n(control[1])} ${n(end[0])} ${n(
      end[1]
    )}`;
  }

  /**
   * The selected label whose bend handle the surface shows, or null: one shown,
   * unlocked label, under the Select tool, since every other tool's press draws
   * a new thing rather than shaping the label under it.
   */
  function bendTarget(): SurfaceElement | null {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.label === undefined) return null;
    if (selected.hidden || selected.locked) return null;
    // Only a one-line label bends (#800), and one being written has no handle.
    if (selected.label.lines > 1 || isEditingLabel(selected.id)) return null;
    return selected;
  }

  /**
   * The bend a label draws with right now: the one a drag in progress previews,
   * or the one the controller has yet to answer for, else the one the scene holds.
   */
  function liveBend(element: SurfaceElement): number {
    if (bendDrag !== null && bendDrag.id === element.id) return bendDrag.bend;
    if (pendingBend !== null && pendingBend.id === element.id) return pendingBend.bend;
    return element.label === undefined ? 0 : element.label.bend;
  }

  /**
   * The bend handle a selected label draws (#751): a circle at the apex of
   * its baseline, which the pointer drags to bow or straighten the text. A drag
   * previews the curve it would draw, dashed, so the author sees the shape
   * before the whole drag reaches the controller as one message.
   *
   * It draws above the transform box (#796), so a press where the handle meets
   * a grip reaches the handle first and still bends.
   */
  function bendOverlay(): ReactNode {
    const target = bendTarget();
    if (target === null || target.label === undefined) return null;
    // The handle belongs to the box, and a move hides the box: only the Layer
    // follows the pointer until it is released.
    if (isDragging(target.id)) return null;
    const label = target.label;
    const bend = liveBend(target);
    const geometry = bendGeometry(label, bend);
    return (
      <g transform={dragTransform(target.id)}>
        {bend === label.bend ? null : (
          <path className="cover-bend-preview" d={quadraticPath(geometry)} />
        )}
        <circle
          className="cover-bend-handle"
          data-bend-handle={target.id}
          data-testid="cover-handle-bend"
          cx={n(geometry.apex[0])}
          cy={n(geometry.apex[1])}
          r={n(BEND_HANDLE_RADIUS_MM)}
        />
      </g>
    );
  }

  /**
   * How many screen pixels one page millimetre spans right now, or null when
   * this document cannot say (#795): a handle keeps its size on screen by being
   * drawn in as many of those millimetres as its pixel size asks for. The svg
   * fills the surface and fits the page into it with `meet`, so the tighter of
   * the surface's two ratios is the scale every page millimetre is drawn at. It
   * answers before the first draw has put an svg there, which a screen matrix
   * cannot; a document with no layout has neither.
   */
  function screenScale(): number | null {
    if (hooks && typeof hooks.pxPerMm === "function") {
      const scale = hooks.pxPerMm();
      return isNumber(scale) && scale > 0 ? scale : null;
    }
    if (scene === null) return null;
    const view = viewRect(scene);
    const scale = Math.min(surface.clientWidth / view.width, surface.clientHeight / view.height);
    return isNumber(scale) && scale > 0 ? scale : null;
  }

  /** Whether the pointer is a finger's, which needs larger handles (#795). */
  function isCoarsePointer(): boolean {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches === true
    );
  }

  /**
   * One handle's sizes in page millimetres at the current screen scale (#795):
   * what it draws, the wider target that catches a press on it, the turn grip's
   * diameter, and the stalk that lifts it off the box's top edge.
   */
  function handleSizes(scale: number) {
    const coarse = isCoarsePointer();
    return {
      drawn: (coarse ? COARSE_HANDLE_PX : HANDLE_PX) / scale,
      hit: (coarse ? COARSE_HANDLE_HIT_PX : HANDLE_HIT_PX) / scale,
      turn: (coarse ? COARSE_TURN_HANDLE_PX : TURN_HANDLE_PX) / scale,
      stalk: (coarse ? COARSE_TURN_STALK_PX : TURN_STALK_PX) / scale,
    };
  }

  /**
   * The resize cursor one grip takes (#795): the box's own turn added to the
   * grip's direction, taken to the nearest 45°.
   */
  function resizeCursor(rotation: number, signX: number, signY: number): string {
    const degrees = (Math.atan2(signY, signX) * 180) / Math.PI + rotation;
    const step = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
    return RESIZE_CURSORS[step];
  }

  /*
   * The handle maths (#795), mirrored from `transformBox` in `geometry.ts` so the
   * live preview agrees with what the controller writes. The parity test in
   * `surface.test.tsx` holds the two copies to the same results.
   */

  /** A turn inside one circle, in degrees. */
  function normalizeDegrees(degrees: number): number {
    return ((degrees % 360) + 360) % 360;
  }

  /** The shortest way round from one angle to another, in degrees, between -180 and 180. */
  function turnedBy(from: number, to: number): number {
    return ((to - from + 540) % 360) - 180;
  }

  /** The angle from a centre to a point, in degrees. */
  function angleAt(point: StagePoint, center: StagePoint): number {
    return (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
  }

  /**
   * The box a rotate-handle drag asks for: the angle the pointer sweeps about
   * the box's centre added to the turn it already had. With `snap` (Shift) the
   * turn lands on a 15° step; without it, a turn within 2° of a right angle
   * sticks to it. The centre and the size never change.
   */
  function turnBox(gesture: TransformGesture): ElementTransformBox {
    const { box } = gesture;
    const center: StagePoint = [box.x, box.y];
    let rotation = normalizeDegrees(
      box.rotation + turnedBy(angleAt(gesture.start, center), angleAt(gesture.point, center))
    );
    if (gesture.snap === true) {
      rotation = normalizeDegrees(Math.round(rotation / TURN_SNAP_DEGREES) * TURN_SNAP_DEGREES);
    } else {
      const right = Math.round(rotation / 90) * 90;
      if (Math.abs(turnedBy(rotation, right)) <= RIGHT_ANGLE_STICK_DEGREES) {
        rotation = normalizeDegrees(right);
      }
    }
    return { ...box, rotation };
  }

  /**
   * The box a corner or side drag asks for. The drag works in the box's own
   * turned frame, so a turned Layer's handles move along its sides. A corner
   * anchors the opposite corner, a side the opposite side, and Alt anchors the
   * centre. `aspect` keeps the box's proportions; a side handle always moves one
   * axis. A drag can never reach zero or cross over its anchor: the side it
   * grows stops at `minWidth`/`minHeight` instead of flipping.
   */
  function resizeBox(gesture: TransformGesture): ElementTransformBox {
    const { box, handle } = gesture;
    const angle = (box.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toLocal = (point: StagePoint): StagePoint => [
      (point[0] - box.x) * cos + (point[1] - box.y) * sin,
      -(point[0] - box.x) * sin + (point[1] - box.y) * cos,
    ];
    const signX = handle.includes("w") ? -1 : handle.includes("e") ? 1 : 0;
    const signY = handle.includes("n") ? -1 : handle.includes("s") ? 1 : 0;
    const halfWidth = Math.max(MIN_TRANSFORM_SIZE_MM, box.width) / 2;
    const halfHeight = Math.max(MIN_TRANSFORM_SIZE_MM, box.height) / 2;
    const startLocal = toLocal(gesture.start);
    const pointLocal = toLocal(gesture.point);
    // Where the grabbed corner, or the middle of the grabbed side, sits now.
    const grabbed: StagePoint = [signX * halfWidth, signY * halfHeight];
    const reached: StagePoint = [
      grabbed[0] + pointLocal[0] - startLocal[0],
      grabbed[1] + pointLocal[1] - startLocal[1],
    ];
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minWidth ?? MIN_TRANSFORM_SIZE_MM);
    const minHeight = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minHeight ?? MIN_TRANSFORM_SIZE_MM);
    const anchor: StagePoint = [-signX * halfWidth, -signY * halfHeight];
    // An axis no handle grips keeps the size it had.
    let width =
      signX === 0
        ? halfWidth * 2
        : Math.max(
            minWidth,
            gesture.fromCentre === true
              ? 2 * Math.abs(reached[0])
              : signX * (reached[0] - anchor[0])
          );
    let height =
      signY === 0
        ? halfHeight * 2
        : Math.max(
            minHeight,
            gesture.fromCentre === true
              ? 2 * Math.abs(reached[1])
              : signY * (reached[1] - anchor[1])
          );
    if (gesture.aspect === true) {
      // A side scales from the one axis it drags; a corner from whichever grew more.
      const widthScale = width / (halfWidth * 2);
      const heightScale = height / (halfHeight * 2);
      const scale =
        signX === 0 ? heightScale : signY === 0 ? widthScale : Math.max(widthScale, heightScale);
      width = halfWidth * 2 * scale;
      height = halfHeight * 2 * scale;
    }
    const center: StagePoint =
      gesture.fromCentre === true
        ? [0, 0]
        : [anchor[0] + (signX * width) / 2, anchor[1] + (signY * height) / 2];
    return {
      x: box.x + center[0] * cos - center[1] * sin,
      y: box.y + center[0] * sin + center[1] * cos,
      width,
      height,
      rotation: box.rotation,
    };
  }

  /**
   * The box one handle gesture draws (#795): a corner or side resized in the
   * box's own frame, or the whole box turned about its centre.
   */
  function transformBox(gesture: TransformGesture): ElementTransformBox {
    if (gesture.handle === "rotate") return turnBox(gesture);
    return resizeBox(gesture);
  }

  /**
   * The selected Layer whose transform handles the surface draws, or null: one
   * the controller gave a box, shown, under the Select tool, since every other
   * tool's press draws a new thing rather than sizing the one under it.
   */
  function transformTarget(): SurfaceElement | null {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.transform === undefined || selected.hidden) return null;
    // A label being written shows its text box instead of its grips (#800).
    if (isEditingLabel(selected.id)) return null;
    return selected;
  }

  /**
   * The box the handles sit on for one Layer (#795): the live box while its
   * drag runs or its preview holds, and the scene's own box otherwise.
   */
  function liveTransformBox(target: SurfaceElement): ElementTransformBox {
    if (target.transform === undefined) return { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
    if (transformDrag !== null && transformDrag.id === target.id) return transformDrag.box;
    // A pinch previews through the same box, so its overlay and art follow it.
    if (pinchDrag !== null && pinchDrag.id === target.id) return pinchDrag.box;
    if (pendingTransform !== null && pendingTransform.id === target.id) return pendingTransform.box;
    return target.transform.box;
  }

  /**
   * The padlock badge a locked Layer's box carries (#795): a small lock hung
   * on the box's top-left corner, sized from the screen scale so it stays
   * legible at every zoom. It marks the box rather than grips it, so it takes
   * no pointer.
   */
  function lockBadge(scale: number, x: number, y: number): ReactNode {
    const size = LOCK_BADGE_PX / scale;
    const width = size * 0.7;
    const height = size * 0.45;
    const shackle = size * 0.22;
    const top = y + shackle * 0.5;
    return (
      <g className="cover-transform-lock" data-transform-lock="true">
        <path
          className="cover-transform-lock-shackle"
          d={`M ${n(x - shackle)} ${n(top)} A ${n(shackle)} ${n(shackle)} 0 0 1 ${n(x + shackle)} ${n(top)}`}
        />
        <rect
          className="cover-transform-lock-body"
          x={n(x - width / 2)}
          y={n(top)}
          width={n(width)}
          height={n(height)}
          rx={n(size * 0.08)}
        />
      </g>
    );
  }

  /**
   * The box and handles a selected Layer's transform draws (#795, #796): its
   * box, turned with the Layer, a square grip on each corner, and on each
   * side's middle for a Shape, or on the left and right middles for a label,
   * and a round grip on a stalk above the top edge for turning it. Each grip
   * draws under a bigger invisible target, both sized from the screen scale, so
   * they keep their size on screen at every zoom and grow for a finger.
   *
   * The overlay is drawn over the Layers, so a press on a grip reaches it
   * before the Layer's own hit target under it. A locked Layer shows its
   * box dashed with a small padlock badge and no grips: it cannot be resized or
   * turned.
   */
  function transformOverlay(): ReactNode {
    const target = transformTarget();
    if (target === null || target.transform === undefined) return null;
    // A Select drag hides the box and its grips: they mark where the Layer
    // was, and only the Layer itself follows the pointer until release.
    if (isDragging(target.id)) return null;
    const box = liveTransformBox(target);
    const scale = screenScale();
    const sizes = scale === null ? null : handleSizes(scale);
    const halfWidth = box.width / 2;
    const halfHeight = box.height / 2;
    const locked = target.locked;
    const hovered = hoverGrip !== null && hoverGrip.id === target.id ? hoverGrip.handle : null;
    // Every handle shows at every zoom, however small the box is on screen; a
    // surface that cannot measure its screen draws none. A Shape adds its four
    // sides, and a label its left and right sides, never the top or the
    // bottom middle, where its bend handle lives.
    const corners = scale === null ? [] : CORNER_HANDLES;
    const full = sizes !== null && !locked && corners.length > 0;
    const sides = !full
      ? []
      : target.transform.handles === "all"
        ? SIDE_HANDLES
        : target.transform.handles === "label"
          ? LABEL_SIDE_HANDLES
          : [];
    const grips =
      sizes === null || locked
        ? []
        : // Sides first: the corners paint later, so where a finger-sized hit area
          // overlaps a side's, a press on the drawn corner takes the corner.
          [...sides, ...corners].map(([id, signX, signY]) => ({
            id,
            x: signX * halfWidth,
            y: signY * halfHeight,
            // The grip under the pointer grows, so the one a press would take stands out.
            drawn: hovered === id ? sizes.drawn * HOVER_GROW : sizes.drawn,
            hit: sizes.hit,
            // A label's box is often shorter than two finger-sized corners,
            // which would bury its side grips: there a corner reaches no further
            // than 60% of the box's height, so the middle of each side is the
            // side's, which a fixed width is dragged from (#800).
            hitHeight:
              target.transform?.handles === "label" && signY !== 0
                ? Math.min(sizes.hit, box.height * 0.6)
                : sizes.hit,
            cursor: resizeCursor(box.rotation, signX, signY),
            hovered: hovered === id,
          }));
    const turn =
      sizes === null || locked
        ? null
        : {
            y: -halfHeight - sizes.stalk,
            radius: (hovered === "rotate" ? sizes.turn * HOVER_GROW : sizes.turn) / 2,
            hit: sizes.hit / 2,
            hovered: hovered === "rotate",
          };
    const frame = `translate(${n(box.x)} ${n(box.y)})${
      box.rotation === 0 ? "" : ` rotate(${n(box.rotation)})`
    }`;
    return (
      <g
        className="cover-transform"
        data-transform={target.id}
        data-locked={locked ? "true" : undefined}
        transform={frame}
      >
        <rect
          className="cover-transform-box"
          data-testid="cover-selection"
          x={n(-halfWidth)}
          y={n(-halfHeight)}
          width={n(box.width)}
          height={n(box.height)}
        />
        {locked && scale !== null ? lockBadge(scale, -halfWidth, -halfHeight) : null}
        {turn === null ? null : (
          <>
            <path className="cover-transform-stalk" d={`M 0 ${n(-halfHeight)} L 0 ${n(turn.y)}`} />
            <circle
              className="cover-transform-handle"
              data-cover-handle="rotate"
              data-testid="cover-handle-rotate"
              data-hovered={turn.hovered ? "true" : undefined}
              cx="0"
              cy={n(turn.y)}
              r={n(turn.radius)}
            />
            <circle
              className="cover-transform-hit"
              data-cover-handle-hit="rotate"
              cx="0"
              cy={n(turn.y)}
              r={n(turn.hit)}
              style={{ cursor: TURN_CURSOR }}
            />
          </>
        )}
        {grips.map((grip) => (
          <rect
            key={grip.id}
            className="cover-transform-handle"
            data-cover-handle={grip.id}
            data-testid={`cover-handle-${grip.id}`}
            data-hovered={grip.hovered ? "true" : undefined}
            x={n(grip.x - grip.drawn / 2)}
            y={n(grip.y - grip.drawn / 2)}
            width={n(grip.drawn)}
            height={n(grip.drawn)}
          />
        ))}
        {grips.map((grip) => (
          <rect
            key={grip.id}
            className="cover-transform-hit"
            data-cover-handle-hit={grip.id}
            x={n(grip.x - grip.hit / 2)}
            y={n(grip.y - grip.hitHeight / 2)}
            width={n(grip.hit)}
            height={n(grip.hitHeight)}
            style={{ cursor: grip.cursor }}
          />
        ))}
      </g>
    );
  }

  /**
   * The dashed ghost of the box a resize started from (#795), so the author
   * compares the size the Layer had with the one the drag asks for. A turn
   * keeps the size it started with, so only a resize draws one, and it goes
   * with the drag when it ends.
   */
  function transformGhost(): ReactNode {
    const start =
      transformDrag !== null && transformDrag.moved && transformDrag.handle !== "rotate"
        ? transformDrag.startBox
        : pinchDrag !== null && pinchDrag.moved
          ? pinchDrag.startBox
          : null;
    if (start === null) return null;
    const startBox = start;
    const frame = `translate(${n(startBox.x)} ${n(startBox.y)})${
      startBox.rotation === 0 ? "" : ` rotate(${n(startBox.rotation)})`
    }`;
    return (
      <rect
        className="cover-transform-ghost"
        transform={frame}
        x={n(-startBox.width / 2)}
        y={n(-startBox.height / 2)}
        width={n(startBox.width)}
        height={n(startBox.height)}
      />
    );
  }

  /**
   * The tick ring a Shift turn draws (#795): one tick at every 15° step, so the
   * author sees where the snap will land. It sits a constant few pixels outside
   * the box's corners, and goes with the drag when it ends.
   */
  function transformTicks(): ReactNode {
    if (transformDrag === null || !transformDrag.moved) return null;
    if (transformDrag.handle !== "rotate" || !transformDrag.snap) return null;
    const scale = screenScale();
    if (scale === null) return null;
    const { box } = transformDrag;
    const outer = Math.hypot(box.width, box.height) / 2 + TURN_TICK_GAP_PX / scale;
    const inner = outer - TURN_TICK_PX / scale;
    return (
      <g className="cover-transform-ticks">
        {TURN_STEPS.map((degrees) => {
          // A turn reads clockwise from the box's own upright, so 0° points up.
          const angle = (degrees * Math.PI) / 180;
          const dx = Math.sin(angle);
          const dy = -Math.cos(angle);
          return (
            <line
              key={degrees}
              className="cover-transform-tick"
              x1={n(box.x + inner * dx)}
              y1={n(box.y + inner * dy)}
              x2={n(box.x + outer * dx)}
              y2={n(box.y + outer * dy)}
            />
          );
        })}
      </g>
    );
  }

  /** A readout value with one decimal at most, so `50.0 mm` reads `50 mm`. */
  function readoutNumber(value: number): string {
    return String(Math.round(value * 10) / 10);
  }

  /**
   * The chip that reads the drag's size in millimetres, or its angle in
   * degrees, just down and right of the pointer (#795, #796). Its text is the
   * localized template the scene carries: the turn's angle or a box's size
   * with its number filled in, a Shape's width and height, or a label's
   * cap size and width. A scene that carries none, or a surface that cannot
   * measure its screen, draws no chip rather than a wrong one.
   */
  function transformReadout(): ReactNode {
    // A pinch reads the same chip as a handle drag: it only ever resizes, so
    // it takes the size text at the fingers' midpoint, never the turn's angle.
    const active =
      transformDrag !== null && transformDrag.moved
        ? {
            box: transformDrag.box,
            handles: transformDrag.handles,
            handle: transformDrag.handle,
            point: transformDrag.point,
          }
        : pinchDrag !== null && pinchDrag.moved
          ? {
              box: pinchDrag.box,
              handles: pinchDrag.handles,
              handle: "pinch",
              point: pinchDrag.mid,
            }
          : null;
    if (active === null || scene === null) return null;
    const turning = active.handle === "rotate";
    const shape = active.handles === "all";
    const label = active.handles === "label";
    const template = turning
      ? scene.readout.angle
      : shape
        ? scene.readout.shape
        : label
          ? scene.readout.label
          : scene.readout.size;
    if (template === "") return null;
    const scale = screenScale();
    if (scale === null) return null;
    const text = template
      .replace("{{value}}", readoutNumber(turning ? active.box.rotation : active.box.width))
      .replace("{{width}}", readoutNumber(active.box.width))
      .replace("{{height}}", readoutNumber(active.box.height))
      .replace("{{size}}", readoutNumber(active.box.height));
    const font = CHIP_FONT_PX / scale;
    const padX = CHIP_PAD_X_PX / scale;
    const padY = CHIP_PAD_Y_PX / scale;
    // The surface does not measure a glyph, so a fixed advance keeps the chip's
    // background behind its text; the chip's font is the host's sans.
    const width = text.length * font * CHIP_ADVANCE + padX * 2;
    const height = font + padY * 2;
    const [x, y] = active.point;
    return (
      <g
        className="cover-readout"
        transform={`translate(${n(x + CHIP_GAP_PX / scale)} ${n(y + CHIP_GAP_PX / scale)})`}
      >
        <rect
          className="cover-readout-chip"
          width={n(width)}
          height={n(height)}
          rx={n(CHIP_RADIUS_PX / scale)}
        />
        <text
          className="cover-readout-text"
          x={n(padX)}
          y={n(padY + font * 0.8)}
          fontSize={n(font)}
        >
          {text}
        </text>
      </g>
    );
  }

  /**
   * Draws the current scene and any live stroke into the surface. The drawing
   * is `aria-hidden`: the host's Layers list is the drawing's accessible,
   * keyboard-operated view.
   */
  function draw(): void {
    const current = scene;
    const target = root;
    if (target === null) return;
    updateLabel();
    if (current === null) {
      flushSync(() => target.render(null));
      return;
    }
    const view = viewRect(current);
    // The Layer whose box marks it instead of a trace of its ink, if any.
    const outlined = transformTarget();
    const tree = (
      <svg
        viewBox={`${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}`}
        preserveAspectRatio="xMidYMid meet"
        data-tool={current.tool}
        data-panning={panDrag === null ? "false" : "true"}
        aria-hidden="true"
      >
        <rect
          data-testid="cover-page"
          x="0"
          y="0"
          width={n(current.widthMm)}
          height={n(current.heightMm)}
          fill={current.background}
        />
        <clipPath id={PAGE_CLIP_ID}>
          <rect x="0" y="0" width={n(current.widthMm)} height={n(current.heightMm)} />
        </clipPath>
        {current.defs === "" ? null : <SceneDefs markup={current.defs} />}
        <g clipPath={`url(#${PAGE_CLIP_ID})`}>
          {current.elements
            .filter((element) => !element.hidden && element.shapes.length > 0)
            .map((element) => (
              <g
                key={element.id}
                data-layer-id={element.id}
                data-selected={element.selected ? "true" : undefined}
                data-movable={element.movable ? "true" : undefined}
                data-dragging={isDragging(element.id) ? "true" : undefined}
                data-editing={isEditingLabel(element.id) ? "true" : undefined}
                transform={dragTransform(element.id)}
              >
                {elementArt(element)}
                {element.selected && element.id !== outlined?.id
                  ? highlightShapes(element).map((shape) => (
                      <path
                        key={`${shape.transform ?? ""}\n${shape.d}`}
                        className="cover-selection"
                        data-testid="cover-selection"
                        d={shape.d}
                        transform={shape.transform ?? undefined}
                      />
                    ))
                  : null}
              </g>
            ))}
        </g>
        {transformGhost()}
        {transformOverlay()}
        {bendOverlay()}
        {transformTicks()}
        {transformReadout()}
        {drawing === null ? null : <path className="cover-live" d={polyline(drawing.points)} />}
        {penDraft === null ? null : <path className="cover-live" d={penDraftPath()} />}
        {crosshair === null ? null : (
          <path className="cover-crosshair" data-testid="cover-crosshair" d={crosshairPath()} />
        )}
        {erasing === null ? null : <path className="cover-live" d={polyline(erasing.points)} />}
        {shapeDraft === null ? null : (
          <path className="cover-shape-preview" d={shapePreviewPath()} />
        )}
        {snapGuides()}
      </svg>
    );
    flushSync(() => target.render(tree));
    positionLabelEditor();
  }

  /**
   * The guide lines a Select drag draws, in page millimetres: the target lines
   * its edge or centre snapped to, spanning the page so the line reads as the
   * page's and not the Layer's. They belong to the gesture alone, so nothing
   * is stored and the next scene never draws one.
   */
  function snapGuides(): ReactNode {
    const drag = moveDrag;
    if (drag === null || !drag.moved || scene === null) return null;
    if (drag.guideX === null && drag.guideY === null) return null;
    const scale = screenScale();
    if (scale === null || scale <= 0) return null;
    const strokeWidth = n(SNAP_GUIDE_PX / scale);
    return (
      <g>
        {drag.guideX === null ? null : (
          <line
            className="cover-snap-guide"
            data-testid="cover-snap-guide"
            x1={n(drag.guideX)}
            y1={0}
            x2={n(drag.guideX)}
            y2={n(scene.heightMm)}
            strokeWidth={strokeWidth}
          />
        )}
        {drag.guideY === null ? null : (
          <line
            className="cover-snap-guide"
            data-testid="cover-snap-guide"
            x1={0}
            y1={n(drag.guideY)}
            x2={n(scene.widthMm)}
            y2={n(drag.guideY)}
            strokeWidth={strokeWidth}
          />
        )}
      </g>
    );
  }

  /**
   * Whether `id` is the Layer a Select drag is moving right now, past its
   * threshold.
   */
  function isDragging(id: string): boolean {
    return moveDrag !== null && moveDrag.moved && moveDrag.id === id;
  }

  /**
   * A number for an SVG transform's scale, with three decimals at most, as
   * `scene.ts` writes one.
   */
  function n3(value: number): string {
    return String(Math.round(value * 1000) / 1000);
  }

  /**
   * The SVG transform that previews a handle drag on a Layer's own group
   * (#795): the start box moved, turned, and scaled onto the live one, on each
   * axis, so a Shape's free resize previews exactly and the art sits inside the
   * box the drag draws.
   */
  function transformPreview(id: string): string | undefined {
    let preview: (PendingTransform | TransformDrag | PinchDrag) | null = null;
    if (transformDrag !== null && transformDrag.id === id) preview = transformDrag;
    else if (pinchDrag !== null && pinchDrag.id === id) preview = pinchDrag;
    else if (pendingTransform !== null && pendingTransform.id === id) preview = pendingTransform;
    if (preview === null) return undefined;
    // A label's side sets the width its text wraps at (#800): the box
    // previews it, and the text keeps its letters until the controller rewraps it.
    if (holdsArt(preview)) return undefined;
    const { startBox, box } = preview;
    const scaleX = startBox.width === 0 ? 1 : box.width / startBox.width;
    const scaleY = startBox.height === 0 ? 1 : box.height / startBox.height;
    const turn = box.rotation - startBox.rotation;
    const zoom =
      scaleX === scaleY
        ? scaleX === 1
          ? ""
          : ` scale(${n3(scaleX)})`
        : ` scale(${n3(scaleX)} ${n3(scaleY)})`;
    return `translate(${n(box.x)} ${n(box.y)})${
      turn === 0 ? "" : ` rotate(${n(turn)})`
    }${zoom} translate(${n(-startBox.x)} ${n(-startBox.y)})`;
  }

  /**
   * Whether a handle drag previews its box alone, leaving the Layer's art
   * where it was: a label's side, which wraps the text instead of
   * stretching it (#800).
   */
  function holdsArt(preview: { handle?: string; handles?: string; holdArt?: boolean }): boolean {
    if (preview.holdArt === true) return true;
    return preview.handles === "label" && LABEL_SIDE_HANDLES.some(([id]) => id === preview.handle);
  }

  /**
   * The cap size a label's handle drag or pinch asks for: its own, scaled
   * as its box's height was (#800), or none for a side, which keeps the size
   * and sets a fixed width instead.
   */
  function labelDragSize(
    id: string,
    handle: string,
    startBox: ElementTransformBox,
    box: ElementTransformBox
  ): { size?: number } {
    if (LABEL_SIDE_HANDLES.some(([side]) => side === handle)) return {};
    const element = scene === null ? undefined : scene.elements.find((one) => one.id === id);
    const size = element?.label?.size;
    if (size === undefined || !(startBox.height > 0)) return { size: box.height };
    return { size: (size * box.height) / startBox.height };
  }

  /**
   * The live offset a Select drag draws a Layer at, as an SVG translate, or
   * undefined when it sits where the scene put it. A finished drag keeps its
   * offset until the controller's next scene draws the Layer there itself. A
   * handle drag previews the Layer in its new box the same way (#795).
   */
  function dragTransform(id: string): string | undefined {
    const preview = transformPreview(id);
    if (preview !== undefined) return preview;
    let offset: StagePoint | null = null;
    if (isDragging(id) && moveDrag !== null) offset = moveDrag.offset;
    else if (pendingMove !== null && pendingMove.id === id) offset = pendingMove.offset;
    if (offset === null) return undefined;
    return `translate(${n(offset[0])} ${n(offset[1])})`;
  }

  /**
   * The Select drag's offset, its travel so far with Shift keeping only the
   * longer axis, so the Layer slides straight across or down.
   */
  function dragOffset(drag: MoveDrag): StagePoint {
    const [dx, dy] = drag.travel;
    if (!drag.constrain) return [dx, dy];
    return Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy];
  }

  /**
   * The boxes a Select drag snaps to: the page, whose two edges and centre on
   * each axis are the lines the align buttons use, and every other visible
   * Layer's box. A hidden Layer draws nothing to line up with.
   */
  function snapTargets(excludeId: string): SnapBox[] {
    if (scene === null) return [];
    const targets: SnapBox[] = [{ x: 0, y: 0, width: scene.widthMm, height: scene.heightMm }];
    for (const element of scene.elements) {
      if (element.id === excludeId || element.hidden || element.bounds === undefined) continue;
      targets.push(element.bounds);
    }
    return targets;
  }

  /**
   * Snaps the Select drag's offset to the nearest guide line, keeping the guide
   * it lands on so the surface can draw it. Snapping is worked out from the
   * pointer's whole travel every time, never added to the last snapped offset,
   * so leaving a line gives the pointer its own place back. A drag with Alt
   * held passes freely, and a Shift drag, which keeps one axis, snaps only the
   * axis it lets move.
   */
  function snapDrag(drag: MoveDrag, altHeld: boolean): void {
    drag.guideX = null;
    drag.guideY = null;
    drag.offset = dragOffset(drag);
    if (altHeld || scene === null) return;
    const bounds = scene.elements.find((element) => element.id === drag.id)?.bounds;
    const scale = screenScale();
    if (bounds === undefined || scale === null || scale <= 0) return;
    const [dx, dy] = drag.offset;
    const horizontal = Math.abs(drag.travel[0]) >= Math.abs(drag.travel[1]);
    const snapped = snapBox(
      { x: bounds.x + dx, y: bounds.y + dy, width: bounds.width, height: bounds.height },
      snapTargets(drag.id),
      {
        thresholdPx: SNAP_THRESHOLD_PX,
        // `snapBox` divides the threshold by its zoom; one page millimetre is
        // `scale` screen pixels, so that is the factor to divide by.
        zoom: scale,
        // The axis Shift keeps cannot snap: moving it would break the straight
        // line the author asked for.
        ...(drag.constrain ? (horizontal ? { edgesY: [] } : { edgesX: [] }) : {}),
      }
    );
    drag.offset = [dx + snapped.dx, dy + snapped.dy];
    drag.guideX = snapped.guideX;
    drag.guideY = snapped.guideY;
  }

  /**
   * Follows the pointer with the Select drag: once the press has travelled
   * past the threshold, the Layer moves with it, live, in this surface only.
   *
   * The drag adds up the pointer's steps, each converted through the screen
   * matrix of the moment, never the start point against the current one: the
   * press selects the Layer, the host's panels change height, and the stage
   * can move under a still pointer mid-drag. A step measured in one matrix
   * follows the pointer; a start and an end measured in two would jump the
   * Layer by the layout shift.
   */
  function followDrag(event: PointerEvent): void {
    if (moveDrag === null || scene === null) return;
    const from = pagePoint(moveDrag.client);
    const to = pagePoint(event);
    if (from === null || to === null) return;
    moveDrag.client = { clientX: event.clientX, clientY: event.clientY };
    moveDrag.travel = [moveDrag.travel[0] + to[0] - from[0], moveDrag.travel[1] + to[1] - from[1]];
    moveDrag.constrain = event.shiftKey === true;
    if (!moveDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - moveDrag.press.clientX,
        event.clientY - moveDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      moveDrag.moved = true;
    }
    snapDrag(moveDrag, event.altKey === true);
    draw();
  }

  /**
   * Re-applies Shift to the Select drag in progress without waiting for the
   * pointer to move, so pressing or releasing it snaps the preview at once.
   */
  function constrainDrag(constrain: boolean, altHeld = false): void {
    if (moveDrag === null || !moveDrag.moved || moveDrag.constrain === constrain) return;
    moveDrag.constrain = constrain;
    snapDrag(moveDrag, altHeld);
    draw();
  }

  /**
   * Ends the Select drag. A drag that moved goes to the controller as one move,
   * which is one undo step, and its preview holds until the controller answers;
   * a press that never passed the threshold already selected and sends nothing.
   */
  function endMove(event: PointerEvent, send: boolean): void {
    if (moveDrag === null || event.pointerId !== moveDrag.pointerId) return;
    const drag = moveDrag;
    moveDrag = null;
    releasePointer(event);
    const [dx, dy] = drag.offset;
    if (send && drag.moved && (dx !== 0 || dy !== 0)) {
      pendingMove = { id: drag.id, offset: drag.offset };
      draw();
      post({ kind: "move", id: drag.id, dx, dy });
      return;
    }
    draw();
  }

  /**
   * Drops the Select drag in progress on Escape: the Layer goes back to its
   * start and the controller never hears of it, so it is no edit at all.
   */
  function cancelMove(): void {
    if (moveDrag === null) return;
    const pointerId = moveDrag.pointerId;
    moveDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  /**
   * Starts a bend drag when the press lands on a label's bend handle
   * (#751), and reports whether it did, so the press neither picks a Layer
   * nor starts a move.
   */
  function startBend(event: PointerEvent): boolean {
    const handle =
      event.target instanceof Element ? event.target.closest("[data-bend-handle]") : null;
    if (handle === null || scene === null) return false;
    const id = handle.getAttribute("data-bend-handle");
    const target = id === null ? undefined : scene.elements.find((element) => element.id === id);
    if (target === undefined || target.label === undefined) return false;
    const point = pagePoint(event);
    if (point === null) return false;
    event.preventDefault();
    bendDrag = {
      pointerId: event.pointerId,
      id: target.id,
      press: { clientX: event.clientX, clientY: event.clientY },
      label: target.label,
      // The press alone does not shape the curve: a click on the handle's edge
      // leaves it as it was, and only travel past the drag threshold bends it.
      moved: false,
      bend: target.label.bend,
    };
    capturePointer(event);
    draw();
    return true;
  }

  /**
   * Follows the pointer with the bend drag: once the press has travelled past
   * the Select drag's threshold, the handle and the curve preview the bend the
   * pointer asks for, live, in this surface only. A press that never travels
   * leaves the bend untouched, so a click on the handle's edge posts nothing.
   */
  function followBend(event: PointerEvent): void {
    if (bendDrag === null) return;
    const point = pagePoint(event);
    if (point === null) return;
    if (!bendDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - bendDrag.press.clientX,
        event.clientY - bendDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      bendDrag.moved = true;
    }
    bendDrag.bend = bendAt(bendDrag.label, point);
    draw();
  }

  /**
   * Ends the bend drag. A drag that moved the pointer and changed the bend goes
   * to the controller as one bend message, which is one undo step, and its
   * preview holds until the controller answers; a press that never passed the
   * threshold, or one that left the curve as it was, sends nothing.
   */
  function endBend(event: PointerEvent, send: boolean): void {
    if (bendDrag === null || event.pointerId !== bendDrag.pointerId) return;
    const drag = bendDrag;
    bendDrag = null;
    releasePointer(event);
    if (!send || !drag.moved || drag.bend === drag.label.bend) {
      draw();
      return;
    }
    pendingBend = { id: drag.id, bend: drag.bend };
    draw();
    post({ kind: "bendLabel", id: drag.id, bend: drag.bend });
  }

  /** Drops the bend drag in progress, and its preview, without reporting it. */
  function cancelBend(): void {
    if (bendDrag === null) return;
    const pointerId = bendDrag.pointerId;
    bendDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  /**
   * The grip under the pointer (#795), its Layer and handle, or null when the
   * pointer rests on anything else. A press reaches the invisible target, so
   * that is what a hover reports.
   */
  function hoveredGrip(event: PointerEvent): HoverGrip | null {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-cover-handle-hit]") : null;
    const handle = hit === null ? null : hit.getAttribute("data-cover-handle-hit");
    const overlay = hit === null ? null : hit.closest("[data-transform]");
    const id = overlay === null ? null : overlay.getAttribute("data-transform");
    return handle === null || id === null ? null : { id, handle };
  }

  /**
   * Sets the grip under the pointer (#795), redrawing only when it changed, so
   * a pointer crossing the surface does not repaint the scene at every sample.
   */
  function setHoverGrip(grip: HoverGrip | null): void {
    if (hoverGrip?.id === grip?.id && hoverGrip?.handle === grip?.handle) return;
    hoverGrip = grip;
    draw();
  }

  /**
   * Starts a transform handle drag when the press lands on a grip (#795), and
   * reports whether it did, so the press neither picks a Layer nor moves it.
   * A press on the edge of a grip that never travels leaves the box as it was,
   * so a click posts nothing.
   */
  function startTransform(event: PointerEvent): boolean {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-cover-handle-hit]") : null;
    if (hit === null || scene === null) return false;
    const handle = hit.getAttribute("data-cover-handle-hit");
    const overlay = hit.closest("[data-transform]");
    const id = overlay === null ? null : overlay.getAttribute("data-transform");
    if (handle === null || id === null) return false;
    const target = scene.elements.find((element) => element.id === id);
    if (target === undefined || target.transform === undefined || target.locked || target.hidden) {
      return false;
    }
    const point = pagePoint(event);
    if (point === null) return false;
    event.preventDefault();
    transformDrag = {
      pointerId: event.pointerId,
      id: target.id,
      handle,
      handles: target.transform.handles,
      press: { clientX: event.clientX, clientY: event.clientY },
      start: point,
      point,
      startBox: { ...target.transform.box },
      box: { ...target.transform.box },
      // The controller's own minimum size, so a preview never shows a box it
      // would shrink: a scene without one lets the maths' floor apply.
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      snap: false,
      moved: false,
    };
    capturePointer(event);
    return true;
  }

  /**
   * Follows the pointer with the transform drag: once the press has travelled
   * past the Select drag's threshold, the box, its handles, and the Layer's
   * art preview what the pointer asks for, live and in this surface only. A
   * "corners" box keeps its aspect; a Shape's corner only does with Shift, and
   * its sides move one axis. A label's corner grows its cap size and width
   * together, and its sides move the width alone, all in the label's own turned
   * frame. Alt resizes about the centre, and Shift snaps a turn to 15°.
   */
  function followTransform(event: PointerEvent): void {
    if (transformDrag === null) return;
    const point = pagePoint(event);
    if (point === null) return;
    if (!transformDrag.moved) {
      const travelled = Math.hypot(
        event.clientX - transformDrag.press.clientX,
        event.clientY - transformDrag.press.clientY
      );
      if (travelled < DRAG_THRESHOLD_PX) return;
      transformDrag.moved = true;
    }
    transformDrag.point = point;
    transformDrag.snap = event.shiftKey === true;
    // A "corners" box stores a width alone, and its aspect carries the height
    // with it, so the controller's minimum is the width's (#795). A Shape keeps
    // a width and a height of its own, so it takes both (#796). A label's box
    // height is its cap size, so it takes both too, and the corner's uniform
    // growth never previews a cap size below the controller's own floor, which
    // the scene carries as the handle data's minimum size. Only a corner keeps
    // the aspect: a side moves its one axis alone.
    const shape = transformDrag.handles === "all";
    const label = transformDrag.handles === "label";
    const grabbed = transformDrag.handle;
    const corner = CORNER_HANDLES.some(([id]) => id === grabbed);
    transformDrag.box = transformBox({
      box: transformDrag.startBox,
      handle: transformDrag.handle,
      start: transformDrag.start,
      point,
      aspect: shape ? event.shiftKey === true : !label || corner,
      fromCentre: event.altKey === true,
      snap: transformDrag.snap,
      minWidth: transformDrag.minSize,
      ...(shape || label ? { minHeight: transformDrag.minSize } : {}),
    });
    draw();
  }

  /**
   * Ends the transform drag. A drag that moved the box goes to the controller
   * as one transformElement, which is one undo step, and its preview holds until
   * the controller answers; a press that never passed the threshold, or one that
   * left the box as it was, sends nothing. A label's drag carries its new
   * cap size, which is the box height the drag previews, so the controller
   * writes the size the preview showed.
   */
  function endTransform(event: PointerEvent, send: boolean): void {
    if (transformDrag === null || event.pointerId !== transformDrag.pointerId) return;
    const drag = transformDrag;
    transformDrag = null;
    releasePointer(event);
    if (!send || !drag.moved || sameBox(drag.box, drag.startBox)) {
      draw();
      return;
    }
    pendingTransform = {
      id: drag.id,
      startBox: drag.startBox,
      box: drag.box,
      holdArt: holdsArt(drag),
    };
    draw();
    post({
      kind: "transformElement",
      id: drag.id,
      box: drag.box,
      ...(drag.handles === "label"
        ? labelDragSize(drag.id, drag.handle, drag.startBox, drag.box)
        : {}),
    });
  }

  /** Drops the transform drag in progress, and its preview, without reporting it. */
  function cancelTransform(): void {
    if (transformDrag === null) return;
    const pointerId = transformDrag.pointerId;
    transformDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  /** Whether two boxes place, size, and turn a Layer the same way. */
  function sameBox(one: ElementTransformBox, two: ElementTransformBox): boolean {
    return (
      one.x === two.x &&
      one.y === two.y &&
      one.width === two.width &&
      one.height === two.height &&
      one.rotation === two.rotation
    );
  }

  /**
   * The selected, unlocked Layer with handles the first finger landed on
   * (#796), or null when the press cannot start a pinch: only a press on such
   * a Layer may pinch it, under the Select tool whose handles mark it.
   */
  function pinchElement(event: PointerEvent): PinchCandidate | null {
    if (scene === null || scene.tool !== "select") return null;
    const pressed = event.target instanceof Element ? event.target : null;
    // A Cover departure from Maps (#1113): a finger on one of the selection's
    // own grips may start the pinch too. A short Label's coarse grip targets
    // cover most of it on a phone, so otherwise it could never be twisted;
    // the grip drag the finger began is dropped when the pinch starts.
    // Only the box grips: the turn handle stands off the Layer, above it.
    const onGrip =
      pressed?.closest('.cover-transform-hit:not([data-cover-handle-hit="rotate"])') ?? null;
    const target = pressed === null ? null : pressed.closest("[data-layer-id]");
    const id =
      onGrip !== null
        ? (scene.elements.find((candidate) => candidate.selected)?.id ?? null)
        : target === null
          ? null
          : target.getAttribute("data-layer-id");
    if (id === null) return null;
    const element = scene.elements.find((candidate) => candidate.id === id);
    if (
      element === undefined ||
      !element.selected ||
      element.locked ||
      element.hidden ||
      element.transform === undefined
    ) {
      return null;
    }
    return { pointerId: event.pointerId, id: element.id };
  }

  /**
   * The box the fingers ask for (#796): the start box grown by the distance
   * change, uniformly, turned by the angle change, and carried with the
   * midpoint, so the Layer scales and twists about the pair and follows it.
   * A label grows the same way, so its cap size follows its width. The
   * box never shrinks under the minimum size the scene gave it.
   */
  function pinchBox(
    startBox: ElementTransformBox,
    startMid: StagePoint,
    startDistance: number,
    startAngle: number,
    minSize: number,
    handles: ElementHandleSet,
    mid: StagePoint,
    distance: number,
    angle: number
  ): ElementTransformBox {
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, minSize);
    const minHeight =
      handles === "all" || handles === "label"
        ? Math.max(MIN_TRANSFORM_SIZE_MM, minSize)
        : MIN_TRANSFORM_SIZE_MM;
    const scale = startDistance > 1e-6 ? distance / startDistance : 1;
    // One uniform scale for both sides, stopping at the tighter minimum.
    const floor = Math.max(
      minWidth / Math.max(MIN_TRANSFORM_SIZE_MM, startBox.width),
      minHeight / Math.max(MIN_TRANSFORM_SIZE_MM, startBox.height)
    );
    const grown = Math.max(scale, floor);
    const delta = turnedBy(startAngle, angle);
    const radians = (delta * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const dx = startBox.x - startMid[0];
    const dy = startBox.y - startMid[1];
    return {
      x: mid[0] + (dx * cos - dy * sin) * grown,
      y: mid[1] + (dx * sin + dy * cos) * grown,
      width: startBox.width * grown,
      height: startBox.height * grown,
      rotation: normalizeDegrees(startBox.rotation + delta),
    };
  }

  /**
   * Starts the pinch-and-twist gesture (#796) when the second finger lands and
   * the first one waits on a selected, unlocked Layer with handles, and
   * reports whether it did. Anything else is still a pan: the gesture under
   * way is dropped without reaching the controller, as a tool change drops one.
   */
  function startPinch(event: PointerEvent, fingers: number[]): boolean {
    if (pinchCandidate === null || fingers.length !== 2) {
      pinchCandidate = null;
      return false;
    }
    if (!fingers.includes(event.pointerId) || !fingers.includes(pinchCandidate.pointerId)) {
      pinchCandidate = null;
      return false;
    }
    const other = fingers[0] === event.pointerId ? fingers[1] : fingers[0];
    if (other !== pinchCandidate.pointerId || scene === null) {
      pinchCandidate = null;
      return false;
    }
    const candidateId = pinchCandidate.id;
    const target = scene.elements.find((element) => element.id === candidateId);
    const otherClient = pointerClients.get(other);
    if (
      target === undefined ||
      !target.selected ||
      target.locked ||
      target.hidden ||
      target.transform === undefined ||
      otherClient === undefined ||
      otherClient.touch !== true
    ) {
      pinchCandidate = null;
      return false;
    }
    const first = pagePoint(otherClient);
    const second = pagePoint(event);
    if (first === null || second === null) return false;
    const startDistance = Math.hypot(second[0] - first[0], second[1] - first[1]);
    if (!(startDistance > 1e-6)) return false;
    const candidate = pinchCandidate;
    pinchCandidate = null;
    resetGestures();
    const startMid: StagePoint = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
    const pinch: PinchDrag = {
      pointers: [candidate.pointerId, event.pointerId],
      id: target.id,
      handles: target.transform.handles,
      startBox: { ...target.transform.box },
      box: { ...target.transform.box },
      // The controller's own minimum size, so a preview never shows a box it
      // would shrink: a scene without one lets the handle maths' floor apply.
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      startDistance,
      startAngle: (Math.atan2(second[1] - first[1], second[0] - first[0]) * 180) / Math.PI,
      startMid,
      mid: startMid,
      moved: false,
    };
    pinchDrag = pinch;
    for (const pointerId of pinch.pointers) capturePointerId(pointerId);
    event.preventDefault();
    draw();
    return true;
  }

  /**
   * Follows the fingers with the pinch (#796): the box the pair asks for
   * previews live, in this surface only, through the handle drag's own preview.
   */
  function followPinch(event: PointerEvent): void {
    if (pinchDrag === null || !pinchDrag.pointers.includes(event.pointerId)) return;
    const firstClient = pointerClients.get(pinchDrag.pointers[0]);
    const secondClient = pointerClients.get(pinchDrag.pointers[1]);
    if (firstClient === undefined || secondClient === undefined) return;
    const first = pagePoint(firstClient);
    const second = pagePoint(secondClient);
    if (first === null || second === null) return;
    pinchDrag.moved = true;
    pinchDrag.mid = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
    pinchDrag.box = pinchBox(
      pinchDrag.startBox,
      pinchDrag.startMid,
      pinchDrag.startDistance,
      pinchDrag.startAngle,
      pinchDrag.minSize,
      pinchDrag.handles,
      pinchDrag.mid,
      Math.hypot(second[0] - first[0], second[1] - first[1]),
      (Math.atan2(second[1] - first[1], second[0] - first[0]) * 180) / Math.PI
    );
    event.preventDefault();
    draw();
  }

  /**
   * Ends the pinch. A pinch that moved the box goes to the controller as one
   * transformElement, which is one undo step, and its preview holds until the
   * controller answers; lifting the fingers where they landed sends nothing. A
   * label's drag carries its new cap size, which is the box height the pinch
   * previews.
   */
  function endPinch(event: PointerEvent, send: boolean): void {
    if (pinchDrag === null || !pinchDrag.pointers.includes(event.pointerId)) return;
    const drag = pinchDrag;
    pinchDrag = null;
    for (const pointerId of drag.pointers) releasePointerId(pointerId);
    if (!send || !drag.moved || sameBox(drag.box, drag.startBox)) {
      draw();
      return;
    }
    pendingTransform = { id: drag.id, startBox: drag.startBox, box: drag.box };
    draw();
    post({
      kind: "transformElement",
      id: drag.id,
      box: drag.box,
      ...(drag.handles === "label" ? labelDragSize(drag.id, "pinch", drag.startBox, drag.box) : {}),
    });
  }

  /** Drops the pinch in progress, and its preview, without reporting it. */
  function cancelPinch(): void {
    if (pinchDrag === null) return;
    const drag = pinchDrag;
    pinchDrag = null;
    for (const pointerId of drag.pointers) releasePointerId(pointerId);
    draw();
  }

  /**
   * The client point a pan measures from: the average of the pointers it
   * follows, so a two-finger drag pans by where the pair went.
   */
  function gestureClient(pointers: number[]): ClientPoint | null {
    let x = 0;
    let y = 0;
    let seen = 0;
    for (const id of pointers) {
      const client = pointerClients.get(id);
      if (client === undefined) continue;
      x += client.clientX;
      y += client.clientY;
      seen += 1;
    }
    if (seen === 0) return null;
    return { clientX: x / seen, clientY: y / seen };
  }

  /**
   * Starts a pan (#777), whatever tool is active: Space held, the middle
   * button, or a second finger; with the Hand, any press. A gesture that pans
   * never draws, so a draft under way is dropped without reaching the
   * controller, as a tool change drops one, and the crosshair comes back when
   * the pan ends.
   */
  function beginPan(event: PointerEvent, pointers: number[]): void {
    resetGestures();
    panDrag = {
      pointers,
      client: gestureClient(pointers) ?? { clientX: event.clientX, clientY: event.clientY },
      offset: [0, 0],
      spread: fingerSpread(pointers),
      startSpread: fingerSpread(pointers),
      pinching: false,
    };
    for (const id of pointers) capturePointerId(id);
    event.preventDefault();
    draw();
  }

  /**
   * Slides the view with the pan (#777): each step is the pointer's, or the
   * finger pair's, travel in page millimetres, measured through the screen
   * matrix of the moment as a Select drag measures its own. The drawing
   * follows the gesture, so the view slides the other way. The step only
   * rewrites the svg's viewBox: nothing else on the drawing changes while it
   * slides, so neither the controller nor a full redraw is needed until release.
   */
  function followPan(event: PointerEvent): void {
    if (panDrag === null || !panDrag.pointers.includes(event.pointerId)) return;
    const next = gestureClient(panDrag.pointers);
    if (next === null) return;
    followSpread(event, next);
    const from = pagePoint(panDrag.client);
    const to = pagePoint(next);
    panDrag.client = next;
    if (from === null || to === null) return;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (dx === 0 && dy === 0) return;
    event.preventDefault();
    panDrag.offset = [panDrag.offset[0] - dx, panDrag.offset[1] - dy];
    showView();
  }

  /**
   * The distance between a pair of fingers, in screen px, or null when the
   * gesture is not exactly two pointers with a known place.
   */
  function fingerSpread(pointers: number[]): number | null {
    if (pointers.length !== 2) return null;
    const a = pointerClients.get(pointers[0] as number);
    const b = pointerClients.get(pointers[1] as number);
    if (a === undefined || b === undefined) return null;
    const spread = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    return spread > 0 ? spread : null;
  }

  /**
   * A Cover departure from Maps (#1113): two fingers off any Layer also zoom
   * the view by how far they spread, about the point between them, as the
   * Cover's own stage did, since a phone has no wheel. Maps' two fingers only
   * pan. The pan so far is committed first, so the zoom lands on the slid view,
   * as the wheel's does.
   */
  function followSpread(event: PointerEvent, mid: ClientPoint): void {
    if (panDrag === null || panDrag.spread === null) return;
    const spread = fingerSpread(panDrag.pointers);
    if (spread === null) return;
    // Two fingers panning together still wobble apart a little with each
    // event; only a spread that strays past PINCH_START from where it began
    // becomes a pinch, and from then on every change zooms.
    if (!panDrag.pinching) {
      const start = panDrag.startSpread ?? spread;
      if (Math.abs(spread / start - 1) < PINCH_START) return;
      panDrag.pinching = true;
    }
    const factor = spread / panDrag.spread;
    if (!isNumber(factor) || Math.abs(factor - 1) < PINCH_ZOOM_EPSILON) return;
    const point = pagePoint(mid);
    if (point === null) return;
    panDrag.spread = spread;
    event.preventDefault();
    commitPan();
    post({ kind: "zoom", point, factor });
  }

  /** Points the drawn svg at the current view without redrawing what it shows. */
  function showView(): void {
    if (scene === null) return;
    const svg = surface.querySelector("svg");
    if (svg === null) return;
    const view = viewRect(scene);
    svg.setAttribute("viewBox", `${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}`);
  }

  /**
   * Sends the controller what the pan in progress has slid so far, as one pan,
   * and keeps showing it until the controller's scene carries it. The drag goes
   * on from zero, so a pan committed mid-gesture is never counted twice.
   */
  function commitPan(): void {
    if (panDrag === null) return;
    const [dx, dy] = panDrag.offset;
    panDrag.offset = [0, 0];
    // A travel too small to move the controller's pan would never be answered.
    if (Math.abs(dx) < PAN_EPSILON_MM && Math.abs(dy) < PAN_EPSILON_MM) return;
    unansweredPans.push([dx, dy]);
    // An axis the pan did not travel carries a plain zero, never a -0.
    post({ kind: "pan", dx: dx === 0 ? 0 : dx, dy: dy === 0 ? 0 : dy });
  }

  /**
   * Ends the pan and releases the pointers it followed. Space lifted mid-drag
   * ends it too, so the press stops panning the moment the modifier is gone.
   * `event` is the pointer that ended it, or null for Space.
   */
  function endPan(event: PointerEvent | null): void {
    if (panDrag === null) return;
    const pointers = panDrag.pointers;
    if (event !== null && !pointers.includes(event.pointerId)) return;
    commitPan();
    panDrag = null;
    for (const id of pointers) releasePointerId(id);
    // The crosshair the pan dropped comes back with the tool it belongs to.
    syncCrosshair();
    draw();
  }

  /** Posts one message to the controller. */
  function post(message: FrameToControllerMessage): void {
    port.postMessage(message);
  }

  /**
   * The pointer's place on the page, in millimetres, through the svg's own
   * screen matrix, so the viewBox, zoom, and pan need no arithmetic here.
   */
  function pagePoint(event: ClientPoint): StagePoint | null {
    if (hooks && typeof hooks.pagePoint === "function") {
      return hooks.pagePoint(event);
    }
    const svg = svgElement();
    if (svg === null || typeof svg.getScreenCTM !== "function") return null;
    const matrix = svg.getScreenCTM();
    if (matrix === null) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (!isNumber(point.x) || !isNumber(point.y)) return null;
    return [point.x, point.y];
  }

  /** Keeps a stroke's pointer events coming while it leaves the svg. */
  function capturePointer(event: PointerEvent): void {
    capturePointerId(event.pointerId);
  }

  function capturePointerId(pointerId: number): void {
    const svg = svgElement();
    if (svg === null || typeof svg.setPointerCapture !== "function") return;
    try {
      svg.setPointerCapture(pointerId);
    } catch {
      /* An id the engine no longer knows cannot be captured. */
    }
  }

  /** Drops the stroke's capture; a pointer the engine already released throws. */
  function releasePointer(event: PointerEvent): void {
    releasePointerId(event.pointerId);
  }

  function releasePointerId(pointerId: number): void {
    const svg = svgElement();
    if (svg === null || typeof svg.releasePointerCapture !== "function") return;
    try {
      svg.releasePointerCapture(pointerId);
    } catch {
      /* The pointerup may arrive after the engine dropped the capture. */
    }
  }

  /**
   * Adds the next Pen point: starts the draft, appends a point, or closes the
   * line when the point lands within reach of the first one. `curved` says
   * whether the segment into this point curves.
   */
  function addPenPoint(point: StagePoint, curved: boolean): void {
    if (penDraft === null) {
      penDraft = { points: [point], curves: [] };
      draw();
      return;
    }
    if (penDraft.points.length >= 3 && near(point, penDraft.points[0])) {
      finishPen(true);
      return;
    }
    penDraft.points.push(point);
    penDraft.curves.push(curved);
    draw();
  }

  /**
   * Ends the Pen line in progress. A line of two points or more goes to the
   * controller; a shorter draft is dropped. A closed line adds its closing
   * segment as straight.
   */
  function finishPen(closed: boolean): void {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (closed && draft.points.length >= 2) draft.curves.push(false);
    draw();
    if (draft.points.length < 2) return;
    post({ kind: "line", points: draft.points, curves: draft.curves, closed });
  }

  /**
   * Adds the next keyboard point of an Area Fill outline: starts the outline,
   * appends a point, or closes it when the point lands on the first one.
   * `curved` says whether the segment into this point curves.
   */
  function addAreaPoint(point: StagePoint, curved: boolean): void {
    if (penDraft === null) {
      penDraft = { points: [point], curves: [] };
      draw();
      return;
    }
    if (penDraft.points.length >= 3 && near(point, penDraft.points[0])) {
      finishArea();
      return;
    }
    penDraft.points.push(point);
    penDraft.curves.push(curved);
    draw();
  }

  /**
   * Ends the Area Fill outline in progress, always closed: the closing segment
   * is added straight, so the outline has one flag per segment including it. An
   * outline of fewer than three points encloses nothing and is dropped.
   */
  function finishArea(): void {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (draft.points.length >= 3) draft.curves.push(false);
    draw();
    if (draft.points.length < 3) return;
    post({ kind: "area", points: draft.points, curves: draft.curves, freehand: false });
  }

  /**
   * Whether `id` is the label the text box is writing, or one whose
   * committed text the controller has yet to draw (#800).
   */
  function isEditingLabel(id: string): boolean {
    return (labelEdit !== null && labelEdit.id === id) || pendingLabelText === id;
  }

  /**
   * Whether an event started inside the on-stage text box (#1113). The box sits
   * inside the stage, where map.js's sat outside the Frame's surface, so a
   * press, wheel, or double click in it is the box's own and no stage gesture.
   */
  function fromLabelEditor(event: Event): boolean {
    return (
      labelEdit !== null && event.target instanceof Node && labelEdit.field.contains(event.target)
    );
  }

  /**
   * Opens the on-stage text box on one shown, unlocked label (#800): an HTML
   * textarea over the label, in its face, size, spacing, and ink, turned with
   * it, so the author writes where the text sits. Enter starts a new line;
   * Escape, a press on the stage, or focus leaving commits. While it is open no
   * key reaches the stage's tool keys. A document that cannot take focus shows
   * no box at all.
   */
  function openLabelEditor(id: string): void {
    if (scene === null) return;
    if (labelEdit !== null) commitLabelEditor();
    const element = scene.elements.find((candidate) => candidate.id === id);
    if (element === undefined || element.label === undefined) return;
    if (element.locked || element.hidden) return;
    const field = document.createElement("textarea");
    field.className = "cover-label-editor";
    field.setAttribute("data-label-editor", id);
    if (scene.labelEditor.label !== "") field.setAttribute("aria-label", scene.labelEditor.label);
    field.placeholder = scene.labelEditor.placeholder;
    field.value = element.label.text;
    field.rows = 1;
    field.addEventListener("keydown", onLabelEditorKey);
    field.addEventListener("input", positionLabelEditor);
    field.addEventListener("blur", onLabelEditorBlur);
    window.addEventListener("blur", onLabelEditorBlur);
    surface.append(field);
    labelEdit = { id, field, original: element.label.text };
    draw();
    // Firefox leaves a Frame's window unfocused after a press it cancels, so
    // the press's own user activation focuses it first; harmless in one
    // document, where the window already holds focus.
    if (!document.hasFocus()) window.focus();
    field.focus({ preventScroll: true });
    if (document.activeElement !== field) {
      closeLabelEditor();
      return;
    }
    // A double click opens on the whole text, as a design tool's text box does.
    field.select();
  }

  /**
   * How wide an empty text box's italic prompt runs, in screen pixels. A
   * placeholder adds nothing to a textarea's scroll width, so the prompt is
   * written into the box for the one read, in italic as `::placeholder` draws
   * it, and taken out again; a quarter em more holds the slant the last letter
   * leans past its advance. The box gets its own slant back afterwards.
   */
  function promptWidth(field: HTMLTextAreaElement, fontPx: number): number {
    const slant = field.style.fontStyle;
    field.value = field.placeholder;
    field.style.fontStyle = "italic";
    const width = field.scrollWidth + fontPx / 4;
    field.style.fontStyle = slant;
    field.value = "";
    return width;
  }

  /**
   * Seats the text box over its label (#800): its first line's baseline on
   * the label's point, turned with it, at the screen size the zoom draws it at,
   * centred on the point or hung from it left or right as the label aligns
   * (#1113). An auto box grows with its longest line; a fixed one keeps the
   * label's width and wraps inside it. Both grow down with their lines.
   */
  function positionLabelEditor(): void {
    if (labelEdit === null || scene === null) return;
    const { field, id } = labelEdit;
    const element = scene.elements.find((candidate) => candidate.id === id);
    const label = element?.label;
    if (label === undefined) return;
    const svg = surface.querySelector("svg");
    const matrix =
      svg !== null && typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
    const scale = matrix === null ? (screenScale() ?? 1) : Math.hypot(matrix.a, matrix.b);
    const origin =
      matrix === null
        ? { x: 0, y: 0 }
        : {
            x: matrix.a * label.x + matrix.c * label.y + matrix.e,
            y: matrix.b * label.x + matrix.d * label.y + matrix.f,
          };
    const fontPx = label.size * scale;
    const linePx = label.lineHeight * scale;
    const style = field.style;
    style.fontFamily = label.font === "" ? "serif" : `"${label.font}", serif`;
    style.fontSize = `${fontPx}px`;
    style.lineHeight = `${linePx}px`;
    style.letterSpacing = `${label.letterSpacing * scale}px`;
    style.fontWeight = label.weight;
    style.fontStyle = label.italic ? "italic" : "";
    style.textAlign = label.align;
    style.color = label.fill;
    // An auto box grows with its longest line and never soft-wraps; a fixed one
    // wraps at the stored width. `wrap` is the attribute engines honour, while
    // `white-space` alone is not enough on a textarea in WebKit.
    field.wrap = label.sizing === "auto" ? "off" : "soft";
    style.whiteSpace = label.sizing === "auto" ? "pre" : "pre-wrap";
    if (label.sizing === "auto") {
      // With no soft wrap the scroll width is the longest line's own width at
      // any box width, so measure at zero and then fit the box around it.
      style.width = "0px";
      const textWidth = field.value === "" ? promptWidth(field, fontPx) : field.scrollWidth;
      style.width = `${Math.max(textWidth, fontPx / 2) + 2}px`;
    } else {
      style.width = `${label.width * scale}px`;
    }
    style.height = "0px";
    const height = Math.max(field.scrollHeight, linePx);
    style.height = `${height}px`;
    const width = field.getBoundingClientRect().width || Number.parseFloat(style.width) || 0;
    // A CSS line box puts its baseline half the leading plus the ascent down.
    const baseline = (linePx - (label.ascent + label.descent) * fontPx) / 2 + label.ascent * fontPx;
    // The point is the box's centre, or its left or right edge (#1113).
    const hang = label.align === "left" ? 0 : label.align === "right" ? -width : -width / 2;
    style.left = `${origin.x}px`;
    style.top = `${origin.y}px`;
    style.transform = `rotate(${label.rotation}deg) translate(${hang}px, ${-baseline}px)`;
  }

  /**
   * Keeps every key inside the text box (#800): letters write the label, never
   * the tool keys, and the host never hears them. Escape, or Ctrl or Cmd with
   * Enter, commits.
   */
  function onLabelEditorKey(event: KeyboardEvent): void {
    event.stopPropagation();
    // deprecated-api: Safari's IME-commit Enter has isComposing false; keyCode 229 is its only tell.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      commitLabelEditor();
      return;
    }
    // Tab commits and still moves focus on: Firefox sends the box no blur when
    // focus leaves a Frame for the host.
    if (event.key === "Tab") commitLabelEditor();
  }

  /**
   * Focus leaving the text box, to the host or by Tab, commits it; so does the
   * window losing focus.
   */
  function onLabelEditorBlur(): void {
    commitLabelEditor();
  }

  /** Takes the text box away, and the listeners it holds. */
  function closeLabelEditor(): void {
    if (labelEdit === null) return;
    const { field } = labelEdit;
    labelEdit = null;
    field.removeEventListener("keydown", onLabelEditorKey);
    field.removeEventListener("input", positionLabelEditor);
    field.removeEventListener("blur", onLabelEditorBlur);
    window.removeEventListener("blur", onLabelEditorBlur);
    field.remove();
    draw();
  }

  /**
   * Commits the text box (#800): a changed text goes to the controller as one
   * labelText, which is one undo step, and the label's ink stays hidden until
   * its scene draws the new lines.
   */
  function commitLabelEditor(): void {
    if (labelEdit === null) return;
    const { id, field, original } = labelEdit;
    const text = field.value;
    if (text !== original) pendingLabelText = id;
    closeLabelEditor();
    if (text !== original) post({ kind: "labelText", id, text });
  }

  function onPointerDown(event: PointerEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene === null) return;
    // A press on the stage commits the text box first, then does what it does.
    if (labelEdit !== null) commitLabelEditor();
    pointerClients.set(event.pointerId, {
      clientX: event.clientX,
      clientY: event.clientY,
      touch: event.pointerType === "touch",
    });
    // A third finger never joins a pinch: the pair owns the gesture.
    if (pinchDrag !== null) return;
    // Space turns any press into a pan (#777), so the author moves the view
    // without leaving the tool they are drawing with.
    if (spacePan) {
      beginPan(event, [event.pointerId]);
      return;
    }
    // The middle button pans too, and never draws.
    if (event.button === 1) {
      beginPan(event, [event.pointerId]);
      return;
    }
    // A right mouse button is never a drawing gesture; touch, pen, and the
    // primary button are.
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // A second finger on the glass pans (#777), dropping the draft the first
    // began, so a two-finger drag never draws. When the first finger waits on
    // a selected, unlocked Layer with handles, the pair pinches and twists
    // it instead (#796).
    const fingers = [...pointerClients.entries()]
      .filter(([, place]) => place.touch)
      .map(([id]) => id);
    if (event.pointerType === "touch" && fingers.length > 1) {
      if (startPinch(event, fingers)) return;
      beginPan(event, fingers);
      return;
    }
    // The first finger of a possible pinch (#796): what it landed on decides
    // whether the second finger pinches the Layer or pans the view.
    if (event.pointerType === "touch" && fingers.length === 1) {
      pinchCandidate = pinchElement(event);
    } else {
      pinchCandidate = null;
    }
    // The Hand pans with the primary button or one finger, and never picks or
    // draws. A second finger then hands the pan to the pair, as above.
    if (scene.tool === "hand") {
      beginPan(event, [event.pointerId]);
      return;
    }

    if (scene.tool === "pencil" || scene.tool === "area") {
      if (drawing !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      drawing = { pointerId: event.pointerId, points: [point] };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    if (scene.tool === "pen") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      penPointer = point;
      addPenPoint(point, event.shiftKey === true);
      return;
    }

    // The Bucket pours at the clicked or tapped point in one go: the controller
    // decides whether it lands in a face, so the surface only reports the spot.
    if (scene.tool === "bucket") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      post({ kind: "pour", point });
      return;
    }

    // Insert drops what the controller has picked at the clicked or tapped
    // point, and Text a label: the surface knows neither, so both tools only
    // report where one landed, and the controller's own tool decides which.
    if (scene.tool === "insert" || scene.tool === "text") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      post({ kind: "insert", point });
      return;
    }

    if (scene.tool === "eraser") {
      if (erasing !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      erasing = { pointerId: event.pointerId, points: [point] };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    if (isShapeKind(scene.tool)) {
      if (shapeDraft !== null) return;
      const point = pagePoint(event);
      if (point === null) return;
      shapeDraft = {
        pointerId: event.pointerId,
        kind: scene.tool,
        start: point,
        end: point,
        constrain: event.shiftKey === true,
      };
      capturePointer(event);
      event.preventDefault();
      draw();
      return;
    }

    // A second finger while one drag is under way neither picks nor drags.
    if (moveDrag !== null || bendDrag !== null || transformDrag !== null) return;
    // A press on the bend handle shapes the curve (#751) and never picks or
    // moves the label it belongs to, so a bend drag posts no move. It goes
    // before the transform handles, so a press where a label's bend handle
    // meets a grip still bends (#796).
    if (startBend(event)) return;
    // A press on a transform handle belongs to the handle (#795): it never
    // picks the Layer under it nor moves it, so a grip press posts nothing.
    if (startTransform(event)) return;
    const target = event.target instanceof Element ? event.target.closest("[data-layer-id]") : null;
    const id = target === null ? null : target.getAttribute("data-layer-id");
    post({ kind: "select", id });
    // A press on a movable Layer may become a drag (#766): it only selects
    // until the pointer travels past the threshold.
    const pressed = id === null ? undefined : scene.elements.find((element) => element.id === id);
    if (pressed === undefined || !pressed.movable) return;
    moveDrag = {
      pointerId: event.pointerId,
      id: pressed.id,
      press: { clientX: event.clientX, clientY: event.clientY },
      client: { clientX: event.clientX, clientY: event.clientY },
      travel: [0, 0],
      constrain: event.shiftKey === true,
      moved: false,
      offset: [0, 0],
      guideX: null,
      guideY: null,
    };
    capturePointer(event);
  }

  /**
   * Zooms around the pointer on a Ctrl or Cmd wheel (#777), which is the wheel a
   * trackpad reports a pinch as. A plain wheel keeps its behavior: the surface
   * never keeps it from the document.
   */
  function onWheel(event: WheelEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene === null) return;
    if (!event.ctrlKey && !event.metaKey) return;
    // A wheel that counts lines rather than pixels stands for this many each.
    const delta = event.deltaMode === 1 ? event.deltaY * WHEEL_LINE_PX : event.deltaY;
    const zoom = Math.exp(-delta * WHEEL_ZOOM_RATE);
    if (!isNumber(zoom) || zoom === 1) return;
    const point = pagePoint(event);
    if (point === null) return;
    event.preventDefault();
    // A zoom mid-pan zooms around a point of the slid view, so the controller
    // hears of the slide first.
    commitPan();
    post({
      kind: "zoom",
      point,
      factor: Math.min(MAX_WHEEL_FACTOR, Math.max(1 / MAX_WHEEL_FACTOR, zoom)),
    });
  }

  /**
   * A double click finishes an open Pen line: its second click already landed
   * a duplicate point on the first, so that copy goes before the line ends.
   * With the Select tool, a double click on a shown, unlocked label asks
   * the controller to open its text box (#800).
   */
  function onDoubleClick(event: MouseEvent): void {
    if (fromLabelEditor(event)) return;
    if (scene !== null && scene.tool === "select") {
      // The press's pointer capture retargets a double click to the <svg>, so
      // the point says what was under the pointer; a straight label's bend
      // handle sits on its midpoint and stands for its label.
      const ownerOf = (node: unknown) =>
        node instanceof Element ? node.closest("[data-layer-id], [data-bend-handle]") : null;
      const hit =
        typeof document.elementFromPoint === "function"
          ? document.elementFromPoint(event.clientX, event.clientY)
          : null;
      const owner = ownerOf(hit) ?? ownerOf(event.target);
      const id =
        owner === null
          ? null
          : (owner.getAttribute("data-layer-id") ?? owner.getAttribute("data-bend-handle"));
      const element =
        id === null ? undefined : scene.elements.find((candidate) => candidate.id === id);
      if (
        element !== undefined &&
        element.label !== undefined &&
        !element.locked &&
        !element.hidden
      ) {
        event.preventDefault();
        post({ kind: "editLabel", id: element.id });
      }
      return;
    }
    if (scene === null || scene.tool !== "pen" || penDraft === null) return;
    event.preventDefault();
    const points = penDraft.points;
    if (points.length >= 2 && near(points[points.length - 1], points[points.length - 2])) {
      penDraft.points.pop();
      penDraft.curves.pop();
    }
    finishPen(false);
  }

  function onPointerMove(event: PointerEvent): void {
    if (fromLabelEditor(event)) return;
    if (pointerClients.has(event.pointerId)) {
      pointerClients.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
        touch: event.pointerType === "touch",
      });
    }

    if (panDrag !== null && panDrag.pointers.includes(event.pointerId)) {
      followPan(event);
      return;
    }

    if (pinchDrag !== null && pinchDrag.pointers.includes(event.pointerId)) {
      followPinch(event);
      return;
    }

    if (bendDrag !== null && event.pointerId === bendDrag.pointerId) {
      followBend(event);
      return;
    }

    if (transformDrag !== null && event.pointerId === transformDrag.pointerId) {
      followTransform(event);
      return;
    }

    if (moveDrag !== null && event.pointerId === moveDrag.pointerId) {
      followDrag(event);
      return;
    }

    // A grip under the pointer fills and grows (#795), so the author sees the
    // one a press would take. A gesture in progress already grips its own.
    if (scene !== null && scene.tool === "select") setHoverGrip(hoveredGrip(event));

    if (scene !== null && scene.tool === "pen") {
      const hovered = pagePoint(event);
      if (hovered === null) return;
      penPointer = hovered;
      if (penDraft !== null) draw();
      return;
    }

    if (shapeDraft !== null && event.pointerId === shapeDraft.pointerId) {
      const point = pagePoint(event);
      if (point === null) return;
      shapeDraft.end = point;
      shapeDraft.constrain = event.shiftKey === true;
      draw();
      return;
    }

    if (erasing !== null && event.pointerId === erasing.pointerId) {
      const point = pagePoint(event);
      if (point === null) return;
      const last = erasing.points[erasing.points.length - 1];
      if (
        Math.abs(point[0] - last[0]) < MIN_POINT_STEP_MM &&
        Math.abs(point[1] - last[1]) < MIN_POINT_STEP_MM
      ) {
        return;
      }
      erasing.points.push(point);
      draw();
      return;
    }

    if (drawing === null || event.pointerId !== drawing.pointerId) return;
    const point = pagePoint(event);
    if (point === null) return;
    const last = drawing.points[drawing.points.length - 1];
    if (
      Math.abs(point[0] - last[0]) < MIN_POINT_STEP_MM &&
      Math.abs(point[1] - last[1]) < MIN_POINT_STEP_MM
    ) {
      return;
    }
    drawing.points.push(point);
    draw();
  }

  /**
   * Ends the stroke in progress. A finished stroke of two points or more goes
   * to the controller; a tap with no movement is dropped. The Pencil's stroke
   * is a line and the Area tool's is a closed Area Fill outline, which the
   * controller smooths exactly as the Pencil's line.
   */
  function endStroke(event: PointerEvent, send: boolean): void {
    if (drawing === null || event.pointerId !== drawing.pointerId) return;
    const points = drawing.points;
    const tool = scene === null ? "pencil" : scene.tool;
    drawing = null;
    releasePointer(event);
    draw();
    if (!send || points.length < 2) return;
    if (tool === "area") {
      post({ kind: "area", points, curves: [], freehand: true });
      return;
    }
    post({ kind: "stroke", points });
  }

  /**
   * Ends the Eraser drag. A drag of one point or more goes to the controller as
   * one erase message, with the reach scaled so it stays 2mm on screen at any zoom.
   */
  function endErase(event: PointerEvent, send: boolean): void {
    if (erasing === null || event.pointerId !== erasing.pointerId) return;
    const points = erasing.points;
    erasing = null;
    releasePointer(event);
    draw();
    if (send && points.length >= 1 && scene !== null) {
      post({ kind: "erase", points, radiusMm: ERASER_RADIUS_MM / scene.zoom });
    }
  }

  /**
   * Ends the Shape drag (#747). A drag the controller can make a Shape from
   * goes to it as one Shape message, with the Shift the last preview recorded
   * squaring the box; a drag shorter than `MIN_SHAPE_SIZE_MM` on either side
   * draws no Shape at all, exactly as `shapeFromCorners` refuses it.
   */
  function endShape(event: PointerEvent, send: boolean): void {
    if (shapeDraft === null || event.pointerId !== shapeDraft.pointerId) return;
    const draft = shapeDraft;
    shapeDraft = null;
    releasePointer(event);
    draw();
    // The pointerup's own Shift state is not what the author saw: the draft
    // keeps the one every pointerdown and pointermove recorded, so a Shift
    // released just before the button lifts still squares the stored Shape.
    const constrain = draft.constrain;
    if (!send) return;
    const { width, height } = shapeBox(draft.start, draft.end, constrain);
    if (width < MIN_SHAPE_SIZE_MM || height < MIN_SHAPE_SIZE_MM) return;
    post({
      kind: "shape",
      shape: draft.kind,
      start: draft.start,
      end: draft.end,
      constrain,
    });
  }

  /** Drops the Shape drag in progress, and its preview, without reporting it. */
  function cancelShape(): void {
    if (shapeDraft === null) return;
    shapeDraft = null;
    draw();
  }

  /** Moves the keyboard crosshair, dropping the pointer preview it replaces. */
  function moveCrosshair(dx: number, dy: number): void {
    if (crosshair === null) return;
    crosshair = [crosshair[0] + dx, crosshair[1] + dy];
    penPointer = null;
    draw();
  }

  /**
   * The keyboard Pen, Bucket, and Area tool: one crosshair moved by the arrows,
   * Enter adding a Pen or Area point or pouring at the crosshair. Every key
   * either handles is `preventDefault`ed, so the stage keeps it and the host's
   * Commands never act on it (#760); every other key is the host's as before.
   */
  function onKeyDown(event: KeyboardEvent): void {
    // Space turns the pointer into a pan (#777), whatever tool is active: the
    // stage keeps the key, so the host never acts on it and the tool the
    // author was drawing with is the one that comes back.
    if (event.key === " ") {
      spacePan = true;
      event.preventDefault();
      return;
    }
    // Escape drops a Shape drag in progress (#747); every key the stage does
    // not handle is the host's as before (#760).
    if (event.key === "Escape" && shapeDraft !== null) {
      event.preventDefault();
      cancelShape();
      return;
    }
    // Escape cancels a Select drag (#766), and Shift constrains it the moment
    // it goes down; Shift alone still reaches the host, which ignores it.
    if (event.key === "Escape" && moveDrag !== null) {
      event.preventDefault();
      cancelMove();
      return;
    }
    // Escape cancels a transform handle drag (#795), putting the Layer and
    // its box back where the scene had them.
    if (event.key === "Escape" && transformDrag !== null) {
      event.preventDefault();
      cancelTransform();
      return;
    }
    // Escape cancels a pinch (#796) the same way: the Layer goes back and
    // the controller never hears of it.
    if (event.key === "Escape" && pinchDrag !== null) {
      event.preventDefault();
      cancelPinch();
      return;
    }
    if (event.key === "Shift") constrainDrag(true, event.altKey === true);
    if (
      scene === null ||
      (scene.tool !== "pen" && scene.tool !== "bucket" && scene.tool !== "area")
    ) {
      return;
    }
    if (crosshair === null) return;
    const step = event.shiftKey ? CROSSHAIR_FAR_STEP_MM : CROSSHAIR_STEP_MM;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveCrosshair(-step, 0);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveCrosshair(step, 0);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveCrosshair(0, -step);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveCrosshair(0, step);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (scene.tool === "bucket") {
        post({ kind: "pour", point: crosshair });
        return;
      }
      penPointer = null;
      if (scene.tool === "area") {
        addAreaPoint(crosshair, event.shiftKey === true);
        return;
      }
      addPenPoint(crosshair, event.shiftKey === true);
      return;
    }
    // Backspace and Escape belong to the Pen draft and the Area outline, which
    // the Bucket has neither of.
    if (scene.tool !== "pen" && scene.tool !== "area") return;
    if (event.key === "Backspace") {
      event.preventDefault();
      if (penDraft === null || penDraft.points.length === 0) return;
      penDraft.points.pop();
      penDraft.curves.pop();
      if (penDraft.points.length === 0) penDraft = null;
      draw();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (scene.tool === "area") finishArea();
      else finishPen(false);
    }
  }

  /** Lifting Shift frees a constrained Select drag at once. */
  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === "Shift") constrainDrag(false);
    // Lifting Space stops the pan and gives the active tool back (#777).
    if (event.key === " ") {
      spacePan = false;
      endPan(null);
    }
  }

  /**
   * Lets go of a held Space whose keyup the stage will never hear (#1113): the
   * keys listen on the stage, so focus leaving it, or the window losing focus,
   * takes the keyup elsewhere. The pan it drove ends as a lifted Space ends it.
   */
  function releaseSpace(): void {
    if (!spacePan) return;
    spacePan = false;
    endPan(null);
  }

  /** The window losing focus lets go of Space. */
  function onWindowBlur(): void {
    releaseSpace();
  }

  /** Focus leaving the stage lets go of Space; focus moving into its text box does not. */
  function onSurfaceFocusOut(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && surface.contains(event.relatedTarget)) return;
    releaseSpace();
  }

  /** Records what the controller sends: each scene replaces the last one. */
  function onMessage(event: { data: unknown }): void {
    const next = readScene(event.data);
    if (next === null) return;
    const previousTool = scene === null ? null : scene.tool;
    // A scene whose pan moved is the controller's answer to the oldest
    // unanswered pan, which its own pan now carries.
    if (
      scene !== null &&
      unansweredPans.length > 0 &&
      (next.panX !== scene.panX || next.panY !== scene.panY)
    ) {
      unansweredPans.shift();
    }
    scene = next;
    // Any scene after a release draws the moved Layer where the controller put
    // it, or back at its start when the controller refused the move, and the
    // bent label by the bend the controller kept, and a transformed Layer by
    // the box the controller kept (#795).
    pendingMove = null;
    pendingBend = null;
    pendingTransform = null;
    pendingLabelText = null;
    if (next.tool !== previousTool) resetGestures();
    // A label locked, hidden, or undone away while written loses its box.
    if (labelEdit !== null) {
      const editing = labelEdit.id;
      const still = next.elements.find((element) => element.id === editing);
      if (still === undefined || still.label === undefined || still.locked || still.hidden) {
        closeLabelEditor();
      }
    }
    // A Layer locked, deleted, or undone away mid-drag stops moving.
    if (moveDrag !== null) {
      const dragged = moveDrag.id;
      if (!next.elements.some((element) => element.id === dragged && element.movable)) {
        cancelMove();
        return;
      }
    }
    // A label locked, hidden, or undone away mid-drag stops bending.
    if (bendDrag !== null) {
      const bent = bendDrag.id;
      const bentBy = next.elements.find((element) => element.id === bent);
      if (bentBy === undefined || bentBy.label === undefined || bentBy.locked || bentBy.hidden) {
        cancelBend();
        return;
      }
    }
    // A Layer locked, hidden, or undone away mid-drag stops transforming.
    if (transformDrag !== null) {
      const dragged = transformDrag.id;
      const still = next.elements.find((element) => element.id === dragged);
      if (still === undefined || still.transform === undefined || still.locked || still.hidden) {
        cancelTransform();
        return;
      }
    }
    // A pinched Layer locked, hidden, or undone away mid-gesture stops too.
    if (pinchDrag !== null) {
      const pinched = pinchDrag.id;
      const still = next.elements.find((element) => element.id === pinched);
      if (still === undefined || still.transform === undefined || still.locked || still.hidden) {
        cancelPinch();
        return;
      }
    }
    syncCrosshair();
    draw();
    // A Text tool click or a Select double click opens the label's text box.
    if (next.editLabel !== undefined) openLabelEditor(next.editLabel);
  }

  function cleanup(): void {
    closeLabelEditor();
    surface.removeEventListener("keydown", onKeyDown);
    surface.removeEventListener("keyup", onKeyUp);
    // A press that slid off the surface is forgotten by its window event, not
    // by the surface's, so that listener goes whatever the surface is.
    window.removeEventListener("pointerup", forgetPointer);
    window.removeEventListener("pointercancel", forgetPointer);
    window.removeEventListener("blur", onWindowBlur);
    surface.removeEventListener("pointerdown", onPointerDown);
    surface.removeEventListener("pointermove", onPointerMove);
    surface.removeEventListener("pointerup", onPointerUp);
    surface.removeEventListener("pointerleave", onPointerLeave);
    surface.removeEventListener("pointercancel", onPointerCancel);
    surface.removeEventListener("lostpointercapture", onLostPointerCapture);
    surface.removeEventListener("dblclick", onDoubleClick);
    surface.removeEventListener("wheel", onWheel);
    surface.removeEventListener("focusout", onSurfaceFocusOut);
    // A scene the controller sends after this has nothing to draw into.
    if (port.onmessage === onMessage) port.onmessage = null;
    clearLabel();
    const mounted = root;
    root = null;
    mounted?.unmount();
  }

  /**
   * A pointer that leaves the stage (#795) rests on no grip: the surface hears
   * no further moves, so the grip it left would otherwise keep growing.
   */
  function onPointerLeave(): void {
    setHoverGrip(null);
  }

  function onPointerUp(event: PointerEvent): void {
    endPan(event);
    pointerClients.delete(event.pointerId);
    if (pinchCandidate !== null && pinchCandidate.pointerId === event.pointerId) {
      pinchCandidate = null;
    }
    endStroke(event, true);
    endErase(event, true);
    endShape(event, true);
    endMove(event, true);
    endBend(event, true);
    endTransform(event, true);
    endPinch(event, true);
  }

  function onPointerCancel(event: PointerEvent): void {
    endPan(event);
    pointerClients.delete(event.pointerId);
    if (pinchCandidate !== null && pinchCandidate.pointerId === event.pointerId) {
      pinchCandidate = null;
    }
    endStroke(event, false);
    endErase(event, false);
    endShape(event, false);
    endMove(event, false);
    endBend(event, false);
    endTransform(event, false);
    endPinch(event, false);
  }

  /**
   * The engine took a Select drag's, a bend drag's, a transform drag's, or a
   * pan's capture away with no pointerup (#766, #751, #795, #777): the gesture
   * is dropped like a cancel, so the next press is not ignored as a second
   * finger. After a pointerup the gesture is already over and this is a no-op.
   */
  function onLostPointerCapture(event: PointerEvent): void {
    pointerClients.delete(event.pointerId);
    endMove(event, false);
    endBend(event, false);
    endTransform(event, false);
    endPinch(event, false);
    endPan(event);
  }

  /**
   * A pointer that lifts or is cancelled anywhere in the window is no longer
   * down, even where the surface never hears it: a Bucket, Insert, Text, or Pen
   * press takes no capture, so a finger that slid off the drawing before it
   * lifted would stay counted and turn the next single-finger press into a pan
   * (#777). The surface's own handlers already forget it; deleting twice is
   * harmless.
   */
  function forgetPointer(event: PointerEvent): void {
    // A finger that lifts off the surface ends its pinch there: the surface
    // never hears the release, so the gesture would otherwise never finish.
    if (pinchDrag !== null && pinchDrag.pointers.includes(event.pointerId)) {
      endPinch(event, true);
    }
    pointerClients.delete(event.pointerId);
  }

  draw();

  surface.addEventListener("keydown", onKeyDown);
  surface.addEventListener("keyup", onKeyUp);

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointermove", onPointerMove);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("pointerleave", onPointerLeave);
  surface.addEventListener("pointercancel", onPointerCancel);
  surface.addEventListener("lostpointercapture", onLostPointerCapture);
  surface.addEventListener("dblclick", onDoubleClick);
  // A pinch arrives as a Ctrl wheel, which the page must not also zoom with,
  // so the listener is not passive (#777).
  surface.addEventListener("wheel", onWheel, { passive: false });
  surface.addEventListener("focusout", onSurfaceFocusOut);

  // A finger that lifts off the surface sends its pointerup to the window
  // alone, so the surface forgets the pointer here (#777). The bubble phase
  // reaches the window last, after the surface's own handlers ended the press.
  window.addEventListener("pointerup", forgetPointer);
  window.addEventListener("pointercancel", forgetPointer);
  window.addEventListener("blur", onWindowBlur);

  port.onmessage = onMessage;

  // The surface's handle maths is a mirror of `geometry.ts`, and a test holds
  // the two copies to the same results through this seam (#795).
  if (hooks && typeof hooks.onTransformBox === "function") {
    hooks.onTransformBox(transformBox);
  }

  return cleanup;
}

/**
 * The stage's stylesheet, ported from `map.html`'s `<style>` (#745): `#surface`
 * is the stage element, `[data-cover-surface]`, the classes are `cover-*`, and
 * every colour is a host token, so the stage follows a light/dark flip; a
 * Layer's own colours arrive with its markup. The host mounts it once beside
 * the stage.
 */
export const STAGE_CSS = `
/* The stage element: map.html's body and #surface in one. It fills its
   positioned container, and its surround is the muted host colour. */
[data-cover-surface] {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--color-muted);
  color: var(--color-foreground);
  font-family: var(--font-sans);
}

/* The svg covers the stage and owns every pointer gesture the surface
   accepts: touch scrolling and pinch-zoom must never take over a stroke. */
[data-cover-surface] svg {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

/* Every drawing tool shows a crosshair; Select shows the pointer. */
[data-cover-surface] svg[data-tool="pencil"],
[data-cover-surface] svg[data-tool="pen"],
[data-cover-surface] svg[data-tool="bucket"],
[data-cover-surface] svg[data-tool="area"],
[data-cover-surface] svg[data-tool="insert"],
[data-cover-surface] svg[data-tool="text"],
[data-cover-surface] svg[data-tool="eraser"],
[data-cover-surface] svg[data-tool="ellipse"],
[data-cover-surface] svg[data-tool="rectangle"],
[data-cover-surface] svg[data-tool="polygon"] {
  cursor: crosshair;
}

[data-cover-surface] svg[data-tool="select"] {
  cursor: default;
}
/* The Hand shows the open hand, and every pan in progress, whatever
   started it, shows the closed one. */
[data-cover-surface] svg[data-tool="hand"] {
  cursor: grab;
}
[data-cover-surface] svg[data-panning="true"],
[data-cover-surface] svg[data-panning="true"] * {
  cursor: grabbing;
}
/* With Select, a Layer a drag can move shows the move cursor (#766),
   and the one being dragged keeps it while it follows the pointer. A
   drag never selects the art's text. */
[data-cover-surface] svg[data-tool="select"] g[data-movable="true"],
[data-cover-surface] svg[data-tool="select"] g[data-dragging="true"] {
  cursor: move;
}
[data-cover-surface] svg {
  user-select: none;
  -webkit-user-select: none;
}

/* The label being written in its on-stage text box (#800) hides its
   ink, so the box's own letters are the only ones on the page. */
[data-cover-surface] g[data-editing="true"] {
  visibility: hidden;
}

/* The on-stage text box (#800): a bare textarea seated over its label,
   typing in the label's own face, size, spacing, alignment, and ink, which
   the surface sets on it. It draws no frame of its own beyond a dashed edge,
   turns from its top-left corner, and shapes its text as the drawn label
   does: kerning and ligatures stay on, since the layout measures with them. */
.cover-label-editor {
  position: fixed;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  outline: 1px dashed var(--color-primary);
  outline-offset: 2px;
  background: transparent;
  resize: none;
  overflow: hidden;
  text-align: center;
  overflow-wrap: anywhere;
  transform-origin: 0 0;
  z-index: 1;
}
.cover-label-editor::placeholder {
  color: inherit;
  font-style: italic;
  opacity: 0.5;
}

/* A line is page ink: its width is page millimetres, so zooming in shows a
   thicker line, as an export does. Each shape's own stroke and fill arrive
   with the scene; the theme's foreground would draw near-white ink on a
   light page in the dark theme. */
.cover-line {
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The live snap guides: the page-spanning lines a dragged Layer's edge or
   centre lands on. The theme's primary ink, the width of a hairline on screen
   whatever the zoom, and never a target for the pointer. */
.cover-snap-guide {
  stroke: var(--color-primary);
  pointer-events: none;
}

/* A Layer's export markup (#1113) is ink only: the hit-only path the
   controller sends beside it is where the Layer is picked, as map.js picks by
   its hit paths. Markup can paint past that path (a full-page background, a
   shadow, a clip's spare box), so its own nodes never take the pointer. */
.cover-markup,
.cover-markup * {
  pointer-events: none;
}

/* The selection outline sits under the ink, wider and in the accent, so
   it reads in both themes without hiding the stroke it marks. */
.cover-selection {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-opacity: 0.55;
}

/* An invisible, wide, constant-pixel target: a 0.6 mm line is too thin to
   hit with a finger or a mouse at page scale. A filled shape is picked by
   its area instead of only by its outline. */
.cover-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 12px;
  vector-effect: non-scaling-stroke;
  pointer-events: stroke;
}

.cover-hit[data-fill="true"] {
  pointer-events: fill;
}

/* The stroke being drawn, before the controller answers with the line it
   keeps: an accent darker than the paper in both themes. */
.cover-live {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The keyboard Pen's crosshair, where the next point lands: the same
   accent, thin enough to read as a guide rather than ink. */
.cover-crosshair {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.4;
  stroke-linecap: round;
  opacity: 0.8;
}

/* A Shape tool's drag preview: the outline the drag would draw, dashed so
   it reads as a guide rather than ink until the controller keeps the Shape. */
.cover-shape-preview {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.6;
  stroke-dasharray: 1.5 1;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
}

/* A selected label's bend handle (#751): the pointer's grip on the curve,
   at the apex of its baseline, in the same accent as the selection it
   belongs to. It is a pointer affordance only; the panel's Bend field is the
   keyboard path. */
.cover-bend-handle {
  fill: var(--color-primary);
  fill-opacity: 0.2;
  stroke: var(--color-primary);
  stroke-width: 0.5;
  pointer-events: all;
  cursor: grab;
}

/* The curve a bend drag would draw, until the controller keeps it. */
.cover-bend-preview {
  fill: none;
  stroke: var(--color-primary-hover);
  stroke-width: 0.4;
  stroke-dasharray: 1.5 1;
  stroke-linecap: round;
  pointer-events: none;
}

/* A selected Layer's transform handles (#795): its box, the grips, and the
   turn grip on its stalk. Their geometry is sized in page millimetres from
   the screen scale, so they keep their size on screen at every zoom; the
   strokes stay a pixel wide by not scaling, so a grip's edge is as crisp
   when zoomed in as the selection outline is. They mark and grip the Layer
   rather than paint it, so only the wider, invisible targets under them take
   a pointer. */
.cover-transform-box,
.cover-transform-stalk,
.cover-transform-handle {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

.cover-transform-handle {
  fill: var(--color-primary);
  fill-opacity: 0.2;
}

/* The grip under the pointer (#795) is the one a press would take, so it
   fills solid; the surface draws it larger too, in page millimetres. */
.cover-transform-handle[data-hovered="true"] {
  fill-opacity: 1;
}

/* A locked Layer cannot be resized or turned: its box is dashed, and a
   small padlock badge hangs on its corner instead of grips. */
.cover-transform[data-locked="true"] .cover-transform-box {
  stroke-dasharray: 4 3;
}

.cover-transform-lock {
  pointer-events: none;
}

.cover-transform-lock-body {
  fill: var(--color-primary);
}

.cover-transform-lock-shackle {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1.5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.cover-transform-hit {
  fill: transparent;
  stroke: none;
  pointer-events: all;
}

/* The box a resize started from (#795): dashed, so the author compares
   the old size with the live one. It guides rather than grips, so it
   never takes a pointer. */
.cover-transform-ghost {
  fill: none;
  stroke: var(--color-primary);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  vector-effect: non-scaling-stroke;
  opacity: 0.6;
  pointer-events: none;
}

/* One tick at every 15° step while a Shift turn runs (#795), so the
   author sees where the snap will land. */
.cover-transform-tick {
  stroke: var(--color-primary);
  stroke-width: 1.5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}

/* The readout chip beside the pointer during a drag (#795): the host's
   foreground as its surface and the page colour as its ink, so it reads
   in both themes over the Cover's own page. Its geometry is sized in page
   millimetres from the screen scale, like the handles. */
.cover-readout {
  pointer-events: none;
}

.cover-readout-chip {
  fill: var(--color-foreground);
  fill-opacity: 0.85;
}

.cover-readout-text {
  fill: var(--color-background);
}
`;
