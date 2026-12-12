import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Layout } from "@/components/Layout";
import { PluginPage } from "@/pages/PluginPage";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { PLUGIN_APPROVALS_STORAGE_KEY, savePluginApproval } from "@/features/plugins/approvals";
import { readPluginManifest } from "@/features/plugins/runtime";
import {
  PLUGIN_SIDEBAR_SNAPSHOT_KEY,
  seedPluginSidebarFromSnapshot,
  writePluginSidebarSnapshot,
} from "@/features/plugins/sidebar-snapshot";
import type { PluginSidebarEntryDef } from "@/features/plugins/contributions-registry";
import { platformMismatchManifest, pluginFolder } from "@/test/support/plugin-fixtures";

const cleanups: Array<() => void> = [];

vi.mock("@/hooks/usePluginSurface", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/hooks/usePluginSurface")>();
  return {
    ...mod,
    useInstalledPluginLifecycle: () => stubLifecycle,
    usePluginLifecycleRevision: () => 0,
    usePluginSurface: () => undefined,
  };
});

const intended: string[] = [];

const stubLifecycle = {
  state: () => ({ status: "stopped", reason: null, refusal: null }),
  runtime: () => null,
  installed: () => [],
  surfaceReached: () => undefined,
  surfaceLeft: () => undefined,
  intend: (pluginId: string) => {
    intended.push(pluginId);
  },
  launchScanned: () => true,
  onLaunchScanned: () => () => undefined,
} as unknown as import("@/features/plugins/types").PluginLifecycle;

function registerSample(): void {
  const folder = pluginFolder(
    {},
    {
      id: "sample",
      name: "Sample",
      platforms: ["desktop"],
      contributes: {
        commands: [{ id: "open", label: "Open report", contexts: ["global"], navigates: true }],
        pages: [{ id: "report", title: "Sample report", command: "open" }],
        sidebarEntries: [{ page: "report", icon: "book-open" }],
      },
    }
  );
  const parsed = readPluginManifest(folder);
  if (!parsed.ok) throw new Error("fixture manifest is invalid");
  cleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
}

function registerRepro(): void {
  cleanups.push(
    registerPluginContributions({
      manifest: platformMismatchManifest(),
      folder: { name: "probe", files: [] },
    })
  );
}

afterEach(() => {
  intended.length = 0;
  while (cleanups.length > 0) cleanups.pop()?.();
  resetPluginContributionsForTests();
  localStorage.removeItem(PLUGIN_APPROVALS_STORAGE_KEY);
  localStorage.removeItem(PLUGIN_SIDEBAR_SNAPSHOT_KEY);
});

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<div>Home</div>} />
          <Route path="plugin/:pluginId/:pageId" element={<PluginPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe("Plugin sidebar entry via keyboard", () => {
  it("opens its page from the keyboard", async () => {
    registerSample();
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<div>Home</div>} />
            <Route path="plugin/:pluginId/:pageId" element={<PluginPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    const entry = within(nav).getByRole("option", { name: /Sample report/ });
    expect(entry).toBeInTheDocument();

    const books = within(nav).getByRole("option", { name: /^Books/ });
    books.focus();
    await user.keyboard("{ArrowDown}");
    for (let i = 0; i < 10 && document.activeElement !== entry; i += 1) {
      await user.keyboard("{ArrowDown}");
    }
    expect(entry).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sample report" })).toBeInTheDocument();
    });
  });

  it("does not crash every route under Layout when a sidebar entry's page Command was filtered out (#482)", () => {
    registerRepro();

    expect(() =>
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<div>Home</div>} />
              <Route path="plugin/:pluginId/:pageId" element={<PluginPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      )
    ).not.toThrow();

    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    expect(within(nav).queryByRole("option", { name: /Page/ })).toBeNull();
  });

  it("shows a saved entry in the first render and swaps in the scanned one", () => {
    savePluginApproval({
      pluginId: "sample",
      pinnedHash: "h1:any",
      granted: [],
      enabled: true,
      approvedVersion: "",
      approvedPermissions: { required: [], optional: [] },
      approvedFiles: {},
    });
    const saved: PluginSidebarEntryDef = {
      pluginId: "sample",
      displayName: "Sample",
      pageId: "report",
      pageRoute: "/plugin/sample/report",
      title: "Saved report",
      icon: "book-open",
      commandId: "plugin.sample.open" as PluginSidebarEntryDef["commandId"],
    };
    writePluginSidebarSnapshot([saved]);
    seedPluginSidebarFromSnapshot();

    expect(() => renderShell()).not.toThrow();
    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    expect(within(nav).getByRole("option", { name: /Saved report/ })).toBeInTheDocument();

    act(() => registerSample());

    expect(within(nav).queryByRole("option", { name: /Saved report/ })).toBeNull();
    expect(within(nav).getByRole("option", { name: /Sample report/ })).toBeInTheDocument();
  });
});

describe("Plugin sidebar entry intent (warm on intent)", () => {
  it("declares an intent when the entry is hovered", async () => {
    registerSample();
    const user = userEvent.setup();
    renderShell();
    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    const entry = within(nav).getByRole("option", { name: /Sample report/ });

    await user.hover(entry);

    expect(intended).toContain("sample");
  });

  it("declares an intent when the entry takes keyboard focus", async () => {
    registerSample();
    const user = userEvent.setup();
    renderShell();
    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    const entry = within(nav).getByRole("option", { name: /Sample report/ });
    const books = within(nav).getByRole("option", { name: /^Books/ });
    books.focus();

    for (let i = 0; i < 10 && document.activeElement !== entry; i += 1) {
      await user.keyboard("{ArrowDown}");
    }

    expect(entry).toHaveFocus();
    expect(intended).toContain("sample");
  });

  it("declares an intent when the entry is pressed", async () => {
    registerSample();
    const user = userEvent.setup();
    renderShell();
    const nav = screen.getByRole("listbox", { name: "Primary navigation" });
    const entry = within(nav).getByRole("option", { name: /Sample report/ });

    await user.click(entry);

    expect(intended).toContain("sample");
  });
});
