import { APP_VERSION, REPOSITORY } from "@/constants";
import { releaseNotesLanguage } from "@/features/releases/bundled";
import { isNewerRelease, compareReleaseNumbers } from "@/features/releases/compare";
import { releaseNotesFile } from "@/features/releases/release-notes-parity";
import {
  parseChangelog,
  parseReleaseBody,
  type ReleaseNotes,
} from "@/features/releases/release-notes";
import { useReleaseStore } from "@/features/releases/store";
import i18n from "@/i18n";
import { IS_WEB } from "@/lib/platform/target";

export const RELEASES_URL = `https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`;

export const CHANGELOG_FALLBACK_URL = `https://raw.githubusercontent.com/${REPOSITORY}/main/${releaseNotesFile("en")}`;

export function localizedReleaseNotesUrl(tag: string, locale: string): string {
  return `https://raw.githubusercontent.com/${REPOSITORY}/${tag}/${releaseNotesFile(locale)}`;
}

function releaseTag(number: string): string {
  return `v${number}`;
}

interface LocalizedNotesResult {
  notes: Map<string, ReleaseNotes>;
  cacheable: boolean;
}

async function fetchLocalizedReleaseNotesResult(
  language: string,
  tag: string,
  fetchImpl: typeof fetch
): Promise<LocalizedNotesResult> {
  const locale = releaseNotesLanguage(language);
  const notes = new Map<string, ReleaseNotes>();
  if (locale === "en") return { notes, cacheable: true };
  try {
    const response = await fetchImpl(localizedReleaseNotesUrl(tag, locale));
    if (response.status === 404) return { notes, cacheable: true };
    if (!response.ok) return { notes, cacheable: false };
    const parsed = parseChangelog(await response.text());
    if (parsed.problems.length === 0) {
      for (const release of parsed.releases) notes.set(release.number, release);
    }
    return { notes, cacheable: true };
  } catch {
    return { notes, cacheable: false };
  }
}

export async function fetchLocalizedReleaseNotes(
  language: string,
  tag: string,
  fetchImpl: typeof fetch = fetch
): Promise<Map<string, ReleaseNotes>> {
  return (await fetchLocalizedReleaseNotesResult(language, tag, fetchImpl)).notes;
}

const PENDING = new Map<string, Promise<Map<string, ReleaseNotes>>>();

export async function loadLocalizedNewerReleases(
  language: string = i18n.language,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  const locale = releaseNotesLanguage(language);
  const newest = useReleaseStore.getState().newerReleases[0];
  if (locale === "en" || !newest) return;
  if (useReleaseStore.getState().localizedNewerReleases.has(locale)) return;

  const tag = releaseTag(newest.number);
  const key = `${locale}|${tag}`;
  let pending = PENDING.get(key);
  if (!pending) {
    pending = fetchLocalizedReleaseNotesResult(locale, tag, fetchImpl)
      .then(({ notes, cacheable }) => {
        const store = useReleaseStore.getState();
        if (cacheable && store.newerReleases[0]?.number === newest.number) {
          store.setLocalizedNewerReleases(locale, notes);
        }
        return notes;
      })
      .finally(() => PENDING.delete(key));
    PENDING.set(key, pending);
  }
  await pending;
}

export const RELEASE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function newerReleasesFrom(payload: unknown, installed: string): ReleaseNotes[] {
  if (!Array.isArray(payload)) return [];
  const releases: ReleaseNotes[] = [];
  for (const entry of payload) {
    if (!isRecord(entry) || entry.draft === true || entry.prerelease === true) continue;
    if (typeof entry.tag_name !== "string" || !/^v?\d+(\.\d+)*$/.test(entry.tag_name)) continue;
    if (!isNewerRelease(entry.tag_name, installed)) continue;
    const published = typeof entry.published_at === "string" ? entry.published_at : "";
    releases.push({
      number: entry.tag_name.replace(/^v/, ""),
      date: /^\d{4}-\d{2}-\d{2}/.test(published) ? published.slice(0, 10) : null,
      sections: parseReleaseBody(typeof entry.body === "string" ? entry.body : ""),
      url:
        typeof entry.html_url === "string" && entry.html_url.startsWith("https://")
          ? entry.html_url
          : undefined,
    });
  }
  return releases.sort((a, b) => compareReleaseNumbers(b.number, a.number));
}

async function newerReleasesFromChangelog(
  installed: string,
  fetchImpl: typeof fetch
): Promise<ReleaseNotes[] | null> {
  const response = await fetchImpl(CHANGELOG_FALLBACK_URL);
  if (!response.ok) return null;
  const parsed = parseChangelog(await response.text());
  if (parsed.problems.length > 0) return null;
  return parsed.releases
    .filter((release) => isNewerRelease(release.number, installed))
    .map((release) => ({
      ...release,
      url: `https://github.com/${REPOSITORY}/releases/tag/${releaseTag(release.number)}`,
    }))
    .sort((a, b) => compareReleaseNumbers(b.number, a.number));
}

export async function checkForNewerReleases(
  fetchImpl: typeof fetch = fetch,
  installed: string = APP_VERSION,
  language: string = i18n.language
): Promise<void> {
  try {
    const response = await fetchImpl(RELEASES_URL, {
      headers: { Accept: "application/vnd.github+json" },
    });
    const releases = response.ok
      ? newerReleasesFrom(await response.json(), installed)
      : await newerReleasesFromChangelog(installed, fetchImpl);
    if (releases === null) return;
    useReleaseStore.getState().setNewerReleases(releases);
    if (releases.length > 0) await loadLocalizedNewerReleases(language, fetchImpl);
  } catch {}
}

interface InstallOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  isWeb?: boolean;
  isDevBuild?: () => Promise<boolean>;
}

async function defaultIsDevBuild(): Promise<boolean> {
  try {
    const { getIdentifier } = await import("@tauri-apps/api/app");
    const identifier = await getIdentifier();
    return identifier.endsWith(".dev");
  } catch {
    return false;
  }
}

export function installReleaseCheck({
  fetchImpl,
  now = Date.now,
  isWeb = IS_WEB,
  isDevBuild = defaultIsDevBuild,
}: InstallOptions = {}): () => void {
  if (isWeb || typeof document === "undefined") return () => {};

  let lastStartedAt = Number.NEGATIVE_INFINITY;
  let inFlight = false;
  let uninstalled = false;
  let onVisibilityChange: (() => void) | undefined;

  const run = () => {
    if (inFlight) return;
    inFlight = true;
    lastStartedAt = now();
    void checkForNewerReleases(fetchImpl ?? fetch).finally(() => {
      inFlight = false;
    });
  };

  void isDevBuild().then((devBuild) => {
    if (uninstalled || devBuild) return;
    onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (now() - lastStartedAt >= RELEASE_CHECK_INTERVAL_MS) run();
    };
    run();
    document.addEventListener("visibilitychange", onVisibilityChange);
  });

  return () => {
    uninstalled = true;
    if (onVisibilityChange) document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
