import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSlideNames } from "@/components/presentations/useSlideNames";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useBookStore } from "@/features/books/store";
import { createFromBook } from "@/features/presentations/fromBook";
import { createPresentationDoc, createSlide } from "@/features/presentations/slides";
import { createFromTemplate, PRESENTATION_TEMPLATES } from "@/features/presentations/templates";
import { DEFAULT_THEME_ID, PRESENTATION_THEMES } from "@/features/presentations/themes";
import type { CreatePresentationInput } from "@/features/presentations/store";
import { SLIDE_SIZES, type SlideSize } from "@/features/presentations/types";
import { listSourceChapters, type SourceChapterRow } from "@/features/presentations/write";

type Source = "blank" | "template" | "book";

export interface NewPresentationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: CreatePresentationInput) => Promise<void>;
}

export function NewPresentationDialog({ isOpen, onClose, onCreate }: NewPresentationDialogProps) {
  const { t } = useTranslation();
  const names = useSlideNames();
  const books = useBookStore((state) => state.books);
  const formId = useId();
  const [title, setTitle] = useState("");
  const [source, setSource] = useState<Source>("blank");
  const [size, setSize] = useState<SlideSize>("16:9");
  const [themeId, setThemeId] = useState<string>(DEFAULT_THEME_ID);
  const [templateId, setTemplateId] = useState(PRESENTATION_TEMPLATES[0].id);
  const [bookId, setBookId] = useState("");
  const [chapters, setChapters] = useState<SourceChapterRow[]>([]);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const book = books.find((candidate) => candidate.id === bookId) ?? books[0];
  const selectedBookId = source === "book" ? (book?.id ?? "") : "";

  useEffect(() => {
    if (!isOpen) return;
    setTitle("");
    setSource("blank");
    setExcluded(new Set());
    setBusy(false);
  }, [isOpen]);

  useEffect(() => {
    setChapters([]);
    setExcluded(new Set());
    if (selectedBookId === "") return;
    let stale = false;
    void listSourceChapters(selectedBookId).then((rows) => {
      if (!stale) setChapters(rows);
    });
    return () => {
      stale = true;
    };
  }, [selectedBookId]);

  const submit = async () => {
    if (busy || (source === "book" && !book)) return;
    setBusy(true);
    const template =
      PRESENTATION_TEMPLATES.find((entry) => entry.id === templateId) ?? PRESENTATION_TEMPLATES[0];
    const doc =
      source === "template"
        ? createFromTemplate(template, size, names)
        : source === "book" && book
          ? createFromBook(
              book,
              chapters.filter((chapter) => !excluded.has(chapter.id)),
              themeId,
              size,
              names
            )
          : createPresentationDoc(themeId, size, [createSlide("title", themeId, size, names)]);
    const fallback = source === "book" && book ? book.title : "";
    try {
      await onCreate({
        title: title.trim() || fallback,
        bookId: source === "book" && book ? book.id : null,
        doc,
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleChapter = (id: string, included: boolean) => {
    const next = new Set(excluded);
    if (included) next.delete(id);
    else next.add(id);
    setExcluded(next);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("presentations.newPresentation")}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={busy || (source === "book" && !book)}>
            {t("presentations.create")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Input
          autoFocus
          label={t("presentations.name")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Select
          ariaLabel={t("presentations.source")}
          value={source}
          onChange={setSource}
          options={[
            { value: "blank", label: t("presentations.sources.blank") },
            { value: "template", label: t("presentations.sources.template") },
            ...(books.length > 0
              ? [{ value: "book" as const, label: t("presentations.sources.book") }]
              : []),
          ]}
        />
        {source === "template" ? (
          <Select
            ariaLabel={t("presentations.template")}
            value={templateId}
            onChange={setTemplateId}
            options={PRESENTATION_TEMPLATES.map((entry) => ({
              value: entry.id,
              label: t(`presentations.templates.${entry.id}`),
            }))}
          />
        ) : (
          <Select
            ariaLabel={t("presentations.theme")}
            value={themeId}
            onChange={setThemeId}
            options={PRESENTATION_THEMES.map((theme) => ({
              value: theme.id,
              label: t(`presentations.themes.${theme.id}`),
            }))}
          />
        )}
        <Select
          ariaLabel={t("presentations.slideSize")}
          value={size}
          onChange={setSize}
          options={(Object.keys(SLIDE_SIZES) as SlideSize[]).map((value) => ({
            value,
            label: value,
          }))}
        />
        {source === "book" && book && (
          <>
            <Select
              ariaLabel={t("presentations.book")}
              value={book.id}
              onChange={setBookId}
              options={books.map((entry) => ({ value: entry.id, label: entry.title }))}
            />
            <fieldset className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              <legend className="mb-2 text-sm font-medium">{t("presentations.chapters")}</legend>
              {chapters.map((chapter) => (
                <div key={chapter.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    label={chapter.title}
                    checked={!excluded.has(chapter.id)}
                    onChange={(included) => toggleChapter(chapter.id, included)}
                  />
                  <span aria-hidden="true">{chapter.title}</span>
                </div>
              ))}
            </fieldset>
          </>
        )}
      </form>
    </Modal>
  );
}
