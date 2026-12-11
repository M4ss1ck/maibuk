import { getDatabase } from "@/lib/db";
import { getOrCreateDeviceId } from "@/features/metrics/device-id";
import { invalidateAllAggregateCaches, purgeEventsByPrefix } from "@/features/metrics/events-repo";

export async function purgeMetricCategory(eventTypePrefix: string): Promise<number> {
  const db = await getDatabase();
  const deviceId = getOrCreateDeviceId();
  const deletedAt = new Date().toISOString();
  const purged = await purgeEventsByPrefix(db, eventTypePrefix, deviceId, deletedAt);
  await invalidateAllAggregateCaches(db);
  return purged;
}
