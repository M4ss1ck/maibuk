import { useDictationStore } from "@/features/dictation/store";

export function DictationLiveRegion() {
  const announcement = useDictationStore((s) => s.announcement);
  return (
    <div role="status" aria-live="polite" className="sr-only" data-live-announcer="true">
      {announcement}
    </div>
  );
}
