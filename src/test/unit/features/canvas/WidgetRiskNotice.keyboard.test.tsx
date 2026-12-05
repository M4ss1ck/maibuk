import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WidgetRiskNotice } from "@/features/canvas/WidgetRiskNotice";
import { useSettingsStore } from "@/features/settings/store";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const onClose = vi.fn();

function renderNotice(kind: "widget" | "network" = "widget") {
  return render(<WidgetRiskNotice isOpen onClose={onClose} kind={kind} />);
}

function checkbox() {
  return screen.getByRole("checkbox", { name: "canvas.widgetRiskDontShow" });
}

function okButton() {
  return screen.getByRole("button", { name: "common.ok" });
}

beforeEach(() => {
  vi.clearAllMocks();
  useSettingsStore.setState({
    widgetRiskNoticeDismissed: false,
    widgetNetworkNoticeDismissed: false,
  });
});

describe("WidgetRiskNotice keyboard", () => {
  it("shows the risk copy and reaches the checkbox and button with Tab", async () => {
    const user = userEvent.setup();
    renderNotice();

    const dialog = screen.getByRole("dialog", { name: "canvas.widgetRiskTitle" });
    expect(dialog).toHaveTextContent("canvas.widgetRiskBody");
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    screen.getByRole("button", { name: "common.close" }).focus();
    await user.tab();
    expect(checkbox()).toHaveFocus();
    await user.tab();
    expect(okButton()).toHaveFocus();
  });

  it("stores dismissed when Space checks the box and Enter presses OK", async () => {
    const user = userEvent.setup();
    renderNotice();

    screen.getByRole("button", { name: "common.close" }).focus();
    await user.tab();
    expect(checkbox()).toHaveFocus();
    await user.keyboard(" ");
    expect(checkbox()).toBeChecked();

    await user.tab();
    expect(okButton()).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onClose).toHaveBeenCalledOnce();
    expect(useSettingsStore.getState().widgetRiskNoticeDismissed).toBe(true);
  });

  it("closes with Escape without storing when the box is unchecked", async () => {
    const user = userEvent.setup();
    renderNotice();

    await user.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledOnce();
    expect(useSettingsStore.getState().widgetRiskNoticeDismissed).toBe(false);
  });

  it("stores nothing when OK closes with the box unchecked", async () => {
    const user = userEvent.setup();
    renderNotice();

    await user.click(okButton());

    expect(onClose).toHaveBeenCalledOnce();
    expect(useSettingsStore.getState().widgetRiskNoticeDismissed).toBe(false);
  });

  it("shows the network copy and stores the network flag when checked and OK pressed", async () => {
    const user = userEvent.setup();
    renderNotice("network");

    const dialog = screen.getByRole("dialog", { name: "canvas.widgetNetworkTitle" });
    expect(dialog).toHaveTextContent("canvas.widgetNetworkBody");

    screen.getByRole("button", { name: "common.close" }).focus();
    await user.tab();
    expect(checkbox()).toHaveFocus();
    await user.keyboard(" ");
    expect(checkbox()).toBeChecked();

    await user.tab();
    expect(okButton()).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(onClose).toHaveBeenCalledOnce();
    expect(useSettingsStore.getState().widgetNetworkNoticeDismissed).toBe(true);
    expect(useSettingsStore.getState().widgetRiskNoticeDismissed).toBe(false);
  });
});
