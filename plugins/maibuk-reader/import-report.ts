import type { RemovalCounts, ShelvedFile } from "./library";
import type { DocumentFormat, ShelfProgress } from "./shelf";

export type ImportSource = { kind: "files" } | { kind: "folder"; name: string; collect?: boolean };

export interface CollidingDocument {
  id: string;
  title: string;
  author: string;
  format: DocumentFormat;
  size: number;
  progress: ShelfProgress | null;
  openedAt?: number;
  removal: RemovalCounts;
}

export interface ImportCollision {
  id: string;
  file: ShelvedFile;
  fingerprint: string;
  format: DocumentFormat;
  title: string;
  author: string;
  existing: CollidingDocument;
}

export type UnreadableReason = "drm" | "corrupt" | "unsupported" | "unreadable";

export interface UnreadableFile {
  name: string;
  reason: UnreadableReason;
}

export interface ImportReport {
  source: ImportSource;
  found: number;
  processed: number;
  added: string[];
  alreadyOnShelf: string[];
  relinked: string[];
  unreadable: UnreadableFile[];
  storageFailures: string[];
  collisions: ImportCollision[];
  collection?: string;
  collectionFailed?: string;
  duplicates: number;
  cancelled: boolean;
  finishedAt?: number;
}

export function copyReport(report: ImportReport): ImportReport {
  return {
    ...report,
    source: { ...report.source },
    added: [...report.added],
    alreadyOnShelf: [...report.alreadyOnShelf],
    relinked: [...report.relinked],
    unreadable: report.unreadable.map((item) => ({ ...item })),
    storageFailures: [...report.storageFailures],
    collisions: report.collisions.map((item) => ({
      ...item,
      file: { ...item.file },
      existing: { ...item.existing, removal: { ...item.existing.removal } },
    })),
  };
}

export function emptyReport(source: ImportSource, found: number): ImportReport {
  return {
    source,
    found,
    processed: 0,
    added: [],
    alreadyOnShelf: [],
    relinked: [],
    unreadable: [],
    storageFailures: [],
    collisions: [],
    duplicates: 0,
    cancelled: false,
  };
}
