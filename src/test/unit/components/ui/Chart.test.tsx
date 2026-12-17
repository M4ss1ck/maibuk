import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { Chart } from "@/components/ui/Chart";

const labels = ["Jan", "Feb", "Mar"];
const series = [{ name: "Words", values: [1200, null, 1500] }];

describe("Chart", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", undefined);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  describe("rendering", () => {
    it("shows the title and names the loading plot region by it", () => {
      render(<Chart title="Monthly words" type="bar" labels={labels} series={series} />);
      expect(screen.getByRole("heading", { name: "Monthly words" })).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Monthly words" })).toBeInTheDocument();
    });
  });

  describe("data table", () => {
    it("toggles the table with Enter and Space and shows formatted values", async () => {
      const user = userEvent.setup();
      render(
        <Chart title="Monthly words" type="bar" labels={labels} series={series} unit="words" />
      );

      const toggle = screen.getByRole("button", { name: "Show data" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      const controls = toggle.getAttribute("aria-controls");
      expect(controls).toBeTruthy();
      expect(document.getElementById(controls ?? "")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();

      toggle.focus();
      await user.keyboard("{Enter}");

      const table = screen.getByRole("table");
      expect(table).toBeInTheDocument();
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle).toHaveTextContent("Hide data");
      expect(screen.getByRole("columnheader", { name: "Words" })).toBeInTheDocument();
      expect(screen.getByRole("rowheader", { name: "Jan" })).toBeInTheDocument();
      expect(screen.getByText("1,200 words")).toBeInTheDocument();
      expect(screen.getByText("No data")).toBeInTheDocument();
      expect(screen.getByText("1,500 words")).toBeInTheDocument();

      await user.keyboard(" ");
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(toggle).toHaveAttribute("aria-expanded", "false");

      await user.keyboard("{Enter}");
      expect(screen.getByRole("table")).toBeInTheDocument();
    });
  });

  describe("keyboard navigation", () => {
    it("announces the active point through the tooltip status from the keyboard", async () => {
      const user = userEvent.setup();
      render(
        <Chart title="Monthly words" type="bar" labels={labels} series={series} unit="words" />
      );

      const chartSurface = await screen.findByRole("application");
      await user.tab();
      expect(chartSurface).toHaveFocus();
      const tooltip = screen.getByRole("status");
      expect(tooltip).toHaveTextContent("Jan");
      expect(tooltip).toHaveTextContent("1,200 words");

      await user.keyboard("{ArrowRight}");
      expect(tooltip).toHaveTextContent("Feb");
    });
  });

  describe("chunk failure", () => {
    it("shows the data table open and renders no plot", async () => {
      vi.resetModules();
      vi.doMock("@/components/ui/ChartPlot", () => {
        throw new Error("Chart chunk failed to load");
      });
      try {
        const { Chart: FailingChart } = await import("@/components/ui/Chart");
        render(
          <FailingChart
            title="Monthly words"
            type="bar"
            labels={labels}
            series={series}
            unit="words"
          />
        );

        await screen.findByRole("table");
        expect(screen.queryByRole("application")).not.toBeInTheDocument();
        expect(screen.queryByRole("img", { name: "Monthly words" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Hide data" })).toHaveAttribute(
          "aria-expanded",
          "true"
        );
        expect(screen.getByText("1,200 words")).toBeInTheDocument();
      } finally {
        vi.doUnmock("@/components/ui/ChartPlot");
        vi.resetModules();
      }
    });
  });
});
