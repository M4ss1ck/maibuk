import type { Locator, Page } from "@playwright/test";

type PagePoint = readonly [number, number];

export type BoxFraction = readonly [number, number];

const FROM: readonly [number, number] = [0.3, 0.35];
const TO: readonly [number, number] = [0.6, 0.55];
const SHAPE_FROM: readonly [number, number] = [0.3, 0.3];
const SHAPE_TO: readonly [number, number] = [0.55, 0.45];
const AREA_CORNERS: readonly (readonly [number, number])[] = [
  [0.34, 0.36],
  [0.62, 0.42],
  [0.44, 0.62],
];
const STEPS = 12;

export async function drawStroke(page: Page, surface: Locator): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = (fraction: readonly [number, number]) => ({
    x: box.x + box.width * fraction[0],
    y: box.y + box.height * fraction[1],
  });
  const from = at(FROM);
  const to = at(TO);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= STEPS; step += 1) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * step) / STEPS,
      from.y + ((to.y - from.y) * step) / STEPS
    );
  }
  await page.mouse.up();
}

export async function strokeBetween(
  page: Page,
  surface: Locator,
  from: PagePoint,
  to: PagePoint
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = async (point: PagePoint) => {
    const [fx, fy] = await fractionOfPagePoint(surface, point);
    return { x: box.x + box.width * fx, y: box.y + box.height * fy };
  };
  const start = await at(from);
  const end = await at(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= STEPS; step += 1) {
    await page.mouse.move(
      start.x + ((end.x - start.x) * step) / STEPS,
      start.y + ((end.y - start.y) * step) / STEPS
    );
  }
  await page.mouse.up();
}

export async function drawArea(page: Page, surface: Locator): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = (fraction: readonly [number, number]) => ({
    x: box.x + box.width * fraction[0],
    y: box.y + box.height * fraction[1],
  });
  const corners = [...AREA_CORNERS, AREA_CORNERS[0]].map(at);
  await page.mouse.move(corners[0].x, corners[0].y);
  await page.mouse.down();
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1];
    const to = corners[index];
    for (let step = 1; step <= STEPS; step += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / STEPS,
        from.y + ((to.y - from.y) * step) / STEPS
      );
    }
  }
  await page.mouse.up();
}

export async function dragShape(
  page: Page,
  surface: Locator,
  { constrain = false, during }: { constrain?: boolean; during?: () => Promise<void> } = {}
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = (fraction: readonly [number, number]) => ({
    x: box.x + box.width * fraction[0],
    y: box.y + box.height * fraction[1],
  });
  const from = at(SHAPE_FROM);
  const to = at(SHAPE_TO);
  if (constrain) await page.keyboard.down("Shift");
  try {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= STEPS; step += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * step) / STEPS,
        from.y + ((to.y - from.y) * step) / STEPS
      );
    }
    if (during !== undefined) await during();
    await page.mouse.up();
  } finally {
    if (constrain) await page.keyboard.up("Shift");
  }
}

function fitToBox(
  box: { x: number; y: number; width: number; height: number },
  viewBox: readonly number[]
): (point: PagePoint) => { x: number; y: number } {
  const [viewX, viewY, viewWidth, viewHeight] = viewBox;
  if (viewWidth <= 0 || viewHeight <= 0)
    throw new Error(`unexpected viewBox: ${viewBox.join(" ")}`);
  const scale = Math.min(box.width / viewWidth, box.height / viewHeight);
  const left = box.x + (box.width - viewWidth * scale) / 2;
  const top = box.y + (box.height - viewHeight * scale) / 2;
  return ([x, y]) => ({ x: left + (x - viewX) * scale, y: top + (y - viewY) * scale });
}

export async function clickPagePoint(
  page: Page,
  surface: Locator,
  point: PagePoint
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const at = fitToBox(box, viewBox.split(" ").map(Number))(point);
  await page.mouse.click(at.x, at.y);
}

