import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const { i18nState } = vi.hoisted(() => ({
  i18nState: { language: "en" },
}));

const translations = {
  en: {
    "app.title": "Maibuk",
    "common.projects": "Projects",
    "common.notes": "Notes",
    "common.canvas": "Canvas",
    "common.presentations": "Presentations",
    "common.ephemeral": "Ephemeral",
    "common.metrics": "Metrics",
    "common.settings": "Settings",
    "nav.primary": "Primary navigation",
    "nav.openMenu": "Open navigation menu",
    "nav.closeMenu": "Close navigation menu",
    "panes.navSidebar": "Navigation sidebar",
    "panes.mainContent": "Main content",
    "nav.resizeSidebar": "Resize sidebar",
    "nav.sidebarDisplay": "Sidebar display",
    "nav.sidebarDisplayWithMode": "Sidebar display: {{mode}}",
    "nav.sidebarModes.full": "Full",
    "nav.sidebarModes.compact": "Compact",
    "nav.sidebarModes.hidden": "Hidden",
    "nav.showSidebar": "Show sidebar",
    "shortcuts.openCommandPalette": "Open command palette",
    "settings.light": "Light",
    "settings.dark": "Dark",
    "settings.system": "System",
    "settings.themeDropdown": "Theme: {{theme}}",
  },
  es: {
    "app.title": "Maibuk",
    "common.projects": "Proyectos",
    "common.notes": "Notas",
    "common.canvas": "Lienzos",
    "common.presentations": "Presentaciones",
    "common.ephemeral": "Efímero",
    "common.metrics": "Métricas",
    "common.settings": "Configuración",
    "nav.primary": "Navegación principal",
    "nav.openMenu": "Abrir menú de navegación",
    "nav.closeMenu": "Cerrar menú de navegación",
    "panes.navSidebar": "Barra lateral de navegación",
    "panes.mainContent": "Contenido principal",
    "nav.resizeSidebar": "Redimensionar barra lateral",
    "nav.sidebarDisplay": "Visualización de la barra lateral",
    "nav.sidebarDisplayWithMode": "Visualización de la barra lateral: {{mode}}",
    "nav.sidebarModes.full": "Completa",
    "nav.sidebarModes.compact": "Compacta",
    "nav.sidebarModes.hidden": "Oculta",
    "nav.showSidebar": "Mostrar barra lateral",
    "shortcuts.openCommandPalette": "Abrir paleta de comandos",
    "settings.light": "Claro",
    "settings.dark": "Oscuro",
    "settings.system": "Sistema",
    "settings.themeDropdown": "Tema: {{theme}}",
  },
} as const;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (
      key: string,
      options?: { release?: string; width?: number; mode?: string; theme?: string }
    ) => {
      if (key === "nav.sidebarWidthValue")
        return i18nState.language === "es"
          ? `${options?.width} píxeles`
          : `${options?.width} pixels`;
      if (key === "releases.badge") return `Maibuk ${options?.release}, What's new`;
      if (key === "releases.badgeWithUpdate")
        return `Maibuk ${options?.release}, What's new, an update is available`;
      const raw =
        translations[i18nState.language as keyof typeof translations][
          key as keyof (typeof translations)["en"]
        ] ?? key;
      if (options?.mode) return raw.replace("{{mode}}", options.mode);
      if (options?.theme) return raw.replace("{{theme}}", options.theme);
      return raw;
    },
    i18n: { language: i18nState.language, resolvedLanguage: i18nState.language },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

import { Layout } from "@/components/Layout";
import { APP_VERSION } from "@/constants";
import {
  notifyContributionsChange,
  resetPluginContributionsForTests,
  setRegisteredContributions,
} from "@/features/plugins/contributions-registry";
import { useCommandPaletteStore } from "@/features/command-palette";
import { useReleaseStore } from "@/features/releases/store";
import { useThemeStore } from "@/features/theme/store";
import { TOOLTIP_OPEN_DELAY } from "@/components/ui/Tooltip";
import { useSettingsStore } from "@/features/settings/store";
import { setPluginLifecycleInstance } from "@/features/plugins/lifecycle-instance";
import type { PluginLifecycle } from "@/features/plugins/types";
import { useTutorialStore } from "@/features/tutorial/store";
import { installArrowNavigation } from "@/lib/arrow-navigation";
import { runCommand } from "@/lib/command-runner";
import { runTopBackDismiss } from "@/lib/platform/backDismiss";
import { registerPluginCommands } from "@/lib/shortcut-registry";

let unregisterPluginCommands: (() => void) | null = null;

