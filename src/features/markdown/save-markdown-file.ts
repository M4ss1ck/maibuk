import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";

export async function saveMarkdownFile(filename: string, markdown: string): Promise<boolean> {
  const bytes = new TextEncoder().encode(markdown);

  if (IS_WEB) {
    const fs = await getFileSystem();
    fs.downloadFile(filename, bytes, "text/markdown");
    return true;
  }

  const dialog = await getDialog();
  const filePath = await dialog.save({
    defaultPath: filename,
    filters: [{ name: "Markdown", extensions: ["md"] }],
  });
  if (!filePath) return false;

  const fs = await getFileSystem();
  await fs.writeFile(filePath, bytes);
  return true;
}
