import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, DialogTrigger, Popover } from "react-aria-components";
import { SlidersHorizontal, X } from "lucide-react";
import {
  activeFilterCount,
  canFilter,
  emptyFilterModel,
  type ColumnFilter,
  type FilterModel,
} from "@/features/data-table";
import { DataTableFilterFields } from "./DataTableFilterFields";
import type { DataTableColumnDef } from "./types";

const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

const TRIGGER_CLASS =
  "relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground pointer-coarse:h-11 pointer-coarse:w-11 transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2";

const ACTIVE_TRIGGER_CLASS = "border-primary/40! bg-primary/10! text-primary!";

function isColumnFilterActive(filter: ColumnFilter | undefined): boolean {
  if (filter === undefined) return false;
  switch (filter.kind) {
    case "text":
      return filter.text.trim() !== "";
    case "number-range":
      return filter.min !== undefined || filter.max !== undefined;
    case "date-range":
      return (filter.from ?? "").trim() !== "" || (filter.to ?? "").trim() !== "";
    case "facet":
      return filter.values.length > 0;
  }
}

function FilterCountBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground"
    >
      {count}
    </span>
  );
}

interface DataTableToolbarProps<Row> {
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  filter: FilterModel;
  onFilterChange: (filter: FilterModel) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onExport?: () => void;
  onResetView?: () => void;
}

export function DataTableToolbar<Row>({
  columns,
  rows,
  filter,
  onFilterChange,
  searchInputRef,
  onExport,
  onResetView,
}: DataTableToolbarProps<Row>) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const count = activeFilterCount(filter);
  const activeColumns = columns.filter(
    (column) => canFilter(column) && isColumnFilterActive(filter.columns[column.id])
  );

  const summary = (columnFilter: ColumnFilter): string => {
    switch (columnFilter.kind) {
      case "text":
        return columnFilter.text.trim();
      case "number-range": {
        if (columnFilter.min !== undefined && columnFilter.max !== undefined) {
          return t("dataTable.rangeSummary", {
            from: String(columnFilter.min),
            to: String(columnFilter.max),
          });
        }
        if (columnFilter.min !== undefined) {
          return t("dataTable.minSummary", { value: String(columnFilter.min) });
        }
        if (columnFilter.max !== undefined) {
          return t("dataTable.maxSummary", { value: String(columnFilter.max) });
        }
        return "";
      }
      case "date-range": {
        if (columnFilter.from !== undefined && columnFilter.to !== undefined) {
          return t("dataTable.rangeSummary", {
            from: columnFilter.from,
            to: columnFilter.to,
          });
        }
        if (columnFilter.from !== undefined) {
          return t("dataTable.minSummary", { value: columnFilter.from });
        }
        if (columnFilter.to !== undefined) {
          return t("dataTable.maxSummary", { value: columnFilter.to });
        }
        return "";
      }
      case "facet":
        return columnFilter.values.join(", ");
    }
  };

  const setColumnFilter = (columnId: string, columnFilter: ColumnFilter | null) => {
    const nextColumns = { ...filter.columns };
    if (columnFilter === null) delete nextColumns[columnId];
    else nextColumns[columnId] = columnFilter;
    onFilterChange({ ...filter, columns: nextColumns });
  };

  const removeColumnFilter = (columnId: string) => {
    setColumnFilter(columnId, null);
    filtersButtonRef.current?.focus();
  };

  const label = count > 0 ? t("dataTable.filtersActive", { count }) : t("dataTable.filters");

  return (
    <div className="mb-2 grid gap-2">
      <div className="flex items-center gap-2">
        <input
          ref={searchInputRef}
          type="search"
          aria-label={t("dataTable.search")}
          placeholder={t("dataTable.searchPlaceholder")}
          value={filter.search}
          onChange={(event) => onFilterChange({ ...filter, search: event.target.value })}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 pointer-coarse:h-11"
        />
        <DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
          <Button
            ref={filtersButtonRef}
            aria-label={label}
            data-command-exempt={COMMAND_EXEMPT}
            className={`${TRIGGER_CLASS} ${count > 0 ? ACTIVE_TRIGGER_CLASS : ""}`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <FilterCountBadge count={count} />
          </Button>
          <Popover
            placement="bottom end"
            className="z-50 mt-1 max-h-[calc(100dvh-1rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border bg-background p-3 shadow-lg focus:outline-none"
          >
            <Dialog aria-label={t("dataTable.filters")} className="outline-none">
              <DataTableFilterFields
                columns={columns}
                rows={rows}
                filter={filter}
                onColumnFilterChange={setColumnFilter}
              />
            </Dialog>
          </Popover>
        </DialogTrigger>
        {onExport === undefined ? null : (
          <button
            type="button"
            onClick={onExport}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 pointer-coarse:h-11"
          >
            {t("dataTable.exportCsv")}
          </button>
        )}
        {onResetView === undefined ? null : (
          <button
            type="button"
            onClick={onResetView}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 pointer-coarse:h-11"
          >
            {t("dataTable.resetView")}
          </button>
        )}
      </div>

      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeColumns.map((column) => {
            const columnFilter = filter.columns[column.id];
            if (columnFilter === undefined) return null;
            return (
              <span
                key={column.id}
                className="inline-flex min-w-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground"
              >
                <span className="truncate">
                  {t("dataTable.filterChip", {
                    column: column.header,
                    summary: summary(columnFilter),
                  })}
                </span>
                <button
                  type="button"
                  aria-label={t("dataTable.removeFilter", { column: column.header })}
                  data-command-exempt={COMMAND_EXEMPT}
                  onClick={() => removeColumnFilter(column.id)}
                  className="inline-flex shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 pointer-coarse:min-h-8 pointer-coarse:min-w-8"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            data-command-exempt={COMMAND_EXEMPT}
            onClick={() => onFilterChange(emptyFilterModel())}
            className="inline-flex items-center rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary pointer-coarse:min-h-8"
          >
            {t("dataTable.clearAll")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
