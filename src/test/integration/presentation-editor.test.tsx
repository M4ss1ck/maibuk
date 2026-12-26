import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import "@/i18n";
import type { PresentationDoc } from "@/features/presentations/types";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "@/test/support/db-test-context";
import { slideNames } from "@/test/unit/features/presentations/support";

const mockGetDatabase = vi.hoisted(() => vi.fn());
const mockExport = vi.hoisted(() => vi.fn());
const mockDownload = vi.hoisted(() => vi.fn());

vi.mock("@/features/presentations/export", () => ({ exportPresentation: mockExport }));
vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  IS_WEB: true,
  getFileSystem: async () => ({ downloadFile: mockDownload }),
}));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDatabase: mockGetDatabase,
}));

const { PresentationEditor } = await import("@/pages/PresentationEditor");
const {
  applyPresentationSnapshotData,
  insertPresentation,
  readPresentation,
  readPresentationRow,
  removePresentationRow,
} = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");

describe("Slide editor", () => {
  let db: DatabaseAdapter;
  let id: string;
  const user = userEvent.setup();

  beforeEach(async () => {
    db = await createTestDatabase();
    mockGetDatabase.mockResolvedValue(db);
    id = await insertPresentation({
      title: "Talk",
      bookId: null,
      doc: createPresentationDoc("paper", "16:9", [
        createSlide("title", "paper", "16:9", slideNames, { title: "Opening" }),
        createSlide("titleBody", "paper", "16:9", slideNames, { title: "Points", body: "a\nb" }),
      ]),
    });
  });

  afterEach(async () => {
    await db.close();
  });

  const stored = async () => {
    const record = await readPresentation(id);
    if (!record) throw new Error("missing");
    return record.doc;
  };
  const slideOptions = () =>
    within(screen.getByRole("grid", { name: "Slides" })).getAllByRole("row");

  async function openEditor(path = `/presentations/${id}`) {
    const router = createMemoryRouter(
      [
        { path: "/presentations/:presentationId", element: <PresentationEditor /> },
        { path: "/presentations/:presentationId/present", element: <p>Presenting</p> },
        { path: "/presentations", element: <p>Gallery</p> },
        { path: "/canvas/:id", element: <p>Canvas</p> },
      ],
      { initialEntries: [path] }
    );
    const view = render(<RouterProvider router={router} />);
    return { router, ...view };
  }

  it("adds, moves, duplicates and deletes Slides from the keyboard and saves them", async () => {
    const { router } = await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    expect(slideOptions()).toHaveLength(2);

    await user.keyboard("{Control>}m{/Control}");
    expect(slideOptions()).toHaveLength(3);
    expect(slideOptions()[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Alt>}{PageUp}{/Alt}");
    expect(slideOptions()[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Control>}{Shift>}d{/Shift}{/Control}");
    expect(slideOptions()).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Delete Slide" }));
    expect(slideOptions()).toHaveLength(3);

    await router.navigate("/presentations");
    await waitFor(async () => expect((await stored()).slides).toHaveLength(3));
  });

  it("keeps Speaker Notes, transition, Builds and theme, and undoes them", async () => {
    const { router } = await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    await user.keyboard("{PageDown}");

    await user.click(screen.getByRole("textbox", { name: "Speaker notes" }));
    await user.keyboard("say hello");

    await user.click(screen.getByRole("tab", { name: "Transition and Builds" }));
    await user.click(screen.getByRole("button", { name: /Transition: None/ }));
    await user.click(await screen.findByRole("option", { name: "Transition: Push" }));
    await user.click(screen.getByRole("button", { name: /^Reveal on click/ }));
    await user.click(await screen.findByRole("option", { name: "a" }));
    await user.click(screen.getByRole("switch", { name: "One item per click" }));
    await user.click(screen.getByRole("button", { name: /Presentation Theme/ }));
    await user.click(await screen.findByRole("option", { name: "Ink" }));

    await router.navigate("/presentations");
    await waitFor(async () => expect((await stored()).themeId).toBe("ink"));
    const slide = (await stored()).slides[1];
    expect(slide.notes).toBe("say hello");
    expect(slide.transition.effect).toBe("push");
    expect(slide.builds).toEqual([expect.objectContaining({ phase: "entrance", byItem: true })]);
  });

  it("undoes a Slide operation with the undo Shortcut", async () => {
    await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    await user.keyboard("{Control>}m{/Control}");
    await user.keyboard("{Control>}z{/Control}");
    expect(slideOptions()).toHaveLength(2);
  });

  it("sets a Label as a numbered list from Properties", async () => {
    const { router } = await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    await user.click(screen.getByRole("button", { name: "Layers" }));
    await user.click(await screen.findByRole("button", { name: /^Opening|^Title/ }));
    await user.click(await screen.findByRole("button", { name: /List/ }));
    await user.click(await screen.findByRole("option", { name: "Numbered" }));

    await router.navigate("/presentations");
    await waitFor(async () => expect(JSON.stringify(await stored())).toContain('"list":"number"'));
  });

  it("says when a Presentation is missing, or newer than this app", async () => {
    const view = await openEditor("/presentations/nope");
    await screen.findByText("This Presentation is not in this Library.");
    view.unmount();
    await db.execute("UPDATE presentations SET doc = ? WHERE id = ?", [
      JSON.stringify({ schemaVersion: 99, slides: [{}] }),
      id,
    ]);
    await openEditor();
    await screen.findByText("This Presentation was made with a newer version of Maibuk.");
  });

  it("exports from the keyboard under the Presentation's title", async () => {
    mockExport.mockResolvedValue({ bytes: new Uint8Array([1]), mimeType: "a/b", ext: "pdf" });
    await openEditor();
    await screen.findByRole("grid", { name: "Slides" });

    await user.keyboard("{Control>}{Shift>}e{/Shift}{/Control}");
    const dialog = await screen.findByRole("dialog", { name: "Export Slides" });
    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(mockDownload).toHaveBeenCalledWith("Talk.pdf", expect.anything(), "a/b")
    );
    expect(mockExport.mock.calls[0][1]).toBe("pdf");
    expect(mockExport.mock.calls[0][3]).toEqual({ perClick: false });
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it("goes back to the Canvas that opened it", async () => {
    const { router } = await openEditor();
    await router.navigate(`/presentations/${id}`, { state: { returnTo: "/canvas/c" } });
    await screen.findByRole("grid", { name: "Slides" });

    await user.click(screen.getAllByRole("button", { name: /back/i })[0]);

    expect(router.state.location.pathname).toBe("/canvas/c");
  });

  it("leaves arrow keys to the Slide and names the page", async () => {
    await openEditor();
    await screen.findByRole("grid", { name: "Slides" });

    const heading = screen.getByRole("heading", { level: 1, name: "Talk" });

    expect(heading.closest("[data-owns-arrows]")).not.toBeNull();
  });

  it("shows a Presentation from a newer app read-only and presents it", async () => {
    const [row] = await db.select<{ doc: string }[]>("SELECT doc FROM presentations");
    await db.execute("UPDATE presentations SET doc = ?", [
      JSON.stringify({ ...JSON.parse(row.doc), schemaVersion: 99 }),
    ]);
    const { router } = await openEditor();
    expect(await screen.findByText(/newer version of Maibuk/)).toHaveAttribute("role", "status");
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.tab();
    expect(screen.getByRole("button", { name: "Present" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/present$/));
  });

  const arrive = async (change: (doc: PresentationDoc) => PresentationDoc) => {
    const row = await readPresentationRow(id);
    if (!row) throw new Error("missing");
    await applyPresentationSnapshotData({
      presentation: { ...row, doc: change(JSON.parse(row.doc)) },
    });
  };

  it("shows what sync brings to the open Presentation, and saves the next edit on top of it", async () => {
    await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    await arrive((doc) => ({ ...doc, slides: [...doc.slides, { ...doc.slides[1], id: "far" }] }));
    await waitFor(() => expect(slideOptions()).toHaveLength(3));
    await user.keyboard("{Control>}m{/Control}");
    await waitFor(async () => expect((await stored()).slides).toHaveLength(4));
    expect((await stored()).slides.some((slide) => slide.id === "far")).toBe(true);
  });

  it("closes an open Presentation that was deleted on another device", async () => {
    await openEditor();
    await screen.findByRole("grid", { name: "Slides" });
    await removePresentationRow(id);
    await waitFor(() => expect(screen.queryByRole("grid", { name: "Slides" })).toBeNull());
  });
});
