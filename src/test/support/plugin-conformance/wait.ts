export const FIRST_CONTACT_TIMEOUT_MS = 90_000;

export type WaitOutcome =
  | { kind: "done" }
  | { kind: "process-died" }
  | { kind: "first-contact-timeout" }
  | { kind: "deadline" }
  | { kind: "continue" };

export interface WaitInput {
  elapsedMs: number;
  deadlineMs: number;
  firstContactMs: number;
  done: boolean;
  alive: boolean;
  requests: number;
}

export function waitOutcome(input: WaitInput): WaitOutcome {
  if (input.done) return { kind: "done" };
  if (!input.alive) return { kind: "process-died" };
  if (input.requests === 0 && input.elapsedMs >= input.firstContactMs) {
    return { kind: "first-contact-timeout" };
  }
  if (input.elapsedMs >= input.deadlineMs) return { kind: "deadline" };
  return { kind: "continue" };
}

export function lastLogLines(text: string, count: number): string {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  return lines.slice(Math.max(0, lines.length - count)).join("\n");
}
