import { vi } from "vitest";

const paused = new WeakMap<HTMLMediaElement, boolean>();

export function fakeMediaElements(): { length: number; playable: boolean } {
  const media = { length: 20, playable: true };
  const proto = HTMLMediaElement.prototype;
  vi.spyOn(proto, "paused", "get").mockImplementation(function (this: HTMLMediaElement) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(proto, "duration", "get").mockImplementation(() => media.length);
  vi.spyOn(proto, "load").mockImplementation(() => {});
  vi.spyOn(proto, "play").mockImplementation(async function (this: HTMLMediaElement) {
    paused.set(this, false);
    this.dispatchEvent(new Event("play"));
  });
  vi.spyOn(proto, "pause").mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) !== false) return;
    paused.set(this, true);
    this.dispatchEvent(new Event("pause"));
  });
  const src = Object.getOwnPropertyDescriptor(proto, "src")?.set;
  vi.spyOn(proto, "src", "set").mockImplementation(function (this: HTMLMediaElement, url) {
    src?.call(this, url);
    queueMicrotask(() => {
      if (!media.playable) this.dispatchEvent(new Event("error"));
      else
        for (const event of ["loadedmetadata", "loadeddata"]) this.dispatchEvent(new Event(event));
    });
  });
  const time = new WeakMap<HTMLMediaElement, number>();
  vi.spyOn(proto, "currentTime", "get").mockImplementation(function (this: HTMLMediaElement) {
    return time.get(this) ?? 0;
  });
  vi.spyOn(proto, "currentTime", "set").mockImplementation(function (this: HTMLMediaElement, at) {
    time.set(this, at);
    queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
  });
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(360);
  let made = 0;
  URL.createObjectURL = () => {
    made += 1;
    return `blob:media-${made}`;
  };
  URL.revokeObjectURL = () => {};
  return media;
}
