import { describe, expect, it } from "vitest";
import type { DesignMedia } from "@/features/design/scene/model";
import { buildSteps } from "@/features/presentations/builds";
import {
  audioAt,
  mediaTimeLeft,
  slideVideo,
  startedMedia,
  validTrim,
} from "@/features/presentations/media";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import type { Slide } from "@/features/presentations/types";
import { isAnimatedImage } from "@/lib/animated-image";
import { build, mediaLayer, slideNames } from "./support";

function slideWith(id: string, layers: DesignMedia[], builds: Slide["builds"] = []): Slide {
  const slide = createSlide("blank", "paper", "16:9", slideNames);
  return { ...slide, id, scene: { ...slide.scene, layers }, builds };
}

describe("when media plays", () => {
  it("plays when it appears: with the Slide, or with its entrance", () => {
    const slide = slideWith("a", [mediaLayer("one"), mediaLayer("two")], [build("two")]);
    expect([...startedMedia(slide, 0)]).toEqual(["one"]);
    expect([...startedMedia(slide, 1)]).toEqual(["one", "two"]);
  });

  it("waits for its own click when told to, and stops when its layer leaves", () => {
    const slide = slideWith(
      "a",
      [mediaLayer("one")],
      [build("one", "appear", { phase: "play" }), build("one", "fade", { phase: "exit" })]
    );
    expect(buildSteps(slide)).toHaveLength(2);
    expect(startedMedia(slide, 0).size).toBe(0);
    expect([...startedMedia(slide, 1)]).toEqual(["one"]);
    expect(startedMedia(slide, 2).size).toBe(0);
  });

  it("carries audio to later Slides only when told to, and only if it was playing", () => {
    const music = mediaLayer("music", { mediaType: "audio", acrossSlides: true });
    const voice = mediaLayer("voice", { mediaType: "audio" });
    const stopped = mediaLayer("stopped", { mediaType: "audio", acrossSlides: true });
    const doc = createPresentationDoc("paper", "16:9", [
      slideWith("a", [music, voice, stopped], [build("stopped", "fade", { phase: "exit" })]),
      slideWith("b", []),
    ]);
    expect(audioAt(doc, { index: 0, step: 0 }).map(({ key }) => key)).toEqual([
      "a:music",
      "a:voice",
      "a:stopped",
    ]);
    expect(audioAt(doc, { index: 1, step: 0 })).toEqual([
      { key: "a:music", layer: music, here: false, started: true },
    ]);
  });
});

describe("trim and time left", () => {
  it("counts down to the trimmed end, and knows nothing for an endless stream", () => {
    const trim = { trimStart: 2, trimEnd: 8 };
    expect(mediaTimeLeft(trim, 3, 20)).toBe(5);
    expect(mediaTimeLeft(trim, 9, 20)).toBe(0);
    expect(mediaTimeLeft({ trimStart: 0, trimEnd: null }, 3, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("keeps the start before the end and both inside the file", () => {
    expect(validTrim(-3, 99, 10)).toEqual({ trimStart: 0, trimEnd: null });
    expect(validTrim(5, 3, 10)).toEqual({ trimStart: 5, trimEnd: 5.1 });
    expect(validTrim(50, null, 10)).toEqual({ trimStart: 9.9, trimEnd: null });
  });
});

describe("a video background", () => {
  it("goes when the author picks another background", () => {
    const slide = slideWith("a", []);
    const video = { media: "m", mime: "video/mp4", name: "Sea", size: 1, poster: "p" };
    const background = { type: "image" as const, image: "p", fit: "cover" as const, opacity: 1 };
    const withVideo = { ...slide, video, scene: { ...slide.scene, background } };
    expect(slideVideo(withVideo)).toBe(video);
    expect(slideVideo({ ...withVideo, scene: slide.scene })).toBeNull();
  });
});

describe("animated pictures", () => {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  const gif = (...frames: number[][]) =>
    new Uint8Array([
      ...new TextEncoder().encode("GIF89a"),
      ...[1, 0, 1, 0, 0x80, 0, 0],
      ...[0, 0, 0, 255, 255, 255],
      ...frames.flat(),
      0x3b,
    ]);
  const text = (value: string) => new TextEncoder().encode(value);

  it("tells them from still ones, whatever the format", () => {
    expect(isAnimatedImage(gif(frame, frame))).toBe(true);
    expect(isAnimatedImage(gif(frame))).toBe(false);
    expect(isAnimatedImage(text("RIFF1234WEBPVP8X1234567890ANIM"))).toBe(true);
    expect(isAnimatedImage(text("RIFF1234WEBPVP8 1234"))).toBe(false);
    expect(isAnimatedImage(text("\u0001PNG\r\n12acTL"))).toBe(true);
    expect(isAnimatedImage(text("\u0001PNG\r\n12IDAT"))).toBe(false);
  });
});
