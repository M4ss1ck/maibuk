import { savePluginApproval } from "@/features/plugins/approvals";
import { BENCH_SEED_FILE } from "@/features/plugins/bench/protocol";
import { type PluginsBenchSeed, isPluginsBenchSeed } from "@/features/plugins/bench/types";
import { useTutorialStore } from "@/features/tutorial/store";
import { getFileSystem } from "@/lib/platform";

let currentSeed: PluginsBenchSeed | null = null;

export function getPluginsBenchSeed(): PluginsBenchSeed | null {
  return currentSeed;
}

async function readVia(
  run: () => Promise<string | null>
): Promise<{ text: string | null; error: string | null }> {
  try {
    return { text: await run(), error: null };
  } catch (error) {
    return { text: null, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function readBenchSeed(): Promise<PluginsBenchSeed | null> {
  const fileSystem = await getFileSystem();
  const { text, error } = await readVia(() => fileSystem.readAppConfigTextFile(BENCH_SEED_FILE));
  if (text === null) {
    console.warn("[plugins-bench] no seed file", error);
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return isPluginsBenchSeed(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function preparePluginsBench(): Promise<void> {
  const seed = await readBenchSeed();
  currentSeed = seed;
  if (seed === null) return;
  useTutorialStore.getState().dismiss();
  for (const approval of seed.approvals) savePluginApproval(approval);
}
