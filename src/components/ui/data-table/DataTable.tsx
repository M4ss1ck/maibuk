import { type ComponentType, Suspense, lazy } from "react";
import type { DataTableProps } from "./types";

const LazyDataTableGrid = lazy(() => import("./DataTableGrid"));

export function DataTable<Row>(props: DataTableProps<Row>) {
  const DataTableGrid = LazyDataTableGrid as ComponentType<DataTableProps<Row>>;
  return (
    <Suspense fallback={<div className={props.className} aria-busy="true" />}>
      <DataTableGrid {...props} />
    </Suspense>
  );
}
