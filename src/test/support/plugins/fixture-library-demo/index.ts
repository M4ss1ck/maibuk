import type { PluginClient } from "@/plugin-sdk";

export interface LibraryDemoOptions {
  bookId: string;
  noteId: string;
  chapterTitle: string;
  checkpointLabel: string;
}

export interface LibraryDemoResult {
  chapterId: string;
  versionId: string | null;
}

export async function runLibraryDemo(
  client: PluginClient,
  options: LibraryDemoOptions
): Promise<LibraryDemoResult> {
  const { bookId, noteId, chapterTitle, checkpointLabel } = options;

  const { chapterId } = await client.library.chapters.create({
    bookId,
    title: chapterTitle,
    content: { text: "A Chapter the demo Plugin created." },
  });

  const chapters = await client.library.chapters.list({ bookId });
  const chapterIds = [
    chapterId,
    ...chapters.map((chapter) => chapter.id).filter((id) => id !== chapterId),
  ];
  await client.library.chapters.reorder({ bookId, chapterIds });

  await client.library.chapters.update({
    chapterId,
    title: `${chapterTitle}, revised`,
    chapterType: "prologue",
    status: "revised",
  });

  const { versionId } = await client.library.books.checkpoint({
    bookId,
    label: checkpointLabel,
  });

  await client.library.notes.delete({ noteId });

  return { chapterId, versionId };
}
