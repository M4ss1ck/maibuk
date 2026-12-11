import { sceneToSvg } from "./scene";
import { SCALE_BAR_STAMP_REF } from "./stamps";
import { isMapColor, isMapStyleId } from "./styles";
import { templateElements, templateStyle, type MapTemplateId } from "./templates";
import { isTextureId, type TextureId } from "./textures";

export const DATA_VERSION = 1;

export const INDEX_KEY = "index";

export function mapKey(id: string): string {
  return `map:${id}`;
}

export const PAGE_PRESETS = ["portrait", "landscape", "spread", "square"] as const;
export type PagePreset = (typeof PAGE_PRESETS)[number];

export const PAGE_SIZES: Readonly<Record<PagePreset, { widthMm: number; heightMm: number }>> = {
  portrait: { widthMm: 152.4, heightMm: 228.6 },
  landscape: { widthMm: 228.6, heightMm: 152.4 },
  spread: { widthMm: 304.8, heightMm: 228.6 },
  square: { widthMm: 203.2, heightMm: 203.2 },
};

export interface MapPage {
  preset: PagePreset;
  widthMm: number;
  heightMm: number;
}

export const MAP_ELEMENT_KINDS = ["line", "fill", "stamp", "label", "image"] as const;
export type MapElementKind = (typeof MAP_ELEMENT_KINDS)[number];

export type MapPoint = [number, number];

export interface MapElementBase {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
}

export interface MapLineElement extends MapElementBase {
  kind: "line";
  points: MapPoint[];
  style: LineStyleId;
  enclosesFills: boolean;
  closed: boolean;
  curves: boolean[];
  roughened: boolean;
  shape?: MapShape;
  convertedFrom?: ShapeKind;
  softEdge?: number;
  color?: string;
}

export interface MapFillContent {
  color?: string;
  texture?: TextureId;
  scatter?: MapFillScatter;
  customFill?: string;
}

export interface MapFillScatter {
  stamp: string;
  spacing: number;
  seed: number;
}

export interface MapFillOutline {
  points: MapPoint[];
  curves: boolean[];
  roughened: boolean;
}

export interface MapFillElement extends MapElementBase {
  kind: "fill";
  anchor: MapPoint;
  outline?: MapFillOutline;
  content: MapFillContent;
  softEdge?: number;
}

export const STAMP_SCALE_UNITS = ["km", "mi"] as const;
export type StampScaleUnit = (typeof STAMP_SCALE_UNITS)[number];

export interface MapStampScale {
  unit: StampScaleUnit;
  span: number;
}

export interface MapStampTransform {
  x: number;
  y: number;
  size: number;
  rotation: number;
}

export interface MapStampElement extends MapElementBase {
  kind: "stamp";
  stampRef: string;
  transform: MapStampTransform;
  color?: string;
  scale?: MapStampScale;
}

export interface MapImageElement extends MapElementBase {
  kind: "image";
  assetRef: string;
  transform: MapStampTransform;
  opacity: number;
  exportable: boolean;
}

export const MIN_IMAGE_OPACITY = 0.05;
export const MAX_IMAGE_OPACITY = 1;

export const DEFAULT_STAMP_SIZE_MM = 12;

export const DEFAULT_SCALE_BAR_SIZE_MM = 40;

export const MIN_STAMP_SIZE_MM = 1;

export const LINE_STROKE = "#1f2933";

export const DEFAULT_STAMP_SCALE: MapStampScale = { unit: "km", span: 1000 };

export const MAP_LABEL_FONTS = [
  "im-fell-english",
  "cinzel",
  "uncial-antiqua",
  "medieval-sharp",
] as const;

export type MapLabelFont = (typeof MAP_LABEL_FONTS)[number] | "pdf";

