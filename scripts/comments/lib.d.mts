export type CommentKind = "line" | "block";
export type CommentCategory = "tautology" | "excuse" | "stale" | "decision" | "review" | "exempt";

export interface SourceComment {
  file: string;
  start: number;
  end: number;
  startLine: number;
  endLine: number;
  lineCount: number;
  kind: CommentKind;
  ownLine: boolean;
  jsxExpression: boolean;
  jsdoc: boolean;
  text: string;
  normalised: string;
  exempt: boolean;
  exemptReason?: "license" | "directive";
  hash: string;
  id: string;
  fileText?: string;
  before?: string[];
  after?: string[];
  category?: CommentCategory;
  confidence?: number;
  reasons?: string[];
}

export interface Classification {
  category: CommentCategory;
  confidence: number;
  reasons: string[];
}

export interface WalkOptions {
  excludes?: string[];
  includeFile?: (file: string) => boolean;
}

export function walkSourceFiles(root: string, options?: WalkOptions): string[];
export function isGenerated(file: string): boolean;
export function isDirectiveText(text: string): boolean;
export function isLicenseHeader(comment: SourceComment, isFirstComment: boolean): boolean;
export function commentHash(comment: SourceComment): string;
export function extractComments(file: string, text: string): SourceComment[];
export function adjacentCode(comment: SourceComment): { before: string[]; after: string[] };
export function looksTautological(comment: SourceComment): boolean;
export function classify(comment: SourceComment, root: string): Classification;
export function buildInventory(root: string, files: string[]): SourceComment[];
export function categoryCounts(comments: SourceComment[]): Record<string, number>;
