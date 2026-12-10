import { PDF_FONT_CATALOG, pdfFontFor } from "@/features/pdf-fonts/catalog";
import { isPdfFontInstalled, readInstalledPdfFont } from "@/features/pdf-fonts/install";
import { getPdfFontFiles } from "@/lib/platform";
import { PluginApiError } from "@/plugin-sdk/protocol";

export interface PluginPdfFont {
  id: string;
  family: string;
}

export async function listPluginPdfFonts(): Promise<PluginPdfFont[]> {
  const files = await getPdfFontFiles();
  const fonts: PluginPdfFont[] = [];
  for (const font of PDF_FONT_CATALOG) {
    if (await isPdfFontInstalled(font, files)) fonts.push({ id: font.id, family: font.family });
  }
  return fonts;
}

export async function readPluginPdfFont(id: string): Promise<Uint8Array> {
  const font = pdfFontFor(id);
  if (font === undefined) throw pdfFontNotInstalled(id);
  const data = await readInstalledPdfFont(font, await getPdfFontFiles());
  if (data === null) throw pdfFontNotInstalled(id);
  return data.regular;
}

function pdfFontNotInstalled(id: string): PluginApiError {
  return new PluginApiError({ code: "invalid-params", message: `PDF Font ${id} is not installed` });
}
