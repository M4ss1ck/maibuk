import { initializeSchema } from "@/lib/db";
import { createMemoryDatabase } from "@/lib/db/memory-database";
import {
  activateTutorialDatabase,
  deactivateTutorialDatabase,
} from "@/features/tutorial/library-switch";
import { SEED_LIBRARIES, type SeedName } from "./libraries";

export async function buildSeed(name: SeedName): Promise<Uint8Array> {
  const adapter = await createMemoryDatabase();
  await initializeSchema(adapter);
  activateTutorialDatabase(adapter);
  try {
    await SEED_LIBRARIES[name]();
  } finally {
    deactivateTutorialDatabase();
  }
  const bytes = adapter.exportBytes();
  await adapter.close();
  return bytes;
}

export async function buildAllSeeds(): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const name of Object.keys(SEED_LIBRARIES) as SeedName[]) {
    out[name] = await buildSeed(name);
  }
  return out;
}
