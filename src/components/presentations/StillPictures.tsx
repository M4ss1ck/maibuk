import { Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DesignPicture, DesignScene } from "@/features/design/scene/model";
import type { DesignReveal } from "@/features/design/scene/svg";
import { dataUrlToBlob } from "@/features/design/units";
import { isAnimatedImage } from "@/lib/animated-image";
import { prefersReducedMotion } from "@/lib/motion";

const ANIMATED_TYPES = /^data:image\/(gif|webp|png|apng)[;,]/;

async function firstFrame(source: string): Promise<string | null> {
  const bytes = new Uint8Array(await dataUrlToBlob(source).arrayBuffer());
  if (!isAnimatedImage(bytes)) return null;
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")?.drawImage(image, 0, 0);
  return canvas.toDataURL("image/png");
}

export interface StillState {
  scene: DesignScene;
  stills: Readonly<Record<string, string>>;
  play: (image: string) => void;
  playing: ReadonlySet<string>;
}

const NOTHING: Readonly<Record<string, string>> = {};

export function useStillPictures(scene: DesignScene): StillState {
  const reduce = prefersReducedMotion();
  const { images } = scene;
  const [stills, setStills] = useState(NOTHING);
  const [playing, setPlaying] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!reduce) return;
    let stale = false;
    const candidates = Object.entries(images).filter(([, source]) => ANIMATED_TYPES.test(source));
    void Promise.all(
      candidates.map(async ([id, source]) => {
        const still = await firstFrame(source).catch(() => null);
        return still ? [[id, still]] : [];
      })
    ).then((found) => {
      if (!stale) setStills(Object.fromEntries(found.flat()));
    });
    return () => {
      stale = true;
    };
  }, [images, reduce]);
  const shown = useMemo(() => {
    const stopped = Object.entries(stills).filter(([id]) => !playing.has(id));
    if (stopped.length === 0) return scene;
    return { ...scene, images: { ...scene.images, ...Object.fromEntries(stopped) } };
  }, [scene, stills, playing]);
  return {
    scene: shown,
    stills,
    playing,
    play: (image) => setPlaying((current) => new Set([...current, image])),
  };
}

export function StillPictures({
  scene,
  reveal,
  still,
}: {
  scene: DesignScene;
  reveal: DesignReveal | undefined;
  still: StillState;
}) {
  const { t } = useTranslation();
  const pictures = scene.layers.filter(
    (layer): layer is DesignPicture =>
      layer.kind === "picture" &&
      !layer.hidden &&
      !reveal?.hidden.has(layer.id) &&
      layer.image in still.stills &&
      !still.playing.has(layer.image)
  );
  const { background } = scene;
  const buttons = pictures.map(({ id, name, image, x, y }) => ({ id, name, image, x, y }));
  if (background.type === "image" && background.image in still.stills) {
    const name = t("presentations.media.backgroundPicture");
    const { image } = background;
    if (!still.playing.has(image)) buttons.unshift({ id: "background", name, image, x: 0, y: 0 });
  }
  return buttons.map((picture) => (
    <button
      key={picture.id}
      type="button"
      aria-label={t("presentations.media.play", { name: picture.name })}
      className="absolute flex size-[4cqw] min-h-6 min-w-6 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
      style={{
        left: `${(picture.x / scene.doc.width) * 100}%`,
        top: `${(picture.y / scene.doc.height) * 100}%`,
      }}
      onClick={() => still.play(picture.image)}
    >
      <Play className="size-1/2" aria-hidden="true" />
    </button>
  ));
}
