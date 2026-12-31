import { useRef, useState } from "react";
import type { Book } from "@/features/books/types";
import { useItemCommands } from "@/hooks/useItemCommands";
import { useItemContextMenu } from "@/hooks/useItemContextMenu";
import { usePluginItemMenuActions } from "@/hooks/usePluginItemMenuActions";

export type BookStatusAnchor = "corner" | "pill";

export function useBookItemControls(book: Book) {
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [statusAnchor, setStatusAnchor] = useState<BookStatusAnchor>("corner");
  const cornerRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const openStatus = (anchor: BookStatusAnchor) => {
    setStatusAnchor(anchor);
    setIsStatusOpen(true);
  };
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const buildPluginActions = usePluginItemMenuActions("book");
  const actions = buildPluginActions({ kind: "book", id: book.id });
  const hasActions = actions.length > 0;
  const cardRef = useRef<HTMLDivElement>(null);
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: () => setIsMenuOpen(true),
    isDisabled: !hasActions,
  });
  useItemCommands(cardRef, actions);

  return {
    cardRef,
    cornerRef,
    pillRef,
    menuAnchorRef,
    itemProps,
    setOwnerRef,
    actions,
    hasActions,
    isMenuOpen,
    setIsMenuOpen,
    isStatusOpen,
    setIsStatusOpen,
    statusAnchor,
    openStatus,
    statusTriggerRef: statusAnchor === "pill" ? pillRef : cornerRef,
    statusPlacement: statusAnchor === "pill" ? ("bottom start" as const) : ("bottom end" as const),
  };
}
