import changelog from "/CHANGELOG.md?raw";
import { releaseNotesFile } from "@/features/releases/release-notes-parity";
import { parseChangelog, type ReleaseNotes } from "@/features/releases/release-notes";

export const BUNDLED_RELEASES: readonly ReleaseNotes[] = parseChangelog(changelog).releases;

const LOCALIZED_CHANGELOGS = import.meta.glob("/CHANGELOG.*.md", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

const LOCALIZED_FILE = /^\/CHANGELOG\.([^./]+)\.md$/;

function loadersByLocale(): Map<string, () => Promise<string>> {
  const loaders = new Map<string, () => Promise<string>>();
  for (const [path, load] of Object.entries(LOCALIZED_CHANGELOGS)) {
    const locale = LOCALIZED_FILE.exec(path)?.[1];
    if (locale && path.slice(1) === releaseNotesFile(locale)) {
      loaders.set(locale.toLowerCase(), load);
    }
  }
  return loaders;
}

const LOADERS = loadersByLocale();
const PARSED = new Map<string, readonly ReleaseNotes[]>();

export function releaseNotesLanguage(language: string | undefined): string {
  return (language ?? "").split("-")[0].trim().toLowerCase();
}

export function cachedBundledReleaseNotes(language: string): readonly ReleaseNotes[] | undefined {
  const locale = releaseNotesLanguage(language);
  if (locale === "en" || !LOADERS.has(locale)) return BUNDLED_RELEASES;
  return PARSED.get(locale);
}

export async function loadBundledReleaseNotes(language: string): Promise<readonly ReleaseNotes[]> {
  const locale = releaseNotesLanguage(language);
  const load = locale === "en" ? undefined : LOADERS.get(locale);
  if (!load) return BUNDLED_RELEASES;
  const parsed = PARSED.get(locale);
  if (parsed) return parsed;
  try {
    const releases = parseChangelog(await load()).releases;
    PARSED.set(locale, releases);
    return releases;
  } catch (error) {
    console.warn(`Failed to load the ${locale} changelog:`, error);
    return BUNDLED_RELEASES;
  }
}
