import type {
  EndpointListenerState,
  EndpointRequestMessage,
  PluginFolder,
  PluginFolderFile,
} from "@/features/plugins/types";

export type AtomicStatement = string | { sql: string; params: readonly (string | number | null)[] };

export interface DatabaseAdapter {
  execute(sql: string, params?: unknown[]): Promise<{ rowsAffected: number }>;
  select<T = unknown[]>(sql: string, params?: unknown[]): Promise<T>;
  close(): Promise<void>;
  exportData(): Promise<Uint8Array>;
  executeAtomic(statements: readonly AtomicStatement[]): Promise<void>;
}

export interface SaveDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface OpenDialogOptions {
  multiple?: boolean;
  directory?: boolean;
  filters?: { name: string; extensions: string[] }[];
}

export interface FileSystemAdapter {
  writeFile(path: string, data: Uint8Array): Promise<void>;
  readFile(path: string): Promise<Uint8Array>;
  downloadFile(filename: string, data: Uint8Array, mimeType: string): void;
  readAppConfigTextFile(name: string): Promise<string | null>;
}

export interface DialogAdapter {
  save(options: SaveDialogOptions): Promise<string | null>;
  open(options: OpenDialogOptions): Promise<string | null>;
  openMany(options: OpenDialogOptions): Promise<string[]>;
}

export interface FileWithData {
  name: string;
  data: Uint8Array;
}

export interface WebDialogAdapter extends DialogAdapter {
  openWithData(options: OpenDialogOptions): Promise<FileWithData | null>;
  openFiles(options: OpenDialogOptions): Promise<File[]>;
}

export interface OSAdapter {
  locale(): Promise<string | null>;
}

export type BundleType = "appimage" | "deb" | "rpm" | "nsis" | "unknown";

export type UpdateFailureReason =
  "offline" | "cancelled-auth" | "not-writable" | "bad-signature" | "no-asset" | "other";

export class UpdateError extends Error {
  readonly reason: UpdateFailureReason;
  readonly cause: unknown;

  constructor(reason: UpdateFailureReason, cause?: unknown) {
    super(`Update failed: ${reason}`);
    this.name = "UpdateError";
    this.reason = reason;
    this.cause = cause;
  }
}

export type UpdateProgressEvent =
  { kind: "started"; total?: number } | { kind: "progress"; bytes: number } | { kind: "finished" };

export interface UpdaterAdapter {
  bundleType(): Promise<BundleType>;
  check(): Promise<{ version: string } | null>;
  downloadAndInstall(onProgress: (event: UpdateProgressEvent) => void): Promise<void>;
  download(onProgress: (event: UpdateProgressEvent) => void): Promise<void>;
  install(): Promise<void>;
  close(): Promise<void>;
}

export interface ClipboardAdapter {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
  readCopiedImageFile(): Promise<Blob | null>;
}

export type SystemNotificationPermission = "granted" | "denied" | "default";

export interface SystemNotificationAdapter {
  permission(): Promise<SystemNotificationPermission>;
  requestPermission(): Promise<SystemNotificationPermission>;
  show(notification: { tag: string; title: string; body: string }): Promise<void>;
  schedule(notification: { tag: string; title: string; body: string; at: number }): Promise<void>;
  cancel(tag: string): Promise<void>;
  cancelAll(prefix: string): Promise<void>;
  exactTiming(): Promise<boolean>;
  onClick(handler: (tag: string) => void): () => void;
  canScheduleWhileClosed(): boolean;
}

export type PluginFetchAdapter = (url: string, init: RequestInit) => Promise<Response>;

export interface BackupEntry {
  filename: string;
  trigger: "daily" | "pre-sync" | "pre-restore" | "manual" | "close" | "unknown";
  createdAt: Date;
  sizeBytes: number;
  checksum: string;
}

export interface BackupPageOptions {
  page: number;
  pageSize: number;
}

export interface BackupPage {
  entries: BackupEntry[];
  totalCount: number;
  totalSizeBytes: number;
  page: number;
  pageSize: number;
}

export interface MediaFileInfo {
  id: string;
  size: number;
}

