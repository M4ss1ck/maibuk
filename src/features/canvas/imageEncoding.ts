export const CANVAS_IMAGE_MAX_EDGE = 2048;

export const CANVAS_IMAGE_PASSTHROUGH_MAX_BYTES = 2 * 1024 * 1024;

export const CANVAS_IMAGE_FIT = 320;

export const CANVAS_IMAGE_MIN_EDGE = 48;

export const CANVAS_IMAGE_JPEG_QUALITY = 0.85;

export type ImageEncodingInput = {
  mimeType: string;
  byteLength: number;
  width: number;
  height: number;
  hasAlpha: boolean;
};

export type ImageEncodingOptions = {
  maxEdge?: number;
  passthroughUnderCap?: boolean;
  keepOriginal?: boolean;
};

export type ImageEncodingPlan =
  | { kind: "passthrough" }
  | {
      kind: "raster";
      mimeType: "image/jpeg" | "image/png";
      quality?: number;
      width: number;
      height: number;
    };

export function planImageEncoding(
  input: ImageEncodingInput,
  options?: ImageEncodingOptions
): ImageEncodingPlan {
  if (options?.keepOriginal) return { kind: "passthrough" };
  const maxEdge = options?.maxEdge ?? CANVAS_IMAGE_MAX_EDGE;
  if (options?.passthroughUnderCap && Math.max(input.width, input.height) <= maxEdge) {
    return { kind: "passthrough" };
  }

  const isPassthroughCandidate =
    input.mimeType === "image/gif" || input.mimeType === "image/svg+xml";

  if (isPassthroughCandidate && input.byteLength <= CANVAS_IMAGE_PASSTHROUGH_MAX_BYTES) {
    return { kind: "passthrough" };
  }

  const size = capImageSize(input.width, input.height, maxEdge);

  if (input.hasAlpha) {
    return { kind: "raster", mimeType: "image/png", ...size };
  }

  return {
    kind: "raster",
    mimeType: "image/jpeg",
    quality: CANVAS_IMAGE_JPEG_QUALITY,
    ...size,
  };
}

export function fitCanvasImageSize(
  width: number,
  height: number
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  if (longEdge <= CANVAS_IMAGE_FIT) {
    return { width, height };
  }
  const factor = CANVAS_IMAGE_FIT / longEdge;
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

export function scaleCanvasImageSize(
  size: { width: number; height: number },
  factor: number
): { width: number; height: number } {
  const shortEdge = Math.min(size.width, size.height);
  const scaledShortEdge = shortEdge * factor;

  if (scaledShortEdge < CANVAS_IMAGE_MIN_EDGE) {
    const clampFactor = CANVAS_IMAGE_MIN_EDGE / shortEdge;
    return {
      width: Math.max(1, Math.round(size.width * clampFactor)),
      height: Math.max(1, Math.round(size.height * clampFactor)),
    };
  }

  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}

function capImageSize(
  width: number,
  height: number,
  maxEdge: number = CANVAS_IMAGE_MAX_EDGE
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxEdge) {
    return { width, height };
  }
  const factor = maxEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}