export const MAP_LABEL_FONT_FAMILIES: Readonly<Record<MapLabelFont, string>> = {
  "im-fell-english": "IM Fell English",
  cinzel: "Cinzel",
  "uncial-antiqua": "Uncial Antiqua",
  "medieval-sharp": "MedievalSharp",
  pdf: "Maibuk PDF Font",
};

export const LABEL_FONT_IDS: readonly MapLabelFont[] = [...MAP_LABEL_FONTS, "pdf"];

export const DEFAULT_LABEL_FONT: MapLabelFont = "im-fell-english";

export const DEFAULT_LABEL_WIDTH_MM = 55;

export const MIN_LABEL_WIDTH_MM = 1;

export const DEFAULT_LABEL_SIZE_MM = 6;

export const MIN_LABEL_SIZE_MM = 1;

export const DEFAULT_LABEL_HALO_MM = 0.8;

export const BEND_SNAP_MM = 0.5;

export const LABEL_SIZINGS = ["auto", "fixed"] as const;
export type LabelSizing = (typeof LABEL_SIZINGS)[number];

export function isLabelSizing(value: unknown): value is LabelSizing {
  return LABEL_SIZINGS.some((sizing) => sizing === value);
}

export interface MapLabelElement extends MapElementBase {
  kind: "label";
  text: string;
  x: number;
  y: number;
  rotation: number;
  width: number;
  sizing: LabelSizing;
  bend: number;
  font: MapLabelFont;
  size: number;
  letterSpacing: number;
  color?: string;
  halo: number;
}

export const SHAPE_KINDS = ["ellipse", "rectangle", "polygon"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const MIN_SHAPE_SIZE_MM = 1;

export const DEFAULT_SHAPE_SIZE_MM = 40;

export const DEFAULT_POLYGON_SIDES = 6;
export const MIN_POLYGON_SIDES = 3;
export const MAX_POLYGON_SIDES = 12;

export interface MapShape {
  kind: ShapeKind;
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
  sides: number;
  cornerRadius: number;
}

export const LINE_STYLE_IDS = ["coast", "river", "road", "border", "coastRipple", "plain"] as const;
export type LineStyleId = (typeof LINE_STYLE_IDS)[number];

export const LINE_STYLE_DEFAULT_ENCLOSES: Readonly<Record<LineStyleId, boolean>> = {
  coast: true,
  river: false,
  road: false,
  border: true,
  coastRipple: false,
  plain: true,
};

export const DEFAULT_FILL_COLOR = "#c8d5a3";

export function curvedSegments(pointCount: number, closed: boolean): boolean[] {
  return Array.from({ length: pointCount - 1 + (closed ? 1 : 0) }, () => true);
}

export type MapElement =
  | MapLineElement
  | MapFillElement
  | MapStampElement
  | MapLabelElement
  | MapImageElement;

export function isAreaFill(
  element: MapElement
): element is MapFillElement & { outline: MapFillOutline } {
  return element.kind === "fill" && element.outline !== undefined;
}

export interface MapDocument {
  id: string;
  bookId: string | null;
  name: string;
  page: MapPage;
  styleId: string;
  overrides: Record<string, unknown>;
  elements: MapElement[];
  createdAt: number;
  updatedAt: number;
  dataVersion: number;
  labelFont?: MapLabelFont;
}

export interface MapIndexEntry {
  id: string;
  bookId: string | null;
  name: string;
  preset: PagePreset;
  updatedAt: number;
  preview: string;
}

export const DEFAULT_STYLE_ID = "atlas";

export const MAX_NAME_LENGTH = 120;

export interface MapStorage {
  get(input: { key: string }): Promise<unknown>;
  set(input: { key: string; value: unknown }): Promise<null>;
  delete(input: { key: string }): Promise<null>;
}

export interface NewMap {
  name: string;
  bookId: string | null;
  preset: PagePreset;
  templateId?: MapTemplateId;
  language?: string;
}

export interface MapStore {
  list(): Promise<MapIndexEntry[]>;
  load(id: string): Promise<MapDocument | null>;
  create(input: NewMap): Promise<MapIndexEntry>;
  rename(id: string, name: string): Promise<MapIndexEntry>;
  save(doc: MapDocument): Promise<void>;
  remove(id: string): Promise<void>;
}

export function randomMapId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function mapPreview(
  map: Pick<MapDocument, "page" | "elements"> & { styleId?: string }
): string {
  return `data:image/svg+xml,${encodeURIComponent(sceneToSvg(map))}`;
}

function indexEntryFor(map: MapDocument): MapIndexEntry {
  return {
    id: map.id,
    bookId: map.bookId,
    name: map.name,
    preset: map.page.preset,
    updatedAt: map.updatedAt,
    preview: mapPreview(map),
  };
}

function isPagePreset(value: unknown): value is PagePreset {
  return typeof value === "string" && (PAGE_PRESETS as readonly string[]).includes(value);
}

function isMapElementKind(value: unknown): value is MapElementKind {
  return typeof value === "string" && (MAP_ELEMENT_KINDS as readonly string[]).includes(value);
}

function isLineStyleId(value: unknown): value is LineStyleId {
  return typeof value === "string" && (LINE_STYLE_IDS as readonly string[]).includes(value);
}

export function isStampScaleUnit(value: unknown): value is StampScaleUnit {
  return typeof value === "string" && (STAMP_SCALE_UNITS as readonly string[]).includes(value);
}

export function isShapeKind(value: unknown): value is ShapeKind {
  return typeof value === "string" && (SHAPE_KINDS as readonly string[]).includes(value);
}

export function isLabelFont(value: unknown): value is MapLabelFont {
  return typeof value === "string" && (LABEL_FONT_IDS as readonly string[]).includes(value);
}

export function labelFontFamily(font: string): string {
  return MAP_LABEL_FONT_FAMILIES[isLabelFont(font) ? font : DEFAULT_LABEL_FONT];
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isMapPoint(value: unknown): value is MapPoint {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    Number.isFinite(value[0]) &&
    typeof value[1] === "number" &&
    Number.isFinite(value[1])
  );
}

function isCurveFlags(value: unknown, length: number): value is boolean[] {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every((flag) => typeof flag === "boolean")
  );
}

