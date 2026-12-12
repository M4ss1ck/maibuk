const SANDBOX_PROCESS_MARKER = ":sandbox";

export function sandboxRendererPids(psOutput: string): string[] {
  return psOutput
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([pid, name]) => /^\d+$/.test(pid ?? "") && (name ?? "").includes(SANDBOX_PROCESS_MARKER)
    )
    .map(([pid]) => pid);
}

export function isVanishedPidKillError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const failures = [...message.matchAll(/kill:\s*\(?(\d+)\)?\s*[:-]\s*([^\n]+)/g)];
  return (
    failures.length > 0 && failures.every(([, , reason]) => /no such process/i.test(reason ?? ""))
  );
}

export function survivingRendererPids(targeted: string[], remaining: string[]): string[] {
  const alive = new Set(remaining);
  return targeted.filter((pid) => alive.has(pid));
}

export interface RendererRecheck {
  attempts: number;
  delayMs: number;
}

export async function waitForRendererGone(
  targetedPids: string[],
  listRemaining: () => Promise<string[]>,
  { attempts, delayMs }: RendererRecheck
): Promise<void> {
  let survivors: string[] = [];
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise((done) => setTimeout(done, delayMs));
    survivors = survivingRendererPids(targetedPids, await listRemaining());
    if (survivors.length === 0) return;
  }
  throw new Error(`WebView renderer survived the kill (pids ${survivors.join(", ")})`);
}
