import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Select, Tooltip } from "@/components/ui";
import type { DataTablePageSizeOption } from "./types";

const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

interface PagerButtonProps {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

function PagerButton({ label, disabled, onClick, children }: PagerButtonProps) {
  return (
    <Tooltip content={label}>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-command-exempt={COMMAND_EXEMPT}
        aria-label={label}
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) onClick();
        }}
        className="h-8 w-8 px-0 pointer-coarse:min-h-10 pointer-coarse:min-w-10 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {children}
      </Button>
    </Tooltip>
  );
}

interface DataTablePagerProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  pageSize?: number;
  pageSizeLabel?: string;
  pageSizeOptions?: readonly DataTablePageSizeOption[];
  onPageSizeChange?: (pageSize: number) => void;
}

export function DataTablePager({
  page,
  pageCount,
  onPageChange,
  pageSize,
  pageSizeLabel,
  pageSizeOptions,
  onPageSizeChange,
}: DataTablePagerProps) {
  const { t } = useTranslation();
  const showsPageSize =
    pageSize !== undefined &&
    pageSizeLabel !== undefined &&
    pageSizeOptions !== undefined &&
    onPageSizeChange !== undefined;
  return (
    <div className="@container mt-2 flex flex-nowrap items-center justify-between gap-2 text-sm text-foreground">
      {showsPageSize ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden truncate @[26rem]:inline">{pageSizeLabel}</span>
          <Select
            ariaLabel={pageSizeLabel}
            value={pageSize}
            onChange={onPageSizeChange}
            options={[...pageSizeOptions]}
            minWidth="none"
            className="w-20 shrink-0"
          />
        </div>
      ) : null}
      <nav
        aria-label={t("dataTable.pagination")}
        className="ml-auto flex shrink-0 items-center gap-0.5 @[24rem]:gap-1"
      >
        <span className="sr-only px-1 whitespace-nowrap @[24rem]:not-sr-only">
          {t("dataTable.pagerPage", { page, pages: pageCount })}
        </span>
        <span aria-hidden="true" className="px-1 whitespace-nowrap tabular-nums @[24rem]:hidden">
          {page}/{pageCount}
        </span>
        <PagerButton
          label={t("dataTable.pagerFirst")}
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
        </PagerButton>
        <PagerButton
          label={t("dataTable.pagerPrevious")}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </PagerButton>
        <PagerButton
          label={t("dataTable.pagerNext")}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </PagerButton>
        <PagerButton
          label={t("dataTable.pagerLast")}
          disabled={page >= pageCount}
          onClick={() => onPageChange(pageCount)}
        >
          <ChevronsRight className="h-4 w-4" aria-hidden="true" />
        </PagerButton>
      </nav>
    </div>
  );
}
