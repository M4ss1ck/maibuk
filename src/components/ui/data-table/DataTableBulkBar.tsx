import { useEffect, useRef, useState } from "react";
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
  const [pending, setPending] = useState<DataTableBulkAction | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const actionButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const restoreActionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (pending !== null) {
      confirmRef.current?.focus();
      return;
    }
    const actionId = restoreActionIdRef.current;
    if (actionId === null) return;
    restoreActionIdRef.current = null;
    actionButtonRefs.current.get(actionId)?.focus();
  }, [pending]);

  if (selectedCount === 0) return null;

  const handleActionClick = (action: DataTableBulkAction) => {
    if (!action.isDestructive) {
      onAction(action);
      return;
    }
    restoreActionIdRef.current = action.id;
    setPending(action);
  };

  const handleConfirm = () => {
    if (pending === null) return;
    const action = pending;
    restoreActionIdRef.current = null;
    setPending(null);
    onAction(action);
  };

  const confirmCount = allMatchingSelected ? matchingCount : selectedCount;

  return (
    <section
      aria-label={t("dataTable.selectionBar")}
      className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
      onKeyDown={(event) => {
        if (pending !== null && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setPending(null);
        }
      }}
    >
      <span className="font-medium">{t("dataTable.selected", { count: selectedCount })}</span>
      {pending === null ? (
        <>
          {actions.map((action) => (
            <Button
              key={action.id}
              ref={(node) => {
                if (node === null) actionButtonRefs.current.delete(action.id);
                else actionButtonRefs.current.set(action.id, node);
              }}
              type="button"
              size="sm"
              variant={action.isDestructive ? "destructive" : "secondary"}
              data-command-exempt={COMMAND_EXEMPT}
              onClick={() => handleActionClick(action)}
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
        </>
      ) : (
        <>
          <span>{t("dataTable.confirmBulk", { action: pending.label, count: confirmCount })}</span>
          <Button
            ref={confirmRef}
            type="button"
            size="sm"
            variant="destructive"
            data-command-exempt={COMMAND_EXEMPT}
            onClick={handleConfirm}
            className="pointer-coarse:min-h-10"
          >
            {t("dataTable.confirm")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-command-exempt={COMMAND_EXEMPT}
            onClick={() => setPending(null)}
            className="pointer-coarse:min-h-10"
          >
            {t("dataTable.cancel")}
          </Button>
        </>
      )}
    </section>
  );
}
