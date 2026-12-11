export const AGENTS_WORD_BUDGET: number;

export function countWords(text: string): number;

export function checkWordBudget(
  text: string,
  budget?: number
): { words: number; budget: number; ok: boolean };
