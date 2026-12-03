// Types for the plain-JavaScript eval, so `tsc` type-checks its test without
// enabling `allowJs` project-wide.
import type { ReleaseNotesContext } from "./release-notes-check.mjs";

export interface EvalRun {
  section: string;
  taggedPlugins: string[];
  ctx: ReleaseNotesContext;
}

export interface EvalScore {
  pass: boolean;
  problems: string[];
}

export function scoreRun(run: EvalRun): EvalScore;