function registerPluginSidebarEntry({ entryTitle = "Report" } = {}) {
  unregisterPluginCommands?.();
  unregisterPluginCommands = registerPluginCommands("sample", {
    defaultLanguage: "en",
    commands: [{ id: "report", label: entryTitle, contexts: ["global"], navigates: true }],
    pages: ["report"],
  });
  setRegisteredContributions("sample", {
    pluginId: "sample",
    displayName: "Sample",
    commands: [
      {
        id: "plugin.sample.report",
        pluginId: "sample",
        localId: "report",
        contexts: ["plugin.sample.report"],
        pageId: "report",
      },
    ],
    pages: [
      {
        pluginId: "sample",
        displayName: "Sample",
        localId: "report",
        id: "plugin.sample.report",
        title: entryTitle,
        commandId: "plugin.sample.report",
      },
    ],
    sidebarEntries: [
      {
        pluginId: "sample",
        displayName: "Sample",
        pageId: "report",
        pageRoute: "/plugin/sample/report",
        title: entryTitle,
        commandId: "plugin.sample.report",
      },
    ],
    itemMenuEntries: [],
    canvasReferenceSources: [],
    tools: [],
    token: Symbol("sample"),
  });
  notifyContributionsChange();
}

function RouteFixture() {
  const { pathname } = useLocation();

  return (
    <>
      <output data-testid="current-route">{pathname}</output>
      <button type="button">Background action</button>
    </>
  );
}