function isLineStyleFields(element: Record<string, unknown>, pointCount: number): boolean {
  if (element.style !== undefined && !isLineStyleId(element.style)) return false;
  if (element.color !== undefined && !isMapColor(element.color)) return false;
  if (element.enclosesFills !== undefined && typeof element.enclosesFills !== "boolean")
    return false;
  if (element.closed !== undefined && typeof element.closed !== "boolean") return false;
  if (element.roughened !== undefined && typeof element.roughened !== "boolean") return false;
  if (element.curves !== undefined) {
    const segments = pointCount - 1 + (element.closed === true ? 1 : 0);
    if (!isCurveFlags(element.curves, segments)) return false;
  }
  return true;
}

function isStampScale(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const scale = value as Record<string, unknown>;
  return isStampScaleUnit(scale.unit) && isFiniteNumber(scale.span) && scale.span > 0;
}

function isStampTransform(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const transform = value as Record<string, unknown>;
  return (
    isFiniteNumber(transform.x) &&
    isFiniteNumber(transform.y) &&
    isFiniteNumber(transform.size) &&
    transform.size > 0 &&
    isFiniteNumber(transform.rotation)
  );
}

function isSoftEdge(value: unknown): boolean {
  return value === undefined || (isFiniteNumber(value) && value >= 0);
}

function isFillOutline(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const outline = value as Record<string, unknown>;
  if (!Array.isArray(outline.points) || outline.points.length < 3) return false;
  if (!outline.points.every(isMapPoint)) return false;
  if (!isCurveFlags(outline.curves, outline.points.length)) return false;
  return typeof outline.roughened === "boolean";
}

