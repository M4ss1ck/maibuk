export const root: string;
export function step(
  label: string,
  command: string,
  commandArgs: string[],
  env?: Record<string, string>
): void;
export function preflight(options: { allowPlanned: boolean }): void;
export function buildWeb(options?: {
  sourcemap?: boolean;
  outDir?: string;
  env?: Record<string, string>;
}): void;
export function wallClock(started: number): void;
