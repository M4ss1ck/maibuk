import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WidgetConsoleStrip } from "@/features/canvas/WidgetConsoleStrip";
import { useCanvasStore } from "@/features/canvas/store";
import type { WidgetConsoleLevel } from "@/features/canvas/widgetShim";

// The real strings: the controls' accessible names are part of what is asserted.
vi.mock("react-i18next", async () => {
  const { default: en } = await import("@/locales/en.json");
  const lookup = (key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en
      );
  return {
    useTranslation: () => ({ t: (key: string) => lookup(key) ?? key }),
    initReactI18next: { type: "3rdParty", init: () => {} },
  };
});

type User = ReturnType<typeof userEvent.setup>;

/** Tabs until `target` is the active element, as an author would reach it. */
async function tabToFocused(user: User, target: () => HTMLElement | null) {
  for (let step = 0; step < 30; step += 1) {
    if (target() === document.activeElement) return;
    await user.tab();
  }
  expect(target()).toHaveFocus();
}

function seed(entries: { level: WidgetConsoleLevel; text: string }[], consoleLog = false): void {
  useCanvasStore.setState({
    widgetConsole:
      entries.length === 0
        ? {}
        : {
            w1: {
              entries: entries.map((entry, index) => ({ id: index + 1, ...entry })),
              unseen: false,
            },
          },
    widgetConsoleLog: consoleLog,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  seed([]);
});

describe("WidgetConsoleStrip", () => {
  it("lists seeded entries in order with their level words", () => {
    seed([
      { level: "error", text: "boom" },
      { level: "warn", text: "careful" },
      { level: "log", text: "hello" },
    ]);
    render(<WidgetConsoleStrip nodeId="w1" />);

    const log = screen.getByRole("log", { name: "Console" });
    expect(within(log).getByText("boom")).toBeInTheDocument();
    expect(within(log).getByText("careful")).toBeInTheDocument();
    expect(within(log).getByText("hello")).toBeInTheDocument();
    expect(within(log).getByText("Error")).toBeInTheDocument();
    expect(within(log).getByText("Warning")).toBeInTheDocument();
    expect(within(log).getByText("Log")).toBeInTheDocument();

    const content = log.textContent ?? "";
    expect(content.indexOf("Error")).toBeLessThan(content.indexOf("Warning"));
    expect(content.indexOf("Warning")).toBeLessThan(content.indexOf("Log"));
    expect(content.indexOf("boom")).toBeLessThan(content.indexOf("careful"));
    expect(content.indexOf("careful")).toBeLessThan(content.indexOf("hello"));
  });

  it("shows the empty state and disables Clear when there are no entries", () => {
    render(<WidgetConsoleStrip nodeId="w1" />);

    expect(
      within(screen.getByRole("log", { name: "Console" })).getByText("No messages")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear console" })).toBeDisabled();
  });

  it("tabs to the switch, and Space turns console.log on then off in the store", async () => {
    const user = userEvent.setup();
    render(<WidgetConsoleStrip nodeId="w1" />);
    const toggle = screen.getByRole("switch", { name: "Show console.log" });
    await tabToFocused(user, () => toggle);
    expect(toggle).toHaveFocus();

    await user.keyboard(" ");
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(true);
    await user.keyboard(" ");
    expect(useCanvasStore.getState().widgetConsoleLog).toBe(false);
  });

  it("toggles console.log when the author clicks its visible label", async () => {
    const user = userEvent.setup();
    render(<WidgetConsoleStrip nodeId="w1" />);

    await user.click(screen.getByText("Show console.log", { selector: "label" }));

    expect(useCanvasStore.getState().widgetConsoleLog).toBe(true);
    expect(screen.getByRole("switch", { name: "Show console.log" })).toBeChecked();
  });

  it("tabs to Clear, and Enter empties the strip and the store entry", async () => {
    const user = userEvent.setup();
    seed([{ level: "warn", text: "careful" }]);
    render(<WidgetConsoleStrip nodeId="w1" />);
    const clear = screen.getByRole("button", { name: "Clear console" });
    await tabToFocused(user, () => clear);
    expect(clear).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(useCanvasStore.getState().widgetConsole.w1).toBeUndefined();
    expect(
      within(screen.getByRole("log", { name: "Console" })).getByText("No messages")
    ).toBeInTheDocument();
  });
});
