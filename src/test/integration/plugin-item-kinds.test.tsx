// biome-ignore-all lint/correctness/noComponentHookFactories: each test declares the component it renders, once.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { setFocusedPluginItem } from "@/features/plugins/plugin-items";
import { readPluginManifest } from "@/features/plugins/runtime";
import { createTestHost } from "@/features/plugins/test-kit";
import type { PluginLifecycle, PluginRuntime, TestHost } from "@/features/plugins/types";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import type { PluginTarget } from "@/features/plugins/contributions-registry";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
import { createPluginClient } from "@/plugin-sdk";
import { ui } from "@/plugin-sdk/ui";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { installPointerEvent } from "@/test/support/pointer-events";
import { pluginFolder } from "@/test/support/plugin-fixtures";

beforeAll(installPointerEvent);

let activeLifecycle: PluginLifecycle | null = null;

vi.mock("@/hooks/usePluginSurface", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/hooks/usePluginSurface")>();
  return {
    ...mod,
    useInstalledPluginLifecycle: () => activeLifecycle,
    usePluginLifecycleRevision: () => 0,
    usePluginSurface: () => undefined,
  };
});

const folder = pluginFolder(
  {},
  {
    id: "sample",
    name: "Sample",
    platforms: ["desktop"],
    lifecycle: "persistent",
    contributes: {
      itemKinds: [{ id: "entry" }],
      commands: [
        { id: "open", label: "Open page", contexts: ["global"], navigates: true },
        {
          id: "stamp",
          label: "Stamp entry",
          contexts: ["plugin.sample.entry" as PluginTarget],
          targets: ["plugin.sample.entry" as PluginTarget],
          defaults: [["Mod+Alt+g"]],
        },
      ],
      pages: [{ id: "main", title: "Main", command: "open" }],
      itemMenuEntries: [{ command: "stamp" }],
    },
  }
);
const parsed = readPluginManifest(folder);
if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
const manifest = parsed.manifest;

const hosts: TestHost[] = [];
let unregister: (() => void) | null = null;

function lifecycleFor(broker: TestHost["broker"]): PluginLifecycle {
  return {
    installed: () => [{ pluginId: "sample", manifest }],
    state: (pluginId: string) =>
      pluginId === "sample" ? { status: "ready", startReason: "launch" } : null,
    runtime: (pluginId: string) =>
      pluginId === "sample" ? ({ broker, stop: vi.fn() } as unknown as PluginRuntime) : null,
    subscribe: () => () => {},
    surfaceReached: vi.fn(),
    surfaceLeft: vi.fn(),
  } as unknown as PluginLifecycle;
}

interface RowSpec {
  id: string;
  label: string;
  itemKind?: string;
  isDisabled?: boolean;
  withMenu?: boolean;
}

interface PageHarness {
  user: ReturnType<typeof userEvent.setup>;
  commands: Array<{ id: string; target?: unknown }>;
}

async function openPluginPage(row: RowSpec): Promise<PageHarness> {
  const host = createTestHost({ manifest });
  hosts.push(host);
  activeLifecycle = lifecycleFor(host.broker);
  const commands: Array<{ id: string; target?: unknown }> = [];
  const client = createPluginClient(host.port);
  function EntryPage() {
    return (
      <ui.Collection label="Entries" selectionMode="none">
        <ui.CollectionRow
          id={row.id}
          label={row.label}
          itemKind={row.itemKind}
          isDisabled={row.isDisabled}
          menuItems={row.withMenu ? [{ value: "rename", label: "Rename" }] : undefined}
          onMenuAction={() => {}}
        />
      </ui.Collection>
    );
  }
  servePluginUi(client, {
    pages: { main: EntryPage },
    onHostRequest: (method, params) => {
      if (method === "command.run") {
        commands.push(params as { id: string; target?: unknown });
        return null;
      }
      throw new Error(`No handler for ${method}`);
    },
  });
  await host.renderPage("main");
  return { user: userEvent.setup(), commands };
}

async function focusRow(user: PageHarness["user"], name: string): Promise<HTMLElement> {
  const row = await screen.findByRole("option", { name });
  for (let i = 0; i < 5 && document.activeElement !== row; i += 1) await user.tab();
  expect(row).toHaveFocus();
  return row;
}

function menuItemInFocus(name: RegExp): HTMLElement | null {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active.getAttribute("role") === "menuitem" &&
    name.test(active.textContent ?? "")
  ) {
    return active;
  }
  return null;
}

async function chooseMenuItem(user: PageHarness["user"], name: RegExp): Promise<void> {
  await screen.findByRole("menu");
  for (let i = 0; i < 6; i += 1) {
    if (menuItemInFocus(name) !== null) {
      await user.keyboard("{Enter}");
      return;
    }
    await user.keyboard("{ArrowDown}");
  }
  throw new Error(`never reached the ${name} menu item by keyboard`);
}

beforeEach(() => {
  unregister = registerPluginContributions({ manifest, folder });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
});

afterEach(async () => {
  for (const host of hosts.splice(0)) await host.stop();
  unregister?.();
  unregister = null;
  resetPluginContributionsForTests();
  setFocusedPluginItem(null);
  activeLifecycle = null;
});

describe("a CollectionRow with a Plugin Item Kind", () => {
  it("adds the Plugin's Command after its own Item Menu entries and runs it on the row", async () => {
    const { user, commands } = await openPluginPage({
      id: "e1",
      label: "Entry one",
      itemKind: "plugin.sample.entry",
      withMenu: true,
    });
    await focusRow(user, "Entry one");

    await user.keyboard("{Shift>}{F10}{/Shift}");
    const menu = await screen.findByRole("menu");
    const names = within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(names[0]).toBe("Rename");
    expect(names[1]).toMatch(/^Stamp entry/);

    await chooseMenuItem(user, /^Stamp entry/);

    await waitFor(() =>
      expect(commands).toEqual([{ id: "stamp", target: { kind: "plugin.sample.entry", id: "e1" } }])
    );
  });

  it("ignores an itemKind that names another Plugin", async () => {
    const { user } = await openPluginPage({
      id: "e1",
      label: "Foreign entry",
      itemKind: "plugin.other.entry",
    });
    await focusRow(user, "Foreign entry");

    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /More actions for/ })).not.toBeInTheDocument();
  });

  it("offers no Plugin Command for a disabled row", async () => {
    const { user } = await openPluginPage({
      id: "e1",
      label: "Disabled entry",
      itemKind: "plugin.sample.entry",
      isDisabled: true,
    });
    await screen.findByRole("option", { name: "Disabled entry" });

    await user.tab();
    await user.keyboard("{Shift>}{F10}{/Shift}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /More actions for/ })).not.toBeInTheDocument();
  });

  it("binds the Plugin Command's Shortcut while the row has focus", async () => {
    const { user, commands } = await openPluginPage({
      id: "e1",
      label: "Entry one",
      itemKind: "plugin.sample.entry",
    });
    await focusRow(user, "Entry one");

    await user.keyboard("{Control>}{Alt>}g{/Alt}{/Control}");

    await waitFor(() =>
      expect(commands).toEqual([{ id: "stamp", target: { kind: "plugin.sample.entry", id: "e1" } }])
    );
  });
});
