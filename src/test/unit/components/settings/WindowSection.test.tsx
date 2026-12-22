import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";

type Summary = {
  cpu: number | null;
  ram: { bytes: number; share: number } | null;
  storage: {
    total: number | null;
    app: number | null;
    data: number | null;
    backups: number | null;
    plugins: number | null;
  };
};

const MIB = 1024 * 1024;

function summary(
  overrides: {
    cpu?: number | null;
    ram?: Summary["ram"];
    storage?: Partial<Summary["storage"]>;
  } = {}
): Summary {
  return {
    cpu: overrides.cpu === undefined ? 0.03 : overrides.cpu,
    ram: overrides.ram === undefined ? { bytes: 412 * MIB, share: 0.026 } : overrides.ram,
    storage: {
      total: 1400 * MIB,
      app: 600 * MIB,
      data: 500 * MIB,
      backups: 250 * MIB,
      plugins: 50 * MIB,
      ...overrides.storage,
    },
  };
}

const { usage } = vi.hoisted(() => ({
  usage: {
    current: null as Summary | null,
    listener: null as ((summary: Summary) => void) | null,
    unlisten: vi.fn(),
  },
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  IS_DESKTOP: true,
  isMac: () => false,
  getResourceUsageSummary: async () => usage.current,
  onResourceUsageSummary: async (listener: (summary: Summary) => void) => {
    usage.listener = listener;
    return usage.unlisten;
  },
}));

const { WindowSection } = await import("@/components/settings/WindowSection");
const { useSettingsStore } = await import("@/features/settings/store");

