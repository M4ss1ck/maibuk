import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import type { DataTableBulkAction } from "./types";

const COMMAND_EXEMPT = "Data Table Commands land in the Commands ticket";

interface DataTableBulkBarProps {
  selectedCount: number;
  matchingCount: number;
  allMatchingSelected: boolean;
  offerSelectAllMatching: boolean;
  actions: readonly DataTableBulkAction[];
  onSelectAllMatching: () => void;
  onClearSelection: () => void;
  onAction: (action: DataTableBulkAction) => void;
}

export function DataTableBulkBar({
  selectedCount,
  matchingCount,
  allMatchingSelected,
  offerSelectAllMatching,
  actions,
  onSelectAllMatching,
  onClearSelection,
  onAction,
}: DataTableBulkBarProps) {
  const { t } = useTranslation();
  if (selectedCount === 0) return null;

  return (
    <section
      aria-label={t("dataTable.selectionBar")}
      className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
    >
      <span className="font-medium">{t("dataTable.selected", { count: selectedCount })}</span>
      {actions.map((action) => (
        <Button
          key={action.id}
          type="button"
          size="sm"
          variant={action.isDestructive ? "destructive" : "secondary"}
          data-command-exempt={COMMAND_EXEMPT}
          onClick={() => onAction(action)}
          className="pointer-coarse:min-h-10"
        >
          {action.label}
        </Button>
      ))}
      {allMatchingSelected ? (
        <span>{t("dataTable.allMatchingSelected", { count: selectedCount })}</span>
      ) : offerSelectAllMatching ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-command-exempt={COMMAND_EXEMPT}
          onClick={onSelectAllMatching}
          className="pointer-coarse:min-h-10"
        >
          {t("dataTable.selectAllMatching", { count: matchingCount })}
        </Button>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        data-command-exempt={COMMAND_EXEMPT}
        onClick={onClearSelection}
        className="pointer-coarse:min-h-10"
      >
        {t("dataTable.clearSelection")}
      </Button>
    </section>
  );
}
