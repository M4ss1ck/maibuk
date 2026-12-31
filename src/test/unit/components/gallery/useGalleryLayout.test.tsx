import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGalleryLayout } from "@/components/gallery/useGalleryLayout";
import { useModalStore } from "@/components/ui/modal-store";
import { useSettingsStore } from "@/features/settings/store";

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", resolvedLanguage: "en" },
  }),
}));

function Host({ enabled = true }: { enabled?: boolean }) {
  useGalleryLayout("notes", enabled);
  return (
    <div data-testid="scroller">
      <input aria-label="Search" />
    </div>
  );
}

function notesLayout() {
  return useSettingsStore.getState().galleryLayouts.notes;
}

function gesture(type: "gesturestart" | "gesturechange" | "gestureend", scale: number) {
  const event = new Event(type, { cancelable: true, bubbles: true });
  Object.assign(event, { scale });
  return event;
}

describe("useGalleryLayout", () => {
  beforeEach(() => {
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "cards", canvas: "cards", presentations: "cards" },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("steps Ctrl+- from cards to small to list and stays at list", () => {
    render(<Host />);
    const search = screen.getByRole("textbox", { name: "Search" });

    expect(fireEvent.keyDown(search, { key: "-", ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("small");
    expect(fireEvent.keyDown(search, { key: "-", ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("list");
    expect(fireEvent.keyDown(search, { key: "-", ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("list");
  });

  it("steps Ctrl+= back towards cards and stays there", () => {
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "list", canvas: "cards", presentations: "cards" },
    });
    render(<Host />);
    const search = screen.getByRole("textbox", { name: "Search" });

    expect(fireEvent.keyDown(search, { key: "=", ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("small");
    fireEvent.keyDown(search, { key: "=", ctrlKey: true });
    fireEvent.keyDown(search, { key: "=", ctrlKey: true });
    expect(notesLayout()).toBe("cards");
  });

  it("resets to cards with Ctrl+0", () => {
    useSettingsStore.setState({
      galleryLayouts: { books: "cards", notes: "list", canvas: "cards", presentations: "cards" },
    });
    render(<Host />);

    expect(fireEvent.keyDown(screen.getByTestId("scroller"), { key: "0", ctrlKey: true })).toBe(
      false
    );
    expect(notesLayout()).toBe("cards");
  });

  it("types Ctrl+- in the search field without changing the page zoom", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("textbox", { name: "Search" }));

    await user.keyboard("{Control>}-{/Control}");

    expect(notesLayout()).toBe("small");
  });

  it("keeps the layout with no items on the page, and still stops the page zoom", () => {
    render(<Host enabled={false} />);
    const search = screen.getByRole("textbox", { name: "Search" });

    expect(fireEvent.keyDown(search, { key: "-", ctrlKey: true })).toBe(false);
    expect(fireEvent.wheel(document.body, { deltaY: 100, ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("cards");
    act(() => useSettingsStore.getState().setGalleryLayout("notes", "list"));
    expect(fireEvent.keyDown(search, { key: "0", ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("list");
  });

  it.each(["menu", "listbox", "dialog"])(
    "blocks page zoom but keeps the layout while focus is in an open %s",
    (role) => {
      render(<Host />);
      const overlay = document.createElement("div");
      overlay.setAttribute("role", role);
      overlay.tabIndex = -1;
      document.body.append(overlay);
      overlay.focus();
      expect(fireEvent.keyDown(overlay, { key: "-", ctrlKey: true })).toBe(false);
      expect(notesLayout()).toBe("cards");
      overlay.remove();
    }
  );

  it("counts a burst of Ctrl+wheel as one step, and a later burst as another", () => {
    vi.useFakeTimers();
    render(<Host />);
    const scroller = screen.getByTestId("scroller");

    act(() => {
      for (let index = 0; index < 5; index += 1) {
        fireEvent.wheel(scroller, { deltaY: 20, ctrlKey: true });
      }
    });
    expect(notesLayout()).toBe("small");

    act(() => {
      vi.advanceTimersByTime(200);
    });
    act(() => {
      fireEvent.wheel(scroller, { deltaY: 80, ctrlKey: true });
    });
    expect(notesLayout()).toBe("list");
  });

  it("prevents Ctrl+wheel and leaves a plain wheel alone", () => {
    render(<Host />);
    const scroller = screen.getByTestId("scroller");

    expect(fireEvent.wheel(scroller, { deltaY: 100, ctrlKey: true })).toBe(false);
    expect(fireEvent.wheel(scroller, { deltaY: 100 })).toBe(true);
    expect(notesLayout()).toBe("small");
  });

  it("blocks page zoom but keeps the layout while a dialog is open", () => {
    render(<Host />);
    act(() => useModalStore.getState().register("dialog"));
    expect(fireEvent.wheel(document.body, { deltaY: 100, ctrlKey: true })).toBe(false);
    expect(notesLayout()).toBe("cards");
    act(() => useModalStore.getState().unregister("dialog"));
  });

  it("turns a pinch into one step per gesture", () => {
    render(<Host />);
    const scroller = screen.getByTestId("scroller");

    act(() => {
      expect(fireEvent(scroller, gesture("gesturestart", 1))).toBe(false);
      expect(fireEvent(scroller, gesture("gesturechange", 0.8))).toBe(false);
      fireEvent(scroller, gesture("gesturechange", 0.6));
      fireEvent(scroller, gesture("gestureend", 0.6));
    });
    expect(notesLayout()).toBe("small");

    act(() => {
      fireEvent(scroller, gesture("gesturestart", 1));
      fireEvent(scroller, gesture("gesturechange", 1.2));
      fireEvent(scroller, gesture("gestureend", 1.2));
    });
    expect(notesLayout()).toBe("cards");
  });
});