export interface MediaFileAdapter {
  save(id: string, file: Blob): Promise<void>;
  read(id: string): Promise<Blob | null>;
  list(): Promise<MediaFileInfo[]>;
  remove(id: string): Promise<void>;
}

export interface BackupAdapter {
  readonly location: string;
  saveBackup(filename: string, sql: Uint8Array): Promise<void>;
  listBackups(): Promise<BackupEntry[]>;
  listBackupsPage(options: BackupPageOptions): Promise<BackupPage>;
  readBackup(filename: string): Promise<string>;
  deleteBackup(filename: string): Promise<void>;
}

export interface PluginDirectoryAdapter {
  readonly kind: "desktop" | "android" | "web";
  listFolders(): Promise<string[]>;
  readFolder(name: string): Promise<PluginFolder | null>;
  replaceFolder?(name: string, files: readonly PluginFolderFile[]): Promise<boolean>;
  watch?(onChanged: (id: string) => void): () => void;
  addFromZip?(): Promise<string | null>;
  addFromFolder?(): Promise<string | null>;
  removeFolder?(name: string): Promise<boolean>;
  openDirectory?(): Promise<void>;
  changeDirectory?(): Promise<boolean>;
  supportsFolderPicker?: boolean;
}

export interface PluginFileGrant {
  grant: string;
  name: string;
  size: number;
}

export interface PluginFolderPick {
  folder: string;
  grants: PluginFileGrant[];
}

export type PluginDroppedFile =
  { file: File; handle: Promise<FileSystemHandle | null> | null } | { path: string };

export interface PluginFileStat {
  name: string;
  size: number;
  modified: number;
}

export interface PluginFileSaver {
  save(name: string, mimeType: string, blob: Blob): Promise<"saved" | "cancelled">;
}

export interface PluginFileGrantStore {
  pick(pluginId: string, extensions: readonly string[]): Promise<PluginFileGrant | null>;
  pickMany(pluginId: string, extensions: readonly string[]): Promise<PluginFileGrant[] | null>;
  pickFolder(pluginId: string, extensions: readonly string[]): Promise<PluginFolderPick | null>;
  drop(pluginId: string, files: readonly PluginDroppedFile[]): Promise<PluginFileGrant[]>;
  read(pluginId: string, grant: string, offset: number, length: number): Promise<ArrayBuffer>;
  stat(pluginId: string, grant: string): Promise<PluginFileStat>;
  requestAccess(pluginId: string, grant: string): Promise<boolean>;
  release(pluginId: string, grant: string): Promise<void>;
  list(pluginId: string): Promise<PluginFileGrant[]>;
  clearPlugin(pluginId: string): Promise<void>;
  clearAll(): Promise<void>;
}

export interface EndpointAdapter {
  sync(
    ids: readonly string[],
    onRequest: (message: EndpointRequestMessage) => void
  ): Promise<EndpointListenerState>;
  respond(
    requestId: string,
    status: number,
    headers: [string, string][],
    body: string | undefined,
    streaming: boolean
  ): Promise<void>;
  chunk(requestId: string, chunk: string): Promise<boolean>;
  end(requestId: string): Promise<void>;
}

export type { ModelFiles, RecognizerHost } from "@/features/dictation/types";
export type {
  EndpointListenerState,
  EndpointRequestMessage,
  PluginFolder,
  PluginFolderFile,
} from "@/features/plugins/types";

export interface TrayLabels {
  show: string;
  quit: string;
  cpu: string;
  ram: string;
  storage: string;
  app: string;
  data: string;
  backups: string;
  plugins: string;
  unknown: string;
  decimalSeparator: string;
}

export interface ResourceUsageRam {
  bytes: number;
  share: number;
}

export interface ResourceUsageStorage {
  total: number | null;
  app: number | null;
  data: number | null;
  backups: number | null;
  plugins: number | null;
}

export interface ResourceUsageSummary {
  cpu: number | null;
  ram: ResourceUsageRam | null;
  storage: ResourceUsageStorage;
}

export interface TrayConfig {
  labels: TrayLabels;
  resourceUsage: boolean;
  backupDirectory: string | null;
}

export interface SpeakerChannel {
  post(message: unknown): void;
  close(): void;
}
