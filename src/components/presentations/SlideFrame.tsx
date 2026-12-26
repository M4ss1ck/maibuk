import { type ReactNode, useId, useLayoutEffect, useMemo, useRef } from "react";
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
  interactive?: boolean;
}

type Part =
  | { kind: "svg"; layers: DesignLayer[]; background: boolean; after: string }
  | { kind: "media"; layer: DesignMedia };

function partsOf(scene: DesignScene, splitMedia: boolean, splitBackground: boolean): Part[] {
  let open: Extract<Part, { kind: "svg" }> = {
    kind: "svg",
    layers: [],
    background: true,
    after: "",
  };
  const parts: Part[] = [open];
  const next = (after: string) => {
    open = { kind: "svg", layers: [], background: false, after };
    parts.push(open);
  };
  if (splitBackground) next("backdrop");
  for (const layer of scene.layers) {
    if (!splitMedia || layer.kind !== "media") open.layers.push(layer);
    else if (layer.mediaType === "video" && !layer.hidden) {
      parts.push({ kind: "media", layer });
      next(layer.id);
    }
  }
  return parts;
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
  part: Extract<Part, { kind: "svg" }>;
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
  interactive = false,
}: SlideFrameProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const still = useStillPictures(scene);
  const splitMedia = media !== undefined;
  const splitBackground = Boolean(backdrop);
  const parts = useMemo(
    () => partsOf(still.scene, splitMedia, splitBackground),
    [still.scene, splitMedia, splitBackground]
  );
  return (
    <div className="slide-frame h-full w-full" data-testid="slide-frame">
      <SlideFit scene={scene}>
        {parts.map((part, index) => {
          if (part.kind === "media") {
            const shown = !reveal?.hidden.has(part.layer.id);
            return (
              <div
                key={part.layer.id}
                data-layer-id={part.layer.id}
                className="absolute"
                style={{ ...boxStyle(scene, part.layer), visibility: shown ? "visible" : "hidden" }}
              >
                {media?.(part.layer, shown)}
              </div>
            );
          }
          return [
            <SvgPart
              key={part.background ? "background" : `after-${part.after}`}
              scene={still.scene}
              part={part}
              reveal={reveal}
              prefix={`s${id}${index}-`}
            />,
            part.background && backdrop ? <div key="backdrop">{backdrop}</div> : null,
          ];
        })}
        {interactive && <StillPictures scene={scene} reveal={reveal} still={still} />}
      </SlideFit>
    </div>
  );
}
