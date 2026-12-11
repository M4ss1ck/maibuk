export interface ReleaseNotesViolation {
  bullet: string;
  rule: "prefix" | "order" | "length" | "banned";
  message: string;
}

export interface ReleaseNotesContext {
  plugins: string[];
  banned: string[];
}

export interface ChangelogReleaseViolations {
  version: string;
  violations: ReleaseNotesViolation[];
}

export function parseTermsFile(text: string): string[];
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