function isFillScatter(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const scatter = value as Record<string, unknown>;
  return (
    typeof scatter.stamp === "string" &&
    scatter.stamp !== "" &&
    isFiniteNumber(scatter.spacing) &&
    scatter.spacing > 0 &&
    isFiniteNumber(scatter.seed)
  );
}

function isFillContent(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const content = value as Record<string, unknown>;
  if (content.color !== undefined && !isMapColor(content.color)) return false;
  if (content.texture !== undefined && !isTextureId(content.texture)) return false;
  if (content.scatter !== undefined && !isFillScatter(content.scatter)) return false;
  if (content.customFill !== undefined && typeof content.customFill !== "string") return false;
  if (content.customFill === "") return false;
  return (
    content.color !== undefined ||
    content.texture !== undefined ||
    content.scatter !== undefined ||
    content.customFill !== undefined
  );
}

function isLabelFields(element: Record<string, unknown>): boolean {
  if (typeof element.text !== "string") return false;
  if (!isFiniteNumber(element.x) || !isFiniteNumber(element.y)) return false;
  if (!isFiniteNumber(element.rotation)) return false;
  if (!isFiniteNumber(element.width) || element.width <= 0) return false;
  if (!isFiniteNumber(element.bend)) return false;
  if (element.sizing !== undefined && !isLabelSizing(element.sizing)) return false;
  if (element.font !== undefined && typeof element.font !== "string") return false;
  if (!isFiniteNumber(element.size) || element.size <= 0) return false;
  if (!isFiniteNumber(element.letterSpacing)) return false;
  if (!isFiniteNumber(element.halo) || element.halo < 0) return false;
  return element.color === undefined || isMapColor(element.color);
}

function isImageFields(element: Record<string, unknown>): boolean {
  return (
    typeof element.assetRef === "string" &&
    element.assetRef !== "" &&
    isStampTransform(element.transform) &&
    isFiniteNumber(element.opacity) &&
    typeof element.exportable === "boolean"
  );
}

function isMapElement(value: unknown): value is MapElement {
  if (typeof value !== "object" || value === null) return false;
  const element = value as Record<string, unknown>;
  if (
    typeof element.id !== "string" ||
    !isMapElementKind(element.kind) ||
    typeof element.name !== "string" ||
    typeof element.hidden !== "boolean" ||
    typeof element.locked !== "boolean"
  ) {
    return false;
  }
  if (element.kind === "line") {
    if (!Array.isArray(element.points) || element.points.length < 2) return false;
    if (!element.points.every(isMapPoint)) return false;
    return isLineStyleFields(element, element.points.length) && isSoftEdge(element.softEdge);
  }
  if (element.kind === "fill") {
    if (!isMapPoint(element.anchor)) return false;
    if (element.outline !== undefined && !isFillOutline(element.outline)) return false;
    return isFillContent(element.content) && isSoftEdge(element.softEdge);
  }
  if (element.kind === "stamp") {
    return (
      typeof element.stampRef === "string" &&
      element.stampRef !== "" &&
      (element.color === undefined || isMapColor(element.color)) &&
      isStampTransform(element.transform) &&
      (element.scale === undefined || isStampScale(element.scale))
    );
  }
  if (element.kind === "label") return isLabelFields(element);
  if (element.kind === "image") return isImageFields(element);
  return true;
}

function isIndexEntry(value: unknown): value is MapIndexEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    (entry.bookId === null || typeof entry.bookId === "string") &&
    typeof entry.name === "string" &&
    isPagePreset(entry.preset) &&
    typeof entry.updatedAt === "number" &&
    typeof entry.preview === "string"
  );
}

