import { Pin } from "lucide-react";
import type { DataTableColumnDef } from "@/components/ui/data-table/types";

const DATE_WIDTH = 84;

interface NarrowDateColumnOptions<Row> {
  header: string;
  value: (row: Row) => number;
  text: (row: Row) => string;
  fullDate: (row: Row) => string;
  width?: number;
}

export function narrowDateColumn<Row>({
  header,
  value,
  text,
  fullDate,
  width = DATE_WIDTH,
}: NarrowDateColumnOptions<Row>): DataTableColumnDef<Row> {
  return {
    id: "date",
    kind: "date",
    header,
    value,
    width,
    align: "end",
    cell: (row) => (
      <span className="block truncate text-xs text-muted-foreground" title={fullDate(row)}>
        {text(row)}
      </span>
    ),
  };
}

interface NarrowTitleProps {
  title: string;
  pinned: boolean;
  secondLine: string;
}

export function NarrowTitle({ title, pinned, secondLine }: NarrowTitleProps) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium text-foreground">{title}</span>
        {pinned && <Pin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
      </div>
      {secondLine === "" ? null : (
        <span className="mt-0.5 truncate text-xs leading-4 text-muted-foreground">
          {secondLine}
        </span>
      )}
    </div>
  );
}
