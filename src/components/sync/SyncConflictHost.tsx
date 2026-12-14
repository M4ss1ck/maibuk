import { useConflictStore } from "@/features/sync/conflict-store";
import { ConflictDialog } from "@/components/sync/ConflictDialog";

export function SyncConflictHost() {
  const conflict = useConflictStore((state) => state.activeConflict);
  const resolveConflict = useConflictStore((state) => state.resolveConflict);

  if (!conflict) return null;

  return <ConflictDialog conflict={conflict} onResolve={resolveConflict} />;
}
