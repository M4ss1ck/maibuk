export interface ConnectionRecord {
  name: string;
  startedAt: number;
  lastActivityAt: number;
}

let connectionSnapshot: readonly ConnectionRecord[] = [];

const connectionListeners = new Set<() => void>();

export function liveConnections(): readonly ConnectionRecord[] {
  return connectionSnapshot;
}

export function subscribeConnections(listener: () => void): () => void {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

export function publishConnections(records: readonly ConnectionRecord[]): void {
  connectionSnapshot = records;
  for (const listener of connectionListeners) listener();
}
