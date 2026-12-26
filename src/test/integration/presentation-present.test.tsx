import { effectDefaults } from "@/features/presentations/effects/catalogue";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { useSettingsStore } from "@/features/settings/store";
import { build, slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const platform = vi.hoisted(() => ({
  peers: new Set<{ listener: (message: unknown) => void }>(),
  openSpeakerWindow: vi.fn(async () => undefined),
  closeSpeakerWindow: vi.fn(async () => undefined),
  setWindowFullscreen: vi.fn(async () => undefined),
  setWindowAlwaysOnTop: vi.fn(async (_enabled: boolean) => undefined),
  isDesktop: false,
}));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  openSpeakerWindow: platform.openSpeakerWindow,
  closeSpeakerWindow: platform.closeSpeakerWindow,
  setWindowFullscreen: platform.setWindowFullscreen,
  setWindowAlwaysOnTop: platform.setWindowAlwaysOnTop,
  get IS_DESKTOP() {
    return platform.isDesktop;
  },
  openSpeakerChannel: async (listener: (message: unknown) => void) => {
    const own = { listener };
    platform.peers.add(own);
    return {
      post: (message: unknown) => {
        for (const peer of platform.peers) if (peer !== own) peer.listener(message);
      },
      close: () => platform.peers.delete(own),
    };
  },
}));

const { PresentationPresent } = await import("@/pages/PresentationPresent");
const { SpeakerView } = await import("@/pages/SpeakerView");
const { applyPresentationSnapshotData, insertPresentation, readPresentation, readPresentationRow } =
  await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

