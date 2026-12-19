import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { ListBox, ListBoxItem } from "react-aria-components";
import {
  canFilter,
  columnFilterKind,
  facetCounts,
  type ColumnFilter,
  type FilterModel,
} from "@/features/data-table";
import type { DataTableColumnDef } from "./types";

const INPUT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 pointer-coarse:h-11";

const FIELD_LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground";

interface DataTableFilterFieldsProps<Row> {
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  filter: FilterModel;
  onColumnFilterChange: (columnId: string, columnFilter: ColumnFilter | null) => void;
  className?: string;
}

export function DataTableFilterFields<Row>({
  columns,
  rows,
  filter,
  onColumnFilterChange,
  className,
}: DataTableFilterFieldsProps<Row>) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const filterableColumns = columns.filter(canFilter);

  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("input, [role='listbox']")?.focus();
  }, []);

  return (
    <div ref={rootRef} className={className ?? "grid gap-3"}>
      {filterableColumns.map((column) => {
        const current = filter.columns[column.id];
        const kind = columnFilterKind(column);
        const setFilter = (next: ColumnFilter | null) => onColumnFilterChange(column.id, next);

        return (
          <div key={column.id} className="min-w-0">
            {kind === "text" ? (
              <TextFilterField
                label={column.header}
                value={current?.kind === "text" ? current.text : ""}
                onChange={(text) => setFilter(text === "" ? null : { kind: "text", text })}
                ariaLabel={t("dataTable.filterBy", { column: column.header })}
              />
            ) : null}
            {kind === "number-range" ? (
              <NumberRangeField
                label={column.header}
                filter={current?.kind === "number-range" ? current : undefined}
                onChange={setFilter}
              />
            ) : null}
            {kind === "date-range" ? (
              <DateRangeField
                label={column.header}
                filter={current?.kind === "date-range" ? current : undefined}
                onChange={setFilter}
              />
            ) : null}
            {kind === "facet" ? (
              <FacetField
                label={column.header}
                column={column}
                columns={columns}
                rows={rows}
                filter={filter}
                selected={current?.kind === "facet" ? current.values : []}
                onChange={setFilter}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

interface TextFilterFieldProps {
  label: string;
  value: string;
  ariaLabel: string;
  onChange: (text: string) => void;
}

function TextFilterField({ label, value, ariaLabel, onChange }: TextFilterFieldProps) {
  return (
    <label className="block">
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <input
        type="text"
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT_CLASS}
      />
    </label>
  );
}

interface NumberRangeFieldProps {
  label: string;
  filter: Extract<ColumnFilter, { kind: "number-range" }> | undefined;
  onChange: (filter: ColumnFilter | null) => void;
}

function parseNumber(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

function NumberRangeField({ label, filter, onChange }: NumberRangeFieldProps) {
  const { t } = useTranslation();
  const min = filter?.min;
  const max = filter?.max;
  const [minText, setMinText] = useState(() => (min === undefined ? "" : String(min)));
  const [maxText, setMaxText] = useState(() => (max === undefined ? "" : String(max)));

  useEffect(() => {
    if (parseNumber(minText) !== min) setMinText(min === undefined ? "" : String(min));
  }, [min, minText]);
  useEffect(() => {
    if (parseNumber(maxText) !== max) setMaxText(max === undefined ? "" : String(max));
  }, [max, maxText]);

  const apply = (nextMinText: string, nextMaxText: string) => {
    const nextMin = parseNumber(nextMinText);
    const nextMax = parseNumber(nextMaxText);
    if (nextMin === undefined && nextMax === undefined) {
      onChange(null);
      return;
    }
    onChange({
      kind: "number-range",
      ...(nextMin === undefined ? {} : { min: nextMin }),
      ...(nextMax === undefined ? {} : { max: nextMax }),
    });
  };

  return (
    <div>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          aria-label={t("dataTable.minimum", { column: label })}
          value={minText}
          onChange={(event) => {
            setMinText(event.target.value);
            apply(event.target.value, maxText);
          }}
          className={INPUT_CLASS}
        />
        <input
          type="number"
          aria-label={t("dataTable.maximum", { column: label })}
          value={maxText}
          onChange={(event) => {
            setMaxText(event.target.value);
            apply(minText, event.target.value);
          }}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

interface DateRangeFieldProps {
  label: string;
  filter: Extract<ColumnFilter, { kind: "date-range" }> | undefined;
  onChange: (filter: ColumnFilter | null) => void;
}

function DateRangeField({ label, filter, onChange }: DateRangeFieldProps) {
  const { t } = useTranslation();
  const from = filter?.from ?? "";
  const to = filter?.to ?? "";

  const apply = (nextFrom: string, nextTo: string) => {
    if (nextFrom === "" && nextTo === "") {
      onChange(null);
      return;
    }
    onChange({
      kind: "date-range",
      ...(nextFrom === "" ? {} : { from: nextFrom }),
      ...(nextTo === "" ? {} : { to: nextTo }),
    });
  };

  return (
    <div>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="date"
          aria-label={t("dataTable.dateFrom", { column: label })}
          value={from}
          onChange={(event) => apply(event.target.value, to)}
          className={INPUT_CLASS}
        />
        <input
          type="date"
          aria-label={t("dataTable.dateTo", { column: label })}
          value={to}
          onChange={(event) => apply(from, event.target.value)}
          className={INPUT_CLASS}
        />
      </div>
    </div>
  );
}

interface FacetFieldProps<Row> {
  label: string;
  column: DataTableColumnDef<Row>;
  columns: readonly DataTableColumnDef<Row>[];
  rows: readonly Row[];
  filter: FilterModel;
  selected: string[];
  onChange: (filter: ColumnFilter | null) => void;
}

function FacetField<Row>({
  label,
  column,
  columns,
  rows,
  filter,
  selected,
  onChange,
}: FacetFieldProps<Row>) {
  const counts = useMemo(
    () => facetCounts([...rows], [...columns], filter, column.id),
    [rows, columns, filter, column.id]
  );

  return (
    <div>
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <ListBox
        aria-label={label}
        items={counts}
        selectionMode="multiple"
        escapeKeyBehavior="none"
        selectedKeys={selected}
        onSelectionChange={(keys) => {
          const values =
            keys === "all" ? counts.map((entry) => entry.value) : [...keys].map(String);
          onChange(values.length === 0 ? null : { kind: "facet", values });
        }}
        className="max-h-48 overflow-auto rounded-lg border border-border bg-background p-1 outline-none"
      >
        {(option) => (
          <ListBoxItem
            id={option.value}
            textValue={option.value}
            className="flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground outline-none data-focused:bg-muted data-selected:text-primary"
          >
            {({ isSelected }) => (
              <>
                <span
                  aria-hidden="true"
                  className={`flex size-4 shrink-0 items-center justify-center rounded border pointer-coarse:size-5 ${
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground bg-card"
                  }`}
                >
                  {isSelected ? <Check className="size-3" strokeWidth={3} /> : null}
                </span>
                <span className={`min-w-0 flex-1 truncate ${isSelected ? "font-medium" : ""}`}>
                  {option.value}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{option.count}</span>
              </>
            )}
          </ListBoxItem>
        )}
      </ListBox>
    </div>
  );
}
