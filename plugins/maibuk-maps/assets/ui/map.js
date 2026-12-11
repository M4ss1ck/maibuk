// @ts-check

(() => {
  // biome-ignore lint/suspicious/noRedundantUseStrict: the Frame loads this file as a classic script, not a module.
  "use strict";

  const hooks = globalThis.__mapTestHooks || null;
  const lib = globalThis.htmPreact || null;
  const surface = document.getElementById("surface");
  const port = window.maibuk?.port ?? null;

  const MIN_POINT_STEP_MM = 0.05;

  const CLOSE_DISTANCE_MM = 2;

  const CROSSHAIR_STEP_MM = 1;
  const CROSSHAIR_FAR_STEP_MM = 10;

  const ERASER_RADIUS_MM = 2;

  const CROSSHAIR_ARM_MM = 1.5;

  const PREVIEW_ELLIPSE_SAMPLES = 64;
  const PREVIEW_POLYGON_SIDES = 6;

  const DRAG_THRESHOLD_PX = 4;

  const MIN_SHAPE_SIZE_MM = 1;

  const BEND_HANDLE_RADIUS_MM = 2;
  const BEND_SNAP_MM = 0.5;

  const HANDLE_PX = 9;
  const HANDLE_HIT_PX = 24;
  const TURN_HANDLE_PX = 12;
  const TURN_STALK_PX = 20;
  const COARSE_HANDLE_PX = 13;
  const COARSE_HANDLE_HIT_PX = 44;
  const COARSE_TURN_HANDLE_PX = 18;
  const COARSE_TURN_STALK_PX = 26;
  const HOVER_GROW = 1.4;

  const LOCK_BADGE_PX = 14;

  const CHIP_FONT_PX = 12;
  const CHIP_PAD_X_PX = 6;
  const CHIP_PAD_Y_PX = 4;
  const CHIP_GAP_PX = 14;
  const CHIP_RADIUS_PX = 3;
  const CHIP_ADVANCE = 0.6;
  const TURN_TICK_PX = 5;
  const TURN_TICK_GAP_PX = 8;

  const RIGHT_ANGLE_STICK_DEGREES = 2;
  const TURN_SNAP_DEGREES = 15;
  const MIN_TRANSFORM_SIZE_MM = 0.01;

  const TURN_STEPS = Array.from(
    { length: 360 / TURN_SNAP_DEGREES },
    (_step, index) => index * TURN_SNAP_DEGREES
  );

  const TURN_CURSOR = "grab";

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

  const CORNER_HANDLES = [
    ["nw", -1, -1],
    ["ne", 1, -1],
    ["se", 1, 1],
    ["sw", -1, 1],
  ];

  const SIDE_HANDLES = [
    ["n", 0, -1],
    ["e", 1, 0],
    ["s", 0, 1],
    ["w", -1, 0],
  ];

  const LABEL_SIDE_HANDLES = [
    ["e", 1, 0],
    ["w", -1, 0],
  ];

  const FILTER_ID = /^[A-Za-z0-9_-]+$/;

  const PAGE_CLIP_ID = "map-page-clip";

  const DEFAULT_ASSET_SIZE = 100;

  const WHEEL_ZOOM_RATE = 0.002;
  const MAX_WHEEL_FACTOR = 2;
  const WHEEL_LINE_PX = 16;
  const PAN_EPSILON_MM = 1e-6;

  const SHAPE_KINDS = ["ellipse", "rectangle", "polygon"];

  const PREVIEW_CORNER_SIGNS = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  let scene = null;
  let drawing = null;
  let penDraft = null;
  let crosshair = null;
  let penPointer = null;
  let erasing = null;
  let shapeDraft = null;
  let moveDrag = null;
  let pendingMove = null;
  let bendDrag = null;
  let pendingBend = null;
  let transformDrag = null;
  let pendingTransform = null;
  let labelEdit = null;
  let pendingLabelText = null;
  let hoverGrip = null;

  let pinchDrag = null;
  let pinchCandidate = null;

  let panDrag = null;
  const unansweredPans = [];
  let spacePan = false;
  const pointerClients = new Map();

  const assetSources = new Map();

  function svgElement() {
    const svg = surface === null ? null : surface.querySelector("svg");
    return svg instanceof SVGSVGElement ? svg : null;
  }

  function isNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function isShapeKind(value) {
    return typeof value === "string" && SHAPE_KINDS.includes(value);
  }

  function readTool(raw) {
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

  function n(value) {
    return String(Math.round(value * 100) / 100);
  }

  function isTextShape(shape) {
    return typeof shape.text === "string";
  }

  function isImageShape(shape) {
    return shape.kind === "image";
  }

  function readTextPath(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const path = raw;
    if (typeof path.id !== "string" || !FILTER_ID.test(path.id)) return null;
    if (typeof path.d !== "string" || path.d === "") return null;
    return { id: path.id, d: path.d };
  }

  function readTextHalo(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const halo = raw;
    if (typeof halo.color !== "string" || halo.color === "") return null;
    if (!isNumber(halo.width) || halo.width <= 0) return null;
    return { color: halo.color, width: halo.width };
  }

  function readTextShape(shape) {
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
      ...(shape.placeholder === true ? { placeholder: true } : {}),
      ...(isNumber(shape.opacity) && shape.opacity >= 0 && shape.opacity < 1
        ? { opacity: shape.opacity }
        : {}),
      ...(Array.isArray(shape.lines) &&
      shape.lines.length > 0 &&
      shape.lines.every((line) => typeof line === "string") &&
      isNumber(shape.lineHeight) &&
      shape.lineHeight > 0
        ? { lines: shape.lines, lineHeight: shape.lineHeight }
        : {}),
      ...(typeof shape.style === "string" && shape.style !== "" ? { style: shape.style } : {}),
    };
  }

  function readImageShape(shape) {
    if (typeof shape.assetId !== "string" || shape.assetId === "") return null;
    if (!isNumber(shape.x) || !isNumber(shape.y)) return null;
    if (!isNumber(shape.width) || shape.width <= 0) return null;
    if (!isNumber(shape.height) || shape.height <= 0) return null;
    return {
      kind: "image",
      assetId: shape.assetId,
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
      rotation: isNumber(shape.rotation) ? shape.rotation : 0,
      opacity: isNumber(shape.opacity) ? Math.max(0, Math.min(1, shape.opacity)) : 1,
      ...(typeof shape.tint === "string" && shape.tint !== "" ? { tint: shape.tint } : {}),
      ...(typeof shape.clip === "string" && FILTER_ID.test(shape.clip) ? { clip: shape.clip } : {}),
    };
  }

  function readShape(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const shape = raw;
    if (typeof shape.text === "string") return readTextShape(shape);
    if (shape.kind === "image") return readImageShape(shape);
    if (typeof shape.d !== "string" || shape.d === "") return null;
    if (!isNumber(shape.strokeWidth) || shape.strokeWidth < 0) return null;
    return {
      d: shape.d,
      stroke: typeof shape.stroke === "string" ? shape.stroke : null,
      strokeWidth: shape.strokeWidth,
      dash: typeof shape.dash === "string" ? shape.dash : null,
      fill: typeof shape.fill === "string" ? shape.fill : null,
      ...(shape.fillRule === "evenodd" ? { fillRule: "evenodd" } : {}),
      opacity: isNumber(shape.opacity) ? Math.max(0, Math.min(1, shape.opacity)) : 1,
      ...(typeof shape.transform === "string" ? { transform: shape.transform } : {}),
      ...(typeof shape.clip === "string" && FILTER_ID.test(shape.clip) ? { clip: shape.clip } : {}),
      ...(shape.hitOnly === true ? { hitOnly: true } : {}),
    };
  }

  function readLabel(raw) {
    const label = typeof raw === "object" && raw !== null ? raw : {};
    return {
      one: typeof label.one === "string" ? label.one : "",
      other: typeof label.other === "string" ? label.other : "",
    };
  }

  function readReadout(raw) {
    const readout = typeof raw === "object" && raw !== null ? raw : {};
    return {
      size: typeof readout.size === "string" ? readout.size : "",
      angle: typeof readout.angle === "string" ? readout.angle : "",
      shape: typeof readout.shape === "string" ? readout.shape : "",
      label: typeof readout.label === "string" ? readout.label : "",
    };
  }

  function readDefs(raw) {
    if (!Array.isArray(raw)) return "";
    return raw.filter((entry) => typeof entry === "string" && entry !== "").join("");
  }

  function readLabelLayout(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const label = raw;
    if (!isNumber(label.x) || !isNumber(label.y) || !isNumber(label.rotation)) return null;
    if (!isNumber(label.width) || label.width <= 0) return null;
    if (!isNumber(label.bend)) return null;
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
    };
  }

  function readLabelEditor(raw) {
    const strings = typeof raw === "object" && raw !== null ? raw : {};
    return {
      label: typeof strings.label === "string" ? strings.label : "",
      placeholder: typeof strings.placeholder === "string" ? strings.placeholder : "",
    };
  }

  function readRasterize(data) {
    if (typeof data !== "object" || data === null) return null;
    const message = data;
    if (message.kind !== "rasterize") return null;
    if (!isNumber(message.requestId)) return null;
    if (typeof message.svg !== "string" || message.svg === "") return null;
    if (!isNumber(message.widthPx) || message.widthPx <= 0) return null;
    if (!isNumber(message.heightPx) || message.heightPx <= 0) return null;
    let format;
    if (message.format === "png") {
      format = "png";
    } else if (typeof message.format === "object" && message.format !== null) {
      const jpeg = message.format.jpeg;
      if (!isNumber(jpeg) || jpeg < 0 || jpeg > 1) return null;
      format = { jpeg };
    } else {
      return null;
    }
    return {
      kind: "rasterize",
      requestId: message.requestId,
      svg: message.svg,
      widthPx: Math.round(message.widthPx),
      heightPx: Math.round(message.heightPx),
      format,
    };
  }

  function readIngestAsset(data) {
    if (typeof data !== "object" || data === null) return null;
    const message = data;
    if (message.kind !== "ingest-asset") return null;
    if (!isNumber(message.requestId)) return null;
    if (typeof message.mime !== "string" || message.mime === "") return null;
    if (typeof message.data !== "string" || message.data === "") return null;
    return {
      kind: "ingest-asset",
      requestId: message.requestId,
      mime: message.mime,
      data: message.data,
    };
  }

  function readTransform(raw) {
    if (typeof raw !== "object" || raw === null) return null;
    const transform = raw;
    const handles = transform.handles;
    if (handles !== "corners" && handles !== "all" && handles !== "label") return null;
    if (typeof transform.box !== "object" || transform.box === null) return null;
    const box = transform.box;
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

  function readScene(data) {
    if (typeof data !== "object" || data === null) return null;
    const message = data;
    if (message.kind !== "scene") return null;
    if (!isNumber(message.widthMm) || message.widthMm <= 0) return null;
    if (!isNumber(message.heightMm) || message.heightMm <= 0) return null;

    const elements = [];
    if (Array.isArray(message.elements)) {
      for (const raw of message.elements) {
        if (typeof raw !== "object" || raw === null) continue;
        const element = raw;
        if (typeof element.id !== "string" || !Array.isArray(element.shapes)) continue;
        const shapes = [];
        for (const rawShape of element.shapes) {
          const shape = readShape(rawShape);
          if (shape !== null) shapes.push(shape);
        }
        const label = readLabelLayout(element.label);
        const transform = readTransform(element.transform);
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
          movable: element.movable === true && element.locked !== true,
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
      penLabel: readLabel(message.penLabel),
      readout: readReadout(message.readout),
      labelEditor: readLabelEditor(message.labelEditor),
      ...(typeof message.editLabel === "string" && message.editLabel !== ""
        ? { editLabel: message.editLabel }
        : {}),
    };
  }

  function localPan() {
    let x = panDrag === null ? 0 : panDrag.offset[0];
    let y = panDrag === null ? 0 : panDrag.offset[1];
    for (const [dx, dy] of unansweredPans) {
      x += dx;
      y += dy;
    }
    return [x, y];
  }

  function viewRect(current) {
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

  function polyline(points) {
    if (points.length === 0) return "";
    let d = `M ${n(points[0][0])} ${n(points[0][1])}`;
    for (let index = 1; index < points.length; index += 1) {
      d += ` L ${n(points[index][0])} ${n(points[index][1])}`;
    }
    return d;
  }

  function near(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) <= CLOSE_DISTANCE_MM;
  }

  function penDraftPath() {
    if (penDraft === null) return "";
    const points = [...penDraft.points];
    const preview = penPointer ?? crosshair;
    if (preview !== null && !near(preview, points[points.length - 1])) points.push(preview);
    return polyline(points);
  }

  function crosshairPath() {
    if (crosshair === null) return "";
    const [x, y] = crosshair;
    return `M ${n(x - CROSSHAIR_ARM_MM)} ${n(y)} L ${n(x + CROSSHAIR_ARM_MM)} ${n(y)} M ${n(
      x
    )} ${n(y - CROSSHAIR_ARM_MM)} L ${n(x)} ${n(y + CROSSHAIR_ARM_MM)}`;
  }

  function shapeBox(start, end, constrain) {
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

  function shapePreviewPath() {
    if (shapeDraft === null) return "";
    const { kind, start, end, constrain } = shapeDraft;
    const { cx, cy, width, height } = shapeBox(start, end, constrain);
    if (width <= 0 || height <= 0) return "";
    const radiusX = width / 2;
    const radiusY = height / 2;
    const points = [];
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

  function updateLabel() {
    if (surface === null) return;
    if (penDraft === null || scene === null || scene.tool !== "pen") {
      surface.removeAttribute("aria-label");
      return;
    }
    const count = penDraft.points.length;
    const label = count === 1 ? scene.penLabel.one : scene.penLabel.other;
    if (label === "") {
      surface.removeAttribute("aria-label");
      return;
    }
    surface.setAttribute("aria-label", label.replace("{{count}}", String(count)));
  }

  function resetGestures() {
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
    commitPan();
    panDrag = null;
  }

  function syncCrosshair() {
    if (
      scene === null ||
      (scene.tool !== "pen" && scene.tool !== "bucket" && scene.tool !== "area")
    ) {
      crosshair = null;
      return;
    }
    if (crosshair === null) crosshair = [scene.widthMm / 2, scene.heightMm / 2];
  }

  function clippedArt(shapes, draw) {
    const { html } = lib;
    const nodes = [];
    let run = [];
    let clip;
    const flush = () => {
      if (run.length === 0) return;
      if (clip === undefined) nodes.push(...run);
      else nodes.push(html`<g clip-path="url(#${clip})">${run}</g>`);
      run = [];
    };
    for (const shape of shapes) {
      const next = isTextShape(shape) ? undefined : shape.clip;
      if (next !== clip) {
        flush();
        clip = next;
      }
      run.push(draw(shape));
    }
    flush();
    return nodes;
  }

  function textNodes(shape) {
    const { html } = lib;
    const { lines, lineHeight } = shape;
    const content = () => {
      if (lines !== undefined && lineHeight !== undefined) {
        return lines.map(
          (line, index) =>
            html`<tspan x="${n(shape.x)}" y="${n(shape.y + index * lineHeight)}">${line}</tspan>`
        );
      }
      return shape.path === undefined
        ? shape.text
        : html`<textPath href="#${shape.path.id}" startOffset="50%">${shape.text}</textPath>`;
    };
    const point = shape.path === undefined ? n(shape.x) : undefined;
    const baseline = shape.path === undefined ? n(shape.y) : undefined;
    const node = (halo) => html`<text
      class="map-line"
      x="${point}"
      y="${baseline}"
      font-size="${n(shape.size)}"
      font-family="${shape.font ?? undefined}"
      letter-spacing="${shape.letterSpacing === undefined ? undefined : n(shape.letterSpacing)}"
      fill="${halo === undefined ? shape.fill : "none"}"
      stroke="${halo === undefined ? undefined : halo.color}"
      stroke-width="${halo === undefined ? undefined : n(halo.width)}"
      stroke-linejoin="${halo === undefined ? undefined : "round"}"
      text-anchor="${shape.anchor}"
      transform="${shape.transform ?? undefined}"
      font-style="${shape.placeholder === true ? "italic" : undefined}"
      opacity="${shape.opacity === undefined ? undefined : n(shape.opacity)}"
      style="${shape.style ?? undefined}"
    >
      ${content()}
    </text>`;
    if (shape.halo === undefined) return [node(undefined)];
    return [node(shape.halo), node(undefined)];
  }

  function imagePath(shape) {
    const left = shape.x - shape.width / 2;
    const top = shape.y - shape.height / 2;
    return `M ${n(left)} ${n(top)} L ${n(left + shape.width)} ${n(top)} L ${n(
      left + shape.width
    )} ${n(top + shape.height)} L ${n(left)} ${n(top + shape.height)} Z`;
  }

  function imageRotation(shape) {
    if (shape.rotation === 0) return undefined;
    return `rotate(${n(shape.rotation)} ${n(shape.x)} ${n(shape.y)})`;
  }

  function tintFilterId(color) {
    const digits = color.replace(/[^0-9a-zA-Z]/g, "").toLowerCase();
    return `asset-tint-${digits === "" ? "none" : digits}`;
  }

  function imageNode(shape) {
    const { html } = lib;
    const source = assetSources.get(shape.assetId);
    if (source === undefined) return null;
    return html`<image
      class="map-image"
      href="${source.url}"
      x="${n(shape.x - shape.width / 2)}"
      y="${n(shape.y - shape.height / 2)}"
      width="${n(shape.width)}"
      height="${n(shape.height)}"
      preserveAspectRatio="xMidYMid meet"
      opacity="${shape.opacity === 1 ? undefined : n(shape.opacity)}"
      transform="${imageRotation(shape)}"
      filter="${shape.tint === undefined ? undefined : `url(#${tintFilterId(shape.tint)})`}"
    />`;
  }

  function elementArt(element) {
    const { html } = lib;
    const art = [
      ...clippedArt(
        element.shapes.filter((shape) => !isTextShape(shape)),
        (shape) =>
          isImageShape(shape)
            ? html`<path
              class="map-hit"
              d="${imagePath(shape)}"
              data-fill="true"
              transform="${imageRotation(shape)}"
            />`
            : html`<path
              class="map-hit"
              d="${shape.d}"
              fill-rule="${shape.fillRule ?? undefined}"
              data-fill="${shape.fill === null ? undefined : "true"}"
              transform="${shape.transform ?? undefined}"
            />`
      ),
      ...clippedArt(
        element.shapes.filter((shape) => isTextShape(shape) || !shape.hitOnly),
        (shape) => {
          if (isTextShape(shape)) return textNodes(shape);
          if (isImageShape(shape)) return imageNode(shape);
          return html`<path
            class="map-line"
            d="${shape.d}"
            stroke="${shape.stroke ?? "none"}"
            stroke-width="${shape.stroke === null ? undefined : n(shape.strokeWidth)}"
            fill="${shape.fill ?? "none"}"
            fill-rule="${shape.fillRule ?? undefined}"
            stroke-dasharray="${shape.dash ?? undefined}"
            opacity="${shape.opacity === 1 ? undefined : n(shape.opacity)}"
            transform="${shape.transform ?? undefined}"
          />`;
        }
      ),
    ];
    if (element.filter === null) return art;
    return html`<g filter="url(#${element.filter})">${art}</g>`;
  }

  function highlightShapes(element) {
    const seen = new Set();
    const shapes = [];
    for (const shape of element.shapes) {
      if (isTextShape(shape) || shape.clip !== undefined) continue;
      const traced = isImageShape(shape)
        ? { d: imagePath(shape), transform: imageRotation(shape) }
        : { d: shape.d, ...(shape.transform === undefined ? {} : { transform: shape.transform }) };
      const key = `${traced.transform ?? ""}\n${traced.d}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shapes.push(traced);
    }
    return shapes;
  }

  function bendGeometry(label, bend) {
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

  function bendAt(label, point) {
    const angle = (label.rotation * Math.PI) / 180;
    const dx = point[0] - label.x;
    const dy = point[1] - label.y;
    const bend = dx * Math.sin(angle) - dy * Math.cos(angle);
    const rounded = Math.round(bend * 10) / 10;
    return Math.abs(rounded) < BEND_SNAP_MM ? 0 : rounded;
  }

  function quadraticPath(geometry) {
    const { start, control, end } = geometry;
    return `M ${n(start[0])} ${n(start[1])} Q ${n(control[0])} ${n(control[1])} ${n(end[0])} ${n(
      end[1]
    )}`;
  }

  function bendTarget() {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.label === undefined) return null;
    if (selected.hidden || selected.locked) return null;
    if (selected.label.lines > 1 || isEditingLabel(selected.id)) return null;
    return selected;
  }

  function liveBend(element) {
    if (bendDrag !== null && bendDrag.id === element.id) return bendDrag.bend;
    if (pendingBend !== null && pendingBend.id === element.id) return pendingBend.bend;
    return element.label === undefined ? 0 : element.label.bend;
  }

  function bendOverlay() {
    const target = bendTarget();
    if (target === null || target.label === undefined) return null;
    const { html } = lib;
    const label = target.label;
    const bend = liveBend(target);
    const geometry = bendGeometry(label, bend);
    return html`<g transform="${dragTransform(target.id)}">
      ${
        bend === label.bend
          ? null
          : html`<path class="map-bend-preview" d="${quadraticPath(geometry)}" />`
      }
      <circle
        class="map-bend-handle"
        data-bend-handle="${target.id}"
        cx="${n(geometry.apex[0])}"
        cy="${n(geometry.apex[1])}"
        r="${n(BEND_HANDLE_RADIUS_MM)}"
      />
    </g>`;
  }

  function screenScale() {
    if (hooks && typeof hooks.pxPerMm === "function") {
      const scale = hooks.pxPerMm();
      return isNumber(scale) && scale > 0 ? scale : null;
    }
    if (surface === null || scene === null) return null;
    const view = viewRect(scene);
    const scale = Math.min(surface.clientWidth / view.width, surface.clientHeight / view.height);
    return isNumber(scale) && scale > 0 ? scale : null;
  }

  function isCoarsePointer() {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches === true
    );
  }

  function handleSizes(scale) {
    const coarse = isCoarsePointer();
    return {
      drawn: (coarse ? COARSE_HANDLE_PX : HANDLE_PX) / scale,
      hit: (coarse ? COARSE_HANDLE_HIT_PX : HANDLE_HIT_PX) / scale,
      turn: (coarse ? COARSE_TURN_HANDLE_PX : TURN_HANDLE_PX) / scale,
      stalk: (coarse ? COARSE_TURN_STALK_PX : TURN_STALK_PX) / scale,
    };
  }

  function resizeCursor(rotation, signX, signY) {
    const degrees = (Math.atan2(signY, signX) * 180) / Math.PI + rotation;
    const step = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
    return RESIZE_CURSORS[step];
  }

  function normalizeDegrees(degrees) {
    return ((degrees % 360) + 360) % 360;
  }

  function turnedBy(from, to) {
    return ((to - from + 540) % 360) - 180;
  }

  function angleAt(point, center) {
    return (Math.atan2(point[1] - center[1], point[0] - center[0]) * 180) / Math.PI;
  }

  function turnBox(gesture) {
    const { box } = gesture;
    const center = [box.x, box.y];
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

  function resizeBox(gesture) {
    const { box, handle } = gesture;
    const angle = (box.rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toLocal = (point) => [
      (point[0] - box.x) * cos + (point[1] - box.y) * sin,
      -(point[0] - box.x) * sin + (point[1] - box.y) * cos,
    ];
    const signX = handle.includes("w") ? -1 : handle.includes("e") ? 1 : 0;
    const signY = handle.includes("n") ? -1 : handle.includes("s") ? 1 : 0;
    const halfWidth = Math.max(MIN_TRANSFORM_SIZE_MM, box.width) / 2;
    const halfHeight = Math.max(MIN_TRANSFORM_SIZE_MM, box.height) / 2;
    const startLocal = toLocal(gesture.start);
    const pointLocal = toLocal(gesture.point);
    const grabbed = [signX * halfWidth, signY * halfHeight];
    const reached = [
      grabbed[0] + pointLocal[0] - startLocal[0],
      grabbed[1] + pointLocal[1] - startLocal[1],
    ];
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minWidth ?? MIN_TRANSFORM_SIZE_MM);
    const minHeight = Math.max(MIN_TRANSFORM_SIZE_MM, gesture.minHeight ?? MIN_TRANSFORM_SIZE_MM);
    const anchor = [-signX * halfWidth, -signY * halfHeight];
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
      const widthScale = width / (halfWidth * 2);
      const heightScale = height / (halfHeight * 2);
      const scale =
        signX === 0 ? heightScale : signY === 0 ? widthScale : Math.max(widthScale, heightScale);
      width = halfWidth * 2 * scale;
      height = halfHeight * 2 * scale;
    }
    const center =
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

  function transformBox(gesture) {
    if (gesture.handle === "rotate") return turnBox(gesture);
    return resizeBox(gesture);
  }

  function transformTarget() {
    if (scene === null || scene.tool !== "select") return null;
    const selected = scene.elements.find((element) => element.selected);
    if (selected === undefined || selected.transform === undefined || selected.hidden) return null;
    if (isEditingLabel(selected.id)) return null;
    return selected;
  }

  function liveTransformBox(target) {
    if (target.transform === undefined) return { x: 0, y: 0, width: 0, height: 0, rotation: 0 };
    if (transformDrag !== null && transformDrag.id === target.id) return transformDrag.box;
    if (pinchDrag !== null && pinchDrag.id === target.id) return pinchDrag.box;
    if (pendingTransform !== null && pendingTransform.id === target.id) return pendingTransform.box;
    return target.transform.box;
  }

  function lockBadge(scale, x, y) {
    const { html } = lib;
    const size = LOCK_BADGE_PX / scale;
    const width = size * 0.7;
    const height = size * 0.45;
    const shackle = size * 0.22;
    const top = y + shackle * 0.5;
    return html`<g class="map-transform-lock" data-transform-lock>
      <path
        class="map-transform-lock-shackle"
        d="M ${n(x - shackle)} ${n(top)} A ${n(shackle)} ${n(shackle)} 0 0 1 ${n(x + shackle)} ${n(top)}"
      />
      <rect
        class="map-transform-lock-body"
        x="${n(x - width / 2)}"
        y="${n(top)}"
        width="${n(width)}"
        height="${n(height)}"
        rx="${n(size * 0.08)}"
      />
    </g>`;
  }

  function transformOverlay() {
    const target = transformTarget();
    if (target === null || target.transform === undefined) return null;
    const { html } = lib;
    const box = liveTransformBox(target);
    const scale = screenScale();
    const sizes = scale === null ? null : handleSizes(scale);
    const halfWidth = box.width / 2;
    const halfHeight = box.height / 2;
    const locked = target.locked;
    const hovered = hoverGrip !== null && hoverGrip.id === target.id ? hoverGrip.handle : null;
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
        : [...sides, ...corners].map(([id, signX, signY]) => ({
            id,
            x: signX * halfWidth,
            y: signY * halfHeight,
            drawn: hovered === id ? sizes.drawn * HOVER_GROW : sizes.drawn,
            hit: sizes.hit,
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
    return html`<g
      class="map-transform"
      data-transform="${target.id}"
      data-locked="${locked ? "true" : undefined}"
      transform="${frame}"
    >
      <rect
        class="map-transform-box"
        x="${n(-halfWidth)}"
        y="${n(-halfHeight)}"
        width="${n(box.width)}"
        height="${n(box.height)}"
      />
      ${locked && scale !== null ? lockBadge(scale, -halfWidth, -halfHeight) : null}
      ${
        turn === null
          ? null
          : html`<path class="map-transform-stalk" d="M 0 ${n(-halfHeight)} L 0 ${n(turn.y)}" />
        <circle
          class="map-transform-handle"
          data-transform-handle="rotate"
          data-hovered="${turn.hovered ? "true" : undefined}"
          cx="0"
          cy="${n(turn.y)}"
          r="${n(turn.radius)}"
        />
        <circle
          class="map-transform-hit"
          data-transform-handle-hit="rotate"
          cx="0"
          cy="${n(turn.y)}"
          r="${n(turn.hit)}"
          style="cursor: ${TURN_CURSOR}"
        />`
      }
      ${grips.map(
        (grip) => html`<rect
          class="map-transform-handle"
          data-transform-handle="${grip.id}"
          data-hovered="${grip.hovered ? "true" : undefined}"
          x="${n(grip.x - grip.drawn / 2)}"
          y="${n(grip.y - grip.drawn / 2)}"
          width="${n(grip.drawn)}"
          height="${n(grip.drawn)}"
        />`
      )}
      ${grips.map(
        (grip) => html`<rect
          class="map-transform-hit"
          data-transform-handle-hit="${grip.id}"
          x="${n(grip.x - grip.hit / 2)}"
          y="${n(grip.y - grip.hitHeight / 2)}"
          width="${n(grip.hit)}"
          height="${n(grip.hitHeight)}"
          style="cursor: ${grip.cursor}"
        />`
      )}
    </g>`;
  }

  function transformGhost() {
    const start =
      transformDrag !== null && transformDrag.moved && transformDrag.handle !== "rotate"
        ? transformDrag.startBox
        : pinchDrag !== null && pinchDrag.moved
          ? pinchDrag.startBox
          : null;
    if (start === null) return null;
    const startBox = start;
    const { html } = lib;
    const frame = `translate(${n(startBox.x)} ${n(startBox.y)})${
      startBox.rotation === 0 ? "" : ` rotate(${n(startBox.rotation)})`
    }`;
    return html`<rect
      class="map-transform-ghost"
      transform="${frame}"
      x="${n(-startBox.width / 2)}"
      y="${n(-startBox.height / 2)}"
      width="${n(startBox.width)}"
      height="${n(startBox.height)}"
    />`;
  }

  function transformTicks() {
    if (transformDrag === null || !transformDrag.moved) return null;
    if (transformDrag.handle !== "rotate" || !transformDrag.snap) return null;
    const scale = screenScale();
    if (scale === null) return null;
    const { html } = lib;
    const { box } = transformDrag;
    const outer = Math.hypot(box.width, box.height) / 2 + TURN_TICK_GAP_PX / scale;
    const inner = outer - TURN_TICK_PX / scale;
    return html`<g class="map-transform-ticks">
      ${TURN_STEPS.map((degrees) => {
        const angle = (degrees * Math.PI) / 180;
        const dx = Math.sin(angle);
        const dy = -Math.cos(angle);
        return html`<line
          class="map-transform-tick"
          x1="${n(box.x + inner * dx)}"
          y1="${n(box.y + inner * dy)}"
          x2="${n(box.x + outer * dx)}"
          y2="${n(box.y + outer * dy)}"
        />`;
      })}
    </g>`;
  }

  function readoutNumber(value) {
    return String(Math.round(value * 10) / 10);
  }

  function transformReadout() {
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
    const { html } = lib;
    const text = template
      .replace("{{value}}", readoutNumber(turning ? active.box.rotation : active.box.width))
      .replace("{{width}}", readoutNumber(active.box.width))
      .replace("{{height}}", readoutNumber(active.box.height))
      .replace("{{size}}", readoutNumber(active.box.height));
    const font = CHIP_FONT_PX / scale;
    const padX = CHIP_PAD_X_PX / scale;
    const padY = CHIP_PAD_Y_PX / scale;
    const width = text.length * font * CHIP_ADVANCE + padX * 2;
    const height = font + padY * 2;
    const [x, y] = active.point;
    return html`<g
      class="map-readout"
      transform="translate(${n(x + CHIP_GAP_PX / scale)} ${n(y + CHIP_GAP_PX / scale)})"
    >
      <rect
        class="map-readout-chip"
        width="${n(width)}"
        height="${n(height)}"
        rx="${n(CHIP_RADIUS_PX / scale)}"
      />
      <text class="map-readout-text" x="${n(padX)}" y="${n(padY + font * 0.8)}" font-size="${n(font)}"
        >${text}</text
      >
    </g>`;
  }

  function draw() {
    if (lib === null || surface === null) return;
    updateLabel();
    const current = scene;
    if (current === null) {
      lib.render(null, surface);
      return;
    }
    const view = viewRect(current);
    const { html } = lib;
    const outlined = transformTarget();
    lib.render(
      html`<svg
        viewBox="${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}"
        preserveAspectRatio="xMidYMid meet"
        data-tool="${current.tool}"
        data-panning="${panDrag === null ? "false" : "true"}"
        aria-hidden="true"
      >
        <rect
          x="0"
          y="0"
          width="${n(current.widthMm)}"
          height="${n(current.heightMm)}"
          fill="${current.background}"
        />
        <clipPath id="${PAGE_CLIP_ID}">
          <rect x="0" y="0" width="${n(current.widthMm)}" height="${n(current.heightMm)}" />
        </clipPath>
        ${
          current.defs === ""
            ? null
            : html`<defs
                dangerouslySetInnerHTML=${{ __html: withAssetHrefs(current.defs, liveUrl) }}
              />`
        }
        <g clip-path="url(#${PAGE_CLIP_ID})">
        ${current.elements
          .filter((element) => !element.hidden && element.shapes.length > 0)
          .map(
            (element) => html`<g
              key="${element.id}"
              data-element-id="${element.id}"
              data-selected="${element.selected ? "true" : undefined}"
              data-movable="${element.movable ? "true" : undefined}"
              data-dragging="${isDragging(element.id) ? "true" : undefined}"
              data-editing="${isEditingLabel(element.id) ? "true" : undefined}"
              transform="${dragTransform(element.id)}"
            >
              ${elementArt(element)}
              ${
                element.selected && element.id !== outlined?.id
                  ? highlightShapes(element).map(
                      (shape) => html`<path
                        class="map-selection"
                        d="${shape.d}"
                        transform="${shape.transform ?? undefined}"
                      />`
                    )
                  : null
              }
            </g>`
          )}
        </g>
        ${transformGhost()}
        ${transformOverlay()}
        ${bendOverlay()}
        ${transformTicks()}
        ${transformReadout()}
        ${drawing === null ? null : html`<path class="map-live" d="${polyline(drawing.points)}" />`}
        ${penDraft === null ? null : html`<path class="map-live" d="${penDraftPath()}" />`}
        ${crosshair === null ? null : html`<path class="map-crosshair" d="${crosshairPath()}" />`}
        ${erasing === null ? null : html`<path class="map-live" d="${polyline(erasing.points)}" />`}
        ${
          shapeDraft === null
            ? null
            : html`<path class="map-shape-preview" d="${shapePreviewPath()}" />`
        }
      </svg>`,
      surface
    );
    positionLabelEditor();
  }

  function isDragging(id) {
    return moveDrag !== null && moveDrag.moved && moveDrag.id === id;
  }

  function n3(value) {
    return String(Math.round(value * 1000) / 1000);
  }

  function transformPreview(id) {
    let preview = null;
    if (transformDrag !== null && transformDrag.id === id) preview = transformDrag;
    else if (pinchDrag !== null && pinchDrag.id === id) preview = pinchDrag;
    else if (pendingTransform !== null && pendingTransform.id === id) preview = pendingTransform;
    if (preview === null) return undefined;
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

  function holdsArt(preview) {
    if (preview.holdArt === true) return true;
    return preview.handles === "label" && LABEL_SIDE_HANDLES.some(([id]) => id === preview.handle);
  }

  function labelDragSize(id, handle, startBox, box) {
    if (LABEL_SIDE_HANDLES.some(([side]) => side === handle)) return {};
    const element = scene === null ? undefined : scene.elements.find((one) => one.id === id);
    const size = element?.label?.size;
    if (size === undefined || !(startBox.height > 0)) return { size: box.height };
    return { size: (size * box.height) / startBox.height };
  }

  function dragTransform(id) {
    const preview = transformPreview(id);
    if (preview !== undefined) return preview;
    let offset = null;
    if (isDragging(id) && moveDrag !== null) offset = moveDrag.offset;
    else if (pendingMove !== null && pendingMove.id === id) offset = pendingMove.offset;
    if (offset === null) return undefined;
    return `translate(${n(offset[0])} ${n(offset[1])})`;
  }

  function dragOffset(drag) {
    const [dx, dy] = drag.travel;
    if (!drag.constrain) return [dx, dy];
    return Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy];
  }

  function followDrag(event) {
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
    moveDrag.offset = dragOffset(moveDrag);
    draw();
  }

  function constrainDrag(constrain) {
    if (moveDrag === null || !moveDrag.moved || moveDrag.constrain === constrain) return;
    moveDrag.constrain = constrain;
    moveDrag.offset = dragOffset(moveDrag);
    draw();
  }

  function endMove(event, send) {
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

  function cancelMove() {
    if (moveDrag === null) return;
    const pointerId = moveDrag.pointerId;
    moveDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function startBend(event) {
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
      moved: false,
      bend: target.label.bend,
    };
    capturePointer(event);
    draw();
    return true;
  }

  function followBend(event) {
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

  function endBend(event, send) {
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

  function cancelBend() {
    if (bendDrag === null) return;
    const pointerId = bendDrag.pointerId;
    bendDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function hoveredGrip(event) {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-transform-handle-hit]") : null;
    const handle = hit === null ? null : hit.getAttribute("data-transform-handle-hit");
    const overlay = hit === null ? null : hit.closest("[data-transform]");
    const id = overlay === null ? null : overlay.getAttribute("data-transform");
    return handle === null || id === null ? null : { id, handle };
  }

  function setHoverGrip(grip) {
    if (hoverGrip?.id === grip?.id && hoverGrip?.handle === grip?.handle) return;
    hoverGrip = grip;
    draw();
  }

  function startTransform(event) {
    const hit =
      event.target instanceof Element ? event.target.closest("[data-transform-handle-hit]") : null;
    if (hit === null || scene === null) return false;
    const handle = hit.getAttribute("data-transform-handle-hit");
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
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      snap: false,
      moved: false,
    };
    capturePointer(event);
    return true;
  }

  function followTransform(event) {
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
    const shape = transformDrag.handles === "all";
    const label = transformDrag.handles === "label";
    const corner = CORNER_HANDLES.some(([id]) => id === transformDrag.handle);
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

  function endTransform(event, send) {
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

  function cancelTransform() {
    if (transformDrag === null) return;
    const pointerId = transformDrag.pointerId;
    transformDrag = null;
    releasePointerId(pointerId);
    draw();
  }

  function sameBox(one, two) {
    return (
      one.x === two.x &&
      one.y === two.y &&
      one.width === two.width &&
      one.height === two.height &&
      one.rotation === two.rotation
    );
  }

  function pinchElement(event) {
    if (scene === null || scene.tool !== "select") return null;
    const target =
      event.target instanceof Element ? event.target.closest("[data-element-id]") : null;
    const id = target === null ? null : target.getAttribute("data-element-id");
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

  function pinchBox(
    startBox,
    startMid,
    startDistance,
    startAngle,
    minSize,
    handles,
    mid,
    distance,
    angle
  ) {
    const minWidth = Math.max(MIN_TRANSFORM_SIZE_MM, minSize);
    const minHeight =
      handles === "all" || handles === "label"
        ? Math.max(MIN_TRANSFORM_SIZE_MM, minSize)
        : MIN_TRANSFORM_SIZE_MM;
    const scale = startDistance > 1e-6 ? distance / startDistance : 1;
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

  function startPinch(event, fingers) {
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
    const target = scene.elements.find((element) => element.id === pinchCandidate.id);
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
    const startMid = [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2];
    pinchDrag = {
      pointers: [candidate.pointerId, event.pointerId],
      id: target.id,
      handles: target.transform.handles,
      startBox: { ...target.transform.box },
      box: { ...target.transform.box },
      minSize: target.transform.minSize ?? MIN_TRANSFORM_SIZE_MM,
      startDistance,
      startAngle: (Math.atan2(second[1] - first[1], second[0] - first[0]) * 180) / Math.PI,
      startMid,
      mid: startMid,
      moved: false,
    };
    for (const pointerId of pinchDrag.pointers) capturePointerId(pointerId);
    event.preventDefault();
    draw();
    return true;
  }

  function followPinch(event) {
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

  function endPinch(event, send) {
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

  function cancelPinch() {
    if (pinchDrag === null) return;
    const drag = pinchDrag;
    pinchDrag = null;
    for (const pointerId of drag.pointers) releasePointerId(pointerId);
    draw();
  }

  function gestureClient(pointers) {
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

  function beginPan(event, pointers) {
    resetGestures();
    panDrag = {
      pointers,
      client: gestureClient(pointers) ?? { clientX: event.clientX, clientY: event.clientY },
      offset: [0, 0],
    };
    for (const id of pointers) capturePointerId(id);
    event.preventDefault();
    draw();
  }

  function followPan(event) {
    if (panDrag === null || !panDrag.pointers.includes(event.pointerId)) return;
    const next = gestureClient(panDrag.pointers);
    if (next === null) return;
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

  function showView() {
    if (scene === null || surface === null) return;
    const svg = surface.querySelector("svg");
    if (svg === null) return;
    const view = viewRect(scene);
    svg.setAttribute("viewBox", `${n(view.x)} ${n(view.y)} ${n(view.width)} ${n(view.height)}`);
  }

  function commitPan() {
    if (panDrag === null) return;
    const [dx, dy] = panDrag.offset;
    panDrag.offset = [0, 0];
    if (Math.abs(dx) < PAN_EPSILON_MM && Math.abs(dy) < PAN_EPSILON_MM) return;
    unansweredPans.push([dx, dy]);
    post({ kind: "pan", dx: dx === 0 ? 0 : dx, dy: dy === 0 ? 0 : dy });
  }

  function endPan(event) {
    if (panDrag === null) return;
    const pointers = panDrag.pointers;
    if (event !== null && !pointers.includes(event.pointerId)) return;
    commitPan();
    panDrag = null;
    for (const id of pointers) releasePointerId(id);
    syncCrosshair();
    draw();
  }

  function post(message, transfer) {
    if (port === null) return;
    if (transfer === undefined) port.postMessage(message);
    else port.postMessage(message, transfer);
  }

  function pagePoint(event) {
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

  function capturePointer(event) {
    capturePointerId(event.pointerId);
  }

  function capturePointerId(pointerId) {
    const svg = svgElement();
    if (svg === null || typeof svg.setPointerCapture !== "function") return;
    try {
      svg.setPointerCapture(pointerId);
    } catch {}
  }

  function releasePointer(event) {
    releasePointerId(event.pointerId);
  }

  function releasePointerId(pointerId) {
    const svg = svgElement();
    if (svg === null || typeof svg.releasePointerCapture !== "function") return;
    try {
      svg.releasePointerCapture(pointerId);
    } catch {}
  }

  function addPenPoint(point, curved) {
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

  function finishPen(closed) {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (closed && draft.points.length >= 2) draft.curves.push(false);
    draw();
    if (draft.points.length < 2) return;
    post({ kind: "line", points: draft.points, curves: draft.curves, closed });
  }

  function addAreaPoint(point, curved) {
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

  function finishArea() {
    if (penDraft === null) return;
    const draft = penDraft;
    penDraft = null;
    penPointer = null;
    if (draft.points.length >= 3) draft.curves.push(false);
    draw();
    if (draft.points.length < 3) return;
    post({ kind: "area", points: draft.points, curves: draft.curves, freehand: false });
  }

  function isEditingLabel(id) {
    return (labelEdit !== null && labelEdit.id === id) || pendingLabelText === id;
  }

  function openLabelEditor(id) {
    if (scene === null) return;
    if (labelEdit !== null) commitLabelEditor();
    const element = scene.elements.find((candidate) => candidate.id === id);
    if (element === undefined || element.label === undefined) return;
    if (element.locked || element.hidden) return;
    const field = document.createElement("textarea");
    field.className = "map-label-editor";
    field.setAttribute("data-label-editor", id);
    if (scene.labelEditor.label !== "") field.setAttribute("aria-label", scene.labelEditor.label);
    field.placeholder = scene.labelEditor.placeholder;
    field.value = element.label.text;
    field.rows = 1;
    field.addEventListener("keydown", onLabelEditorKey);
    field.addEventListener("input", positionLabelEditor);
    field.addEventListener("blur", onLabelEditorBlur);
    window.addEventListener("blur", onLabelEditorBlur);
    document.body.append(field);
    labelEdit = { id, field, original: element.label.text };
    draw();
    if (!document.hasFocus()) window.focus();
    field.focus({ preventScroll: true });
    if (document.activeElement !== field) {
      closeLabelEditor();
      return;
    }
    field.select();
  }

  function promptWidth(field, fontPx) {
    field.value = field.placeholder;
    field.style.fontStyle = "italic";
    const width = field.scrollWidth + fontPx / 4;
    field.style.fontStyle = "";
    field.value = "";
    return width;
  }

  function positionLabelEditor() {
    if (labelEdit === null || scene === null) return;
    const { field, id } = labelEdit;
    const element = scene.elements.find((candidate) => candidate.id === id);
    const label = element?.label;
    if (label === undefined) return;
    const svg = surface === null ? null : surface.querySelector("svg");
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
    style.color = label.fill;
    style.whiteSpace = label.sizing === "auto" ? "pre" : "pre-wrap";
    if (label.sizing === "auto") {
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
    const baseline = (linePx - (label.ascent + label.descent) * fontPx) / 2 + label.ascent * fontPx;
    style.left = `${origin.x}px`;
    style.top = `${origin.y}px`;
    style.transform = `rotate(${label.rotation}deg) translate(${-width / 2}px, ${-baseline}px)`;
  }

  function onLabelEditorKey(event) {
    event.stopPropagation();
    // deprecated-api: Safari's IME-commit Enter has isComposing false; keyCode 229 is its only tell.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      commitLabelEditor();
      return;
    }
    if (event.key === "Tab") commitLabelEditor();
  }

  function onLabelEditorBlur() {
    commitLabelEditor();
  }

  function closeLabelEditor() {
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

  function commitLabelEditor() {
    if (labelEdit === null) return;
    const { id, field, original } = labelEdit;
    const text = field.value;
    if (text !== original) pendingLabelText = id;
    closeLabelEditor();
    if (text !== original) post({ kind: "labelText", id, text });
  }

  function onPointerDown(event) {
    if (scene === null) return;
    if (labelEdit !== null) commitLabelEditor();
    pointerClients.set(event.pointerId, {
      clientX: event.clientX,
      clientY: event.clientY,
      touch: event.pointerType === "touch",
    });
    if (pinchDrag !== null) return;
    if (spacePan) {
      beginPan(event, [event.pointerId]);
      return;
    }
    if (event.button === 1) {
      beginPan(event, [event.pointerId]);
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const fingers = [...pointerClients.entries()]
      .filter(([, place]) => place.touch)
      .map(([id]) => id);
    if (event.pointerType === "touch" && fingers.length > 1) {
      if (startPinch(event, fingers)) return;
      beginPan(event, fingers);
      return;
    }
    if (event.pointerType === "touch" && fingers.length === 1) {
      pinchCandidate = pinchElement(event);
    } else {
      pinchCandidate = null;
    }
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

    if (scene.tool === "bucket") {
      const point = pagePoint(event);
      if (point === null) return;
      event.preventDefault();
      post({ kind: "pour", point });
      return;
    }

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

    if (moveDrag !== null || bendDrag !== null || transformDrag !== null) return;
    if (startBend(event)) return;
    if (startTransform(event)) return;
    const target =
      event.target instanceof Element ? event.target.closest("[data-element-id]") : null;
    const id = target === null ? null : target.getAttribute("data-element-id");
    post({ kind: "select", id });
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
    };
    capturePointer(event);
  }

  function onWheel(event) {
    if (scene === null) return;
    if (!event.ctrlKey && !event.metaKey) return;
    const delta = event.deltaMode === 1 ? event.deltaY * WHEEL_LINE_PX : event.deltaY;
    const zoom = Math.exp(-delta * WHEEL_ZOOM_RATE);
    if (!isNumber(zoom) || zoom === 1) return;
    const point = pagePoint(event);
    if (point === null) return;
    event.preventDefault();
    commitPan();
    post({
      kind: "zoom",
      point,
      factor: Math.min(MAX_WHEEL_FACTOR, Math.max(1 / MAX_WHEEL_FACTOR, zoom)),
    });
  }

  function onDoubleClick(event) {
    if (scene !== null && scene.tool === "select") {
      const ownerOf = (node) =>
        node instanceof Element ? node.closest("[data-element-id], [data-bend-handle]") : null;
      const hit =
        typeof document.elementFromPoint === "function"
          ? document.elementFromPoint(event.clientX, event.clientY)
          : null;
      const owner = ownerOf(hit) ?? ownerOf(event.target);
      const id =
        owner === null
          ? null
          : (owner.getAttribute("data-element-id") ?? owner.getAttribute("data-bend-handle"));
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

  function onPointerMove(event) {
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

  function endStroke(event, send) {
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

  function endErase(event, send) {
    if (erasing === null || event.pointerId !== erasing.pointerId) return;
    const points = erasing.points;
    erasing = null;
    releasePointer(event);
    draw();
    if (send && points.length >= 1 && scene !== null) {
      post({ kind: "erase", points, radiusMm: ERASER_RADIUS_MM / scene.zoom });
    }
  }

  function endShape(event, send) {
    if (shapeDraft === null || event.pointerId !== shapeDraft.pointerId) return;
    const draft = shapeDraft;
    shapeDraft = null;
    releasePointer(event);
    draw();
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

  function cancelShape() {
    if (shapeDraft === null) return;
    shapeDraft = null;
    draw();
  }

  function moveCrosshair(dx, dy) {
    if (crosshair === null) return;
    crosshair = [crosshair[0] + dx, crosshair[1] + dy];
    penPointer = null;
    draw();
  }

  function onKeyDown(event) {
    if (event.key === " ") {
      spacePan = true;
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && shapeDraft !== null) {
      event.preventDefault();
      cancelShape();
      return;
    }
    if (event.key === "Escape" && moveDrag !== null) {
      event.preventDefault();
      cancelMove();
      return;
    }
    if (event.key === "Escape" && transformDrag !== null) {
      event.preventDefault();
      cancelTransform();
      return;
    }
    if (event.key === "Escape" && pinchDrag !== null) {
      event.preventDefault();
      cancelPinch();
      return;
    }
    if (event.key === "Shift") constrainDrag(true);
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

  function onKeyUp(event) {
    if (event.key === "Shift") constrainDrag(false);
    if (event.key === " ") {
      spacePan = false;
      endPan(null);
    }
  }

  function registerFont(data) {
    if (typeof data !== "object" || data === null) return false;
    const message = data;
    if (message.kind !== "font") return false;
    if (typeof message.family !== "string" || message.family === "") return true;
    const bytes = message.bytes;
    if (!(bytes instanceof ArrayBuffer)) return true;
    if (typeof FontFace !== "function" || document.fonts === undefined) return true;
    try {
      document.fonts.add(new FontFace(message.family, bytes));
    } catch {}
    return true;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("the SVG could not be loaded"));
      image.src = url;
    });
  }

  function canvasBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob === null ? reject(new Error("the canvas encoded nothing")) : resolve(blob)),
        mime,
        quality
      );
    });
  }

  const ASSET_IMAGE_TAG = /<image\b[^>]*?\bhref="asset:([^"]*)"[^>]*?\/>/g;

  function withAssetHrefs(markup, hrefOf) {
    return markup.replace(ASSET_IMAGE_TAG, (tag, id) => {
      const href = hrefOf(id);
      return href === undefined ? "" : tag.replace(`href="asset:${id}"`, `href="${href}"`);
    });
  }

  function liveUrl(id) {
    const source = assetSources.get(id);
    return source === undefined ? undefined : source.url;
  }

  function rasterUrl(id) {
    const source = assetSources.get(id);
    return source === undefined ? undefined : source.dataUri;
  }

  async function rasterize(request) {
    const canvas = document.createElement("canvas");
    canvas.width = request.widthPx;
    canvas.height = request.heightPx;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("this Frame cannot draw a canvas");
    const svg = withAssetHrefs(request.svg, rasterUrl);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const image = await loadImage(url);
      if (request.format !== "png") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const quality = request.format === "png" ? undefined : request.format.jpeg;
      const blob = await canvasBlob(
        canvas,
        request.format === "png" ? "image/png" : "image/jpeg",
        quality
      );
      return await blob.arrayBuffer();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function answerRasterize(request) {
    try {
      const bytes = await rasterize(request);
      post({ kind: "rasterized", requestId: request.requestId, bytes }, [bytes]);
    } catch {
      post({
        kind: "rasterized",
        requestId: request.requestId,
        error: "the SVG could not be drawn",
      });
    }
  }

  function decodeBase64(data) {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  function encodeBase64(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return btoa(binary);
  }

  function readLength(value) {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(value ?? "");
    if (match === null) return null;
    const length = Number(match[1]);
    return length > 0 ? length : null;
  }

  function svgSize(markup) {
    const fallback = { width: DEFAULT_ASSET_SIZE, height: DEFAULT_ASSET_SIZE };
    const root = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
    if (root === null) return fallback;
    const box = (root.getAttribute("viewBox") ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (
      box.length === 4 &&
      box.every((value) => Number.isFinite(value)) &&
      box[2] > 0 &&
      box[3] > 0
    ) {
      return { width: box[2], height: box[3] };
    }
    const width = readLength(root.getAttribute("width"));
    const height = readLength(root.getAttribute("height"));
    if (width === null || height === null) return fallback;
    return { width, height };
  }

  function ingestSvg(data) {
    const ingest = window.maibukSvgIngest;
    const text = new TextDecoder().decode(decodeBase64(data));
    const clean = ingest.sanitizeSvg(text, window.DOMPurify);
    if (clean === null) throw new Error("the SVG is not a picture");
    const size = svgSize(clean.svg);
    return {
      data: encodeBase64(new TextEncoder().encode(clean.svg)),
      width: size.width,
      height: size.height,
      recolorable: clean.recolorable,
    };
  }

  async function ingestRaster(data, mime) {
    if (typeof createImageBitmap !== "function") {
      throw new Error("this Frame cannot decode a picture");
    }
    const bitmap = await createImageBitmap(new Blob([decodeBase64(data)], { type: mime }));
    try {
      return { data, width: bitmap.width, height: bitmap.height, recolorable: false };
    } finally {
      bitmap.close();
    }
  }

  async function answerIngest(request) {
    try {
      const result =
        request.mime === "image/svg+xml"
          ? ingestSvg(request.data)
          : await ingestRaster(request.data, request.mime);
      post({ kind: "asset-ingested", requestId: request.requestId, ...result });
    } catch {
      post({ kind: "ingest-error", requestId: request.requestId, reason: "invalid-image" });
    }
  }

  function keepAsset(data) {
    if (typeof data !== "object" || data === null) return false;
    const message = data;
    if (message.kind !== "asset") return false;
    if (typeof message.id !== "string" || message.id === "") return true;
    if (typeof message.mime !== "string" || message.mime === "") return true;
    if (typeof message.data !== "string" || message.data === "") return true;
    const url = URL.createObjectURL(new Blob([decodeBase64(message.data)], { type: message.mime }));
    const previous = assetSources.get(message.id);
    if (previous !== undefined) URL.revokeObjectURL(previous.url);
    assetSources.set(message.id, {
      url,
      dataUri: `data:${message.mime};base64,${message.data}`,
    });
    return true;
  }

  function onMessage(event) {
    if (registerFont(event.data)) return;
    if (keepAsset(event.data)) {
      if (scene !== null) draw();
      return;
    }
    const ingestRequest = readIngestAsset(event.data);
    if (ingestRequest !== null) {
      void answerIngest(ingestRequest);
      return;
    }
    const rasterizeRequest = readRasterize(event.data);
    if (rasterizeRequest !== null) {
      void answerRasterize(rasterizeRequest);
      return;
    }
    const next = readScene(event.data);
    if (next === null) return;
    const previousTool = scene === null ? null : scene.tool;
    if (
      scene !== null &&
      unansweredPans.length > 0 &&
      (next.panX !== scene.panX || next.panY !== scene.panY)
    ) {
      unansweredPans.shift();
    }
    scene = next;
    pendingMove = null;
    pendingBend = null;
    pendingTransform = null;
    pendingLabelText = null;
    if (next.tool !== previousTool) resetGestures();
    if (labelEdit !== null) {
      const editing = labelEdit.id;
      const still = next.elements.find((element) => element.id === editing);
      if (still === undefined || still.label === undefined || still.locked || still.hidden) {
        closeLabelEditor();
      }
    }
    if (moveDrag !== null) {
      const dragged = moveDrag.id;
      if (!next.elements.some((element) => element.id === dragged && element.movable)) {
        cancelMove();
        return;
      }
    }
    if (bendDrag !== null) {
      const bent = bendDrag.id;
      const bentBy = next.elements.find((element) => element.id === bent);
      if (bentBy === undefined || bentBy.label === undefined || bentBy.locked || bentBy.hidden) {
        cancelBend();
        return;
      }
    }
    if (transformDrag !== null) {
      const dragged = transformDrag.id;
      const still = next.elements.find((element) => element.id === dragged);
      if (still === undefined || still.transform === undefined || still.locked || still.hidden) {
        cancelTransform();
        return;
      }
    }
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
    if (next.editLabel !== undefined) openLabelEditor(next.editLabel);
  }

  function cleanup() {
    closeLabelEditor();
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("keyup", onKeyUp);
    for (const source of assetSources.values()) URL.revokeObjectURL(source.url);
    assetSources.clear();
    window.removeEventListener("pointerup", forgetPointer);
    window.removeEventListener("pointercancel", forgetPointer);
    if (surface === null) return;
    surface.removeEventListener("pointerdown", onPointerDown);
    surface.removeEventListener("pointermove", onPointerMove);
    surface.removeEventListener("pointerup", onPointerUp);
    surface.removeEventListener("pointerleave", onPointerLeave);
    surface.removeEventListener("pointercancel", onPointerCancel);
    surface.removeEventListener("lostpointercapture", onLostPointerCapture);
    surface.removeEventListener("dblclick", onDoubleClick);
    surface.removeEventListener("wheel", onWheel);
  }

  function onPointerLeave() {
    setHoverGrip(null);
  }

  function onPointerUp(event) {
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

  function onPointerCancel(event) {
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

  function onLostPointerCapture(event) {
    pointerClients.delete(event.pointerId);
    endMove(event, false);
    endBend(event, false);
    endTransform(event, false);
    endPinch(event, false);
    endPan(event);
  }

  function forgetPointer(event) {
    if (pinchDrag !== null && pinchDrag.pointers.includes(event.pointerId)) {
      endPinch(event, true);
    }
    pointerClients.delete(event.pointerId);
  }

  draw();

  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);

  if (surface !== null) {
    surface.addEventListener("pointerdown", onPointerDown);
    surface.addEventListener("pointermove", onPointerMove);
    surface.addEventListener("pointerup", onPointerUp);
    surface.addEventListener("pointerleave", onPointerLeave);
    surface.addEventListener("pointercancel", onPointerCancel);
    surface.addEventListener("lostpointercapture", onLostPointerCapture);
    surface.addEventListener("dblclick", onDoubleClick);
    surface.addEventListener("wheel", onWheel, { passive: false });
  }

  window.addEventListener("pointerup", forgetPointer);
  window.addEventListener("pointercancel", forgetPointer);

  if (port !== null) {
    port.onmessage = onMessage;
    port.start();
  }

  if (hooks && typeof hooks.onReady === "function") hooks.onReady(cleanup);
  if (hooks && typeof hooks.onTransformBox === "function") {
    hooks.onTransformBox(transformBox);
  }
  if (hooks && typeof hooks.onAssetSvg === "function") {
    hooks.onAssetSvg((svg) => withAssetHrefs(svg, rasterUrl));
  }
})();
