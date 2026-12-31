import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { GridList } from "react-aria-components/GridList";
import { Toolbar } from "react-aria-components/Toolbar";
import { useBookStore } from "@/features/books/store";
import { useSettingsStore } from "@/features/settings/store";
import { BookCard } from "@/components/project/BookCard";
import { BookSmallCard } from "@/components/project/BookSmallCard";
import { smallGridClass } from "@/components/gallery/small-grid";
import { LibraryLoadError } from "@/components/LibraryLoadError";
import { BookStatusFilter } from "@/components/project/BookStatusFilter";
import { countBooksByStatus, filterBooksByStatus } from "@/components/project/book-list-model";
import { NewBookDialog } from "@/components/project/NewBookDialog";
import { EpubImportDialog } from "@/components/import";
import { Button } from "@/components/ui/Button";
import { useTranslation } from "react-i18next";
import { AddIcon, MaibukLogo } from "@/components/icons";
import { Download, FileUp, ListFilter } from "lucide-react";
import { getDialog, getFileSystem, getWebDialog, IS_WEB } from "@/lib/platform";
import { displayNameFromPath } from "@/lib/platform/uri";
import { DOWNLOAD_PAGE } from "@/constants";
import { KeyboardShortcut, toast } from "@/components/ui";
import { isTypingEvent } from "@/lib/keyboard";
import { GalleryLayoutToggle } from "@/components/gallery/GalleryLayoutToggle";
import { useGalleryLayout } from "@/components/gallery/useGalleryLayout";
import { useGalleryFocus } from "@/components/gallery/useGalleryFocus";
import { BooksTable } from "@/components/project/BooksTable";
import { useShortcuts } from "@/lib/shortcuts";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { useCommandHint } from "@/lib/command-keys";
import { benchMarksEnabled } from "@/lib/bench-marks";
import { scanEpubForImport } from "@/features/import/epub-import-service";
import type { CompatibilityReport, ImportPreview } from "@/features/import";
import { BOOK_STATUSES, type Book, type BookStatus } from "@/features/books/types";
import { SortSelect } from "@/components/ui/SortSelect";
import { gallerySortOptions } from "@/components/gallery/gallery-sort-options";
import { BOOKS_SORTS, sortGallery, type BooksSort } from "@/features/gallery";
import type { CommandId } from "@/lib/shortcut-registry";

interface EpubImportState {
  bytes: Uint8Array;
  fileName: string;
  report: CompatibilityReport;
  preview: ImportPreview;
}

const BOOK_SORT_COMMANDS: readonly { id: CommandId; sort: BooksSort }[] = [
  { id: "bookList.sortOpened", sort: "opened-desc" },
  { id: "bookList.sortTitleAsc", sort: "title-asc" },
  { id: "bookList.sortTitleDesc", sort: "title-desc" },
  { id: "bookList.sortDateNewest", sort: "date-desc" },
  { id: "bookList.sortDateOldest", sort: "date-asc" },
  { id: "bookList.sortWordsDesc", sort: "words-desc" },
  { id: "bookList.sortWordsAsc", sort: "words-asc" },
  { id: "bookList.sortStatusAsc", sort: "status-asc" },
  { id: "bookList.sortStatusDesc", sort: "status-desc" },
];

let galleryFirstRenderMarked = false;

