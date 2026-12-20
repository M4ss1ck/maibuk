import { IS_WEB, getDialog, getFileSystem } from "@/lib/platform";

export async function saveCsvFile(filename: string, csv: string): Promise<boolean> {
  const bytes = new TextEncoder().encode(csv);

  if (IS_WEB) {
    const fs = await getFileSystem();
    fs.downloadFile(filename, bytes, "text/csv");
    return true;
  }

  const dialog = await getDialog();
  const filePath = await dialog.save({
    defaultPath: filename,
    filters: [{ name: "CSV", extensions: ["csv"] }],
  });
  if (!filePath) return false;

  const fs = await getFileSystem();
  await fs.writeFile(filePath, bytes);
  return true;
}
