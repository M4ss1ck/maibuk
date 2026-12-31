import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Copy, Pencil, Pin, PinOff, Plus, Presentation, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { GridList, GridListItem } from "react-aria-components/GridList";
import { NewPresentationDialog } from "@/components/presentations/NewPresentationDialog";
import { PresentationCard } from "@/components/presentations/PresentationCard";
import { PresentationSmallCard } from "@/components/presentations/PresentationSmallCard";
import { smallGridClass } from "@/components/gallery/small-grid";
import { PresentationsTable } from "@/components/presentations/PresentationsTable";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { ItemAction } from "@/components/ui";
import { useGalleryFocus } from "@/components/gallery/useGalleryFocus";
import { useBookStore } from "@/features/books/store";
import { usePresentationStore } from "@/features/presentations/store";
import type { PresentationSummary } from "@/features/presentations/write";
import { GalleryLayoutToggle } from "@/components/gallery/GalleryLayoutToggle";
import { useGalleryLayout } from "@/components/gallery/useGalleryLayout";
import { useShortcuts } from "@/lib/shortcuts";
import type { CommandId } from "@/lib/shortcut-registry";
import { SortSelect } from "@/components/ui/SortSelect";
import { gallerySortOptions } from "@/components/gallery/gallery-sort-options";
import { PRESENTATIONS_SORTS, sortGallery, type PresentationsSort } from "@/features/gallery";
import { useSettingsStore } from "@/features/settings/store";

const PRESENTATION_SORT_COMMANDS: readonly { id: CommandId; sort: PresentationsSort }[] = [
  { id: "presentations.sortTitleAsc", sort: "title-asc" },
  { id: "presentations.sortTitleDesc", sort: "title-desc" },
  { id: "presentations.sortDateNewest", sort: "date-desc" },
  { id: "presentations.sortDateOldest", sort: "date-asc" },
  { id: "presentations.sortSlidesDesc", sort: "slides-desc" },
  { id: "presentations.sortSlidesAsc", sort: "slides-asc" },
  { id: "presentations.sortBookAsc", sort: "book-asc" },
  { id: "presentations.sortBookDesc", sort: "book-desc" },
];