export function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const focusGalleryOnArrival =
    (location.state as { focusGallery?: boolean } | null)?.focusGallery === true;
  const startWritingRef = useRef<HTMLButtonElement>(null);
  const [isNewBookOpen, setIsNewBookOpen] = useState(false);
  const [epubImport, setEpubImport] = useState<EpubImportState | null>(null);
  const [isScanningEpub, setIsScanningEpub] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const statusFilter = useSettingsStore((state) => state.booksStatusFilter);
  const setStatusFilter = useSettingsStore((state) => state.setBooksStatusFilter);
  const newBookHint = useCommandHint("bookList.newBook");

  const { books, isLoading, error, loadBooks, updateBook } = useBookStore();
  const statusCounts = useMemo(() => countBooksByStatus(books), [books]);
  const language = useSettingsStore((state) => state.language);
  const sort = useSettingsStore((state) => state.booksSort);
  const setSort = useSettingsStore((state) => state.setBooksSort);
  const sortOptions = useMemo(() => gallerySortOptions(t, BOOKS_SORTS), [t]);
  const currentSortLabel = (sortOptions.find((option) => option.value === sort) ?? sortOptions[0])
    .label;
  const visibleBooks = useMemo(
    () =>
      sortGallery(filterBooksByStatus(books, statusFilter), sort, {
        language,
        read: {
          title: (book) => book.title,
          date: (book) => book.contentUpdatedAt.getTime(),
          words: (book) => book.wordCount,
          status: (book) => BOOK_STATUSES.indexOf(book.status),
        },
      }),
    [books, statusFilter, sort, language]
  );
  const collectionRef = useRef<HTMLDivElement>(null);
  const activatedBookIdsRef = useRef(new Set<string>());
  const visibleBookIds = useMemo(() => visibleBooks.map((book) => book.id), [visibleBooks]);
  const { layout: galleryLayout, setLayout: setGalleryLayout } = useGalleryLayout(
    "books",
    books.length > 0
  );
  const { changeSort, focusItem, currentItemId, onFocusCapture, tableHandleRef, tableMounted } =
    useGalleryFocus({
      containerRef: collectionRef,
      itemIds: visibleBookIds,
      layout: galleryLayout,
      sort,
      onSortChange: setSort,
    });
  const activateBook = useCallback(
    (bookId: string) => {
      if (activatedBookIdsRef.current.has(bookId)) return;
      activatedBookIdsRef.current.add(bookId);
      queueMicrotask(() => activatedBookIdsRef.current.delete(bookId));
      navigate(`/book/${bookId}`);
    },
    [navigate]
  );

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  const galleryContentShown =
    !(isLoading && books.length === 0) &&
    (galleryLayout !== "list" || visibleBooks.length === 0 || tableMounted);
  useEffect(() => {
    if (!galleryContentShown) return;
    if (!benchMarksEnabled()) return;
    if (galleryFirstRenderMarked) return;
    galleryFirstRenderMarked = true;
    if (typeof performance === "undefined" || typeof performance.mark !== "function") return;
    performance.mark("app.gallery.first-render");
  }, [galleryContentShown]);

  useEffect(() => {
    if (!focusGalleryOnArrival || isLoading) return;
    const firstBookId = visibleBooks[0]?.id;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body) {
        if (firstBookId) focusItem(firstBookId);
        else startWritingRef.current?.focus();
      }
      navigate(location.pathname, { replace: true, state: null });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusGalleryOnArrival, isLoading, visibleBooks, focusItem, navigate, location.pathname]);

  useBoundShortcutIds(["bookList.openSelected"], visibleBooks.length > 0);

  useShortcuts([
    ...BOOK_SORT_COMMANDS.map(({ id, sort: next }) => ({
      id,
      enabled: books.length > 0,
      onTrigger: () => changeSort(next),
    })),
    {
      id: "bookList.moveSelectionNext",
      preventDefault: false,
      onTrigger: (event) => {
        const activeBookId = currentItemId();
        const currentIndex = visibleBooks.findIndex((book) => book.id === activeBookId);
        const targetIndex =
          currentIndex < 0 ? 0 : Math.min(currentIndex + 1, visibleBooks.length - 1);
        const target = visibleBooks[targetIndex];
        if (target) focusItem(target.id);
        event?.preventDefault();
      },
      enabled: !isNewBookOpen && visibleBooks.length > 0,
    },
    {
      id: "bookList.moveSelectionPrevious",
      preventDefault: false,
      onTrigger: (event) => {
        const activeBookId = currentItemId();
        const currentIndex = visibleBooks.findIndex((book) => book.id === activeBookId);
        const targetIndex =
          currentIndex < 0 ? visibleBooks.length - 1 : Math.max(currentIndex - 1, 0);
        const target = visibleBooks[targetIndex];
        if (target) focusItem(target.id);
        event?.preventDefault();
      },
      enabled: !isNewBookOpen && visibleBooks.length > 0,
    },
    {
      id: "bookList.jumpBooks",
      onTrigger: (event) => {
        if (!event) return;
        const digit = /^Digit([1-9])$/.exec(event.code)?.[1] ?? event.key;
        const index = Number(digit) - 1;
        if (Number.isInteger(index) && index >= 0 && index < 9) {
          const target = visibleBooks[index];
          if (target) focusItem(target.id);
        }
      },
      enabled: !isNewBookOpen && visibleBooks.length > 0,
    },
    {
      id: "bookList.newBook",
      onTrigger: (event) => {
        if (event && isTypingEvent(event)) return;
        setIsNewBookOpen(true);
      },
      allowInInput: true,
    },
    {
      id: "bookList.importEpub",
      onTrigger: () => void handleImportEpub(),
    },
    {
      id: "bookList.downloadApp",
      enabled: IS_WEB,
      onTrigger: () => window.open(DOWNLOAD_PAGE, "_blank"),
    },
  ]);

  const handleBookCreated = (bookId: string) => {
    navigate(`/book/${bookId}`);
  };

  const handleStatusChange = useCallback(
    async (book: Book, status: BookStatus) => {
      await updateBook(book.id, { status });
      toast.success(
        status === "archived"
          ? t("books.archivedToast", { title: book.title })
          : book.status === "archived"
            ? t("books.restoredToast", { title: book.title })
            : t("books.statusChangedToast", {
                title: book.title,
                status: t(`common.${status}`),
              })
      );
    },
    [t, updateBook]
  );

  const handleImportEpub = async () => {
    if (isScanningEpub) return;
    setImportError(null);
    setIsScanningEpub(true);
    try {
      let file: { name: string; data: Uint8Array } | null = null;
      if (IS_WEB) {
        const dialog = await getWebDialog();
        file = await dialog.openWithData({
          filters: [{ name: "EPUB", extensions: ["epub"] }],
        });
      } else {
        const dialog = await getDialog();
        const path = await dialog.open({
          filters: [{ name: "EPUB", extensions: ["epub"] }],
        });
        if (path) {
          const fs = await getFileSystem();
          file = {
            name: displayNameFromPath(path, t("import.importedFile")),
            data: await fs.readFile(path),
          };
        }
      }

      if (!file) return;

      const scan = await scanEpubForImport(file.data);
      setEpubImport({
        bytes: file.data,
        fileName: file.name,
        report: scan.report,
        preview: scan.preview,
      });
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsScanningEpub(false);
    }
  };

  const handleBookImported = (bookId: string) => {
    navigate(`/book/${bookId}`);
  };

  if (isLoading && books.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">{t("books.loading")}</div>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-x-hidden overflow-y-auto">
      <div className="@container min-h-full p-4 sm:p-8">
        <div className="relative flex flex-col @min-[700px]:flex-row @min-[700px]:items-center justify-between gap-4 mb-6 @xl:mb-8">
          <h1
            data-route-heading
            className="flex min-h-11 min-w-0 items-center whitespace-nowrap pr-14 text-xl @xl:text-2xl font-semibold @min-[700px]:min-h-0 @min-[700px]:pr-0"
          >
            {t("books.title")}
          </h1>
          <Toolbar
            aria-label={t("books.actions")}
            className="flex flex-wrap items-center gap-1 @min-[700px]:gap-2"
          >
            {books.length > 0 && (
              <BookStatusFilter
                value={statusFilter}
                counts={statusCounts}
                onChange={setStatusFilter}
                compact
              />
            )}
            {books.length > 0 && (
              <SortSelect
                look="responsive"
                value={sort}
                options={sortOptions}
                onChange={changeSort}
                triggerLabel={t("books.sortTrigger", { sort: currentSortLabel })}
              />
            )}
            {books.length > 0 && (
              <GalleryLayoutToggle layout={galleryLayout} onChange={setGalleryLayout} />
            )}
            {IS_WEB && (
              <Button
                variant="secondary"
                onClick={() => window.open(DOWNLOAD_PAGE, "_blank")}
                className="absolute right-0 top-0 text-sm @min-[700px]:static pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                aria-label={t("nav.downloadApp")}
              >
                <Download className="w-5 h-5" />
                <span className="hidden @7xl:inline">{t("nav.downloadApp")}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={handleImportEpub}
              className={`text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${isScanningEpub ? "opacity-50 cursor-progress" : ""}`}
              aria-label={isScanningEpub ? t("import.scanning") : t("books.importEpub")}
              aria-disabled={isScanningEpub || undefined}
              data-tutorial="books.import"
            >
              <FileUp className="w-5 h-5" />
              <span className="hidden @min-[700px]:inline">
                {isScanningEpub ? t("import.scanning") : t("books.importEpub")}
              </span>
            </Button>
            <Button
              onClick={() => setIsNewBookOpen(true)}
              className="text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11"
              aria-label={t("books.newBook")}
              data-tutorial="books.new-book"
            >
              <AddIcon className="w-5 h-5" />
              <span className="hidden @min-[700px]:inline">{t("books.newBook")}</span>
              {newBookHint && (
                <span className="hidden @5xl:inline-flex">
                  <KeyboardShortcut shortcut={newBookHint.formatted} />
                </span>
              )}
            </Button>
          </Toolbar>
        </div>

        {books.length === 0 && error ? (
          <LibraryLoadError error={error} onRetry={() => void loadBooks()} />
        ) : books.length === 0 ? (
          <div className="empty-state-enter flex flex-col items-center justify-center py-20 sm:py-28 text-center">
            <div className="w-20 h-20 mb-8">
              <MaibukLogo className="w-full h-full text-primary opacity-70" />
            </div>
            <h3 className="text-2xl sm:text-3xl font-semibold mb-3 tracking-tight">
              {t("books.noBooks")}
            </h3>
            <p className="text-muted-foreground mb-8 max-w-sm leading-relaxed">
              {t("books.noBooksFull")}
            </p>
            <Button ref={startWritingRef} size="lg" onClick={() => setIsNewBookOpen(true)}>
              <AddIcon className="w-5 h-5" />
              {t("books.noBooksButton")}
            </Button>
          </div>
        ) : visibleBooks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-5 rounded-full bg-muted p-4 text-muted-foreground">
              <ListFilter className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-semibold tracking-tight">{t("books.noMatches")}</h3>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStatusFilter([...BOOK_STATUSES])}
              className="mt-5"
            >
              {t("books.showAllStatuses")}
            </Button>
          </div>
        ) : (
          <div data-tutorial="books.gallery" ref={collectionRef} onFocusCapture={onFocusCapture}>
            {galleryLayout === "list" ? (
              <div data-gallery-layout="list" data-focus-pane-entry="">
                <BooksTable
                  books={visibleBooks}
                  sort={sort}
                  onSortChange={changeSort}
                  onOpen={(book) => activateBook(book.id)}
                  onStatusChange={handleStatusChange}
                  handleRef={tableHandleRef}
                />
              </div>
            ) : (
              <GridList
                data-gallery-layout={galleryLayout}
                aria-label={t("books.collectionLabel")}
                data-focus-pane-entry=""
                items={visibleBooks}
                dependencies={[galleryLayout]}
                layout="grid"
                selectionMode="none"
                onAction={(key) => activateBook(String(key))}
                className={
                  galleryLayout === "small"
                    ? smallGridClass("books")
                    : "grid grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4 gap-6"
                }
              >
                {(book) => {
                  const index = visibleBooks.findIndex((candidate) => candidate.id === book.id);
                  const onPress = () => activateBook(book.id);
                  const onStatusChange = (status: BookStatus) =>
                    void handleStatusChange(book, status);
                  return galleryLayout === "small" ? (
                    <BookSmallCard
                      book={book}
                      index={index}
                      onPress={onPress}
                      onStatusChange={onStatusChange}
                    />
                  ) : (
                    <BookCard
                      book={book}
                      index={index}
                      onPress={onPress}
                      onStatusChange={onStatusChange}
                    />
                  );
                }}
              </GridList>
            )}
          </div>
        )}

        {books.length > 0 && (
          <p aria-live="polite" className="sr-only">
            {t("books.filterAnnouncement", { count: visibleBooks.length })}
          </p>
        )}
      </div>

      {importError && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md rounded-lg border border-destructive/30 bg-background px-4 py-3 text-sm text-destructive shadow-lg">
          {importError}
        </div>
      )}

      <NewBookDialog
        isOpen={isNewBookOpen}
        onClose={() => setIsNewBookOpen(false)}
        onSuccess={handleBookCreated}
      />
      {epubImport && (
        <EpubImportDialog
          isOpen={true}
          bytes={epubImport.bytes}
          fileName={epubImport.fileName}
          report={epubImport.report}
          preview={epubImport.preview}
          onClose={() => setEpubImport(null)}
          onImported={handleBookImported}
        />
      )}
    </div>
  );
}
