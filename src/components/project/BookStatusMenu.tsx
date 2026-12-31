import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, ListBox, ListBoxItem, Popover } from "react-aria-components";
import { Archive, Check, CircleCheck, Loader, PencilLine } from "lucide-react";
import { BOOK_STATUSES, type BookStatus } from "@/features/books/types";

export const bookStatusIcons = {
  draft: PencilLine,
  "in-progress": Loader,
  completed: CircleCheck,
  archived: Archive,
};

export const bookStatusTextColors = {
  draft: "text-status-draft-text",
  "in-progress": "text-status-progress-text",
  completed: "text-status-complete-text",
  archived: "text-status-archived-text",
};

export const bookStatusColors = {
  draft: "bg-status-draft-bg text-status-draft-text",
  "in-progress": "bg-status-progress-bg text-status-progress-text",
  completed: "bg-status-complete-bg text-status-complete-text",
  archived: "bg-status-archived-bg text-status-archived-text",
};

interface BookStatusMenuProps {
  title: string;
  status: BookStatus;
  triggerRef: RefObject<Element | null>;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  placement: "bottom end" | "bottom start";
  onStatusChange: (status: BookStatus) => void;
}

export function BookStatusMenu({
  title,
  status,
  triggerRef,
  isOpen,
  onOpenChange,
  placement,
  onStatusChange,
}: BookStatusMenuProps) {
  const { t } = useTranslation();
  const label = t("books.changeStatus", { title });
  return (
    <Popover
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement={placement}
      className="z-50 mt-1 w-44 overflow-auto rounded-lg border border-border bg-background shadow-lg focus:outline-none"
    >
      <Dialog aria-label={label} className="outline-none">
        <ListBox
          autoFocus
          aria-label={label}
          items={BOOK_STATUSES.map((option) => ({
            status: option,
            label: t(`common.${option}`),
          }))}
          selectionMode="single"
          escapeKeyBehavior="none"
          selectedKeys={[status]}
          onSelectionChange={(keys) => {
            const next = [...keys][0] as BookStatus | undefined;
            if (next && next !== status) onStatusChange(next);
            onOpenChange(false);
          }}
          className="outline-none"
        >
          {(option) => (
            <ListBoxItem
              id={option.status}
              textValue={option.label}
              className="relative flex cursor-pointer select-none items-center gap-2 px-3 py-1.5 text-sm text-foreground outline-none data-focused:bg-muted data-selected:text-primary"
            >
              {({ isSelected }) => (
                <>
                  <Check
                    className={`h-3.5 w-3.5 shrink-0 ${isSelected ? "opacity-100" : "opacity-0"}`}
                  />
                  <span className={`flex-1 truncate ${isSelected ? "font-medium" : "font-normal"}`}>
                    {option.label}
                  </span>
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Dialog>
    </Popover>
  );
}