export function PresentationGallery() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const store = usePresentationStore();
  const { presentations, loadPresentations } = store;
  const books = useBookStore((state) => state.books);
  const loadBooks = useBookStore((state) => state.loadBooks);
  const language = useSettingsStore((state) => state.language);
  const sort = useSettingsStore((state) => state.presentationsSort);
  const setSort = useSettingsStore((state) => state.setPresentationsSort);
  const sortOptions = useMemo(() => gallerySortOptions(t, PRESENTATIONS_SORTS), [t]);
  const currentSortLabel = (sortOptions.find((option) => option.value === sort) ?? sortOptions[0])
    .label;
  const bookTitleById = useMemo(() => new Map(books.map((book) => [book.id, book.title])), [books]);
  const sortedPresentations = useMemo(
    () =>
      sortGallery(presentations, sort, {
        language,
        read: {
          title: (presentation) => presentation.title,
          date: (presentation) => presentation.updatedAt,
          slides: (presentation) => presentation.slideCount,
          book: (presentation) =>
            presentation.bookId ? (bookTitleById.get(presentation.bookId) ?? null) : null,
        },
        isPinned: (presentation) => presentation.pinned,
      }),
    [presentations, sort, language, bookTitleById]
  );
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<PresentationSummary | null>(null);
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState<PresentationSummary | null>(null);
  const renameFormId = useId();
  const gridAreaRef = useRef<HTMLDivElement>(null);
  const newPresentationButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void loadPresentations();
    void loadBooks();
  }, [loadPresentations, loadBooks]);

  const { layout: galleryLayout, setLayout: setGalleryLayout } = useGalleryLayout(
    "presentations",
    presentations.length > 0
  );

  const itemIds = useMemo(() => sortedPresentations.map((item) => item.id), [sortedPresentations]);
  const { changeSort, rememberItem, forgetItem, rememberedTarget, onFocusCapture, tableHandleRef } =
    useGalleryFocus({
      containerRef: gridAreaRef,
      itemIds,
      layout: galleryLayout,
      sort,
      onSortChange: setSort,
    });

  useShortcuts([
    { id: "presentations.newPresentation", onTrigger: () => setCreating(true) },
    ...PRESENTATION_SORT_COMMANDS.map(({ id, sort: next }) => ({
      id,
      enabled: presentations.length > 0,
      onTrigger: () => changeSort(next),
    })),
  ]);

  const presentationActions = (presentation: PresentationSummary): ItemAction[] => [
    {
      id: "pin",
      label: presentation.pinned ? t("presentations.unpin") : t("presentations.pin"),
      icon: presentation.pinned ? PinOff : Pin,
      commandId: "presentationItem.togglePinned",
      onAction: () => void store.setPinned(presentation.id, !presentation.pinned),
    },
    {
      id: "rename",
      label: t("presentations.rename"),
      icon: Pencil,
      commandId: "presentationItem.rename",
      onAction: () => {
        rememberItem(presentation.id);
        setDraft(presentation.title);
        setRenaming(presentation);
      },
    },
    {
      id: "duplicate",
      label: t("presentations.duplicate"),
      icon: Copy,
      commandId: "presentationItem.duplicate",
      onAction: () =>
        void store.duplicatePresentation(
          presentation.id,
          t("presentations.copyOf", {
            title: presentation.title || t("presentations.untitled"),
          })
        ),
    },
    {
      id: "delete",
      label: t("presentations.delete"),
      icon: Trash2,
      isDestructive: true,
      commandId: "presentationItem.delete",
      onAction: () => {
        rememberItem(presentation.id);
        setDeleting(presentation);
      },
    },
  ];

  const confirmDelete = async () => {
    if (deleting) await store.deletePresentation(deleting.id);
    setDeleting(null);
  };

  const newButton = (
    <Button
      ref={newPresentationButtonRef}
      onClick={() => setCreating(true)}
      aria-label={t("presentations.newPresentation")}
    >
      <Plus className="size-5" aria-hidden="true" />
      <span className="@min-[700px]:hidden">{t("presentations.newShort")}</span>
      <span className="hidden @min-[700px]:inline">{t("presentations.newPresentation")}</span>
    </Button>
  );

  return (
    <div className="@container h-full overflow-auto p-4 sm:p-8">
      <div className="mb-6 flex flex-col gap-4 @min-[700px]:flex-row @min-[700px]:items-center @min-[700px]:justify-between sm:mb-8">
        <h1 data-route-heading className="text-xl font-semibold tracking-tight sm:text-2xl">
          {t("presentations.title")}
        </h1>
        <div className="flex items-center gap-1 whitespace-nowrap @min-[700px]:gap-2">
          {presentations.length > 0 && (
            <SortSelect
              look="responsive"
              value={sort}
              options={sortOptions}
              onChange={setSort}
              triggerLabel={t("presentations.sortTrigger", { sort: currentSortLabel })}
            />
          )}
          {presentations.length > 0 && (
            <GalleryLayoutToggle layout={galleryLayout} onChange={setGalleryLayout} />
          )}
          {newButton}
        </div>
      </div>

      {store.error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {t("presentations.loadFailed")}
        </p>
      )}

      {presentations.length === 0 ? (
        <div className="empty-state-enter flex flex-col items-center justify-center py-24 text-center">
          <Presentation className="mb-6 size-16 text-primary opacity-70" aria-hidden="true" />
          <h2 className="text-2xl font-semibold">{t("presentations.empty")}</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            {t("presentations.emptyDescription")}
          </p>
        </div>
      ) : (
        <div ref={gridAreaRef} onFocusCapture={onFocusCapture}>
          {galleryLayout === "list" ? (
            <div data-gallery-layout="list" data-focus-pane-entry="">
              <PresentationsTable
                presentations={sortedPresentations}
                books={books}
                sort={sort}
                onSortChange={changeSort}
                onOpen={(presentation) => navigate(`/presentations/${presentation.id}`)}
                onAttach={(id, bookId) => void store.attachBook(id, bookId)}
                presentationActions={presentationActions}
                handleRef={tableHandleRef}
              />
            </div>
          ) : (
            <GridList
              data-gallery-layout={galleryLayout}
              aria-label={t("presentations.collectionLabel")}
              data-focus-pane-entry=""
              items={sortedPresentations}
              dependencies={[galleryLayout]}
              layout="grid"
              selectionMode="none"
              onAction={(key) => navigate(`/presentations/${key}`)}
              className={
                galleryLayout === "small"
                  ? smallGridClass("presentations")
                  : "grid grid-cols-1 gap-4 @sm:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4"
              }
            >
              {(presentation) =>
                galleryLayout === "small" ? (
                  <PresentationSmallCard
                    presentation={presentation}
                    books={books}
                    actions={presentationActions(presentation)}
                    onOpen={() => navigate(`/presentations/${presentation.id}`)}
                    onAttach={(bookId) => void store.attachBook(presentation.id, bookId)}
                  />
                ) : (
                  <GridListItem
                    id={presentation.id}
                    textValue={presentation.title || t("presentations.untitled")}
                    className="cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <PresentationCard
                      presentation={presentation}
                      books={books}
                      onRename={() => {
                        forgetItem();
                        setDraft(presentation.title);
                        setRenaming(presentation);
                      }}
                      onDelete={() => {
                        forgetItem();
                        setDeleting(presentation);
                      }}
                      onDuplicate={() =>
                        void store.duplicatePresentation(
                          presentation.id,
                          t("presentations.copyOf", {
                            title: presentation.title || t("presentations.untitled"),
                          })
                        )
                      }
                      onTogglePinned={() =>
                        void store.setPinned(presentation.id, !presentation.pinned)
                      }
                      onAttach={(bookId) => void store.attachBook(presentation.id, bookId)}
                    />
                  </GridListItem>
                )
              }
            </GridList>
          )}
        </div>
      )}

      <NewPresentationDialog
        isOpen={creating}
        onClose={() => setCreating(false)}
        onCreate={async (input) => {
          const id = await store.createPresentation(input);
          setCreating(false);
          navigate(`/presentations/${id}`);
        }}
      />

      <Modal
        isOpen={renaming !== null}
        onClose={() => setRenaming(null)}
        title={t("presentations.rename")}
        restoreFocusTarget={() => rememberedTarget(newPresentationButtonRef.current)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" form={renameFormId}>
              {t("common.save")}
            </Button>
          </div>
        }
      >
        <form
          id={renameFormId}
          onSubmit={(event) => {
            event.preventDefault();
            if (renaming) void store.renamePresentation(renaming.id, draft.trim());
            setRenaming(null);
          }}
        >
          <Input
            autoFocus
            label={t("presentations.name")}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
      </Modal>

      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t("presentations.delete")}
        role="alertdialog"
        restoreFocusTarget={() => rememberedTarget(newPresentationButtonRef.current)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()}>
              {t("presentations.delete")}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          {t("presentations.deleteConfirm", {
            title: deleting?.title || t("presentations.untitled"),
          })}
        </p>
      </Modal>
    </div>
  );
}
