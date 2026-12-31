import type { LucideIcon } from "lucide-react";
import type { ItemAction } from "@/components/ui";

interface BookMoveActionOptions {
  id: string;
  label: string;
  icon: LucideIcon;
  noneLabel: string;
  books: readonly { id: string; title: string }[];
  currentBookId: string | null;
  onMove: (bookId: string | null) => void;
}

export function bookMoveAction({
  id,
  label,
  icon,
  noneLabel,
  books,
  currentBookId,
  onMove,
}: BookMoveActionOptions): ItemAction {
  const children = [
    { id: null, label: noneLabel },
    ...books.map((book) => ({ id: book.id, label: book.title })),
    // command-exempt: submenu value (which Book the item is filed in)
  ].map((target) => ({
    id: `${id}:${target.id ?? "none"}`,
    label: target.label,
    isCurrent: currentBookId === target.id,
    onAction: () => {
      if (currentBookId === target.id) return;
      onMove(target.id);
    },
  }));
  return { id, label, icon, children };
}
