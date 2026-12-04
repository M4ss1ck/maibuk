import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { OutlineItem } from "@/components/editor/outline";
import { OutlineRailView } from "@/components/editor/OutlineRail";

vi.mock("react-i18next", () => {
  const strings: Record<string, string> = {
    "editor.outlineRail": "Outline rail",
    "toc.untitledHeading": "Untitled heading",
  };
  return {
    useTranslation: () => ({ t: (key: string) => strings[key] ?? key }),
    initReactI18next: { type: "3rdParty", init: () => {} },
  };
});

const items: OutlineItem[] = [
  { pos: 0, type: "heading", level: 1, text: "One" },
  { pos: 10, type: "heading", level: 2, text: "Two" },
  { pos: 20, type: "heading", level: 3, text: "Three" },
];

function renderRail(itemList: OutlineItem[] = items) {
  const onJump = vi.fn();
  const onEscape = vi.fn();
  const props = {
    items: itemList,
    currentIndex: 1,
    left: 0,
    maxHeight: 200,
    onJump,
    onEscape,
  };
  const view = render(<OutlineRailView {...props} />);
  return { ...view, onJump, onEscape, props };
}

describe("OutlineRailView", () => {
  it("Tab focuses the first heading and reveals the labels", async () => {
    const user = userEvent.setup();
    renderRail();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(screen.getByRole("toolbar", { name: "Outline rail" })).toBeInTheDocument();
    expect(screen.queryByText("One")).not.toBeInTheDocument();

    await user.tab();

    expect(buttons[0]).toHaveFocus();
    expect(screen.getByText("One")).toBeVisible();
  });

  it("Arrow keys move focus between headings", async () => {
    const user = userEvent.setup();
    renderRail();
    const buttons = screen.getAllByRole("button");

    await user.tab();
    expect(buttons[0]).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(buttons[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(buttons[2]).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(buttons[1]).toHaveFocus();
  });

  it("Enter jumps to the focused heading and closes the panel", async () => {
    const user = userEvent.setup();
    const { onJump } = renderRail();

    await user.tab();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("Two")).toBeVisible();

    await user.keyboard("{Enter}");

    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump).toHaveBeenCalledWith(items[1]);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("Escape calls onEscape and hides the labels after a re-render", async () => {
    const user = userEvent.setup();
    const { onEscape, props, rerender } = renderRail();

    await user.tab();
    expect(screen.getByText("One")).toBeVisible();
    rerender(<OutlineRailView {...props} />);

    await user.keyboard("{Escape}");

    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("hover shows the labels and leaving hides them", async () => {
    const user = userEvent.setup();
    renderRail();
    const root = screen.getByTestId("outline-rail");
    expect(screen.queryByText("One")).not.toBeInTheDocument();

    await user.hover(root);
    expect(screen.getByText("One")).toBeVisible();

    await user.unhover(root);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("shows Untitled heading for an empty heading", async () => {
    const user = userEvent.setup();
    renderRail([items[0], { ...items[1], text: "" }, items[2]]);

    await user.tab();

    expect(screen.getByText("Untitled heading")).toBeVisible();
    expect(screen.getByRole("button", { name: "Untitled heading" })).toBeInTheDocument();
  });

  it("marks the current heading with aria-current", () => {
    renderRail();
    const buttons = screen.getAllByRole("button");

    expect(buttons[1]).toHaveAttribute("aria-current", "location");
    expect(buttons[0]).not.toHaveAttribute("aria-current");
    expect(buttons[2]).not.toHaveAttribute("aria-current");
  });
});