export function isMapDocument(value: unknown): value is MapDocument {
  if (typeof value !== "object" || value === null) return false;
  const map = value as Record<string, unknown>;
  const page = map.page as Record<string, unknown> | null | undefined;
  return (
    typeof map.id === "string" &&
    typeof map.name === "string" &&
    (map.bookId === null || typeof map.bookId === "string") &&
    Array.isArray(map.elements) &&
    map.elements.every(isMapElement) &&
    typeof page === "object" &&
    page !== null &&
    isPagePreset(page.preset) &&
    typeof page.widthMm === "number" &&
    typeof page.heightMm === "number"
  );
}

export interface NewStamp {
  id: string;
  name: string;
  stampRef: string;
  point: MapPoint;
  size?: number;
  rotation?: number;
  color?: string;
  scale?: MapStampScale;
}

export function newStamp(input: NewStamp): MapStampElement {
  const scale =
    input.scale ?? (input.stampRef === SCALE_BAR_STAMP_REF ? DEFAULT_STAMP_SCALE : undefined);
  const size =
    input.size ??
    (input.stampRef === SCALE_BAR_STAMP_REF ? DEFAULT_SCALE_BAR_SIZE_MM : DEFAULT_STAMP_SIZE_MM);
  return {
    id: input.id,
    kind: "stamp",
    name: input.name,
    hidden: false,
    locked: false,
    stampRef: input.stampRef,
    transform: {
      x: input.point[0],
      y: input.point[1],
      size,
      rotation: input.rotation ?? 0,
    },
    ...(input.color === undefined ? {} : { color: input.color }),
    ...(scale === undefined ? {} : { scale }),
  };
}

export interface NewLabel {
  id: string;
  name: string;
  text: string;
  point: MapPoint;
  width?: number;
  sizing?: LabelSizing;
  bend?: number;
  rotation?: number;
  font?: MapLabelFont;
  size?: number;
  letterSpacing?: number;
  color?: string;
  halo?: number;
}

export function newLabel(input: NewLabel): MapLabelElement {
  return {
    id: input.id,
    kind: "label",
    name: input.name,
    hidden: false,
    locked: false,
    text: input.text,
    x: input.point[0],
    y: input.point[1],
    rotation: input.rotation ?? 0,
    width: input.width ?? DEFAULT_LABEL_WIDTH_MM,
    sizing: input.sizing ?? "auto",
    bend: input.bend ?? 0,
    font: input.font ?? DEFAULT_LABEL_FONT,
    size: input.size ?? DEFAULT_LABEL_SIZE_MM,
    letterSpacing: input.letterSpacing ?? 0,
    halo: input.halo ?? DEFAULT_LABEL_HALO_MM,
    ...(input.color === undefined ? {} : { color: input.color }),
  };
}

