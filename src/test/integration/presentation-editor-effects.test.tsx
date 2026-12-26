import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import { ToastViewport } from "@/components/ui/Toast";
import { effectDefaults } from "@/features/presentations/effects/catalogue";
import type { Slide } from "@/features/presentations/types";
import { useSettingsStore } from "@/features/settings/store";
import { applyMotion } from "@/lib/motion";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));
vi.mock("@/features/presentations/effects/sprite", () => ({ makeSprite: async () => null }));
vi.mock("@/features/presentations/effects/painter", () => ({
  createEffectPainter: () => ({ draw: () => {}, release: () => {} }),
}));

const { PresentationEditor } = await import("@/pages/PresentationEditor");
const { insertPresentation, readPresentation } = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

describe("Effects in the Slide editor", () => {
  let db: DatabaseAdapter;
  let id: string;
  let user = userEvent.setup();

  beforeEach(async () => {
    user = userEvent.setup();
    useSettingsStore.setState({ slidePropertiesOpen: true });
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [
        createSlide("titleBody", "paper", "16:9", slideNames, { title: "Opening", body: "a\nb" }),
      ]),
    });
  });

  afterEach(async () => {
    applyMotion(false);
    await db.close();
  });

  async function edit() {
    const router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId", element: <PresentationEditor /> },
        { path: "/presentations", element: <p>Gallery</p> },
      ],
      { initialEntries: [`/presentations/${id}`] }
    );
    render(
      <>
        <RouterProvider router={router} />
        <ToastViewport />
      </>
    );
    await screen.findByRole("grid", { name: "Slides" });
    return async (check: (slide: Slide) => void) => {
      await router.navigate("/presentations");
      await waitFor(async () => {
        const record = await readPresentation(id);
        if (!record) throw new Error("missing");
        check(record.doc.slides[0]);
      });
    };
  }

  const selectLayer = async (name: RegExp) => {
    if (!screen.queryByRole("button", { name })) {
      await user.click(await screen.findByRole("button", { name: "Layers" }));
    }
    await user.click(await screen.findByRole("button", { name }));
  };

  it("sets the transition from the searchable picker by keyboard, with its defaults, and plays it", async () => {
    const saved = await edit();
    await user.keyboard("{Alt>}{Shift>}t{/Shift}{/Alt}");
    const picker = await screen.findByRole("dialog", { name: "Set Slide Transition" });
    expect(within(picker).getByRole("searchbox")).toHaveFocus();
    await user.keyboard("shat");
    await waitFor(() => expect(within(picker).getAllByRole("option")).toHaveLength(1));
    await user.keyboard("{ArrowDown}{Enter}");
    await screen.findByTestId("slide-preview");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("slide-preview")).toBeNull();
    await saved((slide) => expect(slide.transition).toEqual(effectDefaults("shatter")));
  });

  it("sets an entrance and an exit on the selected layer, and asks for one when there is none", async () => {
    const saved = await edit();
    await user.keyboard("{Alt>}{Shift>}e{/Shift}{/Alt}");
    await screen.findByText("Select a layer first.");
    expect(screen.queryByRole("dialog", { name: "Set Entrance" })).toBeNull();
    await selectLayer(/^Body/);
    for (const [key, name] of [
      ["e", "Set Entrance"],
      ["x", "Set Exit"],
    ]) {
      await user.keyboard(`{Alt>}{Shift>}${key}{/Shift}{/Alt}`);
      await screen.findByRole("dialog", { name });
      await user.keyboard("shatter{ArrowDown}{Enter}");
      await screen.findByTestId("slide-preview");
      await user.keyboard("{Escape}");
    }
    await saved((slide) =>
      expect(slide.builds.map(({ phase, settings }) => [phase, settings])).toEqual([
        ["entrance", effectDefaults("shatter", "entrance")],
        ["exit", effectDefaults("shatter", "exit")],
      ])
    );
  });

  it("changes how an Effect plays in the properties, and lets a Build start with the previous one", async () => {
    const saved = await edit();
    const transition = within(await screen.findByRole("region", { name: "Transition" }));
    await user.click(transition.getByRole("button", { name: /Transition: Effect/ }));
    await user.click(await screen.findByRole("option", { name: "Shatter" }));
    await user.keyboard("{Escape}");
    const duration = transition.getByRole("spinbutton", { name: "Duration (seconds)" });
    await user.clear(duration);
    await user.type(duration, "2.5{Enter}");
    const pieces = transition.getByRole("spinbutton", { name: "Pieces" });
    await user.clear(pieces);
    await user.type(pieces, "9{Enter}");
    await user.click(transition.getByRole("button", { name: /Transition: Direction/ }));
    await user.click(await screen.findByRole("option", { name: "Up" }));

    await selectLayer(/^Title/);
    await user.keyboard("{Alt>}{Shift>}e{/Shift}{/Alt}");
    await user.keyboard("fade{ArrowDown}{Enter}{Escape}");
    await selectLayer(/^Body/);
    await user.keyboard("{Alt>}{Shift>}x{/Shift}{/Alt}");
    await user.keyboard("fade{ArrowDown}{Enter}{Escape}");
    const exit = within(await screen.findByRole("region", { name: "Exit" }));
    exit.getByRole("switch", { name: "With previous" }).focus();
    await user.keyboard(" ");
    await saved((slide) => {
      expect(slide.transition).toMatchObject({
        effect: "shatter",
        duration: 2500,
        direction: "up",
        extras: { pieces: 9 },
      });
      expect(slide.builds.map(({ phase, withPrevious }) => [phase, withPrevious])).toEqual([
        ["entrance", false],
        ["exit", true],
      ]);
    });
  });

  it("replays the Slide with the Preview Command and closes when it is over", async () => {
    await edit();
    await user.keyboard("{Alt>}{Shift>}p{/Shift}{/Alt}");
    await screen.findByTestId("slide-preview");
    await waitFor(() => expect(screen.queryByTestId("slide-preview")).toBeNull());
  });

  it("does not play a picked Effect with Reduce Motion", async () => {
    applyMotion(true);
    const saved = await edit();
    await user.keyboard("{Alt>}{Shift>}t{/Shift}{/Alt}");
    await screen.findByRole("dialog", { name: "Set Slide Transition" });
    await user.keyboard("rotate{ArrowDown}{Enter}");
    expect(screen.queryByTestId("slide-preview")).toBeNull();
    await saved((slide) => expect(slide.transition.effect).toBe("rotate"));
  });
});