export async function dblclickPagePoint(
  page: Page,
  surface: Locator,
  point: PagePoint
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const at = fitToBox(box, viewBox.split(" ").map(Number))(point);
  await page.mouse.dblclick(at.x, at.y);
}

export async function eraseAcross(
  page: Page,
  surface: Locator,
  from: PagePoint,
  to: PagePoint
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const toScreen = fitToBox(box, viewBox.split(" ").map(Number));
  const start = toScreen(from);
  const end = toScreen(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= STEPS; step += 1) {
    await page.mouse.move(
      start.x + ((end.x - start.x) * step) / STEPS,
      start.y + ((end.y - start.y) * step) / STEPS
    );
  }
  await page.mouse.up();
}

export async function dragPagePoint(
  page: Page,
  surface: Locator,
  from: PagePoint,
  to: PagePoint,
  { constrain = false, during }: { constrain?: boolean; during?: () => Promise<void> } = {}
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const toScreen = fitToBox(box, viewBox.split(" ").map(Number));
  const start = toScreen(from);
  const end = toScreen(to);
  if (constrain) await page.keyboard.down("Shift");
  try {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let step = 1; step <= STEPS; step += 1) {
      await page.mouse.move(
        start.x + ((end.x - start.x) * step) / STEPS,
        start.y + ((end.y - start.y) * step) / STEPS
      );
    }
    if (during !== undefined) await during();
    await page.mouse.up();
  } finally {
    if (constrain) await page.keyboard.up("Shift");
  }
}

export async function dragBendHandle(
  page: Page,
  surface: Locator,
  handle: Locator,
  to: PagePoint
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const cx = await handle.getAttribute("cx");
  const cy = await handle.getAttribute("cy");
  if (cx === null || cy === null) throw new Error("the bend handle has no apex to drag from");
  const toScreen = fitToBox(box, viewBox.split(" ").map(Number));
  const start = toScreen([Number(cx), Number(cy)]);
  const end = toScreen(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= STEPS; step += 1) {
    await page.mouse.move(
      start.x + ((end.x - start.x) * step) / STEPS,
      start.y + ((end.y - start.y) * step) / STEPS
    );
  }
  await page.mouse.up();
}

export async function dragTransformHandle(
  page: Page,
  surface: Locator,
  handle: Locator,
  to: PagePoint
): Promise<void> {
  const grip = await handle.boundingBox();
  if (grip === null) throw new Error("the transform handle has no box to grab");
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const toScreen = fitToBox(box, viewBox.split(" ").map(Number));
  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  const end = toScreen(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= STEPS; step += 1) {
    await page.mouse.move(
      start.x + ((end.x - start.x) * step) / STEPS,
      start.y + ((end.y - start.y) * step) / STEPS
    );
  }
  await page.mouse.up();
}

interface SurfaceMapping {
  box: { x: number; y: number; width: number; height: number };
  scale: number;
  left: number;
  top: number;
  view: { x: number; y: number; width: number; height: number };
}

async function surfaceMapping(surface: Locator): Promise<SurfaceMapping> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const viewBox = await surface.getAttribute("viewBox");
  if (viewBox === null) throw new Error("the Frame's drawing surface has no viewBox");
  const [x, y, width, height] = viewBox.split(" ").map(Number);
  if (width <= 0 || height <= 0) throw new Error(`unexpected viewBox: ${viewBox}`);
  const scale = Math.min(box.width / width, box.height / height);
  return {
    box,
    scale,
    left: box.x + (box.width - width * scale) / 2,
    top: box.y + (box.height - height * scale) / 2,
    view: { x, y, width, height },
  };
}

export async function pagePointAt(surface: Locator, fraction: BoxFraction): Promise<PagePoint> {
  const { box, scale, left, top, view } = await surfaceMapping(surface);
  return [
    view.x + (box.x + box.width * fraction[0] - left) / scale,
    view.y + (box.y + box.height * fraction[1] - top) / scale,
  ];
}

export async function fractionOfPagePoint(
  surface: Locator,
  point: PagePoint
): Promise<BoxFraction> {
  const { box, scale, left, top, view } = await surfaceMapping(surface);
  return [
    (left + (point[0] - view.x) * scale - box.x) / box.width,
    (top + (point[1] - view.y) * scale - box.y) / box.height,
  ];
}

