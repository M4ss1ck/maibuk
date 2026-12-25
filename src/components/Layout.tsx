import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { FocusScope, Overlay } from "react-aria";
import { Dialog, RouterProvider } from "react-aria-components";
import { ListBox, ListBoxItem, ListBoxSection } from "react-aria-components/ListBox";
import { Outlet, useHref, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BarChart3,
  ChevronRight,
  Feather,
  Menu,
  NotebookPen,
  Workflow,
  Presentation as PresentationIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { CommandPaletteButton } from "@/components/command-palette/CommandPaletteButton";
import { ReleaseBadge } from "@/components/releases/ReleaseBadge";
import { SidebarDisplayMenu } from "@/components/SidebarDisplayMenu";
import { CloseIcon, MaibukLogo, ProjectsIcon, SettingsIcon } from "@/components/icons";
import { KeyboardShortcut, ResizeHandle, Tooltip } from "@/components/ui";
import { TOOLTIP_OPEN_DELAY } from "@/components/ui/Tooltip";
import { PluginIcon } from "@/components/plugins/PluginIcon";
import { pluginStoppedReasonText } from "@/components/plugins/plugin-startup-error";
import { asPluginTranslate } from "@/components/settings/plugin-translate";
import { PluginSidebarSurfaces } from "@/components/plugins/PluginSidebarSurfaces";
import {
  useDialogOverlay,
  useInstalledPluginLifecycle,
  usePluginLaunchScanned,
  usePluginLifecycleRevision,
  useRestoreFocus,
} from "@/hooks";
import { useSettingsStore } from "@/features/settings/store";
import {
  getPluginSidebarEntries,
  onPluginContributionsChange,
} from "@/features/plugins/contributions-registry";
import { readStoppedPlugin } from "@/features/plugins/stopped";
import {
  MAIN_SIDEBAR_COMPACT_WIDTH,
  MAIN_SIDEBAR_MAX_WIDTH,
  MAIN_SIDEBAR_MIN_WIDTH,
  type MainSidebarMode,
} from "@/features/settings/types";
import { useTutorialStore } from "@/features/tutorial/store";
import { registerBackDismiss } from "@/lib/platform/backDismiss";
import { useCommandHint } from "@/lib/command-keys";
import { useShortcuts } from "@/lib/shortcuts";
import type { CommandId } from "@/lib/shortcut-registry";

const NAV_TUTORIAL_ANCHORS: Record<string, string | undefined> = {
  "/metrics": "books.metrics",
  "/settings": "books.settings",
};

const SIDEBAR_PEEK_HOVER_OPEN_DELAY = 400;

function NavShortcut({ id, className }: { id?: CommandId; className?: string }) {
  const hint = useCommandHint(id);
  if (!hint) return null;
  return <KeyboardShortcut shortcut={hint.formatted} className={className} />;
}

export function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarPeekOpen, setIsSidebarPeekOpen] = useState(false);
  const [isSidebarPeekHoverOpened, setIsSidebarPeekHoverOpened] = useState(false);
  const [compactFocusTooltipId, setCompactFocusTooltipId] = useState<string | null>(null);
  const [compactHoverTooltipId, setCompactHoverTooltipId] = useState<string | null>(null);
  const mainSidebarWidth = useSettingsStore((s) => s.mainSidebarWidth);
  const setMainSidebarWidth = useSettingsStore((s) => s.setMainSidebarWidth);
  const mainSidebarMode = useSettingsStore((s) => s.mainSidebarMode);
  const tutorialActive = useTutorialStore((state) => state.status !== "idle");
  const desktopMode: MainSidebarMode = tutorialActive ? "full" : mainSidebarMode;
  const compact = desktopMode === "compact";
  const desktopHidden = desktopMode === "hidden";
  const sidebarPeekOpen = desktopHidden && isSidebarPeekOpen;
  const mobileDialogRef = useRef<HTMLDivElement>(null);
  const peekDialogRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const restoreButtonRef = useRef<HTMLButtonElement>(null);
  const peekReturnFocusRef = useRef<HTMLElement | null>(null);
  const compactHoverTimerRef = useRef<number | null>(null);
  const peekHoverTimerRef = useRef<number | null>(null);
  const focusRestoreAfterHideRef = useRef(false);
  const focusSidebarAfterRestoreRef = useRef(false);
  const focusDisplayMenuAfterModeChangeRef = useRef(false);
  const previousDesktopHiddenRef = useRef(desktopHidden);
  const pluginSidebarEntries = useSyncExternalStore(
    onPluginContributionsChange,
    getPluginSidebarEntries,
    getPluginSidebarEntries
  );
  const pluginLifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(pluginLifecycle);
  usePluginLaunchScanned(pluginLifecycle);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);
  const closeSidebarPeek = () => setIsSidebarPeekOpen(false);
  const clearPeekHoverTimer = () => {
    if (peekHoverTimerRef.current === null) return;
    window.clearTimeout(peekHoverTimerRef.current);
    peekHoverTimerRef.current = null;
  };
  const isPeekMenuOpen = () =>
    Boolean(peekDialogRef.current?.querySelector('[aria-expanded="true"]'));
  const mobileMenuState = useMemo(
    () => ({
      isOpen: isMobileMenuOpen,
      open: () => setIsMobileMenuOpen(true),
      close: closeMobileMenu,
      toggle: () => setIsMobileMenuOpen((open) => !open),
      setOpen: setIsMobileMenuOpen,
    }),
    [isMobileMenuOpen]
  );
  const { overlayProps: mobileModalProps, underlayProps: mobileUnderlayProps } = useDialogOverlay({
    isOpen: mobileMenuState.isOpen,
    onClose: mobileMenuState.close,
    ref: mobileDialogRef,
  });

  useRestoreFocus(isMobileMenuOpen);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    return registerBackDismiss(() => {
      setIsMobileMenuOpen(false);
      return true;
    });
  }, [isMobileMenuOpen, setIsMobileMenuOpen]);

  const { overlayProps: peekModalProps, underlayProps: peekUnderlayProps } = useDialogOverlay({
    isOpen: sidebarPeekOpen,
    onClose: closeSidebarPeek,
    ref: peekDialogRef,
  });

  const rememberPeekReturnFocus = () => {
    const active = document.activeElement;
    peekReturnFocusRef.current =
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== restoreButtonRef.current
        ? active
        : mainRef.current;
  };

  useRestoreFocus(sidebarPeekOpen, {
    getTarget: () => peekReturnFocusRef.current ?? mainRef.current,
  });

  useEffect(() => {
    if (!sidebarPeekOpen) return;
    return registerBackDismiss(() => {
      setIsSidebarPeekOpen(false);
      return true;
    });
  }, [sidebarPeekOpen]);

  useEffect(() => {
    clearPeekHoverTimer();
    if (!sidebarPeekOpen) setIsSidebarPeekHoverOpened(false);
  }, [sidebarPeekOpen]);

  useEffect(() => {
    if (!sidebarPeekOpen || !isSidebarPeekHoverOpened) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isPeekMenuOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      setIsSidebarPeekOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [sidebarPeekOpen, isSidebarPeekHoverOpened]);

  useEffect(() => {
    if (desktopHidden) return;
    clearPeekHoverTimer();
    setIsSidebarPeekOpen(false);
    setIsSidebarPeekHoverOpened(false);
  }, [desktopHidden]);

  useEffect(() => {
    if (!sidebarPeekOpen || isSidebarPeekHoverOpened) return;
    const timer = window.setTimeout(() => {
      const dialog = peekDialogRef.current;
      const destination =
        dialog?.querySelector<HTMLElement>("[data-nav-current]") ??
        dialog?.querySelector<HTMLElement>("[data-nav-destination]") ??
        dialog;
      destination?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [sidebarPeekOpen, isSidebarPeekHoverOpened]);

  const clearCompactHoverTimer = () => {
    if (compactHoverTimerRef.current === null) return;
    window.clearTimeout(compactHoverTimerRef.current);
    compactHoverTimerRef.current = null;
  };

  useEffect(() => {
    if (compact) return;
    clearCompactHoverTimer();
    setCompactFocusTooltipId(null);
    setCompactHoverTooltipId(null);
  }, [compact]);

  useEffect(
    () => () => {
      if (compactHoverTimerRef.current !== null) {
        window.clearTimeout(compactHoverTimerRef.current);
      }
      clearPeekHoverTimer();
    },
    []
  );

  useEffect(() => {
    const wasHidden = previousDesktopHiddenRef.current;
    previousDesktopHiddenRef.current = desktopHidden;

    if (desktopHidden) {
      if (wasHidden) {
        focusRestoreAfterHideRef.current = false;
        return;
      }
      const active = document.activeElement;
      if (focusRestoreAfterHideRef.current || active === null || active === document.body) {
        focusRestoreAfterHideRef.current = false;
        mainRef.current?.focus();
      }
      return;
    }

    focusRestoreAfterHideRef.current = false;
    if (focusDisplayMenuAfterModeChangeRef.current) {
      focusDisplayMenuAfterModeChangeRef.current = false;
      sidebarRef.current?.querySelector<HTMLElement>("[data-sidebar-display-menu]")?.focus();
      return;
    }
    if (!focusSidebarAfterRestoreRef.current) return;
    focusSidebarAfterRestoreRef.current = false;
    const timer = window.setTimeout(() => {
      const sidebar = sidebarRef.current;
      const destination =
        sidebar?.querySelector<HTMLElement>("[data-nav-current]") ??
        sidebar?.querySelector<HTMLElement>("[data-nav-destination]") ??
        sidebar;
      destination?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [desktopHidden, compact]);

  const hideMainSidebar = (forceFocusRestore = false) => {
    const state = useSettingsStore.getState();
    if (state.mainSidebarMode === "hidden") {
      setIsSidebarPeekOpen(false);
      return;
    }
    const active = document.activeElement;
    if (forceFocusRestore || (active instanceof Node && sidebarRef.current?.contains(active))) {
      focusRestoreAfterHideRef.current = true;
    }
    state.setMainSidebarMode("hidden");
  };

  const selectMainSidebarMode = (mode: MainSidebarMode) => {
    const state = useSettingsStore.getState();
    if (mode === "hidden") {
      hideMainSidebar(false);
      return;
    }
    if (state.mainSidebarMode === mode) return;
    if (desktopHidden && state.mainSidebarMode === "hidden") {
      const active = document.activeElement;
      if (
        active === restoreButtonRef.current ||
        (active instanceof Node && peekDialogRef.current?.contains(active))
      ) {
        focusSidebarAfterRestoreRef.current = true;
      }
      setIsSidebarPeekOpen(false);
    }
    state.setMainSidebarMode(mode);
  };

  const toggleMainSidebar = () => {
    if (desktopHidden) {
      clearPeekHoverTimer();
      setIsSidebarPeekHoverOpened(false);
      if (!sidebarPeekOpen) rememberPeekReturnFocus();
      setIsSidebarPeekOpen((open) => !open);
      return;
    }
    hideMainSidebar(false);
  };

  const handleMenuSelect = (mode: MainSidebarMode) => {
    if (mode === "hidden") {
      hideMainSidebar(true);
      return;
    }
    if (useSettingsStore.getState().mainSidebarMode === mode) {
      if (sidebarPeekOpen) closeSidebarPeek();
      return;
    }
    focusDisplayMenuAfterModeChangeRef.current = true;
    if (useSettingsStore.getState().mainSidebarMode === "hidden") setIsSidebarPeekOpen(false);
    useSettingsStore.getState().setMainSidebarMode(mode);
  };

  const handleRestoreClick = () => {
    clearPeekHoverTimer();
    setIsSidebarPeekHoverOpened(false);
    rememberPeekReturnFocus();
    setIsSidebarPeekOpen(true);
  };

  useShortcuts([
    {
      id: "global.toggleMainSidebar",
      allowInInput: true,
      onTrigger: toggleMainSidebar,
    },
    {
      id: "global.setMainSidebarFull",
      onTrigger: () => selectMainSidebarMode("full"),
    },
    {
      id: "global.setMainSidebarCompact",
      onTrigger: () => selectMainSidebarMode("compact"),
    },
    {
      id: "global.setMainSidebarHidden",
      onTrigger: () => selectMainSidebarMode("hidden"),
    },
  ]);

  type NavItem = {
    id: string;
    label: string;
    icon: ReactNode;
    shortcut?: CommandId;
    stoppedReason?: string;
    onIntent?: () => void;
  };
  const coreNavigationItems: NavItem[] = [
    {
      id: "/",
      label: t("common.projects"),
      icon: <ProjectsIcon className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoProjects",
    },
    {
      id: "/notes",
      label: t("common.notes"),
      icon: <NotebookPen className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoNotes",
    },
    {
      id: "/canvas",
      label: t("common.canvas"),
      icon: <Workflow className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoCanvas",
    },
    {
      id: "/presentations",
      label: t("common.presentations"),
      icon: <PresentationIcon className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoPresentations",
    },
    {
      id: "/ephemeral",
      label: t("common.ephemeral"),
      icon: <Feather className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoEphemeral",
    },
  ];
  const pinnedNavigationItems: NavItem[] = [
    {
      id: "/metrics",
      label: t("common.metrics"),
      icon: <BarChart3 className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoMetrics",
    },
    {
      id: "/settings",
      label: t("common.settings"),
      icon: <SettingsIcon className="w-5 h-5 shrink-0" />,
      shortcut: "global.gotoSettings",
    },
  ];

  const pluginNavItems: NavItem[] = pluginSidebarEntries.map((entry) => {
    const stopped = readStoppedPlugin(pluginLifecycle, entry.pluginId);
    return {
      id: entry.pageRoute,
      label: entry.title,
      icon: <PluginIcon icon={entry.icon} className="w-5 h-5 shrink-0" />,
      shortcut: entry.seeded ? undefined : entry.commandId,
      stoppedReason:
        stopped === null
          ? undefined
          : pluginStoppedReasonText(stopped.reason, entry.displayName, asPluginTranslate(t)),
      onIntent: () => pluginLifecycle?.intend(entry.pluginId),
    };
  });
  const scrollNavItems = [...coreNavigationItems, ...pluginNavItems];

  const sidebarContent = (variant: "mobile" | "full" | "compact", closable = false) => {
    const mobile = variant === "mobile";
    const compactRail = variant === "compact";
    const displayMenuMode: MainSidebarMode = desktopHidden
      ? "hidden"
      : compactRail
        ? "compact"
        : "full";

    const renderNavItem = (item: NavItem) => {
      const isCurrent = location.pathname === item.id;
      const stopped = item.stoppedReason !== undefined;
      const stoppedLabel = stopped
        ? t("plugins.stoppedPanel.sidebarName", {
            title: item.label,
            reason: item.stoppedReason,
          })
        : item.label;
      const icon = stopped ? (
        <span className="relative inline-flex shrink-0">
          {item.icon}
          <span
            aria-hidden="true"
            data-plugin-stopped-mark
            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-background"
          />
        </span>
      ) : (
        item.icon
      );
      const tooltipOpen =
        compactFocusTooltipId === item.id ||
        (compactFocusTooltipId === null && compactHoverTooltipId === item.id);
      const row = (
        <ListBoxItem
          key={item.id}
          id={item.id}
          href={item.id}
          textValue={item.label}
          aria-label={stopped ? stoppedLabel : undefined}
          data-nav-destination={item.id}
          data-nav-current={isCurrent ? "" : undefined}
          data-tutorial={mobile ? undefined : NAV_TUTORIAL_ANCHORS[item.id]}
          onAction={() => {
            if (compactRail) {
              clearCompactHoverTimer();
              setCompactFocusTooltipId(null);
              setCompactHoverTooltipId(null);
            }
            closeMobileMenu();
            closeSidebarPeek();
          }}
          onHoverStart={() => {
            item.onIntent?.();
            if (!compactRail) return;
            clearCompactHoverTimer();
            compactHoverTimerRef.current = window.setTimeout(() => {
              compactHoverTimerRef.current = null;
              setCompactHoverTooltipId(item.id);
            }, TOOLTIP_OPEN_DELAY);
          }}
          onHoverEnd={
            compactRail
              ? () => {
                  clearCompactHoverTimer();
                  setCompactHoverTooltipId((current) => (current === item.id ? null : current));
                }
              : undefined
          }
          onFocus={() => {
            item.onIntent?.();
            if (!compactRail) return;
            clearCompactHoverTimer();
            setCompactHoverTooltipId(null);
            setCompactFocusTooltipId(item.id);
          }}
          onBlur={
            compactRail
              ? (event) => {
                  const next = event.relatedTarget as Node | null;
                  if (!next || !event.currentTarget.contains(next)) {
                    setCompactFocusTooltipId((current) => (current === item.id ? null : current));
                  }
                }
              : undefined
          }
          onPressStart={item.onIntent ? () => item.onIntent?.() : undefined}
          className={({ isFocusVisible }) =>
            `flex items-center ${
              compactRail ? "justify-center gap-0 px-0 py-2.5 min-h-10" : "gap-2 px-3 py-2"
            } rounded-lg transition-colors ${
              isCurrent ? "bg-primary text-primary-foreground" : "hover:bg-muted text-foreground"
            } ${isFocusVisible ? "outline-2 outline-offset-2 outline-primary" : "outline-none"}`
          }
        >
          {compactRail ? (
            <Tooltip
              content={stoppedLabel}
              shortcut={item.shortcut}
              side="right"
              open={tooltipOpen}
              interactive={false}
              onOpenChange={(open) => {
                if (open) return;
                clearCompactHoverTimer();
                setCompactFocusTooltipId((current) => (current === item.id ? null : current));
                setCompactHoverTooltipId((current) => (current === item.id ? null : current));
              }}
            >
              <span className="inline-flex shrink-0">{icon}</span>
            </Tooltip>
          ) : (
            icon
          )}
          <span
            className={compactRail ? "sr-only" : "flex-1 truncate"}
            aria-current={isCurrent ? "page" : undefined}
          >
            {item.label}
          </span>
          {!compactRail && (
            <NavShortcut id={item.shortcut} className="ml-auto hidden lg:inline-flex" />
          )}
        </ListBoxItem>
      );

      return !compactRail && stopped ? (
        <Tooltip key={item.id} content={item.stoppedReason} side="right">
          {row}
        </Tooltip>
      ) : (
        row
      );
    };

    return (
      <>
        <PluginSidebarSurfaces entries={mobile ? [] : pluginSidebarEntries} />
        <div
          className={
            compactRail
              ? "h-14 px-2 border-b border-border flex items-center justify-center"
              : "px-4 border-b border-border flex flex-row items-end gap-2 justify-start"
          }
        >
          <MaibukLogo className={compactRail ? "w-8 text-primary" : "w-14 text-primary"} />
          {!compactRail && <div className="text-3xl mb-1 font-semibold">{t("app.title")}</div>}
          {(mobile || closable) && (
            <button
              type="button"
              autoFocus={mobile}
              onClick={() => {
                closeMobileMenu();
                closeSidebarPeek();
              }}
              className="ml-auto p-2 hover:bg-muted rounded-lg transition-colors mb-1"
              aria-label={t("nav.closeMenu")}
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          )}
        </div>

        <nav
          className={`flex flex-1 flex-col min-h-0 ${compactRail ? "p-1.5" : "p-2"}`}
          aria-label={t("nav.primary")}
          data-tutorial={mobile ? undefined : "books.nav"}
        >
          <RouterProvider navigate={navigate} useHref={useHref}>
            <ListBox
              aria-label={t("nav.primary")}
              selectionMode="none"
              className="flex flex-col min-h-0"
            >
              <ListBoxSection
                id="destinations"
                className="flex flex-col gap-2 min-h-0 overflow-y-auto pl-1.5 -ml-1.5 pr-1 pt-1.5 -mt-1.5 pb-1.5 scroll-py-1.5"
              >
                {scrollNavItems.map(renderNavItem)}
              </ListBoxSection>
              <ListBoxSection
                id="pinned"
                aria-label={t("nav.pinned")}
                className="flex flex-col gap-2 shrink-0 pt-0.5 pr-1"
              >
                {pinnedNavigationItems.map(renderNavItem)}
              </ListBoxSection>
            </ListBox>
          </RouterProvider>
        </nav>

        {mobile ? (
          <div className="p-4 border-t border-border space-y-3">
            <ThemeToggle />
            <div className="flex items-center justify-between gap-2">
              <ReleaseBadge variant="sidebar" />
              <CommandPaletteButton size="sm" />
            </div>
          </div>
        ) : compactRail ? (
          <div className="p-2 border-t border-border flex flex-col items-center gap-1">
            <ThemeToggle variant="dropdown" menuPlacement="right" />
            <SidebarDisplayMenu mode={displayMenuMode} compact onSelectMode={handleMenuSelect} />
            <CommandPaletteButton size="sm" className="h-9 w-9 px-0 py-0" />
            <ReleaseBadge variant="compact" />
          </div>
        ) : (
          <div className="p-4 border-t border-border space-y-3">
            <ThemeToggle />
            <div className="flex items-center justify-between gap-2">
              <ReleaseBadge variant="sidebar" />
              <div className="flex items-center gap-1">
                <SidebarDisplayMenu mode={displayMenuMode} onSelectMode={handleMenuSelect} />
                <CommandPaletteButton size="sm" />
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  const mainClassName = `flex-1 overflow-hidden pt-[calc(3.5rem+env(safe-area-inset-top))] md:pt-0 pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]`;

  return (
    <div className="fixed inset-0 flex overflow-hidden bg-background text-foreground">
      <div className="md:hidden fixed top-0 left-0 right-0 h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] pl-[calc(0.5rem+env(safe-area-inset-left))] pr-[calc(0.5rem+env(safe-area-inset-right))] bg-background border-b border-border flex items-center z-40">
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          className="p-2 hover:bg-muted rounded-lg transition-colors"
          aria-label={t("nav.openMenu")}
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="flex-1 flex items-center justify-center gap-2">
          <MaibukLogo className="w-8 text-primary" />
          <div className="text-lg font-semibold">{t("app.title")}</div>
        </div>
        <div className="w-10" />
      </div>

      {isMobileMenuOpen && (
        <Overlay disableFocusManagement>
          <div
            {...mobileUnderlayProps}
            data-testid="mobile-menu-backdrop"
            className="fixed inset-0 z-50 flex bg-black/50 md:hidden"
          >
            <FocusScope contain autoFocus>
              <div {...mobileModalProps} ref={mobileDialogRef} className="contents">
                <Dialog aria-label={t("nav.primary")} className="contents outline-none">
                  <aside
                    style={{ width: `${mainSidebarWidth}px`, maxWidth: "100%" }}
                    className="h-full border-r border-border flex flex-col bg-background transition duration-300 ease-in-out pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
                  >
                    {sidebarContent("mobile")}
                  </aside>
                </Dialog>
              </div>
            </FocusScope>
          </div>
        </Overlay>
      )}

      {sidebarPeekOpen && (
        <Overlay disableFocusManagement>
          <div
            {...peekUnderlayProps}
            data-testid="sidebar-peek-backdrop"
            className="fixed inset-0 z-50 hidden md:flex"
          >
            <div
              className="h-full max-w-full p-2"
              onPointerLeave={(event) => {
                if (!isSidebarPeekHoverOpened || event.pointerType !== "mouse") return;
                if (isPeekMenuOpen()) return;
                closeSidebarPeek();
              }}
            >
              <FocusScope contain={!isSidebarPeekHoverOpened} autoFocus={!isSidebarPeekHoverOpened}>
                <div
                  {...peekModalProps}
                  ref={peekDialogRef}
                  role="dialog"
                  aria-label={t("nav.primary")}
                  tabIndex={-1}
                  className="contents"
                >
                  <aside
                    style={{ width: `${mainSidebarWidth}px`, maxWidth: "100%" }}
                    className="h-full rounded-xl border border-border shadow-xl overflow-hidden flex flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
                  >
                    {sidebarContent("full", true)}
                  </aside>
                </div>
              </FocusScope>
            </div>
          </div>
        </Overlay>
      )}

      {!desktopHidden && (
        <aside
          ref={sidebarRef}
          data-focus-pane="nav-sidebar"
          tabIndex={-1}
          aria-label={t("panes.navSidebar")}
          style={{
            width: compact ? `${MAIN_SIDEBAR_COMPACT_WIDTH}px` : `${mainSidebarWidth}px`,
          }}
          className="hidden md:flex relative shrink-0 h-full border-r border-border flex-col bg-background"
        >
          {sidebarContent(compact ? "compact" : "full")}
          {!compact && (
            <Tooltip content={t("nav.resizeSidebar")}>
              <ResizeHandle
                side="right"
                value={mainSidebarWidth}
                min={MAIN_SIDEBAR_MIN_WIDTH}
                max={MAIN_SIDEBAR_MAX_WIDTH}
                onResize={setMainSidebarWidth}
                label={t("nav.resizeSidebar")}
                data-tutorial="books.remember"
              />
            </Tooltip>
          )}
        </aside>
      )}

      {desktopHidden && (
        <Tooltip content={t("nav.showSidebar")} shortcut="global.toggleMainSidebar" side="right">
          <button
            ref={restoreButtonRef}
            type="button"
            onClick={handleRestoreClick}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse" || peekHoverTimerRef.current !== null) return;
              peekHoverTimerRef.current = window.setTimeout(() => {
                peekHoverTimerRef.current = null;
                rememberPeekReturnFocus();
                setIsSidebarPeekHoverOpened(true);
                setIsSidebarPeekOpen(true);
              }, SIDEBAR_PEEK_HOVER_OPEN_DELAY);
            }}
            onPointerLeave={clearPeekHoverTimer}
            aria-label={t("nav.showSidebar")}
            data-command="global.toggleMainSidebar"
            className="hidden md:flex group fixed left-0 top-1/2 z-30 h-[72px] w-2 -translate-y-1/2 pointer-coarse:w-6 items-center justify-center border-0 bg-transparent text-muted-foreground shadow-none outline-none transition-[width,background-color,border-color,box-shadow,color] duration-150 motion-reduce:transition-none hover:w-7 hover:rounded-r-[10px] hover:border-y hover:border-r hover:border-border hover:bg-card hover:text-foreground hover:shadow-sm focus-visible:w-7 focus-visible:rounded-r-[10px] focus-visible:border-y focus-visible:border-r focus-visible:border-border focus-visible:bg-card focus-visible:text-foreground focus-visible:shadow-sm focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span
              aria-hidden="true"
              className="absolute left-0.5 top-1/2 h-12 w-1 -translate-y-1/2 rounded-full bg-muted-foreground group-hover:hidden group-focus-visible:hidden"
            />
            <ChevronRight
              aria-hidden="true"
              className="h-[18px] w-0 shrink-0 transition-[width] duration-150 motion-reduce:transition-none group-hover:w-[18px] group-focus-visible:w-[18px]"
            />
          </button>
        </Tooltip>
      )}

      <main
        ref={mainRef}
        data-focus-pane="main-content"
        tabIndex={-1}
        aria-label={t("panes.mainContent")}
        className={mainClassName}
      >
        <Outlet />
      </main>
    </div>
  );
}
