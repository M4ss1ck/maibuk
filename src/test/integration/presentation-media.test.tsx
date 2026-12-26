import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import type { DesignLayer } from "@/features/design/scene/model";
import type { SpriteRequest } from "@/features/presentations/effects/sprite";
import type { Slide } from "@/features/presentations/types";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { effectDefaults, type EffectUse } from "@/features/presentations/effects/catalogue";
import { applyMotion } from "@/lib/motion";
import { createTestDatabase } from "@/test/support/db-test-context";
import { BlobReader } from "@/test/support/memory-media-files";
import { fakeMediaElements } from "@/test/support/media-element";
import { build, mediaLayer, slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const files = vi.hoisted(() => new Map<string, Blob>());
const drawnAt = vi.hoisted((): number[] => []);
const peers = vi.hoisted(() => new Set<(message: unknown) => void>());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  createMediaFiles: async () => ({
    save: async (id: string, file: Blob) => void files.set(id, file),
    read: async (id: string) => files.get(id) ?? null,
    list: async () => [...files].map(([id, file]) => ({ id, size: file.size })),
    remove: async (id: string) => void files.delete(id),
  }),
  setWindowFullscreen: async () => undefined,
  openSpeakerChannel: async (listener: (message: unknown) => void) => {
    peers.add(listener);
    return {
      post: (message: unknown) => {
        for (const peer of peers) if (peer !== listener) peer(message);
      },
      close: () => peers.delete(listener),
    };
  },
}));

vi.mock("@/features/presentations/effects/sprite", () => ({
  makeSprite: async ({ frames }: SpriteRequest) => {
    drawnAt.push(...[...frames.values()].map((video) => video.currentTime));
    return { picture: {}, box: { x: 0, y: 0, width: 10, height: 10 } };
  },
}));
vi.mock("@/features/presentations/effects/painter", () => ({
  createEffectPainter: () => ({ draw: () => {}, release: () => {} }),
}));

const { PresentationPresent } = await import("@/pages/PresentationPresent");
const { SpeakerView } = await import("@/pages/SpeakerView");
const { insertPresentation } = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");
const { resetMediaFilesForTests } = await import("@/features/media-files/media-files");

const CLIP = "aaaaaaaa-1111-4111-8111-111111111111";
const GIF = "dddddddd-1111-4111-8111-111111111111";
const SONG = "bbbbbbbb-1111-4111-8111-111111111111";

