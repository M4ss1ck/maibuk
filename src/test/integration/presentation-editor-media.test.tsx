import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import type { DesignLayer } from "@/features/design/scene/model";
import type { Slide } from "@/features/presentations/types";
import { useSettingsStore } from "@/features/settings/store";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { fakeMediaElements } from "@/test/support/media-element";
import { mediaLayer, slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const files = vi.hoisted(() => new Map<string, Blob>());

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
}));

const { PresentationEditor } = await import("@/pages/PresentationEditor");
const { insertPresentation, readPresentation } = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");
const { resetMediaFilesForTests } = await import("@/features/media-files/media-files");

describe("Media in the Slide editor", () => {
  let db: DatabaseAdapter;
  let fake: ReturnType<typeof fakeMediaElements>;
  const user = userEvent.setup();

  beforeEach(async () => {
    files.clear();
    resetMediaFilesForTests();
    fake = fakeMediaElements();
    useSettingsStore.setState({ slidePropertiesOpen: true });
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.close();
  });

  const slideOf = (layers: DesignLayer[]): Slide => {
    const slide = createSlide("title", "paper", "16:9", slideNames, { title: "Hello" });
    return { ...slide, scene: { ...slide.scene, layers: [...slide.scene.layers, ...layers] } };
  };

  async function edit(slide: Slide) {
    const id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [slide]),
    });
    const router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId", element: <PresentationEditor /> },
        { path: "/presentations", element: <p>Gallery</p> },
      ],
      { initialEntries: [`/presentations/${id}`] }
    );
    render(<RouterProvider router={router} />);
    await screen.findByRole("grid", { name: "Slides" });
    return async (check: (slide: Slide) => void) => {
      await router.navigate("/presentations");
      await waitFor(async () => check((await readPresentation(id))?.doc.slides[0] ?? slide));
    };
  }
  const file = (name: string, type: string) => new File(["data"], name, { type });
  const media = (slide: Slide) =>
    slide.scene.layers.find((layer) => layer.kind === "media") ?? expect.fail("no Media Layer");

  it("inserts a video and keeps its playback settings", async () => {
    const saved = await edit(slideOf([]));
    await user.upload(screen.getByTestId("slide-insert-input"), file("Boat.mp4", "video/mp4"));
    const settings = within(await screen.findByRole("region", { name: "Playback" }));
    act(() => settings.getByRole("switch", { name: "Loop" }).focus());
    await user.keyboard(" ");
    act(() => settings.getByRole("switch", { name: "Show controls" }).focus());
    await user.keyboard(" ");
    const trimStart = settings.getByRole("spinbutton", { name: "Start at (seconds)" });
    await user.clear(trimStart);
    await user.keyboard("3{Enter}");
    act(() => settings.getByRole("button", { name: /Start/ }).focus());
    await user.keyboard("{Enter}");
    await screen.findByRole("option", { name: "On a click" });
    await user.keyboard("{ArrowDown}{Enter}");
    await saved((slide) => {
      expect(media(slide)).toMatchObject({
        name: "Boat",
        mediaType: "video",
        width: 640,
        height: 360,
        loop: true,
        controls: true,
        muted: false,
        volume: 1,
        trimStart: 3,
        trimEnd: null,
        duration: 20,
      });
      expect(slide.builds.map(({ phase }) => phase)).toEqual(["play"]);
      expect(files.get(media(slide).media)?.type).toBe("video/mp4");
    });
  });

  it("says when this device cannot play the file, and still inserts it", async () => {
    fake.playable = false;
    const saved = await edit(slideOf([]));
    await user.click(screen.getByRole("button", { name: "Insert picture, video or audio" }));
    await user.upload(screen.getByTestId("slide-insert-input"), file("Boat.webm", "video/webm"));
    await screen.findByText(/This device cannot play this file. It was added/);
    await saved((slide) =>
      expect(media(slide)).toMatchObject({ mime: "video/webm", poster: null })
    );
  });

  it("says that a file over 50 MB stays on this device", async () => {
    const big = mediaLayer("clip", { size: 60 * 1024 * 1024 });
    await edit(slideOf([big]));
    await user.click(await screen.findByRole("button", { name: "Layers" }));
    await user.click(await screen.findByRole("button", { name: /^clip/ }));
    await screen.findByText(/over 50 MB, so it stays on this device/);
  });

  it("adds and removes a video background", async () => {
    const saved = await edit(slideOf([]));
    await screen.findByRole("button", { name: "Add video background" });
    await user.upload(
      screen.getByTestId("slide-background-video-input"),
      file("Sea.mp4", "video/mp4")
    );
    const remove = await screen.findByRole("button", { name: "Remove video background" });
    await screen.findByText("Sea");
    act(() => remove.focus());
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Add video background" });
    await user.keyboard("{Control>}z{/Control}");
    await screen.findByText("Sea");
    await saved((slide) => expect(slide.video).toMatchObject({ name: "Sea", mime: "video/mp4" }));
  });
});
