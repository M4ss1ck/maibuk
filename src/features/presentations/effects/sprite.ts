import type { DesignScene } from "@/features/design/scene/model";
import {
  browserDesignMeasure,
  type DesignReveal,
  drawDesignSvg,
  designSceneSvg,
} from "@/features/design/scene/svg";

export interface Sprite {
  picture: HTMLCanvasElement;
  box: { x: number; y: number; width: number; height: number };
}

const SCAN = 192;

function contentBox(picture: HTMLCanvasElement): Sprite["box"] | null {
  const scan = document.createElement("canvas");
  scan.width = SCAN;
  scan.height = Math.max(1, Math.round((SCAN * picture.height) / picture.width));
  const context = scan.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(picture, 0, 0, scan.width, scan.height);
  const { data } = context.getImageData(0, 0, scan.width, scan.height);
  let [left, top, right, bottom] = [scan.width, scan.height, -1, -1];
  for (let at = 3; at < data.length; at += 4) {
    if (data[at] === 0) continue;
    const x = ((at - 3) / 4) % scan.width;
    const y = Math.floor((at - 3) / 4 / scan.width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return null;
  const step = picture.width / scan.width;
  const from = (at: number) => Math.max(0, Math.floor((at - 1) * step));
  const x = from(left);
  const y = from(top);
  return {
    x,
    y,
    width: Math.min(picture.width, Math.ceil((right + 2) * step)) - x,
    height: Math.min(picture.height, Math.ceil((bottom + 2) * step)) - y,
  };
}

function crop(picture: HTMLCanvasElement, box: Sprite["box"]): Sprite {
  const cropped = document.createElement("canvas");
  cropped.width = box.width;
  cropped.height = box.height;
  cropped
    .getContext("2d")
    ?.drawImage(picture, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
  return { picture: cropped, box };
}

export interface SpriteRequest {
  scene: DesignScene;
  reveal: DesignReveal;
  layerId: string | null;
  item: number | null;
  width: number;
  frames: ReadonlyMap<string, HTMLVideoElement>;
  backdrop: HTMLVideoElement | null;
}

function drawVideo(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  box: { x: number; y: number; width: number; height: number; rotation: number; opacity: number },
  scale: number
): void {
  context.save();
  context.scale(scale, scale);
  context.globalAlpha = box.opacity;
  context.translate(box.x + box.width / 2, box.y + box.height / 2);
  context.rotate((box.rotation * Math.PI) / 180);
  context.drawImage(video, -box.width / 2, -box.height / 2, box.width, box.height);
  context.restore();
}

function backdropBox(video: HTMLVideoElement, scene: DesignScene) {
  const { width, height } = scene.doc;
  const { background } = scene;
  const image = background.type === "image" ? background : null;
  const opacity = image?.opacity ?? 1;
  if (image?.fit === "stretch") return { x: 0, y: 0, width, height, rotation: 0, opacity };
  const ratios = [width / video.videoWidth, height / video.videoHeight];
  const ratio = image?.fit === "contain" ? Math.min(...ratios) : Math.max(...ratios);
  const w = video.videoWidth * ratio;
  const h = video.videoHeight * ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h, rotation: 0, opacity };
}

const hasFrame = (video: HTMLVideoElement | null | undefined): video is HTMLVideoElement =>
  video !== null && video !== undefined && video.readyState >= 2 && video.videoWidth > 0;

type Segment = { svg: string } | { video: HTMLVideoElement; box: Parameters<typeof drawVideo>[2] };

function segmentsOf(request: SpriteRequest): Segment[] {
  const { scene, reveal, layerId, item, frames, backdrop } = request;
  const drawn = scene.layers.filter(
    (layer) =>
      !layer.hidden && (layerId === null ? !reveal.hidden.has(layer.id) : layer.id === layerId)
  );
  const segments: Segment[] = [];
  let run: typeof drawn = [];
  let background = layerId === null;
  const flush = () => {
    if (run.length === 0 && !background) return;
    segments.push({
      svg: designSceneSvg(scene, browserDesignMeasure, {
        layers: run,
        background,
        reveal: item === null ? reveal : { ...reveal, only: item },
      }),
    });
    run = [];
    background = false;
  };
  if (
    layerId === null &&
    hasFrame(backdrop) &&
    !(scene.background.type === "image" && scene.background.filters)
  ) {
    flush();
    segments.push({ video: backdrop, box: backdropBox(backdrop, scene) });
  }
  for (const layer of drawn) {
    const video = frames.get(layer.id);
    if (layer.kind === "media" && layer.mediaType === "video" && hasFrame(video)) {
      flush();
      segments.push({ video, box: layer });
    } else run.push(layer);
  }
  flush();
  return segments;
}

export async function makeSprite(request: SpriteRequest): Promise<Sprite | null> {
  const { scene, layerId, width } = request;
  const picture = document.createElement("canvas");
  picture.width = width;
  picture.height = Math.round((width * scene.doc.height) / scene.doc.width);
  const context = picture.getContext("2d");
  if (!context) throw new Error("Canvas 2D context is unavailable");
  const scale = width / scene.doc.width;
  for (const segment of segmentsOf(request)) {
    if ("video" in segment) drawVideo(context, segment.video, segment.box, scale);
    else await drawDesignSvg(context, segment.svg, picture.width, picture.height);
  }
  if (layerId === null) {
    return { picture, box: { x: 0, y: 0, width: picture.width, height: picture.height } };
  }
  const box = contentBox(picture);
  return box && crop(picture, box);
}
