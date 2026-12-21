import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTablePager } from "@/components/ui/data-table/DataTablePager";
import { DataTableToolbar } from "@/components/ui/data-table/DataTableToolbar";
import { emptyFilterModel } from "@/features/data-table";

describe("Data Table compact controls", () => {
  it("renders Export and Reset view as icon-only buttons that keep their names and work by keyboard", async () => {
    const onExport = vi.fn();
    const onResetView = vi.fn();
    render(
      <DataTableToolbar
        columns={[]}
        rows={[]}
        filter={emptyFilterModel()}
        onFilterChange={() => {}}
        onExport={onExport}
        onResetView={onResetView}
      />
    );
    const exportButton = screen.getByRole("button", { name: "dataTable.exportCsv" });
    const resetButton = screen.getByRole("button", { name: "dataTable.resetView" });
    expect(exportButton.textContent).toBe("");
    expect(resetButton.textContent).toBe("");

    exportButton.focus();
    await userEvent.keyboard("{Enter}");
    resetButton.focus();
    await userEvent.keyboard(" ");
    expect(onExport).toHaveBeenCalledOnce();
    expect(onResetView).toHaveBeenCalledOnce();
  });

  it("shows a short page indicator beside the full label kept for screen readers", () => {
    render(<DataTablePager page={2} pageCount={5} onPageChange={() => {}} />);
    expect(screen.getByText("2/5").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("dataTable.pagerPage").className).toContain("sr-only");
  });
});
