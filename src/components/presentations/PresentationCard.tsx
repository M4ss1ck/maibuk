import type { ReactNode } from "react";
import { BookOpen, Copy, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SlideImage } from "@/components/presentations/SlideImage";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import type { PresentationSummary } from "@/features/presentations/write";
import { keepRowFromActing } from "@/lib/arrow-navigation";

export interface PresentationCardProps {
  presentation: PresentationSummary;
  books: readonly { id: string; title: string }[];
  onRename: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onTogglePinned: () => void;
  onAttach: (bookId: string | null) => void;
}

export function PresentationCard({
  presentation,
  books,
  onRename,
  onDelete,
  onDuplicate,
  onTogglePinned,
  onAttach,
}: PresentationCardProps) {
  const { t } = useTranslation();
  const title = presentation.title || t("presentations.untitled");
  const book = books.find((candidate) => candidate.id === presentation.bookId);

  const action = (label: string, icon: ReactNode, onPress: () => void) => (
    <Button
      variant="ghost"
      size="sm"
      aria-label={label}
      onKeyDown={keepRowFromActing}
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
    >
      {icon}
    </Button>
  );

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-sm transition-shadow hover:shadow-lg">
      <div className="flex aspect-video items-center justify-center overflow-hidden rounded bg-muted">
        {presentation.cover && (
          <SlideImage scene={presentation.cover} className="max-h-full max-w-full" />
        )}
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-medium">{title}</h2>
            {presentation.pinned && (
              <Pin className="size-4 shrink-0 text-primary" aria-hidden="true" />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("presentations.slideCount", { count: presentation.slideCount })}
          </p>
          {book && (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <BookOpen className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{book.title}</span>
            </p>
          )}
        </div>
      </div>
      {books.length > 0 && (
        <span onKeyDown={keepRowFromActing} onClick={(event) => event.stopPropagation()}>
          <Select
            variant="chip-inline"
            ariaLabel={t("presentations.bookFor", { title })}
            value={book?.id ?? ""}
            onChange={(id) => onAttach(id === "" ? null : id)}
            options={[
              { value: "", label: t("presentations.noBook") },
              ...books.map((candidate) => ({ value: candidate.id, label: candidate.title })),
            ]}
          />
        </span>
      )}
      <div className="flex justify-end gap-1 border-t border-border pt-2">
        {action(
          t(presentation.pinned ? "presentations.unpin" : "presentations.pin"),
          presentation.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />,
          onTogglePinned
        )}
        {action(t("presentations.rename"), <Pencil className="size-4" />, onRename)}
        {action(t("presentations.duplicate"), <Copy className="size-4" />, onDuplicate)}
        {action(t("presentations.delete"), <Trash2 className="size-4" />, onDelete)}
      </div>
    </article>
  );
}
