export async function ensureFontsLoaded(families: string[]): Promise<void> {
  const fonts = (globalThis as { document?: { fonts?: FontFaceSet } }).document?.fonts;
  if (!fonts) return;
  const specs = ["16px", "bold 16px", "italic 16px"];
  await Promise.all(
    families.flatMap((family) =>
      specs.map((spec) => fonts.load(`${spec} "${family}"`).catch(() => undefined))
    )
  );
  await fonts.ready;
}