describe("Media in a talk", () => {
  let db: DatabaseAdapter;
  const user = userEvent.setup();

  beforeEach(async () => {
    peers.clear();
    drawnAt.length = 0;
    files.clear();
    files.set(CLIP, new Blob(["clip"], { type: "video/mp4" }));
    files.set(SONG, new Blob(["song"], { type: "audio/mpeg" }));
    resetMediaFilesForTests();
    fakeMediaElements();
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
  });

  afterEach(async () => {
    applyMotion(false);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await db.close();
  });

  const slideOf = (layers: DesignLayer[], rest: Partial<Slide> = {}): Slide => {
    const slide = createSlide("title", "paper", "16:9", slideNames, { title: "Hello" });
    const scene = { ...slide.scene, layers: [...slide.scene.layers, ...layers] };
    return { ...slide, scene, ...rest };
  };

  async function present(...slides: Slide[]) {
    const id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", slides),
    });
    const router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId/present", element: <PresentationPresent /> },
        { path: "/presentations/:presentationId", element: <p>Editor</p> },
      ],
      { initialEntries: [`/presentations/${id}/present`] }
    );
    const view = render(<RouterProvider router={router} />);
    await within(view.container).findByText(`Slide 1 of ${slides.length}`);
    return view;
  }

  const clip = () => screen.findByLabelText<HTMLVideoElement>("clip");
  const isPlaying = async (find: () => Promise<HTMLMediaElement>) =>
    waitFor(async () => expect((await find()).paused).toBe(false));

  it("plays a video once with sound as soon as its Slide is on screen", async () => {
    await present(slideOf([mediaLayer("clip", { media: CLIP })]));
    await isPlaying(clip);
    const video = await clip();
    expect(video).toMatchObject({ muted: false, volume: 1, controls: false });
    fireEvent.ended(video);
    expect(video.paused).toBe(true);
  });

  it("follows the author's volume, trim and loop", async () => {
    await present(
      slideOf([
        mediaLayer("clip", { media: CLIP, volume: 0.4, trimStart: 2, trimEnd: 5, loop: true }),
      ])
    );
    await isPlaying(clip);
    const video = await clip();
    expect(video.volume).toBe(0.4);
    expect(video.currentTime).toBe(2);
    video.currentTime = 5.1;
    fireEvent.timeUpdate(video);
    expect(video.currentTime).toBe(2);
    expect(video.paused).toBe(false);
  });

  it("waits for its click, then plays, and Back stops it", async () => {
    await present(
      slideOf([mediaLayer("clip", { media: CLIP })], {
        builds: [build("clip", "appear", { phase: "play" })],
      })
    );
    const video = await clip();
    await waitFor(() => expect(video.src).toMatch(/^blob:/));
    expect(video.paused).toBe(true);
    await user.keyboard("{ArrowRight}");
    expect(video.paused).toBe(false);
    await user.keyboard("{ArrowLeft}");
    expect(video.paused).toBe(true);
  });

  it("keeps audio going over the next Slide only when told to", async () => {
    const song = mediaLayer("song", { media: SONG, mediaType: "audio", acrossSlides: true });
    const voice = mediaLayer("voice", { media: SONG, mediaType: "audio" });
    await present(slideOf([song, voice]), slideOf([]));
    const player = await screen.findByLabelText<HTMLAudioElement>("song");
    await isPlaying(async () => player);
    await user.keyboard("{End}");
    await screen.findByText("Slide 2 of 2");
    expect(screen.getByLabelText("song")).toBe(player);
    expect(player.paused).toBe(false);
    expect(screen.queryByLabelText("voice")).toBeNull();
  });

  it("plays a video background muted and looped", async () => {
    await present(
      slideOf([], {
        video: { media: CLIP, mime: "video/mp4", name: "Sea", size: 4, poster: null },
      })
    );
    const video = await screen.findByTestId<HTMLVideoElement>("backdrop-video");
    await isPlaying(async () => video);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
  });

  it("shows the poster and a label when the file is not here or cannot play", async () => {
    const missing = mediaLayer("clip", { media: "cccccccc-1111-4111-8111-111111111111" });
    const broken = mediaLayer("broken", { media: CLIP });
    await present(slideOf([missing, broken]));
    await screen.findByText("clip: This file is not on this device yet.");
    fireEvent.error(await screen.findByLabelText("broken"));
    await screen.findByText("broken: This device cannot play this file.");
  });

  it("does not start by itself with Reduce Motion, but can still be played", async () => {
    applyMotion(true);
    await present(slideOf([mediaLayer("clip", { media: CLIP })]));
    const video = await clip();
    await waitFor(() => expect(video.src).toMatch(/^blob:/));
    expect(video.paused).toBe(true);
    expect(video.controls).toBe(true);
  });

  it("offers play, pause and the time left in Speaker View, whose own copy is silent", async () => {
    const audience = await present(slideOf([mediaLayer("clip", { media: CLIP })]));
    const video = within(audience.container).getByLabelText<HTMLVideoElement>("clip");
    await isPlaying(async () => video);
    const speaker = render(<SpeakerView />);
    const view = within(speaker.container);
    const pause = await view.findByRole("button", { name: "Pause clip" });
    await view.findByText("00:20 left");
    expect(view.getByLabelText<HTMLVideoElement>("clip").muted).toBe(true);
    act(() => pause.focus());
    await user.keyboard("{Enter}");
    expect(video.paused).toBe(true);
    await user.click(await view.findByRole("button", { name: "Play clip" }));
    expect(video.paused).toBe(false);
  });

  it("does not redraw a moving picture when a Build plays", async () => {
    vi.stubGlobal("FileReader", BlobReader);
    const gif = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    const { id, name, opacity, locked, hidden, x, y, width, height, rotation } = mediaLayer("wave");
    const box = { id, name, opacity, locked, hidden, x, y, width, height, rotation };
    const picture: DesignLayer = { ...box, kind: "picture", image: GIF };
    const slide = slideOf([picture]);
    const [title] = slide.scene.layers;
    slide.scene.images = { [GIF]: gif };
    await present({ ...slide, builds: [build(title.id)] });
    const frame = screen.getByTestId("slide-frame");
    const before = frame.querySelector("image");
    expect(before?.getAttribute("href")).toBe(gif);
    expect(frame.innerHTML).not.toContain("Hello");
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(frame.innerHTML).toContain("Hello"));
    expect(frame.querySelector("image")).toBe(before);
  });

  it("says when a video background is not here or cannot play", async () => {
    const [clipLayer] = [mediaLayer("Sea", { media: CLIP })];
    const { media, mime, size, duration, poster } = clipLayer;
    const video = { media, name: "Sea", mime, size, duration, poster };
    await present(slideOf([], { video }));
    fireEvent.error(await screen.findByTestId("backdrop-video"));
    await screen.findByText(/^Sea: /);
    expect(screen.queryByTestId("backdrop-video")).toBeNull();
  });

  it("offers to play a moving background picture with Reduce Motion", async () => {
    vi.stubGlobal("FileReader", BlobReader);
    applyMotion(true);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/png;base64,AA=="
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    HTMLImageElement.prototype.decode = async () => {};
    const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0];
    const bytes = [
      0x47,
      0x49,
      0x46,
      0x38,
      0x39,
      0x61,
      1,
      0,
      1,
      0,
      0,
      0,
      0,
      ...frame,
      ...frame,
      0x3b,
    ];
    const slide = slideOf([]);
    slide.scene.images = { [GIF]: `data:image/gif;base64,${btoa(String.fromCharCode(...bytes))}` };
    slide.scene.background = {
      ...slide.scene.background,
      type: "image",
      image: GIF,
      fit: "cover",
      opacity: 1,
    } as Slide["scene"]["background"];
    await present(slide);
    await user.click(await screen.findByRole("button", { name: "Play Background picture" }));
    expect(screen.queryByRole("button", { name: "Play Background picture" })).toBeNull();
  });

  const slowEffect = (layerId: string, phase: Exclude<EffectUse, "slide">) =>
    build(layerId, "appear", {
      phase,
      settings: { ...effectDefaults("rotate", phase), duration: 60_000 },
    });

  it("holds a video still while its entrance Effect runs, then plays it", async () => {
    const layer = mediaLayer("clip", { media: CLIP });
    await present(slideOf([layer], { builds: [slowEffect(layer.id, "entrance")] }));
    await user.keyboard("{ArrowRight}");
    await screen.findByTestId("effect");
    expect((await clip()).paused).toBe(true);

    await user.keyboard("{ArrowRight}");
    expect(screen.queryByTestId("effect")).toBeNull();
    await isPlaying(clip);
  });

  it("plays an exit Effect over the frame the video had reached", async () => {
    const layer = mediaLayer("clip", { media: CLIP });
    await present(slideOf([layer], { builds: [slowEffect(layer.id, "exit")] }));
    await isPlaying(clip);
    const video = await clip();
    video.currentTime = 7;

    await user.keyboard("{ArrowRight}");
    await screen.findByTestId("effect");
    expect(video.paused).toBe(true);
    expect(drawnAt).toEqual([7]);
  });

  it("shows the result in Speaker View without playing the Effect", async () => {
    const slide = slideOf([]);
    const title = slide.scene.layers[0];
    const audience = await present({ ...slide, builds: [slowEffect(title.id, "entrance")] });
    const speaker = render(<SpeakerView />);
    await within(speaker.container).findByText("Slide 1 of 1");
    await waitFor(() => expect(peers.size).toBe(2));
    expect(speaker.container.innerHTML).not.toContain("Hello");

    await user.keyboard("{ArrowRight}");
    await within(audience.container).findByTestId("effect");
    await waitFor(() => expect(speaker.container.innerHTML).toContain("Hello"));
    expect(within(speaker.container).queryByTestId("effect")).toBeNull();
  });
});
