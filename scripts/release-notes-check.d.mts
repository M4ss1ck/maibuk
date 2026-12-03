export interface ReleaseNotesViolation {
  bullet: string;
  rule: "prefix" | "order" | "length" | "banned";
  message: string;
}

export interface ReleaseNotesContext {
  /** Manifest names of the Built-in Plugins, in builtins.json order. */
  plugins: string[];
  /** Lowercased words to avoid in English Release Notes. */
  banned: string[];
}

export interface TermsFile {
  banned: string[];
  exempt: string[];
}

export interface ChangelogReleaseViolations {
  version: string;
  violations: ReleaseNotesViolation[];
}

export function parseTermsFile(text: string): TermsFile;
export function parseAvoidTerms(glossaryText: string): string[];
export function loadContext(root?: string): ReleaseNotesContext;
export function checkSection(
  text: string,
  lang: string,
  ctx: ReleaseNotesContext
): ReleaseNotesViolation[];
export function checkChangelog(
  text: string,
  lang: string,
  ctx: ReleaseNotesContext
): ChangelogReleaseViolations[];
