export function isGatedFile(file: string): boolean;
export function deprecationProblems(input: {
  root: string;
  files: string[];
  diagnostics: { fileName?: string; pos: number; text: string; reportsDeprecated?: boolean }[];
  readSource: (path: string) => string;
}): string[];