describe("Presenting", () => {
  let db: DatabaseAdapter;
  let id: string;
  const user = userEvent.setup();

  beforeEach(async () => {
    platform.peers.clear();
    platform.isDesktop = false;
    useSettingsStore.setState({ alwaysOnTop: false });
    vi.clearAllMocks();
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    const first = createSlide("titleBody", "paper", "16:9", slideNames, {
      title: "One",
      body: "alpha\nbeta",
    });
    first.notes = "breathe";
    first.builds = [build(first.scene.layers[1].id, "fade", { byItem: true })];
    const second = createSlide("title", "paper", "16:9", slideNames, { title: "Two" });
    second.transition = effectDefaults("push");
    id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [first, second]),
    });
  });

  afterEach(async () => {
    await db.close();
  });

  async function present(search = "", start = "Slide 1 of 2") {
    const router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId/present", element: <PresentationPresent /> },
        { path: "/presentations/:presentationId", element: <p>Editor</p> },
      ],
      { initialEntries: [`/presentations/${id}/present${search}`] }
    );
    const view = render(<RouterProvider router={router} />);
    await within(view.container).findByText(start);
    return view;
  }

  const position = (number: number) => screen.findByText(`Slide ${number} of 2`);
  const drawn = () =>
    screen
      .getAllByTestId("slide-frame")
      .map((frame) => frame.innerHTML)
      .join("");

  it("steps through Builds and Slides with the keyboard and leaves with Escape", async () => {
    await present();
    expect(drawn()).not.toContain("alpha");
    await user.keyboard("{ArrowRight}");
    expect(drawn()).toContain("• alpha");
    expect(drawn()).toMatch(/visibility="hidden">• beta/);
    await user.keyboard(" {PageDown}");
    await position(2);
    await user.keyboard("{ArrowLeft}");
    await position(1);
    await user.keyboard("{End}");
    await position(2);
    await user.keyboard("{Home}");
    await position(1);
    expect(platform.setWindowFullscreen).toHaveBeenCalledWith(true);
    await user.keyboard("{Escape}");
    await screen.findByText("Editor");
    expect(platform.setWindowFullscreen).toHaveBeenLastCalledWith(false);
  });

  it("advances on a click or a swipe and goes back from the left edge", async () => {
    await present("?slide=1", "Slide 2 of 2");
    await position(1).catch(() => {});
    const audience = screen.getByTestId("audience");
    const gesture = (from: number, to: number) => {
      fireEvent.pointerDown(audience, { clientX: from, clientY: 100 });
      fireEvent.pointerUp(audience, { clientX: to, clientY: 100 });
    };
    act(() => gesture(20, 20));
    await position(1);
    act(() => gesture(800, 800));
    await waitFor(() => expect(drawn()).toContain("• beta"));
    act(() => gesture(200, 500));
    act(() => gesture(500, 200));
    await waitFor(() => expect(drawn()).toContain("• beta"));
  });

  const choose = async (...path: string[]) => {
    for (const [depth, name] of path.entries()) {
      const item = await screen.findByRole("menuitem", { name });
      act(() => item.focus());
      await user.keyboard(depth === path.length - 1 ? "{Enter}" : "{ArrowRight}");
    }
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  };
  const saved = async () => {
    const record = await readPresentation(id);
    if (!record) throw new Error("missing");
    return record.doc.slides[0];
  };

  it("recolors a layer and changes the transition from the presented Slide, and saves them", async () => {
    await present();
    const [title] = (await saved()).scene.layers;
    const node = screen
      .getByTestId("audience")
      .querySelector(`[data-layer-id="${title.id}"]`) as Element;
    await user.pointer({ keys: "[MouseRight]", target: node });
    await screen.findByRole("menu", { name: `More actions for ${title.name}` });
    await choose("Color", "vibrant red");
    expect(drawn()).toContain("#ef4444");
    await position(1);

    await user.pointer({ keys: "[MouseRight]", target: screen.getByTestId("audience") });
    await screen.findByRole("menu", { name: "Actions for this Slide" });
    expect(screen.queryByRole("menuitem", { name: "Delete Slide" })).toBeNull();
    await choose("Transition", "Fade");
    await waitFor(async () => expect((await saved()).transition.effect).toBe("fade"));
    expect((await saved()).scene.layers[0]).toMatchObject({
      fill: { type: "solid", color: "#ef4444" },
    });
  });

  it("opens the Slide's menu with Shift+F10, and Escape closes only the menu", async () => {
    await present();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = await screen.findByRole("menu", { name: "Actions for this Slide" });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await user.keyboard("{ArrowDown}{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.queryByText("Editor")).toBeNull();
    expect(drawn()).not.toContain("alpha");
    await user.keyboard("{ArrowRight}");
    expect(drawn()).toContain("alpha");
  });

  it("fills the screen with the window alone on desktop, so Escape reaches the page", async () => {
    const requestFullscreen = vi.fn(async () => undefined);
    document.documentElement.requestFullscreen = requestFullscreen;
    try {
      const web = await present();
      expect(requestFullscreen).toHaveBeenCalledTimes(1);
      web.unmount();
      platform.isDesktop = true;
      await present();
      expect(requestFullscreen).toHaveBeenCalledTimes(1);
      expect(platform.setWindowFullscreen).toHaveBeenLastCalledWith(true);
    } finally {
      Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    }
  });

  it("does not advance on a right click", async () => {
    await present();
    const audience = screen.getByTestId("audience");
    const right = { button: 2, pointerType: "mouse", clientX: 800, clientY: 100 };
    fireEvent.pointerDown(audience, right);
    fireEvent.pointerUp(audience, right);
    expect(drawn()).not.toContain("alpha");
  });

  it("takes the presentation off the top before Speaker View opens, and puts it back after", async () => {
    platform.isDesktop = true;
    useSettingsStore.setState({ alwaysOnTop: true });
    await present();
    expect(platform.setWindowAlwaysOnTop).not.toHaveBeenCalled();

    await user.keyboard("s");
    await waitFor(() => expect(platform.openSpeakerWindow).toHaveBeenCalledTimes(1));
    expect(platform.setWindowAlwaysOnTop.mock.calls).toEqual([[false]]);
    expect(platform.setWindowAlwaysOnTop.mock.invocationCallOrder[0]).toBeLessThan(
      platform.openSpeakerWindow.mock.invocationCallOrder[0]
    );

    await user.keyboard("{Escape}");
    await screen.findByText("Editor");
    await waitFor(() => expect(platform.setWindowAlwaysOnTop).toHaveBeenLastCalledWith(true));
  });

  it("animates the Slide's transition and shows Speaker notes with a timer on request", async () => {
    await present();
    await user.keyboard("{End}");
    await screen.findByTestId("effect");
    await user.keyboard("{Home}n");
    const notes = await screen.findByRole("complementary", { name: "Speaker notes" });
    expect(notes).toHaveTextContent("breathe");
    expect(within(notes).getByRole("timer")).toHaveTextContent("00:00");
  });

  it("opens Speaker View and keeps both in step in both directions", async () => {
    await present();
    await user.keyboard("s");
    expect(platform.openSpeakerWindow).toHaveBeenCalledWith("Speaker View");

    const speaker = render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", element: <SpeakerView /> }], {
          initialEntries: ["/"],
        })}
      />
    );
    const view = within(speaker.container);
    expect(await view.findByRole("region", { name: "Speaker notes" })).toHaveTextContent("breathe");
    expect(view.getByRole("region", { name: "Next Slide" }).innerHTML).toContain("Two");

    const next = view.getByRole("button", { name: "Next step" });
    await user.click(next);
    await user.click(next);
    await user.click(next);
    await waitFor(() => expect(view.getByText("Slide 2 of 2")).toBeInTheDocument());
    expect(screen.getAllByText("Slide 2 of 2")).toHaveLength(2);
    expect(view.getByText("This is the last Slide.")).toBeInTheDocument();
  });

  it("keeps unrevealed Builds hidden on the Slide being left", async () => {
    await present();
    await user.keyboard("{End}");

    const left = await screen.findByTestId("effect");
    expect(left.innerHTML).toContain("One");
    expect(left.innerHTML).not.toContain("alpha");
  });

  it("sends the deck to a Speaker View that said hello before it loaded", async () => {
    const speaker = render(
      <RouterProvider
        router={createMemoryRouter([{ path: "/", element: <SpeakerView /> }], {
          initialEntries: ["/"],
        })}
      />
    );
    await present();
    expect(
      await within(speaker.container).findByRole("region", { name: "Speaker notes" })
    ).toHaveTextContent("breathe");
  });

  it("offers full screen again after it is lost", async () => {
    await present();
    act(() => void document.dispatchEvent(new Event("fullscreenchange")));
    platform.setWindowFullscreen.mockClear();
    await user.keyboard("f");
    expect(platform.setWindowFullscreen).toHaveBeenCalledWith(true);
    expect(screen.getByRole("button", { name: "Enter full screen" })).toBeInTheDocument();
  });

  it("keeps the talk as it is when sync brings a change, and never saves over that change", async () => {
    await present();
    const row = await readPresentationRow(id);
    if (!row) throw new Error("missing");
    await act(() =>
      applyPresentationSnapshotData({
        presentation: { ...row, title: "From another device", doc: JSON.parse(row.doc) },
      })
    );
    await position(1);
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
