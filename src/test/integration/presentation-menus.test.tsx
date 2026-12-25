import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { useSettingsStore } from "@/features/settings/store";
import { createTestDatabase } from "@/test/support/db-test-context";
import {
  createDataTransfer,
  dispatchDragEvent,
  endKeyboardDrag,
  mockRect,
  waitForKeyboardDrag,
} from "@/test/support/drag-events";
import { slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

const { PresentationEditor } = await import("@/pages/PresentationEditor");
const { insertPresentation, readPresentation } = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

describe("Slide menus, order and panels", () => {
  let db: DatabaseAdapter;
  let id: string;
  let router: ReturnType<typeof createMemoryRouter>;
  const user = userEvent.setup();
  const initialSettings = useSettingsStore.getState();

  beforeEach(async () => {
    useSettingsStore.setState(initialSettings, true);
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [
        createSlide("title", "paper", "16:9", slideNames, { title: "Opening" }),
        createSlide("titleBody", "paper", "16:9", slideNames, { title: "Points", body: "a\nb" }),
        createSlide("quote", "paper", "16:9", slideNames),
      ]),
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.close();
  });

  const rows = () => within(screen.getByRole("grid", { name: "Slides" })).getAllByRole("row");
  const selectedRow = () => rows().findIndex((row) => row.getAttribute("aria-selected") === "true");
  const stage = () => screen.getByRole("application");
  const layerNode = (layerId: string) => {
    const node = stage().querySelector(`[data-layer-id="${layerId}"]`);
    if (!node) throw new Error(`no layer ${layerId}`);
    return node;
  };
  const stored = async () => {
    const record = await readPresentation(id);
    if (!record) throw new Error("missing");
    return record.doc;
  };
  const leave = async () => {
    await act(() => router.navigate("/presentations"));
  };
  const choose = async (...path: (string | RegExp)[]) => {
    for (const [depth, name] of path.entries()) {
      const item = await screen.findByRole("menuitem", { name });
      act(() => item.focus());
      await user.keyboard(depth === path.length - 1 ? "{Enter}" : "{ArrowRight}");
    }
  };

  async function openEditor() {
    router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId", element: <PresentationEditor /> },
        { path: "/presentations", element: <p>Gallery</p> },
      ],
      { initialEntries: [`/presentations/${id}`] }
    );
    const view = render(<RouterProvider router={router} />);
    await screen.findByRole("grid", { name: "Slides" });
    return view;
  }

  it("opens a Slide's menu from the keyboard, sets its transition and returns focus", async () => {
    const before = (await stored()).slides.map((slide) => slide.id);
    await openEditor();
    act(() => rows()[0].focus());
    await user.keyboard("{ArrowDown}{Shift>}{F10}{/Shift}");
    const menu = await screen.findByRole("menu", { name: "Actions for Slide 2" });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(rows()[1]));

    await user.keyboard("{Shift>}{F10}{/Shift}");
    await choose("Transition", "Push");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await leave();
    await waitFor(async () => expect((await stored()).slides[1].transition).toBe("push"));
    expect((await stored()).slides.map((slide) => slide.id)).toEqual(before);
  });

  it("acts on the Slide that was right-clicked, not the one that was open", async () => {
    const before = (await stored()).slides.map((slide) => slide.id);
    await openEditor();
    expect(selectedRow()).toBe(0);
    await user.pointer({ keys: "[MouseRight]", target: rows()[2].querySelector("img") as Element });
    await choose("Delete Slide");
    await waitFor(() => expect(rows()).toHaveLength(2));
    await waitFor(() =>
      expect(screen.getByRole("grid", { name: "Slides" }).contains(document.activeElement)).toBe(
        true
      )
    );
    await leave();
    await waitFor(async () =>
      expect((await stored()).slides.map((slide) => slide.id)).toEqual(before.slice(0, 2))
    );
  });

  it("reorders Slides with a keyboard drag", async () => {
    const before = (await stored()).slides.map((slide) => slide.id);
    await openEditor();
    const outside = stage();
    act(() => rows()[0].focus());
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toHaveAccessibleName(/Reorder Slide/);
    await user.keyboard("{Enter}");
    await waitForKeyboardDrag();
    await user.keyboard("{End}");
    await endKeyboardDrag(user, "{Enter}", outside);
    await leave();
    await waitFor(async () =>
      expect((await stored()).slides.map((slide) => slide.id)).toEqual([
        before[1],
        before[2],
        before[0],
      ])
    );
  });

  it("reorders Slides with a pointer drag", async () => {
    const before = (await stored()).slides.map((slide) => slide.id);
    await openEditor();
    const grid = screen.getByRole("grid", { name: "Slides" });
    mockRect(grid, 0, 300);
    const dragged = rows()[2];
    for (const [at, row] of rows().entries()) mockRect(row, at * 100, at * 100 + 100);
    const data = createDataTransfer();
    dispatchDragEvent(dragged, "dragstart", data, 250);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    dispatchDragEvent(grid, "dragenter", data, 5);
    dispatchDragEvent(grid, "dragover", data, 5);
    dispatchDragEvent(grid, "drop", data, 5);
    dispatchDragEvent(dragged, "dragend", data, 5);
    await leave();
    await waitFor(async () =>
      expect((await stored()).slides.map((slide) => slide.id)).toEqual([
        before[2],
        before[0],
        before[1],
      ])
    );
  });

  it("recolors the right-clicked layer and makes it reveal on click", async () => {
    const [layer] = (await stored()).slides[0].scene.layers;
    await openEditor();
    await waitFor(() => layerNode(layer.id));
    await user.pointer({ keys: "[MouseRight]", target: layerNode(layer.id) });
    await screen.findByRole("menu", { name: `More actions for ${layer.name}` });
    await choose("Color", "vibrant red");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await user.pointer({ keys: "[MouseRight]", target: layerNode(layer.id) });
    await choose("Reveal on click", "Fade");
    await leave();
    await waitFor(async () =>
      expect((await stored()).slides[0].builds).toEqual([
        { layerId: layer.id, effect: "fade", byItem: false },
      ])
    );
    expect((await stored()).slides[0].scene.layers[0]).toMatchObject({
      fill: { type: "solid", color: "#ef4444" },
    });
  });

  it("offers the Slide's own options on its background", async () => {
    await openEditor();
    await user.pointer({ keys: "[MouseRight]", target: stage() });
    await screen.findByRole("menu", { name: "Actions for this Slide" });
    await choose("Background color", "white");
    await user.pointer({ keys: "[MouseRight]", target: stage() });
    await choose("Transition", "Fade");
    await leave();
    await waitFor(async () => expect((await stored()).slides[0].transition).toBe("fade"));
    expect((await stored()).slides[0].scene.background).toEqual({
      type: "solid",
      color: "#ffffff",
    });
  });

  it("opens the menu of the selected layer from the stage with Shift+F10", async () => {
    const [layer] = (await stored()).slides[0].scene.layers;
    await openEditor();
    await waitFor(() => layerNode(layer.id));
    act(() => stage().focus());
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await screen.findByRole("menu", { name: "Actions for this Slide" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(stage()));

    fireEvent.pointerDown(layerNode(layer.id), { button: 0, pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerUp(layerNode(layer.id), { button: 0, pointerId: 1, pointerType: "mouse" });
    await user.keyboard("{Shift>}{F10}{/Shift}");
    await screen.findByRole("menu", { name: `More actions for ${layer.name}` });
    await choose(/^Delete/);
    await leave();
    await waitFor(async () =>
      expect((await stored()).slides[0].scene.layers.map((entry) => entry.id)).not.toContain(
        layer.id
      )
    );
  });

  it("opens the menu on a held touch, and not when the finger drags", async () => {
    const [layer] = (await stored()).slides[0].scene.layers;
    await openEditor();
    await waitFor(() => layerNode(layer.id));
    const touch = { button: 0, pointerId: 7, pointerType: "touch", isPrimary: true };
    const hold = () => act(() => new Promise((resolve) => setTimeout(resolve, 600)));

    fireEvent.pointerDown(layerNode(layer.id), { ...touch, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(layerNode(layer.id), { ...touch, clientX: 60, clientY: 10 });
    await hold();
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.pointerUp(layerNode(layer.id), { ...touch, clientX: 60, clientY: 10 });

    fireEvent.pointerDown(layerNode(layer.id), { ...touch, clientX: 10, clientY: 10 });
    await hold();
    expect(
      await screen.findByRole("menu", { name: `More actions for ${layer.name}` })
    ).toBeInTheDocument();
  });

  it("keeps Properties and Slide details as they were left", async () => {
    const first = await openEditor();
    await user.click(screen.getByRole("button", { name: "Minimise Properties" }));
    await user.click(screen.getByRole("button", { name: "Hide Slide details" }));
    first.unmount();

    await openEditor();
    expect(screen.queryByRole("region", { name: "Properties" })).toBeNull();
    const details = screen.getByRole("button", { name: "Show Slide details" });
    act(() => details.focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("textbox", { name: "Speaker notes" })).toBeVisible();
    expect(useSettingsStore.getState()).toMatchObject({
      slidePropertiesOpen: false,
      slideDetailsOpen: true,
    });
  });

  it("opens a collapsed Properties panel from the menu", async () => {
    useSettingsStore.setState({ slidePropertiesOpen: false });
    await openEditor();
    await user.pointer({ keys: "[MouseRight]", target: stage() });
    await choose("Background color", "More colors…");
    expect(await screen.findByRole("region", { name: "Properties" })).toBeInTheDocument();
  });

  it("resizes the Slides list with the arrow keys and remembers it", async () => {
    const [layer] = (await stored()).slides[0].scene.layers;
    await openEditor();
    await waitFor(() => layerNode(layer.id));
    fireEvent.pointerDown(layerNode(layer.id), { button: 0, pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerUp(layerNode(layer.id), { button: 0, pointerId: 1, pointerType: "mouse" });
    const handle = screen.getByRole("separator", { name: "Resize the Slides list" });
    act(() => handle.focus());
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(useSettingsStore.getState().slideSorterWidth).toBe(224);
    expect(screen.getByRole("navigation", { name: "Slides" })).toHaveStyle({ width: "224px" });
    await leave();
    expect((await stored()).slides[0].scene.layers[0]).toMatchObject({
      x: (layer as { x: number }).x,
    });
  });
});