beforeEach(() => {
  useSettingsStore.setState({ trayResourceUsage: false, closeToTray: false });
  usage.current = null;
  usage.listener = null;
  usage.unlisten.mockClear();
});

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("WindowSection", () => {
  it("turns Resource Usage in the tray on and off from the keyboard", async () => {
    const user = userEvent.setup();
    render(<WindowSection />);
    const toggle = screen.getByRole("switch", { name: "Show resource usage in tray" });

    for (let i = 0; i < 10 && document.activeElement !== toggle; i++) await user.tab();
    expect(document.activeElement).toBe(toggle);

    await user.keyboard(" ");
    expect(useSettingsStore.getState().trayResourceUsage).toBe(true);
    expect(toggle).toBeChecked();

    await user.keyboard(" ");
    expect(useSettingsStore.getState().trayResourceUsage).toBe(false);
    expect(useSettingsStore.getState().closeToTray).toBe(false);
  });

  it("reaches the toggle right after Close to tray", async () => {
    const user = userEvent.setup();
    render(<WindowSection />);
    const closeToTray = screen.getByRole("switch", { name: "Close to tray" });

    for (let i = 0; i < 10 && document.activeElement !== closeToTray; i++) await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("switch", { name: "Show resource usage in tray" })
    );
  });

  it("shows CPU and RAM bars and a stacked storage bar with its legend", async () => {
    usage.current = summary();
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);

    const cpu = await screen.findByRole("progressbar", { name: "CPU usage" });
    expect(cpu).toHaveAttribute("aria-valuemin", "0");
    expect(cpu).toHaveAttribute("aria-valuemax", "100");
    expect(cpu).toHaveAttribute("aria-valuenow", "3");
    expect(cpu.firstElementChild).toHaveStyle({ width: "3%" });
    expect(cpu.firstElementChild?.className).toContain("motion-safe:transition-[width]");
    expect(screen.getByText("CPU")).toBeVisible();
    expect(screen.getByText("3%")).toBeVisible();

    const ram = screen.getByRole("progressbar", { name: "RAM usage" });
    expect(ram).toHaveAttribute("aria-valuenow", "2.6");
    expect(ram.firstElementChild).toHaveStyle({ width: "2.6%" });
    expect(screen.getByText("RAM")).toBeVisible();
    expect(screen.getByText("412 MB · 2.6%")).toBeVisible();

    expect(screen.getByText("Storage")).toBeVisible();
    expect(screen.getByText("1.4 GB")).toBeVisible();
    const storage = screen.getByRole("img", { name: "Storage breakdown by category" });
    const segments = storage.querySelectorAll<HTMLElement>("[data-resource-segment]");
    expect([...segments].map((segment) => segment.dataset.resourceSegment)).toEqual([
      "app",
      "data",
      "backups",
      "plugins",
    ]);
    const shares = [...segments].map((segment) => Number(segment.style.flexGrow));
    expect(shares[0]).toBeCloseTo((600 / 1400) * 100, 2);
    expect(shares[1]).toBeCloseTo((500 / 1400) * 100, 2);
    expect(shares[2]).toBeCloseTo((250 / 1400) * 100, 2);
    expect(shares[3]).toBeCloseTo((50 / 1400) * 100, 2);
    const segmentClasses = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];
    for (const [index, segment] of [...segments].entries()) {
      expect(segment.style.minWidth).toBe("2px");
      expect(segment.className).toContain(segmentClasses[index]);
      expect(segment.className).toContain("motion-safe:transition-[flex-grow]");
    }

    expect(screen.getByText("App")).toBeVisible();
    expect(screen.getByText("600 MB")).toBeVisible();
    expect(screen.getByText("Data")).toBeVisible();
    expect(screen.getByText("500 MB")).toBeVisible();
    expect(screen.getByText("Backups")).toBeVisible();
    expect(screen.getByText("250 MB")).toBeVisible();
    expect(screen.getByText("Plugins")).toBeVisible();
    expect(screen.getByText("50 MB")).toBeVisible();
  });

  it.each(["cpu", "ram", "storage total"] as const)(
    "hides the panel until %s has arrived",
    async (missing) => {
      usage.current =
        missing === "cpu"
          ? summary({ cpu: null })
          : missing === "ram"
            ? summary({ ram: null })
            : summary({ storage: { total: null } });
      useSettingsStore.setState({ trayResourceUsage: true });
      render(<WindowSection />);
      await vi.waitFor(() => expect(usage.listener).not.toBeNull());

      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("img", { name: "Storage breakdown by category" })
      ).not.toBeInTheDocument();

      act(() => usage.listener?.(summary()));
      expect(screen.getByRole("progressbar", { name: "CPU usage" })).toBeVisible();
    }
  );

  it("keeps storage proportions when the total is stale at zero and skips zero categories", async () => {
    usage.current = summary({
      storage: { total: 0, app: 600 * MIB, data: 0, backups: null, plugins: 0 },
    });
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);

    const storage = await screen.findByRole("img", { name: "Storage breakdown by category" });
    const segments = [...storage.querySelectorAll<HTMLElement>("[data-resource-segment]")];
    expect(segments.map((segment) => segment.dataset.resourceSegment)).toEqual(["app"]);
    expect(Number(segments[0].style.flexGrow)).toBeCloseTo(100, 2);
    expect(screen.getAllByText("0 MB")).toHaveLength(3);
    expect(screen.getByText("600 MB")).toBeVisible();
    expect(screen.getByText("—")).toBeVisible();
  });

  it("clamps shares into the progress range", async () => {
    usage.current = summary({ cpu: 1.2, ram: { bytes: 412 * MIB, share: -0.2 } });
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);

    const cpu = await screen.findByRole("progressbar", { name: "CPU usage" });
    expect(cpu).toHaveAttribute("aria-valuenow", "100");
    expect(cpu.firstElementChild).toHaveStyle({ width: "100%" });
    expect(screen.getByText("100%")).toBeVisible();
    const ram = screen.getByRole("progressbar", { name: "RAM usage" });
    expect(ram).toHaveAttribute("aria-valuenow", "0");
    expect(ram.firstElementChild).toHaveStyle({ width: "0%" });
    expect(screen.getByText("412 MB · 0.0%")).toBeVisible();
  });

  it("matches the tray's half-even rounding and GB boundary", async () => {
    usage.current = summary({
      ram: { bytes: 412 * MIB, share: 0.0225 },
      storage: { total: 2304 * MIB, app: 2304 * MIB, data: 0, backups: 0, plugins: 0 },
    });
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);

    expect(await screen.findByText("412 MB · 2.2%")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "RAM usage" })).toHaveAttribute(
      "aria-valuenow",
      "2.2"
    );
    expect(screen.getAllByText("2.2 GB")).toHaveLength(2);

    await vi.waitFor(() => expect(usage.listener).not.toBeNull());
    act(() =>
      usage.listener?.(
        summary({
          ram: { bytes: 412 * MIB, share: 0.0275 },
          storage: {
            total: 1024 * MIB - 1,
            app: 1024 * MIB - 1,
            data: 0,
            backups: 0,
            plugins: 0,
          },
        })
      )
    );
    expect(screen.getByText("412 MB · 2.8%")).toBeVisible();
    expect(screen.getAllByText("1.0 GB")).toHaveLength(2);
  });

  it("updates from pushed summaries and shows a dash for an unreadable category", async () => {
    usage.current = summary({ storage: { backups: null } });
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);
    await screen.findByRole("progressbar", { name: "CPU usage" });
    await vi.waitFor(() => expect(usage.listener).not.toBeNull());

    const storage = screen.getByRole("img", { name: "Storage breakdown by category" });
    expect(
      [...storage.querySelectorAll<HTMLElement>("[data-resource-segment]")].map(
        (segment) => segment.dataset.resourceSegment
      )
    ).toEqual(["app", "data", "plugins"]);
    const legend = storage.parentElement?.parentElement;
    expect(legend).not.toBeNull();
    const backups = within(legend as HTMLElement)
      .getByText("Backups")
      .closest("li");
    expect(backups).not.toBeNull();
    expect(within(backups as HTMLElement).getByText("—")).toBeVisible();

    act(() =>
      usage.listener?.(
        summary({
          cpu: 0.05,
          ram: { bytes: 420 * MIB, share: 0.027 },
          storage: { total: 1250 * MIB },
        })
      )
    );
    expect(screen.getByRole("progressbar", { name: "CPU usage" })).toHaveAttribute(
      "aria-valuenow",
      "5"
    );
    expect(screen.getByRole("progressbar", { name: "RAM usage" })).toHaveAttribute(
      "aria-valuenow",
      "2.7"
    );
    expect(screen.getByText("420 MB · 2.7%")).toBeVisible();
    expect(screen.getByText("50 MB")).toBeVisible();
  });

  it("formats sizes and decimal percentages in the current language", async () => {
    await i18n.changeLanguage("es");
    usage.current = summary({ storage: { total: 1400 * MIB } });
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);

    expect(await screen.findByText("Almacenamiento")).toBeVisible();
    expect(screen.getByText("412 MB · 2,6%")).toBeVisible();
    expect(screen.getByText("1,4 GB")).toBeVisible();
    expect(screen.getByText("Aplicación")).toBeVisible();
    expect(screen.getByText("Copias de seguridad")).toBeVisible();
  });

  it("has no panel while the switch is off, and stops listening when turned off", async () => {
    const user = userEvent.setup();
    usage.current = summary();
    useSettingsStore.setState({ trayResourceUsage: true });
    render(<WindowSection />);
    await screen.findByRole("progressbar", { name: "CPU usage" });
    await vi.waitFor(() => expect(usage.listener).not.toBeNull());

    const toggle = screen.getByRole("switch", { name: "Show resource usage in tray" });
    for (let i = 0; i < 10 && document.activeElement !== toggle; i++) await user.tab();
    await user.keyboard(" ");

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(usage.unlisten).toHaveBeenCalled();
  });
});
