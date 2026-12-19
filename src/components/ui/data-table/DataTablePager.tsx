import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";

const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

interface DataTablePagerProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

export function DataTablePager({ page, pageCount, onPageChange }: DataTablePagerProps) {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t("dataTable.pagination")}
      className="mt-2 flex items-center justify-end gap-2 text-sm text-foreground"
    >
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-command-exempt={COMMAND_EXEMPT}
        aria-disabled={page <= 1}
        onClick={() => page > 1 && onPageChange(page - 1)}
        className="pointer-coarse:min-h-10 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {t("dataTable.pagerPrevious")}
      </Button>
      <span>{t("dataTable.pagerPage", { page, pages: pageCount })}</span>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-command-exempt={COMMAND_EXEMPT}
        aria-disabled={page >= pageCount}
        onClick={() => page < pageCount && onPageChange(page + 1)}
        className="pointer-coarse:min-h-10 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {t("dataTable.pagerNext")}
      </Button>
    </nav>
  );
}
