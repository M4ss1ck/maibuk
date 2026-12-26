import { Fragment, type ReactNode, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StillPictures, useStillPictures } from "@/components/presentations/StillPictures";
import type { DesignLayer, DesignMedia, DesignScene } from "@/features/design/scene/model";
import {
  browserDesignMeasure,
  designSceneSvg,
  type DesignReveal,
} from "@/features/design/scene/svg";

export interface SlideFrameProps {
  scene: DesignScene;
  reveal?: DesignReveal;
  backdrop?: ReactNode;
  media?: (layer: DesignMedia, shown: boolean) => ReactNode;
  ownParts?: ReadonlySet<string>;
  overLayer?: (layerId: string) => ReactNode;
  overlay?: ReactNode;
  interactive?: boolean;
}

interface SvgPiece {
  kind: "svg";
  key: string;
  layers: DesignLayer[];
  background: boolean;
  owner?: string;
}
type Part = SvgPiece | { kind: "media"; layer: DesignMedia };

const NONE: ReadonlySet<string> = new Set();

function partsOf(
  scene: DesignScene,
  splitMedia: boolean,
  splitBackground: boolean,
  ownParts: ReadonlySet<string>
): Part[] {
  const parts: Part[] = [];
  const open = (key: string, rest: Partial<SvgPiece> = {}): SvgPiece => {
    const piece: SvgPiece = { kind: "svg", key, layers: [], background: false, ...rest };
    parts.push(piece);
    return piece;
  };
  let current = open("background", { background: true });
  if (splitBackground) current = open("over-backdrop");
  for (const layer of scene.layers) {
    if (splitMedia && layer.kind === "media" && layer.mediaType === "audio") continue;
    if (splitMedia && layer.kind === "media") {
      if (!layer.hidden) parts.push({ kind: "media", layer });
      current = open(`over-${layer.id}`);
    } else if (ownParts.has(layer.id)) {
      open(`own-${layer.id}`, { layers: [layer], owner: layer.id });
      current = open(`over-${layer.id}`);
    } else current.layers.push(layer);
  }
  return parts.filter((part) => part.kind === "media" || part.background || part.layers.length > 0);
}

export function boxStyle(scene: DesignScene, box: Omit<DesignMedia, "kind">) {
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;
  return {
    left: percent(box.x, scene.doc.width),
    top: percent(box.y, scene.doc.height),
    width: percent(box.width, scene.doc.width),
    height: percent(box.height, scene.doc.height),
    transform: `rotate(${box.rotation}deg)`,
    opacity: box.opacity,
  };
}

export function SlideFit({
  scene,
  className = "",
  children,
}: {
  scene: DesignScene;
  className?: string;
  children: ReactNode;
}) {
  const { width, height } = scene.doc;
  return (
    <div className={`slide-fit ${className}`}>
      <div
        className="slide-page"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100cqw, ${(100 * width) / height}cqh)`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function SvgPart({
  scene,
  part,
  reveal,
  prefix,
}: {
  scene: DesignScene;
  part: SvgPiece;
  reveal: DesignReveal | undefined;
  prefix: string;
}) {
  const svg = useMemo(
    () =>
      designSceneSvg(scene, browserDesignMeasure, {
        idPrefix: prefix,
        layers: part.layers,
        background: part.background,
      }),
    [scene, part, prefix]
  );
  const host = useRef<HTMLDivElement>(null);
  const drawn = useRef<{ svg: string; root: Element; layers: Element[] } | null>(null);
  useLayoutEffect(() => {
    const parsed = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    const root = document.importNode(parsed, true);
    drawn.current = {
      svg,
      root,
      layers: [...root.children].filter((child) => child.hasAttribute("data-layer-id")),
    };
    host.current?.replaceChildren(root);
  }, [svg]);
  useLayoutEffect(() => {
    if (drawn.current?.svg !== svg) return;
    const { root, layers } = drawn.current;
    let after: Element | null = null;
    for (const layer of layers.toReversed()) {
      const id = layer.getAttribute("data-layer-id") ?? "";
      if (reveal?.hidden.has(id)) {
        layer.remove();
        continue;
      }
      if (layer.parentNode !== root) root.insertBefore(layer, after);
      after = layer;
      const shown = reveal?.items.get(id);
      for (const item of layer.querySelectorAll("[data-item]")) {
        const hidden = shown !== undefined && Number(item.getAttribute("data-item")) >= shown;
        if (hidden) item.setAttribute("visibility", "hidden");
        else item.removeAttribute("visibility");
      }
    }
  }, [svg, reveal]);
  return <div ref={host} className="slide-drawing" />;
}

export function SlideFrame({
  scene,
  reveal,
  backdrop,
  media,
  ownParts = NONE,
  overLayer,
  overlay,
  interactive = false,
}: SlideFrameProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const still = useStillPictures(scene);
  const splitMedia = media !== undefined;
  const splitBackground = Boolean(backdrop);
  const parts = useMemo(
    () => partsOf(still.scene, splitMedia, splitBackground, ownParts),
    [still.scene, splitMedia, splitBackground, ownParts]
  );
  return (
    <div className="slide-frame h-full w-full" data-testid="slide-frame">
      <SlideFit scene={scene}>
        {parts.map((part, index) => {
          if (part.kind === "media") {
            const { id } = part.layer;
            const shown = !reveal?.hidden.has(id);
            return (
              <Fragment key={id}>
                <div
                  data-layer-id={id}
                  className="absolute"
                  style={{
                    ...boxStyle(scene, part.layer),
                    visibility: shown ? "visible" : "hidden",
                  }}
                >
                  {media?.(part.layer, shown)}
                </div>
                {overLayer?.(id)}
              </Fragment>
            );
          }
          return (
            <Fragment key={part.key}>
              <SvgPart scene={still.scene} part={part} reveal={reveal} prefix={`s${id}${index}-`} />
              {part.background && backdrop}
              {part.owner !== undefined && overLayer?.(part.owner)}
            </Fragment>
          );
        })}
        {interactive && <StillPictures scene={scene} reveal={reveal} still={still} />}
        {overlay}
      </SlideFit>
    </div>
  );
}
