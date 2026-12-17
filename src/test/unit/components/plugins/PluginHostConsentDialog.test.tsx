import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import i18n from "@/i18n";
import "@/i18n";
import { PluginHostConsentDialog } from "@/components/plugins/PluginHostConsentDialog";
import {
  requestNetworkHostConsent,
  usePluginHostConsentStore,
} from "@/features/plugins/host-consent";

function requestHost(host: string): Promise<boolean> {
  let pending: Promise<boolean> | undefined;
  act(() => {
    pending = requestNetworkHostConsent({ pluginId: "echoes", pluginName: "Echoes", host });
  });
  if (pending === undefined) throw new Error("host consent request was not created");
  return pending;
}

beforeEach(() => {
  localStorage.clear();
  usePluginHostConsentStore.setState({ requests: [] });
});

afterEach(async () => {
  usePluginHostConsentStore.setState({ requests: [] });
  await i18n.changeLanguage("en");
});

describe("PluginHostConsentDialog", () => {
  it("names the Plugin and host and starts focus on Don't allow", async () => {
    render(<PluginHostConsentDialog />);
    requestHost("localhost");

    const dialog = await screen.findByRole("alertdialog", {
      name: "Echoes wants to connect to localhost",
    });
    expect(
      within(dialog).getByText(
        "It can send data it can access to this host, including credentials you provide for its requests. You can revoke this host in Settings > Plugins."
      )
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Don't allow" })).toHaveFocus()
    );
  });

  it("denies with Enter on Don't allow", async () => {
    const user = userEvent.setup();
    render(<PluginHostConsentDialog />);
    const pending = requestHost("example.com");

    const deny = await screen.findByRole("button", { name: "Don't allow" });
    await waitFor(() => expect(deny).toHaveFocus());
    await user.keyboard("{Enter}");

    await expect(pending).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(usePluginHostConsentStore.getState().requests).toEqual([]);
  });

  it("allows with Tab to Allow and Enter", async () => {
    const user = userEvent.setup();
    render(<PluginHostConsentDialog />);
    const pending = requestHost("example.com");

    const deny = await screen.findByRole("button", { name: "Don't allow" });
    await waitFor(() => expect(deny).toHaveFocus());
    await user.tab();
    const allow = screen.getByRole("button", { name: "Allow" });
    expect(allow).toHaveFocus();
    await user.keyboard("{Enter}");

    await expect(pending).resolves.toBe(true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("denies with Escape", async () => {
    const user = userEvent.setup();
    render(<PluginHostConsentDialog />);
    const pending = requestHost("example.com");

    const deny = await screen.findByRole("button", { name: "Don't allow" });
    await waitFor(() => expect(deny).toHaveFocus());
    await user.keyboard("{Escape}");

    await expect(pending).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("adds the local note for localhost", async () => {
    render(<PluginHostConsentDialog />);
    requestHost("localhost");

    await screen.findByText("This host is on this device or your local network.");
  });

  it("omits the local note for a public host", async () => {
    render(<PluginHostConsentDialog />);
    requestHost("example.com");

    await screen.findByRole("alertdialog", {
      name: "Echoes wants to connect to example.com",
    });
    expect(screen.queryByText("This host is on this device or your local network.")).toBeNull();
  });

  it("shows the next queued request after the first is answered", async () => {
    const user = userEvent.setup();
    render(<PluginHostConsentDialog />);
    const first = requestHost("localhost");
    const second = requestHost("example.com");

    const deny = await screen.findByRole("button", { name: "Don't allow" });
    await waitFor(() => expect(deny).toHaveFocus());
    await user.keyboard("{Enter}");
    await expect(first).resolves.toBe(false);

    await screen.findByRole("alertdialog", {
      name: "Echoes wants to connect to example.com",
    });
    expect(screen.queryByText("This host is on this device or your local network.")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Don't allow" })).toHaveFocus());
    await user.keyboard("{Enter}");
    await expect(second).resolves.toBe(false);
  });
});