function roundedPathCoordinate(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function labelBaselinePath(
  label: Pick<MapLabelElement, "x" | "y" | "rotation" | "bend">,
  width: number
): string {
  const half = width / 2;
  const angle = (label.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const place = (dx: number, dy: number): MapPoint => [
    label.x + dx * cos - dy * sin,
    label.y + dx * sin + dy * cos,
  ];
  const start = place(-half, 0);
  const control = place(0, -2 * label.bend);
  const end = place(half, 0);
  return `M ${roundedPathCoordinate(start[0])} ${roundedPathCoordinate(start[1])} Q ${roundedPathCoordinate(control[0])} ${roundedPathCoordinate(control[1])} ${roundedPathCoordinate(end[0])} ${roundedPathCoordinate(end[1])}`;
}

export function bendFromPoint(
  label: Pick<MapLabelElement, "x" | "y" | "rotation">,
  point: MapPoint
): number {
  const angle = (label.rotation * Math.PI) / 180;
  const dx = point[0] - label.x;
  const dy = point[1] - label.y;
  const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
  const rounded = Math.round(bend * 10) / 10;
  return Math.abs(rounded) < BEND_SNAP_MM ? 0 : rounded;
}

function cleanName(name: string): string {
  const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
  if (trimmed === "") throw new Error("empty-name");
  return trimmed;
}

function maxCornerRadius(width: number, height: number): number {
  return Math.min(width, height) / 2;
}

export function normalizeShape(value: unknown): MapShape | null {
  if (typeof value !== "object" || value === null) return null;
  const stored = value as Record<string, unknown>;
  if (!isShapeKind(stored.kind)) return null;
  const { cx, cy, width, height } = stored;
  if (!isFiniteNumber(cx) || !isFiniteNumber(cy)) return null;
  if (!isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width <= 0 || height <= 0) return null;
  const rotation = stored.rotation === undefined ? 0 : stored.rotation;
  const sides = stored.sides === undefined ? DEFAULT_POLYGON_SIDES : stored.sides;
  const cornerRadius = stored.cornerRadius === undefined ? 0 : stored.cornerRadius;
  if (!isFiniteNumber(rotation) || !isFiniteNumber(sides) || !isFiniteNumber(cornerRadius)) {
    return null;
  }
  return {
    kind: stored.kind,
    cx,
    cy,
    width,
    height,
    rotation,
    sides: Math.min(MAX_POLYGON_SIDES, Math.max(MIN_POLYGON_SIDES, Math.round(sides))),
    cornerRadius: Math.min(maxCornerRadius(width, height), Math.max(0, cornerRadius)),
  };
}

function normalizeLine(line: MapLineElement): MapLineElement {
  const { shape: storedShape, convertedFrom: storedConvertedFrom, ...lineFields } = line;
  const stored = lineFields as Partial<MapLineElement>;
  const style = stored.style ?? "plain";
  const closed = stored.closed ?? false;
  const shape = normalizeShape(storedShape);
  const convertedFrom = isShapeKind(storedConvertedFrom) ? storedConvertedFrom : null;
  return {
    ...lineFields,
    style,
    enclosesFills: stored.enclosesFills ?? LINE_STYLE_DEFAULT_ENCLOSES[style],
    closed,
    curves: stored.curves ?? curvedSegments(line.points.length, closed),
    roughened: stored.roughened ?? false,
    ...(shape === null ? {} : { shape }),
    ...(convertedFrom === null ? {} : { convertedFrom }),
  };
}

export function normalizeSoftEdge<T extends MapLineElement | MapFillElement>(element: T): T {
  if (element.softEdge === undefined || element.softEdge > 0) return element;
  const sharp = { ...element };
  delete sharp.softEdge;
  return sharp;
}

function normalizeLabel(label: MapLabelElement): MapLabelElement {
  const font = isLabelFont(label.font) ? label.font : DEFAULT_LABEL_FONT;
  const sizing = isLabelSizing(label.sizing) ? label.sizing : "fixed";
  if (font === label.font && sizing === label.sizing) return label;
  return { ...label, font, sizing };
}

function normalizeStamp(stamp: MapStampElement): MapStampElement {
  if (stamp.color !== LINE_STROKE) return stamp;
  const styled = { ...stamp };
  delete styled.color;
  return styled;
}

function normalizeImage(image: MapImageElement): MapImageElement {
  const opacity = Math.min(MAX_IMAGE_OPACITY, Math.max(MIN_IMAGE_OPACITY, image.opacity));
  return opacity === image.opacity ? image : { ...image, opacity };
}

function normalizeFill(fill: MapFillElement): MapFillElement {
  if (fill.content.color !== DEFAULT_FILL_COLOR) return fill;
  return { ...fill, content: { ...fill.content, color: "land" } };
}

function normalizeDocument(map: MapDocument): MapDocument {
  const styleId = isMapStyleId(map.styleId) ? map.styleId : DEFAULT_STYLE_ID;
  return {
    ...map,
    styleId,
    elements: map.elements.map((element) => {
      if (element.kind === "line") return normalizeSoftEdge(normalizeLine(element));
      if (element.kind === "fill") return normalizeSoftEdge(normalizeFill(element));
      if (element.kind === "stamp") return normalizeStamp(element);
      if (element.kind === "label") return normalizeLabel(element);
      if (element.kind === "image") return normalizeImage(element);
      return element;
    }),
  };
}

function newestFirst(entries: MapIndexEntry[]): MapIndexEntry[] {
  return [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function createMapStore(
  storage: MapStorage,
  options: { now?: () => number; newId?: () => string } = {}
): MapStore {
  const now = options.now ?? Date.now;
  const newId = options.newId ?? randomMapId;
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function readIndex(): Promise<MapIndexEntry[]> {
    const value = await storage.get({ key: INDEX_KEY });
    return Array.isArray(value) ? value.filter(isIndexEntry) : [];
  }

  async function writeIndex(entries: MapIndexEntry[]): Promise<void> {
    await storage.set({ key: INDEX_KEY, value: entries });
  }

  return {
    async list() {
      return newestFirst(await readIndex());
    },

    load(id) {
      return serial(async () => {
        const stored = await storage.get({ key: mapKey(id) });
        return isMapDocument(stored) ? normalizeDocument(stored) : null;
      });
    },

    create(input) {
      return serial(async () => {
        const name = cleanName(input.name);
        const at = now();
        const page: MapPage = { preset: input.preset, ...PAGE_SIZES[input.preset] };
        const templateId = input.templateId;
        const map: MapDocument = {
          id: newId(),
          bookId: input.bookId,
          name,
          page,
          styleId: templateId === undefined ? DEFAULT_STYLE_ID : templateStyle(templateId),
          overrides: {},
          elements:
            templateId === undefined
              ? []
              : templateElements(templateId, page, name, () => newId(), input.language),
          createdAt: at,
          updatedAt: at,
          dataVersion: DATA_VERSION,
        };
        const entry = indexEntryFor(map);
        const index = await readIndex();
        await storage.set({ key: mapKey(map.id), value: map });
        try {
          await writeIndex([...index, entry]);
        } catch (error) {
          await storage.delete({ key: mapKey(map.id) }).catch(() => null);
          throw error;
        }
        return entry;
      });
    },

    rename(id, nextName) {
      return serial(async () => {
        const name = cleanName(nextName);
        const stored = await storage.get({ key: mapKey(id) });
        if (!isMapDocument(stored)) throw new Error("not-found");
        const map: MapDocument = { ...normalizeDocument(stored), name, updatedAt: now() };
        const entry = indexEntryFor(map);
        const index = await readIndex();
        await storage.set({ key: mapKey(id), value: map });
        try {
          await writeIndex([...index.filter((row) => row.id !== id), entry]);
        } catch (error) {
          await storage.set({ key: mapKey(id), value: stored }).catch(() => null);
          throw error;
        }
        return entry;
      });
    },

    save(doc) {
      return serial(async () => {
        if (!isMapDocument(doc)) throw new Error("invalid-map");
        const stored = await storage.get({ key: mapKey(doc.id) });
        if (!isMapDocument(stored)) throw new Error("not-found");
        const map: MapDocument = { ...doc, updatedAt: now() };
        const entry = indexEntryFor(map);
        const index = await readIndex();
        await storage.set({ key: mapKey(map.id), value: map });
        try {
          await writeIndex([...index.filter((row) => row.id !== map.id), entry]);
        } catch (error) {
          await storage.set({ key: mapKey(map.id), value: stored }).catch(() => null);
          throw error;
        }
      });
    },

    remove(id) {
      return serial(async () => {
        const index = await readIndex();
        if (index.some((row) => row.id === id)) {
          await writeIndex(index.filter((row) => row.id !== id));
        }
        await storage.delete({ key: mapKey(id) });
      });
    },
  };
}

export async function migrateMapsData(_storage: MapStorage, from: number): Promise<void> {
  if (from === DATA_VERSION) return;
  throw new Error(`Maps cannot migrate data from version ${from}`);
}
