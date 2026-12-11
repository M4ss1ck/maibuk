export type MetricsCategory = "writing" | "time" | "engagement";

export type EventType =
  | "writing.typed"
  | "writing.deleted"
  | "writing.pasted"
  | "session.started"
  | "session.ended"
  | "session.active"
  | "aggregate.daily"
  | "ai.inserted"
  | "ai.edited";

export interface WritingMetricPayload {
  words: number;
  chars: number;
  chapterId: string | null;
}

export interface SessionMetricPayload {
  sessionId: string;
  durationSec?: number;
  activeSec?: number;
  deepestStreakSec?: number;
}

export interface DailyAggregateMetricPayload {
  bucket: "daily-v1";
  date: string;
  rawEvents: number;
  sourceEventIds?: string[];
  typedWords: number;
  deletedWords: number;
  pastedWords: number;
  activeSec: number;
  deepestSessionSec: number;
  timeOfDay: { hour: number; words: number }[];
  timeByWork: { workId: string; activeSec: number }[];
}

export type MetricPayload =
  | WritingMetricPayload
  | SessionMetricPayload
  | DailyAggregateMetricPayload
  | Record<string, string | number | boolean | null | undefined>;

export interface MetricEvent {
  id: string;
  timestamp: string;
  localDate: string;
  tzOffsetMin: number;
  deviceId: string;
  eventType: EventType;
  workId: string | null;
  payload: MetricPayload;
  schemaVersion: number;
}

export interface MetricsSettings {
  enabled: Record<MetricsCategory, boolean>;
  syncMetrics: boolean;
  streakDailyWordThreshold: number;
  idleThresholdSec: number;
}

export interface MetricsCacheEntry {
  cacheKey: string;
  aggregateVersion: number;
  sourceHighWatermark: string;
  windowStart: string;
  computedAt: string;
  payload: unknown;
}
