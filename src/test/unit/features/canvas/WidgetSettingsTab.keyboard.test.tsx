import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WidgetSettingsTab } from "@/features/canvas/WidgetSettingsTab";
import { useCanvasStore } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type WidgetCanvasNode } from "@/features/canvas/types";
import { WIDGET_DEFAULT_FIT_LIMITS } from "@/features/canvas/widget";
import { useSettingsStore } from "@/features/settings/store";

const { mocks } = vi.hoisted(() => ({ mocks: { measureWidget: vi.fn() } }));

vi.mock("@/features/canvas/widgetMeasure", () => ({ measureWidget: mocks.measureWidget }));

vi.mock("@/hooks/useSandboxThemeTokens", () => ({ useSandboxThemeTokens: () => ({}) }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const PERMISSIONS = ["network", "forms", "modals", "popups", "downloads"] as const;

const widget: WidgetCanvasNode = {
  id: "w1",
  kind: "widget",
  html: "<html><head><title>Widget</title></head><body><p>Original</p></body></html>",
  width: 320,
  height: 240,
  position: { x: 0, y: 0 },
  live: false,
  permissions: {
    network: false,
    forms: false,
    modals: false,
    popups: false,
    downloads: false,
  },
  storage: {},
};

type User = ReturnType<typeof userEvent.setup>;

function stored(): WidgetCanvasNode {
  const node = useCanvasStore.getState().doc.nodes.find((candidate) => candidate.id === widget.id);
  if (!node || node.kind !== "widget") throw new Error("The Widget left the store");
  return node;
}

/** Tab, not focus(), to the target: the test drives the keyboard only. */
async function tabTo(user: User, target: () => HTMLElement | null) {
  for (let step = 0; step < 60; step += 1) {
    if (target() === document.activeElement) return;
    await user.tab();
  }
  expect(target()).toHaveFocus();
}

async function pressSwitch(user: User, name: string) {
  await tabTo(user, () => screen.getByRole("switch", { name }));
  await user.keyboard(" ");
}

async function typeAndApply(user: User, input: HTMLElement, text: string) {
  await tabTo(user, () => input);
  await user.keyboard("{Control>}a{/Control}");
  await user.keyboard(text);
  await user.keyboard("{Enter}");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.measureWidget.mockResolvedValue({ width: 2000, height: 50 });
  useCanvasStore.setState({
    doc: { ...createDefaultCanvasDoc(), nodes: [widget] },
    current: null,
    editorReadOnly: false,
    past: [],
    future: [],
  });
  useSettingsStore.setState({
    widgetNetworkNoticeDismissed: false,
    widgetRiskNoticeDismissed: false,
  });
  render(<WidgetSettingsTab node={stored()} />);
});

describe("WidgetSettingsTab keyboard", () => {
  it("toggles Live and all five permission switches with Space", async () => {
    const user = userEvent.setup();
    // The notice has its own test; dismissing it keeps the Tab walk on the tab.
    useSettingsStore.setState({ widgetNetworkNoticeDismissed: true });

    const rows: { name: string; read: (node: WidgetCanvasNode) => boolean }[] = [
      { name: "canvas.widgetSettingsLive", read: (node) => node.live },
      ...PERMISSIONS.map((key) => ({
        name: `canvas.widgetPermission.${key}`,
        read: (node: WidgetCanvasNode) => node.permissions[key],
      })),
    ];
    for (const row of rows) {
      expect(row.read(stored())).toBe(false);
      await pressSwitch(user, row.name);
      expect(row.read(stored())).toBe(true);
      await user.keyboard(" ");
      expect(row.read(stored())).toBe(false);
    }
  });

  it("applies typed width and height on Enter and shows the clamped store value", async () => {
    const user = userEvent.setup();
    const width = screen.getByRole("spinbutton", { name: "canvas.widgetSettingsWidth" });
    const height = screen.getByRole("spinbutton", { name: "canvas.widgetSettingsHeight" });

    await typeAndApply(user, width, "5000");
    expect(stored().width).toBe(960);
    expect(width).toHaveValue(960);

    await typeAndApply(user, height, "50");
    expect(stored().height).toBe(120);
    expect(height).toHaveValue(120);
  });

  it("fits to content by keyboard into the default limits", async () => {
    const user = userEvent.setup();
    await tabTo(user, () => screen.getByRole("button", { name: "canvas.widgetSettingsFit" }));
    await user.keyboard("{Enter}");

    await waitFor(() => expect(stored().width).toBe(960));
    expect(stored().height).toBe(120);
    expect(mocks.measureWidget).toHaveBeenCalledWith(
      widget.html,
      widget.permissions,
      WIDGET_DEFAULT_FIT_LIMITS,
      {}
    );
  });

  it("opens Fit limits with Enter and uses an edited maximum for the next Fit", async () => {
    const user = userEvent.setup();
    const disclosure = screen.getByRole("button", { name: "canvas.widgetSettingsFitLimits" });
    await tabTo(user, () => disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{Enter}");
    expect(disclosure).toHaveAttribute("aria-expanded", "true");

    await typeAndApply(
      user,
      screen.getByRole("spinbutton", { name: "canvas.widgetSettingsMaxWidth" }),
      "400"
    );
    expect(stored().fitLimits?.maxWidth).toBe(400);

    await tabTo(user, () => screen.getByRole("button", { name: "canvas.widgetSettingsFit" }));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(stored().width).toBe(400));
    expect(stored().height).toBe(120);
    expect(mocks.measureWidget).toHaveBeenLastCalledWith(
      widget.html,
      widget.permissions,
      { ...WIDGET_DEFAULT_FIT_LIMITS, maxWidth: 400 },
      {}
    );
  });

  it("shows the network notice on first enable and not after Don't show again", async () => {
    const user = userEvent.setup();
    await pressSwitch(user, "canvas.widgetPermission.network");
    expect(stored().permissions.network).toBe(true);

    const dialog = await screen.findByRole("dialog", { name: "canvas.widgetNetworkTitle" });
    expect(within(dialog).getByText("canvas.widgetNetworkBody")).toBeInTheDocument();
    const checkbox = within(dialog).getByRole("checkbox", {
      name: "canvas.widgetRiskDontShow",
    });
    await tabTo(user, () => checkbox);
    await user.keyboard(" ");
    expect(checkbox).toBeChecked();
    await tabTo(user, () => within(dialog).getByRole("button", { name: "common.ok" }));
    await user.keyboard("{Enter}");

    expect(useSettingsStore.getState().widgetNetworkNoticeDismissed).toBe(true);
    expect(screen.queryByRole("dialog", { name: "canvas.widgetNetworkTitle" })).toBeNull();

    await user.keyboard(" ");
    expect(stored().permissions.network).toBe(false);
    await user.keyboard(" ");
    expect(stored().permissions.network).toBe(true);
    expect(screen.queryByRole("dialog", { name: "canvas.widgetNetworkTitle" })).toBeNull();
  });

  it("shows the notice again when it was closed without Don't show again", async () => {
    const user = userEvent.setup();
    await pressSwitch(user, "canvas.widgetPermission.network");
    await screen.findByRole("dialog", { name: "canvas.widgetNetworkTitle" });
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "canvas.widgetNetworkTitle" })).toBeNull();
    expect(useSettingsStore.getState().widgetNetworkNoticeDismissed).toBe(false);

    await user.keyboard(" ");
    expect(stored().permissions.network).toBe(false);
    await user.keyboard(" ");
    expect(stored().permissions.network).toBe(true);
    await screen.findByRole("dialog", { name: "canvas.widgetNetworkTitle" });
  });
});
