const SANDBOX_PROCESS_MARKER = ":sandbox";

const KILL_INFRASTRUCTURE_FAILURE =
  /su: (?:not found|inaccessible|permission denied)|device (?:offline|not found|unauthorized)|no devices\/emulators found|adb: (?:error|device|failed)|cannot connect to daemon|connection (?:reset|refused)|protocol fault/i;

export function sandboxRendererPids(psOutput: string): string[] {
  return psOutput
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([pid, name]) => /^\d+$/.test(pid ?? "") && (name ?? "").includes(SANDBOX_PROCESS_MARKER)
    )
    .map(([pid]) => pid);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isRendererKillInfrastructureError(error: unknown): boolean {
  return KILL_INFRASTRUCTURE_FAILURE.test(errorMessage(error));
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
