import { createBookRow, updateBookWordCountRow } from "@/features/books/write";
import { createChapterRow, updateChapterRow } from "@/features/chapters/write";
import { useVersionStore } from "@/features/versions/store";

export const CHECKPOINT_BACKLOG = {
  book: "The Tide Tables",
  authorName: "Ada Marsh",
  chapter: "Tides",
  namedVersion: "Spring draft",
  autoCheckpoints: 40,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const words = (text: string): number => text.trim().split(/\s+/).length;

export async function checkpointBacklog(): Promise<void> {
  const realNow = Date.now;
  let clock = Date.UTC(2025, 0, 1, 12, 0, 0);
  Date.now = () => clock;

  try {
    const book = await createBookRow(
      { title: CHECKPOINT_BACKLOG.book, authorName: CHECKPOINT_BACKLOG.authorName },
      "local"
    );
    const chapter = await createChapterRow(
      { bookId: book.id, title: CHECKPOINT_BACKLOG.chapter },
      "local"
    );

    let total = 0;
    for (let day = 1; day <= CHECKPOINT_BACKLOG.autoCheckpoints; day++) {
      const text = `Tide table for day ${day}: high water at ${day % 12 || 12} past six.`;
      const saved = await updateChapterRow(chapter.id, { content: `<p>${text}</p>` }, "local");
      total = saved?.wordCount ?? words(text);
      await updateBookWordCountRow(book.id, total);
      await useVersionStore.getState().createVersion({ bookId: book.id, triggerType: "auto-idle" });
      clock += DAY_MS;
    }

    const named = `<p>Tide table for day ${CHECKPOINT_BACKLOG.autoCheckpoints + 1}: spring edition.</p>`;
    await updateChapterRow(chapter.id, { content: named }, "local");
    await useVersionStore.getState().createVersion({
      bookId: book.id,
      name: CHECKPOINT_BACKLOG.namedVersion,
      triggerType: "manual",
    });
  } finally {
    Date.now = realNow;
  }
}
