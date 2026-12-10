export interface CodeComment {
  id: string;
  start: number;
  end: number;
  line: number;
  endLine: number;
  text: string;
  body: string;
  marker: boolean;
  container: { start: number; end: number } | null;
}

export const BASELINE_PATH: string;
export function isMarker(text: string): boolean;
export function excludedPatterns(biomeConfig: { files?: { includes?: string[] } }): RegExp[];
export function isCheckedFile(path: string, excluded: RegExp[]): boolean;
export function findComments(source: string, file: string): CodeComment[];
export function countComments(source: string, file: string): number;
export function stripComments(
  source: string,
  file: string,
  shouldStrip?: (comment: CodeComment) => boolean
): string;
export function ratchetProblems(
  counts: Record<string, number>,
  baseline: Record<string, number>
): string[];
export function tightenedBaseline(
  counts: Record<string, number>,
  baseline: Record<string, number>
): Record<string, number>;
export function linesShed(before: string, after: string): number;
export function isGenerated(source: string): boolean;
export const CATEGORIES: string[];
export const CONTRACT_ROOT: string;
export function classificationProblems(
  ids: string[],
  rows: { id?: string; category?: string; target?: string }[]
): string[];