export async function millimetresPerPixel(surface: Locator): Promise<number> {
  return 1 / (await surfaceMapping(surface)).scale;
}

export async function wheelAt(
  page: Page,
  surface: Locator,
  fraction: BoxFraction,
  { ctrl = true, notches = 1 }: { ctrl?: boolean; notches?: number } = {}
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = { x: box.x + box.width * fraction[0], y: box.y + box.height * fraction[1] };
  await page.mouse.move(at.x, at.y);
  if (!ctrl) {
    for (let notch = 0; notch < notches; notch += 1) await page.mouse.wheel(0, -100);
    return;
  }
  await page.keyboard.down("Control");
  try {
    for (let notch = 0; notch < notches; notch += 1) await page.mouse.wheel(0, -100);
  } finally {
    await page.keyboard.up("Control");
  }
}

export async function dragPan(
  page: Page,
  surface: Locator,
  from: BoxFraction,
  to: BoxFraction,
  { space = true }: { space?: boolean } = {}
): Promise<void> {
  const box = await surface.boundingBox();
  if (box === null) throw new Error("the Frame's drawing surface has no box to draw on");
  const at = (fraction: BoxFraction) => ({
    x: box.x + box.width * fraction[0],
    y: box.y + box.height * fraction[1],
  });
  const start = at(from);
  const end = at(to);
  await page.mouse.move(start.x, start.y);
  if (space) await page.keyboard.down(" ");
  try {
    await page.mouse.down();
    for (let step = 1; step <= STEPS; step += 1) {
      await page.mouse.move(
        start.x + ((end.x - start.x) * step) / STEPS,
        start.y + ((end.y - start.y) * step) / STEPS
      );
    }
    await page.mouse.up();
  } finally {
    if (space) await page.keyboard.up(" ");
  }
}

