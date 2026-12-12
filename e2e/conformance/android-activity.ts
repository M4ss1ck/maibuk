const RESUMED_ACTIVITY_RECORD = /^\s*(?:mResumedActivity|topResumedActivity)\s*[:=]\s*(.*)$/gm;
const ACTIVITY_COMPONENT = /[A-Za-z][\w.]*\/[\w.$]+/;

export function parseResumedActivity(dump: string): string | null {
  for (const [, record] of dump.matchAll(RESUMED_ACTIVITY_RECORD)) {
    const component = record.match(ACTIVITY_COMPONENT);
    if (component) return component[0];
  }
  return null;
}