describe("Layout", () => {
  beforeEach(() => {
    localStorage.clear();
    i18nState.language = "en";
    useThemeStore.setState({ theme: "system" });
    useTutorialStore.setState({ status: "idle", run: null });
    useReleaseStore.setState({ newerReleases: [], isNotesOpen: false });
    useCommandPaletteStore.setState({ isOpen: false, opener: null, snapshot: new Map() });
    useSettingsStore.setState({
      mainSidebarWidth: 280,
      mainSidebarMode: "full",
    });
    document.documentElement.classList.remove("dark");
  });

  afterEach(() => {
    resetPluginContributionsForTests();
    unregisterPluginCommands?.();
    unregisterPluginCommands = null;
    setPluginLifecycleInstance(null);
  });

  function renderLayout(route = "/") {
    return render(
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<RouteFixture />} />
            <Route path="*" element={<RouteFixture />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  }

  function getNavigation() {
    return screen.getByRole("navigation", { name: translations.en["nav.primary"] });
  }

  function getNavigationLink(name: string) {
    const link = within(getNavigation()).getByText(name).closest("a");
    expect(link).not.toBeNull();
    return link as HTMLAnchorElement;
  }

  it("pins the app shell to the viewport so document scrolling cannot displace it", () => {
    const { container } = renderLayout();

    expect(container.firstElementChild).toHaveClass("fixed", "inset-0", "overflow-hidden");
    expect(container.firstElementChild).not.toHaveClass("h-dvh");
  });

  it("renders the app title and primary navigation links and brand is visible but not an h1", () => {
    renderLayout();

    expect(screen.getAllByText("Maibuk").length).toBeGreaterThan(0);
    for (const el of screen.getAllByText("Maibuk")) {
      expect(el.tagName).not.toBe("H1");
    }
    expect(getNavigationLink("Projects")).toHaveAttribute("href", "/");
    expect(getNavigationLink("Metrics")).toHaveAttribute("href", "/metrics");
    expect(getNavigationLink("Settings")).toHaveAttribute("href", "/settings");
  });

  it("exposes the navigation and route-content pane roots", () => {
    const { container } = renderLayout();

    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAccessibleName("Main content");

    expect(container.querySelector('[data-focus-pane="nav-sidebar"]')).toHaveAccessibleName(
      "Navigation sidebar"
    );
  });

  it("walks the scrolling destinations and the pinned pair with the arrows as one list", async () => {
    const user = userEvent.setup();
    const uninstall = installArrowNavigation();
    try {
      renderLayout();
      const projects = getNavigationLink("Projects");
      const notes = getNavigationLink("Notes");
      const ephemeral = getNavigationLink("Ephemeral");
      const metrics = getNavigationLink("Metrics");
      const settings = getNavigationLink("Settings");

      projects.focus();
      await user.keyboard("{ArrowDown}");
      expect(notes).toHaveFocus();
      await user.keyboard("{End}");
      expect(settings).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(metrics).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(ephemeral).toHaveFocus();
      await user.keyboard("{Home}");
      expect(projects).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(projects).toHaveFocus();
      await user.keyboard("{End}");
      expect(settings).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(settings).toHaveFocus();

      await user.tab();
      expect(getNavigation()).not.toContainElement(document.activeElement as HTMLElement);
    } finally {
      uninstall();
    }
  });

  it("orders core destinations, a Plugin entry, then the pinned Metrics and Settings", () => {
    registerPluginSidebarEntry();
    renderLayout();

    const hrefs = Array.from(getNavigation().querySelectorAll("a[href]")).map((el) =>
      el.getAttribute("href")
    );
    expect(hrefs).toEqual([
      "/",
      "/notes",
      "/canvas",
      "/presentations",
      "/ephemeral",
      "/plugin/sample/report",
      "/metrics",
      "/settings",
    ]);
  });

  it("keeps the Plugin entry in the scrolling list and Metrics and Settings after it", async () => {
    const user = userEvent.setup();
    registerPluginSidebarEntry();
    renderLayout();
    const projects = getNavigationLink("Projects");
    const report = getNavigationLink("Report");
    const metrics = getNavigationLink("Metrics");
    const settings = getNavigationLink("Settings");

    projects.focus();
    for (const name of [
      "Notes",
      "Canvas",
      "Presentations",
      "Ephemeral",
      "Report",
      "Metrics",
      "Settings",
    ]) {
      await user.keyboard("{ArrowDown}");
      expect(getNavigationLink(name)).toHaveFocus();
    }
    await user.keyboard("{End}");
    expect(settings).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(metrics).toHaveFocus();
    await user.keyboard("{Home}");
    expect(projects).toHaveFocus();

    expect(report).toHaveAttribute("href", "/plugin/sample/report");
  });

  it("keeps the core, Plugin, Metrics, Settings order in the mobile drawer", async () => {
    const user = userEvent.setup();
    registerPluginSidebarEntry();
    renderLayout();

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    const hrefs = Array.from(dialog.querySelectorAll("a[href]")).map((el) =>
      el.getAttribute("href")
    );
    expect(hrefs).toEqual([
      "/",
      "/notes",
      "/canvas",
      "/presentations",
      "/ephemeral",
      "/plugin/sample/report",
      "/metrics",
      "/settings",
    ]);
  });

  it("uses localized typeahead and Enter for client-side routing", async () => {
    const user = userEvent.setup();
    i18nState.language = "es";
    renderLayout();
    const nav = screen.getByRole("navigation", { name: translations.es["nav.primary"] });
    const projects = within(nav).getByText("Proyectos").closest("a") as HTMLAnchorElement;
    const settings = within(nav).getByText("Configuración").closest("a") as HTMLAnchorElement;

    projects.focus();
    await user.keyboard("conf");
    expect(settings).toHaveFocus();

    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByTestId("current-route")).toHaveTextContent("/settings"));
  });

  it("navigates to a destination on a single click", async () => {
    const user = userEvent.setup();
    renderLayout("/");
    expect(screen.getByTestId("current-route")).toHaveTextContent("/");

    await user.click(getNavigationLink("Settings"));
    await waitFor(() => expect(screen.getByTestId("current-route")).toHaveTextContent("/settings"));
  });

  it("keeps selection off so a single click navigates instead of selecting", () => {
    renderLayout("/settings");
    for (const name of ["Projects", "Notes", "Canvas", "Metrics", "Settings"]) {
      expect(getNavigationLink(name)).not.toHaveAttribute("aria-selected");
    }
  });

  it("exposes the current route as the current destination", () => {
    renderLayout("/settings");
    const settings = getNavigationLink("Settings");
    const projects = getNavigationLink("Projects");

    expect(within(settings).getByText("Settings")).toHaveAttribute("aria-current", "page");
    expect(within(projects).getByText("Projects")).not.toHaveAttribute("aria-current");
  });

  it("moves focus into the mobile drawer and traps Tab away from the background", async () => {
    const user = userEvent.setup();
    renderLayout();
    const trigger = screen.getByRole("button", { name: "Open navigation menu" });
    const backgroundAction = screen.getByRole("button", { name: "Background action" });

    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    for (let index = 0; index < 10; index += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      expect(backgroundAction).not.toHaveFocus();
    }
  });

  it("closes the mobile drawer with Escape and restores focus to its trigger", async () => {
    const user = userEvent.setup();
    renderLayout();
    const trigger = screen.getByRole("button", { name: "Open navigation menu" });

    await user.click(trigger);
    await screen.findByRole("dialog", { name: "Primary navigation" });
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("closes the mobile drawer from the backdrop and restores focus", async () => {
    const user = userEvent.setup();
    renderLayout();
    const trigger = screen.getByRole("button", { name: "Open navigation menu" });

    await user.click(trigger);
    await user.click(await screen.findByTestId("mobile-menu-backdrop"));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("closes the mobile drawer through the back-dismiss registry and restores focus", async () => {
    const user = userEvent.setup();
    renderLayout();
    const trigger = screen.getByRole("button", { name: "Open navigation menu" });

    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog", { name: "Primary navigation" });

    act(() => {
      expect(runTopBackDismiss()).toBe(true);
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(runTopBackDismiss()).toBe(false);
  });

  it("caps the mobile drawer to the viewport while keeping the desktop width", async () => {
    useSettingsStore.setState({ mainSidebarWidth: 480 });
    const user = userEvent.setup();
    const { container } = renderLayout();

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    const mobileAside = dialog.querySelector("aside");
    expect(mobileAside).not.toBeNull();
    expect(mobileAside).toHaveStyle({ width: "480px", maxWidth: "100%" });

    const desktopAside = container.querySelector('[data-focus-pane="nav-sidebar"]');
    expect(desktopAside).toHaveStyle({ width: "480px" });
    expect(desktopAside).not.toHaveStyle({ maxWidth: "100%" });
  });

  it("localizes the mobile drawer open and close accessible names", async () => {
    const user = userEvent.setup();
    i18nState.language = "es";
    renderLayout();

    await user.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    expect(screen.getByRole("button", { name: "Cerrar menú de navegación" })).toBeInTheDocument();
  });

  it("opens the Release Notes from the Release badge and keeps the theme controls", async () => {
    const user = userEvent.setup();
    useReleaseStore.setState({ newerReleases: [], isNotesOpen: false });
    renderLayout();

    const badge = screen.getByRole("button", { name: `Maibuk ${APP_VERSION}, What's new` });
    expect(badge).toHaveTextContent(APP_VERSION);
    badge.focus();
    await user.keyboard("{Enter}");
    expect(useReleaseStore.getState().isNotesOpen).toBe(true);

    act(() => {
      useReleaseStore.setState({
        isNotesOpen: false,
        newerReleases: [{ number: "99.0.0", date: null, sections: [] }],
      });
    });
    expect(
      screen.getByRole("button", {
        name: `Maibuk ${APP_VERSION}, What's new, an update is available`,
      })
    ).toHaveTextContent("releases.new");

    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(useThemeStore.getState().theme).toBe("dark");
  });

  it("renders ThemeToggle buttons with localized English names", () => {
    i18nState.language = "en";
    renderLayout();
    expect(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "System" })).toBeInTheDocument();
  });

  it("renders ThemeToggle buttons with localized Spanish names", () => {
    i18nState.language = "es";
    renderLayout();
    expect(screen.getByRole("button", { name: "Claro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Oscuro" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sistema" })).toBeInTheDocument();
  });

  it("resizes the sidebar via the drag handle", () => {
    const { container } = renderLayout();
    const handle = container.querySelector(".cursor-col-resize");
    expect(handle).not.toBeNull();

    const sidebar = screen.getByRole("complementary", {
      name: translations.en["panes.navSidebar"],
    });
    const before = useSettingsStore.getState().mainSidebarWidth;

    fireEvent.pointerDown(handle as Element, { clientX: 100 });
    fireEvent.pointerMove(document, { clientX: 150 });
    expect(sidebar).toHaveStyle({ width: "330px" });
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(before);

    fireEvent.pointerMove(document, { clientX: 1000 });
    expect(sidebar).toHaveStyle({ width: "480px" });

    fireEvent.pointerUp(document);
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(480);
    fireEvent.pointerMove(document, { clientX: 100 });
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(480);
    expect(sidebar).toHaveStyle({ width: "480px" });
  });

  function getResizeHandle() {
    return screen.getByRole("separator", { name: translations.en["nav.resizeSidebar"] });
  }

  async function tabToResizeHandle(user: ReturnType<typeof userEvent.setup>) {
    const handle = getResizeHandle();
    for (let i = 0; i < 20 && document.activeElement !== handle; i++) {
      await user.tab();
    }
    expect(handle).toHaveFocus();
    return handle;
  }

  it("reaches the resize handle with Tab and leaves it with Tab and Shift+Tab", async () => {
    const user = userEvent.setup();
    renderLayout();

    const handle = await tabToResizeHandle(user);
    await user.tab({ shift: true });
    expect(handle).not.toHaveFocus();
    await user.tab();
    expect(handle).toHaveFocus();
    await user.tab();
    expect(handle).not.toHaveFocus();
  });

  it("leaves the resize handle with Escape for the sidebar control used before it, keeping the width", async () => {
    const user = userEvent.setup();
    renderLayout();
    const sidebar = screen.getByRole("complementary", { name: "Navigation sidebar" });

    const handle = await tabToResizeHandle(user);
    await user.tab({ shift: true });
    const before = document.activeElement;
    expect(sidebar).toContainElement(before as HTMLElement);
    await user.tab();
    expect(handle).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      translations.en["nav.resizeSidebar"]
    );

    await user.keyboard("{ArrowRight}{Escape}");
    expect(before).toHaveFocus();
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(296);
  });

  it("widens with ArrowRight and narrows with ArrowLeft in 16px steps, keeping focus", async () => {
    const user = userEvent.setup();
    renderLayout();
    const sidebar = screen.getByRole("complementary", { name: "Navigation sidebar" });

    const handle = await tabToResizeHandle(user);
    expect(handle).toHaveAttribute("aria-valuetext", "280 pixels");

    await user.keyboard("{ArrowRight}");
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(296);
    expect(sidebar).toHaveStyle({ width: "296px" });
    expect(handle).toHaveAttribute("aria-valuetext", "296 pixels");
    expect(handle).toHaveFocus();

    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(264);
    expect(sidebar).toHaveStyle({ width: "264px" });
    expect(handle).toHaveFocus();
  });

  it("clamps keyboard resizing to the 200 and 480 pixel limits", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ mainSidebarWidth: 472 });
    renderLayout();

    const handle = await tabToResizeHandle(user);
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(480);
    expect(handle).toHaveAttribute("aria-valuenow", "480");

    act(() => useSettingsStore.setState({ mainSidebarWidth: 208 }));
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(200);
    expect(handle).toHaveAttribute("aria-valuenow", "200");
    expect(handle).toHaveFocus();
  });

  it("leaves the width unchanged on vertical arrows", async () => {
    const user = userEvent.setup();
    renderLayout();

    const handle = await tabToResizeHandle(user);
    await user.keyboard("{ArrowUp}{ArrowDown}");
    expect(useSettingsStore.getState().mainSidebarWidth).toBe(280);
    expect(handle).toHaveFocus();
  });

  it("names the resize handle in Spanish", async () => {
    i18nState.language = "es";
    renderLayout();

    const handle = screen.getByRole("separator", {
      name: translations.es["nav.resizeSidebar"],
    });
    expect(handle).toHaveAttribute("aria-valuetext", "280 píxeles");
  });

  it("keeps the Tutorial anchor on the resize handle", () => {
    renderLayout();
    expect(getResizeHandle()).toHaveAttribute("data-tutorial", "books.remember");
  });

  it("switches to Compact from the sidebar display menu, keeps every destination, and removes the resize handle", async () => {
    const user = userEvent.setup();
    const { container } = renderLayout();
    const trigger = screen.getByRole("button", { name: "Sidebar display: Full" });

    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu", { name: /Sidebar display/ });
    expect(screen.getByRole("menuitemradio", { name: "Full" })).toHaveAttribute(
      "aria-checked",
      "true"
    );

    await user.keyboard("{ArrowDown}{Enter}");

    await waitFor(() => expect(useSettingsStore.getState().mainSidebarMode).toBe("compact"));
    const sidebar = screen.getByRole("complementary", { name: "Navigation sidebar" });
    expect(sidebar).toHaveStyle({ width: "64px" });
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    for (const name of ["Projects", "Notes", "Canvas", "Ephemeral", "Metrics", "Settings"]) {
      expect(screen.getByRole("option", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Sidebar display: Compact" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sidebar display: Compact" })).toHaveFocus();
    expect(container.querySelector('[data-focus-pane="nav-sidebar"]')).toBe(sidebar);
    expect(screen.getByRole("button", { name: "Theme: System" })).toBeInTheDocument();
  });

  it("shows compact tooltips with labels and shortcuts on focus", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      mainSidebarMode: "compact",
    });
    renderLayout();

    const notes = screen.getByRole("option", { name: /^Notes/ });
    notes.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Notes");
    expect(screen.getByRole("tooltip")).toHaveTextContent("GN");

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: /^Canvas/ })).toHaveFocus();
  });

  it("waits for the tooltip delay on compact hover and does not flash on a quick sweep", () => {
    useSettingsStore.setState({
      mainSidebarMode: "compact",
    });
    renderLayout();
    const notes = screen.getByRole("option", { name: /^Notes/ });
    vi.useFakeTimers();
    try {
      fireEvent.pointerEnter(notes);
      act(() => vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY - 1));
      expect(screen.queryByRole("tooltip", { name: /^Notes/ })).not.toBeInTheDocument();
      fireEvent.pointerLeave(notes);
      act(() => vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY + 100));
      expect(screen.queryByRole("tooltip", { name: /^Notes/ })).not.toBeInTheDocument();

      fireEvent.pointerEnter(notes);
      act(() => vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY));
      expect(screen.getByRole("tooltip", { name: /^Notes/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the focused compact tooltip when a neighbor is hovered and cleared", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      mainSidebarMode: "compact",
    });
    renderLayout();
    const notes = screen.getByRole("option", { name: /^Notes/ });
    const canvas = screen.getByRole("option", { name: /^Canvas/ });

    notes.focus();
    await screen.findByRole("tooltip", { name: /^Notes/ });
    await user.hover(canvas);
    await user.unhover(canvas);

    expect(screen.getByRole("tooltip", { name: /^Notes/ })).toBeInTheDocument();
    expect(screen.queryByRole("tooltip", { name: /^Canvas/ })).not.toBeInTheDocument();
  });

  it("does not steal focus to Show sidebar when the page loads already hidden", () => {
    useSettingsStore.setState({
      mainSidebarMode: "hidden",
    });
    renderLayout();

    const restore = screen.getByRole("button", { name: "Show sidebar" });
    expect(restore).toBeInTheDocument();
    expect(restore).not.toHaveFocus();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("orders compact footer actions by their visual and tab order and opens them", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({
      mainSidebarMode: "compact",
    });
    renderLayout();
    const theme = screen.getByRole("button", { name: "Theme: System" });
    const display = screen.getByRole("button", { name: "Sidebar display: Compact" });
    const palette = screen.getByRole("button", { name: "Open command palette" });
    const release = screen.getByRole("button", {
      name: `Maibuk ${APP_VERSION}, What's new`,
    });

    theme.focus();
    await user.tab();
    expect(display).toHaveFocus();
    await user.tab();
    expect(palette).toHaveFocus();
    await user.tab();
    expect(release).toHaveFocus();

    theme.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu", { name: /Theme:/ });
    await user.keyboard("{Escape}");

    palette.focus();
    await user.keyboard("{Enter}");
    expect(useCommandPaletteStore.getState().isOpen).toBe(true);
    useCommandPaletteStore.setState({ isOpen: false });

    release.focus();
    await user.keyboard("{Enter}");
    expect(useReleaseStore.getState().isNotesOpen).toBe(true);
  });

  it("hides the sidebar from the menu, focuses main content instead of Show sidebar, and clears the nav pane", async () => {
    const user = userEvent.setup();
    renderLayout("/settings");
    const trigger = screen.getByRole("button", { name: "Sidebar display: Full" });

    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu", { name: /Sidebar display/ });
    await user.keyboard("{End}{Enter}");

    await waitFor(() => expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden"));
    expect(
      screen.queryByRole("complementary", { name: "Navigation sidebar" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize sidebar" })).not.toBeInTheDocument();
    expect(document.querySelector('[data-focus-pane="nav-sidebar"]')).toBeNull();
    const restore = screen.getByRole("button", { name: "Show sidebar" });
    expect(restore).not.toHaveFocus();
    const main = screen.getByRole("main", { name: "Main content" });
    expect(main).toHaveFocus();
    expect(main).toHaveClass("md:pt-0");
    expect(main).not.toHaveClass("md:pl-10");
    expect(main).not.toHaveClass("md:pt-10");
  });

  it("opens the Hidden sidebar as a temporary drawer without changing the stored mode", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ mainSidebarMode: "hidden" });
    renderLayout("/settings");
    const restore = screen.getByRole("button", { name: "Show sidebar" });

    restore.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(
      within(dialog).getByRole("button", { name: "Sidebar display: Hidden" })
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("option", { name: /^Settings/ })).toHaveFocus()
    );

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(restore).not.toHaveFocus();
    expect(screen.getByRole("main", { name: "Main content" })).toHaveFocus();
  });

  it("closes the Hidden sidebar drawer from its close button, backdrop, back dismiss, and a destination", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ mainSidebarMode: "hidden" });
    renderLayout("/settings");
    const restore = screen.getByRole("button", { name: "Show sidebar" });

    await user.click(restore);
    let dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    await user.click(within(dialog).getByRole("button", { name: "Close navigation menu" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(restore).not.toHaveFocus();
    expect(screen.getByRole("main", { name: "Main content" })).toHaveFocus();

    await user.click(restore);
    dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    await user.click(screen.getByTestId("sidebar-peek-backdrop"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(restore).not.toHaveFocus();
    expect(screen.getByRole("main", { name: "Main content" })).toHaveFocus();

    restore.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog", { name: "Primary navigation" });
    act(() => {
      expect(runTopBackDismiss()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(restore).not.toHaveFocus();
    expect(screen.getByRole("main", { name: "Main content" })).toHaveFocus();

    await user.click(restore);
    dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    const notes = within(dialog).getByRole("option", { name: /^Notes/ });
    notes.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
  });

  it("persists a mode chosen from the Hidden sidebar drawer and closes the drawer", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ mainSidebarMode: "hidden" });
    renderLayout();
    const restore = screen.getByRole("button", { name: "Show sidebar" });

    await user.click(restore);
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    const trigger = within(dialog).getByRole("button", { name: "Sidebar display: Hidden" });
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu", { name: /Sidebar display/ });
    expect(screen.getByRole("menuitemradio", { name: "Hidden" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await user.keyboard("{ArrowUp}{Enter}");

    await waitFor(() => expect(useSettingsStore.getState().mainSidebarMode).toBe("compact"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sidebar display: Compact" })).toHaveFocus();
  });

  it("focuses main content instead of Show sidebar when the shortcut hides it from inside the sidebar", () => {
    renderLayout();
    screen.getByRole("option", { name: /^Notes/ }).focus();

    fireEvent.keyDown(window, { key: "|", code: "Backslash", ctrlKey: true, shiftKey: true });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(screen.getByRole("button", { name: "Show sidebar" })).not.toHaveFocus();
    expect(screen.getByRole("main", { name: "Main content" })).toHaveFocus();
  });

  it("toggles the Hidden sidebar with the default shortcut and returns focus to the workspace", async () => {
    renderLayout();
    const background = screen.getByRole("button", { name: "Background action" });
    background.focus();

    fireEvent.keyDown(window, { key: "|", code: "Backslash", ctrlKey: true, shiftKey: true });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(screen.getByRole("button", { name: "Show sidebar" })).toBeInTheDocument();
    expect(background).toHaveFocus();

    fireEvent.keyDown(window, { key: "|", code: "Backslash", ctrlKey: true, shiftKey: true });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    await screen.findByRole("dialog", { name: "Primary navigation" });

    fireEvent.keyDown(window, { key: "|", code: "Backslash", ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");
    expect(background).toHaveFocus();
  });

  it("opens the Hidden sidebar by resting a mouse on the Show sidebar handle without moving focus", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      useSettingsStore.setState({ mainSidebarMode: "hidden" });
      renderLayout("/settings");
      const background = screen.getByRole("button", { name: "Background action" });
      background.focus();
      const handle = screen.getByRole("button", { name: "Show sidebar" });

      await user.hover(handle);
      act(() => vi.advanceTimersByTime(400));
      const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
      expect(background).toHaveFocus();
      expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");

      await user.hover(dialog);
      await user.unhover(dialog);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not open the Hidden sidebar when the mouse leaves the Show sidebar handle before the hover delay", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      useSettingsStore.setState({ mainSidebarMode: "hidden" });
      renderLayout();
      const handle = screen.getByRole("button", { name: "Show sidebar" });

      await user.hover(handle);
      act(() => vi.advanceTimersByTime(300));
      await user.unhover(handle);
      act(() => vi.advanceTimersByTime(400));
      expect(screen.queryByRole("dialog", { name: "Primary navigation" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("closes a hover-opened Hidden sidebar on Escape with focus still on the page and stays closed under a resting mouse", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      useSettingsStore.setState({ mainSidebarMode: "hidden" });
      renderLayout("/settings");
      const background = screen.getByRole("button", { name: "Background action" });
      background.focus();
      const handle = screen.getByRole("button", { name: "Show sidebar" });

      await user.hover(handle);
      act(() => vi.advanceTimersByTime(400));
      await screen.findByRole("dialog", { name: "Primary navigation" });

      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(background).toHaveFocus();

      fireEvent.pointerEnter(handle, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a hover-opened Hidden sidebar open while its display menu is open and the pointer leaves", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      useSettingsStore.setState({ mainSidebarMode: "hidden" });
      renderLayout("/settings");
      const handle = screen.getByRole("button", { name: "Show sidebar" });

      await user.hover(handle);
      act(() => vi.advanceTimersByTime(400));
      const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
      const trigger = within(dialog).getByRole("button", { name: "Sidebar display: Hidden" });

      await user.click(trigger);
      await screen.findByRole("menu", { name: /Sidebar display/ });
      expect(trigger).toHaveAttribute("aria-expanded", "true");

      await user.hover(dialog);
      await user.unhover(dialog);
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole("menu", { name: /Sidebar display/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a click-opened Hidden sidebar open when the pointer leaves it", async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ mainSidebarMode: "hidden" });
    renderLayout("/settings");
    const handle = screen.getByRole("button", { name: "Show sidebar" });

    await user.click(handle);
    const dialog = await screen.findByRole("dialog", { name: "Primary navigation" });
    await user.hover(dialog);
    await user.unhover(dialog);
    expect(screen.getByRole("dialog", { name: "Primary navigation" })).toBeInTheDocument();
  });

  it("does not open the Hidden sidebar from a resting touch pointer on the Show sidebar handle", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      useSettingsStore.setState({ mainSidebarMode: "hidden" });
      renderLayout();
      const handle = screen.getByRole("button", { name: "Show sidebar" });

      await user.pointer({ keys: "[TouchA>]", target: handle });
      act(() => vi.advanceTimersByTime(400));
      expect(screen.queryByRole("dialog", { name: "Primary navigation" })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("binds the explicit sidebar mode Commands for the Command Palette", async () => {
    renderLayout();

    await act(async () => {
      expect(await runCommand("global.setMainSidebarCompact", { source: "palette" })).toBe("ran");
    });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("compact");

    await act(async () => {
      expect(await runCommand("global.setMainSidebarHidden", { source: "palette" })).toBe("ran");
    });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");

    await act(async () => {
      expect(await runCommand("global.setMainSidebarFull", { source: "palette" })).toBe("ran");
    });
    expect(useSettingsStore.getState().mainSidebarMode).toBe("full");
  });

  it("tracks Plugin sidebar surfaces only while the sidebar is visible", async () => {
    const user = userEvent.setup();
    const surfaceReached = vi.fn();
    const surfaceLeft = vi.fn();
    const lifecycle = {
      launchScanned: () => true,
      onLaunchScanned: () => () => {},
      state: () => null,
      launchRefusal: () => null,
      subscribe: () => () => {},
      surfaceReached,
      surfaceLeft,
      intend: vi.fn(),
    } as unknown as PluginLifecycle;
    setPluginLifecycleInstance(lifecycle);
    registerPluginSidebarEntry();
    renderLayout();

    expect(surfaceReached).toHaveBeenCalledWith("sample", "sidebar:report");

    act(() => useSettingsStore.getState().setMainSidebarMode("compact"));
    expect(surfaceLeft).not.toHaveBeenCalled();

    act(() => useSettingsStore.getState().setMainSidebarMode("hidden"));
    expect(surfaceLeft).toHaveBeenCalledWith("sample", "sidebar:report");

    surfaceReached.mockClear();
    surfaceLeft.mockClear();
    act(() => useSettingsStore.getState().setMainSidebarMode("full"));
    expect(surfaceReached).toHaveBeenCalledWith("sample", "sidebar:report");

    surfaceReached.mockClear();
    surfaceLeft.mockClear();
    act(() => useSettingsStore.getState().setMainSidebarMode("hidden"));
    expect(surfaceLeft).toHaveBeenCalledWith("sample", "sidebar:report");
    surfaceReached.mockClear();
    surfaceLeft.mockClear();
    await user.click(screen.getByRole("button", { name: "Show sidebar" }));
    expect(surfaceReached).toHaveBeenCalledWith("sample", "sidebar:report");
    await user.click(screen.getByTestId("sidebar-peek-backdrop"));
    await waitFor(() => expect(surfaceLeft).toHaveBeenCalledWith("sample", "sidebar:report"));
  });

  it("temporarily shows the Full sidebar during a Tutorial without changing the stored mode", () => {
    useSettingsStore.setState({ mainSidebarMode: "hidden" });
    renderLayout();
    expect(
      screen.queryByRole("complementary", { name: "Navigation sidebar" })
    ).not.toBeInTheDocument();

    act(() => useTutorialStore.setState({ status: "running" }));
    expect(screen.getByRole("complementary", { name: "Navigation sidebar" })).toHaveStyle({
      width: "280px",
    });
    expect(screen.getByRole("separator", { name: "Resize sidebar" })).toHaveAttribute(
      "data-tutorial",
      "books.remember"
    );
    expect(screen.queryByRole("button", { name: "Show sidebar" })).not.toBeInTheDocument();
    expect(useSettingsStore.getState().mainSidebarMode).toBe("hidden");

    act(() => useTutorialStore.setState({ status: "idle" }));
    expect(
      screen.queryByRole("complementary", { name: "Navigation sidebar" })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show sidebar" })).toBeInTheDocument();
  });
});