export async function fontLoaded(surface: Locator, family: string): Promise<boolean> {
  return surface.evaluate(async (_element, wanted) => {
    await document.fonts.load(`12px "${wanted}"`);
    let loaded = false;
    document.fonts.forEach((face) => {
      if (face.family.replace(/["']/g, "") === wanted && face.status === "loaded") loaded = true;
    });
    return loaded;
  }, family);
}

export interface FrameBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelInk {
  lengths: number[];
  ink: FrameBox;
  baseline: FrameBox;
}

export async function labelInk(surface: Locator): Promise<LabelInk> {
  return surface.evaluate((element) => {
    if (!(element instanceof SVGSVGElement)) throw new Error("the Frame's surface is no svg");
    const svg = element;
    const texts = Array.from(
      svg.querySelectorAll<SVGTextElement>("g[data-element-id] text.map-line")
    );
    const ink = texts[texts.length - 1];
    if (ink === undefined) throw new Error("the Frame drew no Map Label text");
    const baseline = ink.closest("g[data-element-id]")?.querySelector("path.map-hit");
    if (!(baseline instanceof SVGGraphicsElement)) {
      throw new Error("the Frame drew no Map Label baseline");
    }
    const box = (rect: DOMRect) => ({
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
    });
    return {
      lengths: texts.map((text) => text.getComputedTextLength()),
      ink: box(ink.getBoundingClientRect()),
      baseline: box(baseline.getBoundingClientRect()),
    };
  });
}

export interface ScatterPaint {
  outline: FrameBox;
  outside: { x: number; y: number; outsideBy: number; painted: boolean }[];
  inside: boolean;
}

export async function scatterPaint(surface: Locator): Promise<ScatterPaint> {
  return surface.evaluate((element) => {
    if (!(element instanceof SVGSVGElement)) throw new Error("the Frame's surface is no svg");
    const svg = element;
    const matrix = svg.getScreenCTM();
    if (matrix === null) throw new Error("the Frame has no screen matrix");
    const screenBox = (x: number, y: number, width: number, height: number): FrameBox => {
      const start = new DOMPoint(x, y).matrixTransform(matrix);
      const end = new DOMPoint(x + width, y + height).matrixTransform(matrix);
      return {
        left: Math.min(start.x, end.x),
        top: Math.min(start.y, end.y),
        right: Math.max(start.x, end.x),
        bottom: Math.max(start.y, end.y),
      };
    };

    const area = svg.querySelector("g[data-element-id] path.map-line");
    if (!(area instanceof SVGGraphicsElement)) throw new Error("the Fill painted no area");
    const { x, y, width, height } = area.getBBox();
    const outline = screenBox(x, y, width, height);
    const vertically = (value: number) =>
      Math.min(Math.max(value, outline.top + 2), outline.bottom - 2);

    const clipGroup = Array.from(svg.querySelectorAll("g[clip-path]")).find(
      (group) => group.querySelector("path.map-line") !== null
    );
    if (clipGroup === undefined) throw new Error("the Stamps drew in no clip group");
    const stamps = Array.from(clipGroup.querySelectorAll("path.map-line"));
    if (stamps.length === 0) throw new Error("the Fill scattered no Stamp");

    const painted = (point: { x: number; y: number }) =>
      document
        .elementsFromPoint(point.x, point.y)
        .some((hit) => hit.matches("path.map-line, path.map-hit"));

    const outside: ScatterPaint["outside"] = [];
    for (const stamp of stamps) {
      const box = stamp.getBoundingClientRect();
      const samples = [
        { x: box.left + 2, y: vertically(box.top + box.height / 2) },
        { x: box.right - 2, y: vertically(box.top + box.height / 2) },
        {
          x: Math.min(Math.max(box.left + box.width / 2, outline.left + 2), outline.right - 2),
          y: box.top + 2,
        },
        {
          x: Math.min(Math.max(box.left + box.width / 2, outline.left + 2), outline.right - 2),
          y: box.bottom - 2,
        },
      ];
      for (const sample of samples) {
        const outsideBy = Math.max(
          outline.left - sample.x,
          outline.top - sample.y,
          sample.x - outline.right,
          sample.y - outline.bottom
        );
        if (outsideBy <= 0) continue;
        outside.push({ ...sample, outsideBy, painted: painted(sample) });
      }
    }

    const centre = {
      x: (outline.left + outline.right) / 2,
      y: (outline.top + outline.bottom) / 2,
    };
    return { outline, outside, inside: painted(centre) };
  });
}

export async function dblclickLabelInk(
  page: Page,
  surface: Locator,
  frame: Locator
): Promise<{ x: number; y: number }> {
  const { ink } = await labelInk(surface);
  const box = await frame.boundingBox();
  if (box === null) throw new Error("the Frame has no box");
  const at = { x: box.x + (ink.left + ink.right) / 2, y: box.y + (ink.top + ink.bottom) / 2 };
  await page.mouse.dblclick(at.x, at.y);
  return at;
}

export interface TextBoxGeometry {
  transform: string;
  fontPx: number;
  width: number;
  promptInk: number;
}

export async function textBoxGeometry(field: Locator): Promise<TextBoxGeometry> {
  return field.evaluate((element) => {
    if (!(element instanceof HTMLTextAreaElement)) throw new Error("the text box is no textarea");
    const style = getComputedStyle(element);
    const context = document.createElement("canvas").getContext("2d");
    if (context === null) throw new Error("the Frame has no 2D canvas to measure with");
    context.font = `italic ${style.fontSize} ${style.fontFamily}`;
    const ink = context.measureText(element.placeholder);
    return {
      transform: element.style.transform,
      fontPx: Number.parseFloat(element.style.fontSize),
      width: element.clientWidth,
      promptInk: ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight,
    };
  });
}

export async function labelLineBaselines(surface: Locator): Promise<number[]> {
  return surface
    .locator("g[data-element-id] text.map-line")
    .last()
    .locator("tspan")
    .evaluateAll((spans) => spans.map((span) => Number(span.getAttribute("y"))));
}
