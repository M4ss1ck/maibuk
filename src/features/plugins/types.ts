import type { z } from "zod";
import type { PLUGIN_API_EVENTS, PLUGIN_API_TABLE } from "@/features/plugins/api-table";
import type { pluginManifestSchema } from "@/features/plugins/manifest-schema";
import type { PLUGIN_PERMISSION_NAMES } from "@/features/plugins/manifest-constants";
import type { BookStatus } from "@/features/books/types";
import type { ChapterStatus, ChapterType } from "@/features/chapters/types";
import type { Language } from "@/features/settings/types";
import type { PluginStopMessageReason } from "@/features/plugins/stop-messages";
import type {
  MemoryPluginFileGrantFile,
  MemoryPluginFileGrantFolder,
  PluginFileGrant,
} from "@/features/plugins/file-grants";
import type { PluginAppearance } from "@/features/plugins/appearance";
import type { MemorySystemNotificationAdapter } from "@/features/plugins/system-notifications";
import type { PluginDirectoryAdapter, PluginFetchAdapter } from "@/lib/platform/types";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import type { EndpointRequest, PluginMessagePort, PluginStartReason } from "@/plugin-sdk/protocol";

export type PluginContributionId = `plugin.${string}.${string}`;

export interface PluginFolderFile {
  path: string;
  bytes: Uint8Array;
}

export interface PluginFolder {
  name: string;
  files: PluginFolderFile[];
  hash?: string;
}

export interface PluginImportSite {
  start: number;
  end: number;
  kind: "static" | "dynamic";
  target: string;
}

export interface PluginModulePlanEntry {
  path: string;
  source: string;
  imports: PluginImportSite[];
}

export type PluginModuleProblemCode =
  | "entry-missing"
  | "entry-not-module"
  | "not-a-module"
  | "missing-import"
  | "bare-import"
  | "url-import"
  | "dynamic-import"
  | "cyclic-import"
  | "invalid-source";

export interface PluginModuleProblem {
  code: PluginModuleProblemCode;
  path: string;
  specifier?: string;
  message: string;
}

export type PluginModulePlan =
  { ok: true; modules: PluginModulePlanEntry[] } | { ok: false; problems: PluginModuleProblem[] };

export interface PluginSandboxFrame {
  readonly element: HTMLIFrameElement;
  readonly ready: Promise<void>;
  createModule(source: string): Promise<string>;
  startWorker(entryUrl: string, port: MessagePort): Promise<void>;
  onWorkerMessage(handler: (data: unknown) => void): void;
  onWorkerError(handler: (message: string) => void): void;
  stop(): void;
}

export type PluginStartRefusal =
  | { code: "hash-mismatch"; expected: string; actual: string }
  | { code: "hash-refused"; reason: "filename-newline"; path: string; message: string }
  | { code: "manifest-invalid"; problems: ManifestProblem[] }
  | { code: "module-refused"; problems: PluginModuleProblem[] }
  | { code: "startup-timeout" }
  | { code: "worker-error"; message: string }
  | { code: "health-check-failed"; message: string };

export interface PluginRuntime {
  manifest: PluginManifest;
  broker: PluginBroker;
  readonly files: readonly PluginFolderFile[];
  sendFrame(frameId: string, src: string, port: MessagePort): void;
  stop(): void;
}

export interface PluginStartOptions {
  folder: PluginFolder;
  pinnedHash: string;
  knownHash?: string;
  startReason?: PluginStartReason;
  builtIn?: boolean;
  granted?: readonly PluginPermissionId[] | (() => Iterable<PluginPermissionId>);
  handlers?: (manifest: PluginManifest) => PluginApiHandlers;
  isLibraryAvailable?: () => boolean;
  trackLibraryWork?: <T>(work: Promise<T>) => Promise<T>;
  eventSnapshot?: (event: string) => unknown;
  createFrame?: (document: Document, manifest: PluginManifest) => PluginSandboxFrame;
  timeoutMs?: number;
  onWorkerError?: (message: string) => void;
  onBrokerStop?: (reason: PluginStopReason) => void;
  onCall?: (method: string) => void;
}

export type PluginStartResult =
  { ok: true; plugin: PluginRuntime } | { ok: false; refusal: PluginStartRefusal };

export interface BuiltInPlugin {
  id: string;
  manifest: PluginManifest;
  hash: string;
  files: PluginFolderFile[];
}

export interface BuiltInPluginSource {
  list(): Promise<BuiltInPlugin[]>;
}

export interface BuiltInPluginIndexEntry {
  id: string;
  manifest: PluginManifest;
  hash: string;
  files: string[];
}

export interface BuiltInPluginIndex {
  plugins: BuiltInPluginIndexEntry[];
}

export interface PluginApprovalBuiltIn {
  shippedHash: string;
  keptModifiedHash?: string;
}

export interface PluginApproval {
  pluginId: string;
  pinnedHash: string;
  granted: PluginPermissionId[];
  enabled: boolean;
  approvedVersion: string;
  approvedPermissions: { required: PluginPermissionId[]; optional: PluginPermissionId[] };
  approvedFiles: Record<string, string>;
  builtIn?: PluginApprovalBuiltIn;
  startupError?: string;
  notifiedHash?: string;
  notifiedBuiltInHash?: string;
}

export type PluginEnableResult =
  | { ok: true; approval: PluginApproval }
  | {
      ok: false;
      reason: "required-permissions-missing";
      missing: PluginPermissionId[];
      approval: PluginApproval;
    };

export type PluginApproveResult =
  | { ok: true }
  | { ok: false; reason: "review-required" }
  | { ok: false; reason: "copy-unavailable" };

export type PluginReviewStatus = "approved" | "review-required" | "not-approved";

export interface PluginFileDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

export interface PluginReview {
  status: PluginReviewStatus;
  files: PluginFileDiff;
  permissions: PluginPermissionDiff;
  olderVersion: boolean;
}

export interface PluginReviewInput {
  approval: PluginApproval | null;
  digests: ReadonlyMap<string, string>;
  hash: string;
  manifest: PluginManifest;
}

export interface PluginNotification {
  pluginId: string;
  name: string;
  hash: string;
  kind: "changed" | "available" | "size";
}

export interface PluginManagementEntry {
  pluginId: string;
  manifest: PluginManifest;
  approval: PluginApproval | null;
  review: PluginReview;
  running: boolean;
  builtIn: boolean;
  modified: boolean;
  updateAvailable: boolean;
  installed: boolean;
  removed: boolean;
  available: boolean;
  unsupported: boolean;
  duplicateFolders: string[];
  stopped: { reason: PluginLifecycleStopReason } | null;
  locales: Partial<Record<Language, PluginLocale>>;
}

export interface PluginManagementOptions {
  directory?: PluginDirectoryAdapter;
  lifecycle?: () => PluginLifecycle | null;
  builtInSource?: BuiltInPluginSource;
  notify?: (notification: PluginNotification) => void;
  isDevelopmentMode?: () => boolean;
  debounceMs?: number;
}

export interface PluginManagement {
  plugins: Record<string, PluginManagementEntry>;
  notifications: PluginNotification[];
  dataSizes: Record<string, number>;
  endpoint: EndpointListenerState;
  setEndpoint(state: EndpointListenerState): void;
  refresh(): Promise<void>;
  addFromZip(): Promise<string | null>;
  addFromFolder(): Promise<string | null>;
  approve(
    pluginId: string,
    optionalGranted?: readonly PluginPermissionId[]
  ): Promise<PluginApproveResult>;
  revoke(pluginId: string, permission: PluginPermissionId): Promise<void>;
  grantRuntimeHost(pluginId: string, host: string): Promise<void>;
  enable(pluginId: string): Promise<void>;
  disable(pluginId: string): void;
  restart(pluginId: string): Promise<void>;
  markReviewed(pluginId: string, optionalGranted?: readonly PluginPermissionId[]): Promise<void>;
  keepMyCopy(pluginId: string): Promise<void>;
  replaceBuiltIn(pluginId: string, confirmed: boolean): Promise<boolean>;
  remove(pluginId: string, options: { deleteData: boolean }): Promise<void>;
  deleteData(pluginId: string): Promise<void>;
  reinstallBuiltIn(pluginId: string): Promise<boolean>;
  dataSize(pluginId: string): Promise<number>;
  refreshDataSize(pluginId: string): Promise<void>;
  notifyChanged(pluginId: string, hash: string): void;
  dismissNotification(pluginId: string): void;
}

export interface PluginLaunchRefusal {
  pluginId: string;
  refusal: PluginStartRefusal;
}

export interface InstalledPlugin {
  pluginId: string;
  approval: PluginApproval;
  folder: PluginFolder;
  manifest: PluginManifest;
  builtIn?: boolean;
}

export interface PluginScanOptions {
  directory?: PluginDirectoryAdapter;
  builtInSource?: BuiltInPluginSource;
}

export interface PluginScanResult {
  plugins: InstalledPlugin[];
  refusals: PluginLaunchRefusal[];
}

export type { PluginStartReason };

export type PluginLifecycleStopReason =
  | PluginStopReason
  | "idle"
  | "startup-timeout"
  | "unresponsive"
  | "remote-ui-limit"
  | "out-of-memory"
  | "crashed";

export type PluginDataRefusal =
  | { code: "data-newer"; stored: number; manifest: number }
  | { code: "migration-failed"; from: number; message: string }
  | { code: "data-version-unavailable"; message: string };

export type PluginActivationRefusal =
  | PluginStartRefusal
  | PluginDataRefusal
  | { code: "incompatible"; compatibility: PluginCompatibility }
  | { code: "not-installed" }
  | { code: "review-required"; status: Exclude<PluginReviewStatus, "approved"> };

export type PluginActivationResult =
  { ok: true; startReason: PluginStartReason } | { ok: false; refusal: PluginActivationRefusal };

export type PluginLifecycleState =
  | {
      status: "stopped";
      reason: PluginLifecycleStopReason | null;
      refusal: PluginActivationRefusal | null;
    }
  | { status: "starting"; startReason: PluginStartReason }
  | { status: "ready"; startReason: PluginStartReason }
  | { status: "unavailable"; startReason: PluginStartReason; heartbeatMisses: number };

export type StoppedPluginReason =
  | { kind: "limit"; reason: PluginStopMessageReason }
  | { kind: "refusal"; startupError: string }
  | { kind: "review" };

export interface StoppedPlugin {
  reason: StoppedPluginReason;
  action: "tryAgain" | "review";
}

export interface PluginLifecycleChange {
  pluginId: string;
  name: string;
  state: PluginLifecycleState;
}

export interface PluginDataVersions {
  get(pluginId: string): Promise<number | null>;
  set(pluginId: string, dataVersion: number): Promise<void>;
}

export interface PluginLifecycleOptions {
  directory?: PluginDirectoryAdapter;
  builtInSource?: BuiltInPluginSource;
  createFrame?: (document: Document, manifest: PluginManifest) => PluginSandboxFrame;
  handlers?: (manifest: PluginManifest) => PluginApiHandlers;
  isLibraryAvailable?: () => boolean;
  trackLibraryWork?: <T>(work: Promise<T>) => Promise<T>;
  settleLibraryWork?: () => Promise<void>;
  dataVersions?: PluginDataVersions;
  whenLaunchSettled?: () => Promise<void>;
  scheduleIdle?: (work: () => void) => void;
  stopMessage?: (name: string, reason: PluginLifecycleStopReason) => string | null;
  reportActivity?: (pluginId: string, version: string) => void;
  onDispose?: () => void;
}

export interface PluginLifecycle {
  launch(): Promise<void>;
  installed(): readonly InstalledPlugin[];
  launchScanned(): boolean;
  onLaunchScanned(listener: () => void): () => void;
  surfaceReached(pluginId: string, surface: string): void;
  intend(pluginId: string): void;
  surfaceLeft(pluginId: string, surface: string): void;
  start(pluginId: string, reason: PluginStartReason): Promise<PluginActivationResult>;
  install(pluginId: string, reason: PluginStartReason): Promise<PluginActivationResult>;
  uninstall(pluginId: string): void;
  stop(pluginId: string, reason?: PluginLifecycleStopReason): void;
  state(pluginId: string): PluginLifecycleState | null;
  launchRefusal(pluginId: string): PluginStartRefusal | null;
  runtime(pluginId: string): PluginRuntime | null;
  subscribe(listener: (change: PluginLifecycleChange) => void): () => void;
  dispose(): void;
}

export interface TestLibrary {
  books?: ReadonlyArray<PluginApiOutput<"library.books.list">[number]>;
  chapters?: ReadonlyArray<TestChapter>;
  notes?: ReadonlyArray<TestNote>;
  canvases?: ReadonlyArray<
    PluginApiOutput<"library.canvases.list">[number] & Partial<PluginCanvasContent>
  >;
}

export type TestChapter = PluginApiOutput<"library.chapters.list">[number] & {
  content?: PluginContent;
};

export type TestNote = PluginApiOutput<"library.notes.list">[number] & {
  content?: PluginContent;
};

export interface TestNavigation {
  entity: PluginEntityTarget;
  reveal?: PluginRevealRange;
}

export interface TestPageNavigation {
  pluginId: string;
  pageId: string;
}

export interface TestReturn {
  pluginId: string;
  status: "returned" | "none";
}

export interface TestNotification {
  variant: string;
  message: string;
}

export interface TestCheckpoint {
  bookId: string;
  label: string;
  versionId: string;
}

export interface TestPdfFont {
  id: string;
  family: string;
  bytes: Uint8Array;
}

export interface TestHostOptions {
  manifest: PluginManifest;
  permissions?: readonly PluginPermissionId[];
  library?: TestLibrary;
  language?: string;
  appearance?: PluginAppearance;
  storage?: Map<string, unknown>;
  secrets?: Map<string, string>;
  clipboard?: string;
  volumeKeysDelivered?: boolean;
  files?: readonly MemoryPluginFileGrantFile[];
  pdfFonts?: readonly TestPdfFont[];
  definitions?: Readonly<Record<string, string>>;
  checkpointError?: string;
  fetch?: PluginFetchAdapter;
  locale?: PluginLocale;
  startReason?: PluginStartReason;
  userActivation?: boolean;
  now?: () => number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface TestPageOptions {
  allowViolations?: boolean;
}

export interface TestPage {
  container: HTMLElement;
  violations: PluginUiViolation[];
  unmount(): Promise<void>;
}

export interface TestFrame {
  readonly id: string;
  readonly src: string;
  readonly messages: unknown[];
  readonly closed: boolean;
  send(message: unknown): void;
  close(): void;
}

export interface TestEndpointRequest {
  method?: string;
  path: string;
  headers?: Record<string, string> | [string, string][];
  body?: string | Uint8Array;
}

export interface TestEndpointAnswer {
  status: number;
  headers: [string, string][];
  body: Uint8Array;
  chunks: Uint8Array[];
  streamed: boolean;
  text(): string;
}

export interface TestEndpointStream {
  readonly head: Promise<{ status: number; headers: [string, string][] }>;
  chunks(): Uint8Array[];
  text(): string;
  waitForText(match: string, timeoutMs?: number): Promise<string>;
  close(): void;
}

export interface TestHostFiles {
  queuePick(file: MemoryPluginFileGrantFile | null): void;
  queueFolderPick(folder: MemoryPluginFileGrantFolder | null): void;
  queueFilesPick(files: readonly MemoryPluginFileGrantFile[] | null): void;
  drop(page: string, files: readonly MemoryPluginFileGrantFile[]): Promise<boolean>;
  setMissing(grant: string): void;
  grants(): Promise<PluginFileGrant[]>;
  readonly saves: ReadonlyArray<PluginFileSaveRecord>;
  queueSaveCancel(): void;
}

export interface TestConnectedPlugin {
  manifest: PluginManifest;
  start(): TestHost | Promise<TestHost>;
}

export interface TestHost {
  port: MessagePort;
  broker: PluginBroker;
  files: TestHostFiles;
  startReason: PluginStartReason;
  manifest: PluginManifest;
  notifications: TestNotification[];
  systemNotifications: MemorySystemNotificationAdapter;
  navigations: TestNavigation[];
  pageNavigations: TestPageNavigation[];
  lookups: { word: string; language: string }[];
  lookupPages: string[];
  returns: TestReturn[];
  readonly checkpoints: ReadonlyArray<TestCheckpoint>;
  language: string;
  readonly appearance: PluginAppearance;
  readonly clipboard: string;
  setClipboard(text: string): void;
  locale: PluginLocale | null;
  setGranted(permissions: readonly PluginPermissionId[]): void;
  toolbarPressed(button: string): boolean;
  volumeKeys(): { up: string; down: string } | null;
  setLanguage(language: string): void;
  setAppearance(appearance: PluginAppearance): void;
  setReturnTarget(label: string | null): void;
  setEndpointAddress(port: number | null): void;
  setLibraryAvailable(available: boolean): void;
  setPendingEdit(id: string, html: string): void;
  connectPlugins(plugins: readonly TestConnectedPlugin[]): void;
  callTool(tool: string, input?: Record<string, unknown>): Promise<string>;
  endpoint(request: TestEndpointRequest): Promise<TestEndpointAnswer>;
  endpointStream(request: TestEndpointRequest): TestEndpointStream;
  renderPage(page: string, options?: TestPageOptions): Promise<TestPage>;
  renderSettingsRow(rowId: string, options?: TestPageOptions): Promise<TestPage>;
  mountFrame(src: string): TestFrame;
  stopWorker(): void;
  stop(): Promise<void>;
}

export type PluginRenameProblem =
  "not-local-id" | "source-declared" | "target-undeclared" | "cycle";

export interface Semver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly string[];
}

export type RangeRelation = "in-range" | "wants-newer" | "wants-older";

export interface PluginHostVersions {
  apiVersion: string;
  appVersion: string;
}

export type PluginCompatibilityReason = "api-version" | "min-app-version";

export type PluginCompatibility =
  | { verdict: "ok" }
  | { verdict: "needs-newer-app"; reason: PluginCompatibilityReason; message: string }
  | { verdict: "older-api"; reason: "api-version"; message: string };

export interface PluginPermissionChange {
  permission: PluginPermissionId;
  required: boolean;
}

export interface PluginPermissionDiff {
  added: PluginPermissionChange[];
  removed: PluginPermissionChange[];
  nowRequired: PluginPermissionChange[];
  nowOptional: PluginPermissionChange[];
}

type ManifestSchemaOutput = z.infer<typeof pluginManifestSchema>;

type ManifestWithoutPermissions = {
  [Key in keyof ManifestSchemaOutput as Key extends "permissions"
    ? never
    : Key]: ManifestSchemaOutput[Key];
};

export type PluginManifest = ManifestWithoutPermissions & {
  permissions: {
    required: PluginPermissionId[];
    optional: PluginPermissionId[];
    [key: string]: unknown;
  };
};
export type PluginPermissions = PluginManifest["permissions"];
type Contributions = NonNullable<PluginManifest["contributes"]>;
export type PluginCommandContribution = NonNullable<Contributions["commands"]>[number];
export type PluginPageContribution = NonNullable<Contributions["pages"]>[number];
export type PluginSidebarEntryContribution = NonNullable<Contributions["sidebarEntries"]>[number];
export type PluginSettingsRowContribution = NonNullable<Contributions["settingsRows"]>[number];
export type PluginToolbarButtonContribution = NonNullable<Contributions["toolbarButtons"]>[number];
export type PluginItemMenuEntryContribution = NonNullable<Contributions["itemMenuEntries"]>[number];
export type PluginDeclaredLifecycle = PluginManifest["lifecycle"];

export type PluginPermissionName = (typeof PLUGIN_PERMISSION_NAMES)[number];

export type PluginPermissionId = PluginPermissionName | `network:${string}`;

export interface ManifestProblem {
  path: string;
  message: string;
}

export type ManifestValidation =
  { ok: true; manifest: PluginManifest } | { ok: false; problems: ManifestProblem[] };

export interface ManifestValidationOptions {
  builtIn?: boolean;
  files?: readonly string[];
}

export type PluginLocale = Readonly<Record<string, string | readonly string[]>>;

export type LocaleValidation =
  { ok: true; locale: PluginLocale } | { ok: false; problems: ManifestProblem[] };

export type PluginApiPermission = PluginPermissionName | "network" | null;

export type PluginApiEffect = "read" | "write";

export interface PluginApiRow<
  Id extends string = string,
  Input extends z.ZodType = z.ZodType,
  Output extends z.ZodType = z.ZodType,
  Chunk extends z.ZodType | undefined = z.ZodType | undefined,
> {
  id: Id;
  description: string;
  input: Input;
  output: Output;
  chunk?: Chunk;
  permission: PluginApiPermission;
  effect: PluginApiEffect;
  requiresLibrary?: boolean;
  requiresUserAction?: true;
  acceptsBlob?: true;
  minIntervalMs?: number;
  outputByFlag?: {
    flags: readonly { flag: string; set: z.ZodType }[];
    unset: z.ZodType;
  };
}

export interface PluginApiEventRow<
  Id extends string = string,
  Payload extends z.ZodType = z.ZodType,
> {
  id: Id;
  description: string;
  payload: Payload;
  permission: PluginPermissionName | null;
  replays?: boolean;
}

export type PluginApiTable = typeof PLUGIN_API_TABLE;
export type PluginApiMethodId = PluginApiTable[number]["id"];
type RowOf<M extends PluginApiMethodId> = Extract<PluginApiTable[number], { id: M }>;
export type PluginApiInput<M extends PluginApiMethodId> = z.output<RowOf<M>["input"]>;
export type PluginApiOutput<M extends PluginApiMethodId> = z.input<RowOf<M>["output"]>;
export type PluginApiStreamingMethodId = {
  [M in PluginApiMethodId]: [NonNullable<RowOf<M>["chunk"]>] extends [never] ? never : M;
}[PluginApiMethodId];
export type PluginApiChunk<M extends PluginApiStreamingMethodId> = z.input<
  NonNullable<RowOf<M>["chunk"]>
>;

export type PluginApiEvents = typeof PLUGIN_API_EVENTS;
export type PluginApiEventId = PluginApiEvents[number]["id"];
export type PluginApiEventPayload<E extends PluginApiEventId> = z.input<
  Extract<PluginApiEvents[number], { id: E }>["payload"]
>;

export interface McpToolProjection {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean };
}

export interface PluginContent {
  text: string;
  html: string;
}

export interface PluginBook {
  id: string;
  title: string;
  subtitle: string | null;
  authorName: string;
  genre: string | null;
  language: string;
  wordCount: number;
  targetWordCount: number | null;
  status: BookStatus;
  updatedAt: number;
}

export interface PluginChapterSummary {
  id: string;
  bookId: string;
  title: string;
  order: number;
  parentId: string | null;
  wordCount: number;
  chapterType: ChapterType;
  status: ChapterStatus;
  updatedAt: number;
}

export interface PluginNoteSummary {
  id: string;
  bookId: string | null;
  title: string;
  language: string | null;
  tags: string[];
  wordCount: number;
  updatedAt: number;
}

export interface PluginCanvasSummary {
  id: string;
  bookId: string | null;
  title: string;
  updatedAt: number;
}

export type PluginCanvasNodeKind = "text" | "reference" | "image" | "label" | "widget";

export interface PluginCanvasNodeBase {
  id: string;
  position: { x: number; y: number };
  locked: boolean;
}

export interface PluginCanvasTextNode extends PluginCanvasNodeBase {
  kind: "text";
  text: string;
  html: string;
  textColor?: string;
  backgroundColor?: string;
  width?: number;
}

export interface PluginCanvasReferenceNode extends PluginCanvasNodeBase {
  kind: "reference";
  source: string;
  targetId: string;
  label?: string;
}

export interface PluginCanvasImageNode extends PluginCanvasNodeBase {
  kind: "image";
  width: number;
  height: number;
  alt?: string;
  fileName?: string;
  src?: string;
}

export interface PluginCanvasLabelNode extends PluginCanvasNodeBase {
  kind: "label";
  text: string;
  font: string;
  size: number;
  color?: string;
  weight: "normal" | "bold";
  align: "left" | "center" | "right";
  sizing: "auto" | "fixed";
  width: number;
  bend: number;
  rotation: number;
}

export interface PluginCanvasWidgetPermissions {
  network: boolean;
  forms: boolean;
  modals: boolean;
  popups: boolean;
  downloads: boolean;
}

export interface PluginCanvasWidgetFitLimits {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
}

export interface PluginCanvasWidgetNode extends PluginCanvasNodeBase {
  kind: "widget";
  html: string;
  width: number;
  height: number;
  live: boolean;
  permissions: PluginCanvasWidgetPermissions;
  fitLimits?: PluginCanvasWidgetFitLimits;
}

export type PluginCanvasNode =
  | PluginCanvasTextNode
  | PluginCanvasReferenceNode
  | PluginCanvasImageNode
  | PluginCanvasLabelNode
  | PluginCanvasWidgetNode;

export interface PluginCanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  label?: string;
  directed?: boolean;
  color?: string;
  width?: 1 | 2 | 4 | 6;
  lineStyle?: "solid" | "dashed" | "dotted";
}

export interface PluginCanvasContent {
  nodes: PluginCanvasNode[];
  edges: PluginCanvasEdge[];
}

export interface PluginCanvas extends PluginCanvasSummary, PluginCanvasContent {}

export type PluginContentFragment = { text: string } | { html: string };

export interface PluginCanvasWriteTarget {
  canvasId: string;
  expectedUpdatedAt: number;
}

export interface PluginCanvasCreateInput {
  title?: string;
}

export interface PluginCanvasUpdateInput extends PluginCanvasWriteTarget {
  title: string;
}

export type PluginCanvasDeleteInput = PluginCanvasWriteTarget;

export interface PluginCanvasAddNodeBase extends PluginCanvasWriteTarget {
  position: { x: number; y: number };
}

export interface PluginCanvasAddTextNodeInput extends PluginCanvasAddNodeBase {
  kind: "text";
  content: PluginContentFragment;
  textColor?: string;
  backgroundColor?: string;
  width?: number;
}

export interface PluginCanvasAddReferenceNodeInput extends PluginCanvasAddNodeBase {
  kind: "reference";
  source: string;
  targetId: string;
  label?: string;
}

export interface PluginCanvasAddImageNodeInput extends PluginCanvasAddNodeBase {
  kind: "image";
  bytes: ArrayBuffer;
  alt?: string;
  fileName?: string;
}

export interface PluginCanvasAddLabelNodeInput extends PluginCanvasAddNodeBase {
  kind: "label";
  text: string;
  font?: string;
  size?: number;
  color?: string;
  weight?: PluginCanvasLabelNode["weight"];
  align?: PluginCanvasLabelNode["align"];
  sizing?: PluginCanvasLabelNode["sizing"];
  width?: number;
  bend?: number;
  rotation?: number;
}

export interface PluginCanvasAddWidgetNodeInput extends PluginCanvasAddNodeBase {
  kind: "widget";
  html: string;
  width?: number;
  height?: number;
  live?: boolean;
  permissions?: Partial<PluginCanvasWidgetPermissions>;
  fitLimits?: PluginCanvasWidgetFitLimits;
}

export type PluginCanvasAddNodeInput =
  | PluginCanvasAddTextNodeInput
  | PluginCanvasAddReferenceNodeInput
  | PluginCanvasAddImageNodeInput
  | PluginCanvasAddLabelNodeInput
  | PluginCanvasAddWidgetNodeInput;

export interface PluginCanvasNodePatchBase {
  position?: { x: number; y: number };
}

export interface PluginCanvasTextNodePatch extends PluginCanvasNodePatchBase {
  kind: "text";
  content?: PluginContentFragment;
  textColor?: string;
  backgroundColor?: string;
  width?: number;
}

export interface PluginCanvasReferenceNodePatch extends PluginCanvasNodePatchBase {
  kind: "reference";
  source?: string;
  targetId?: string;
  label?: string;
}

export interface PluginCanvasImageNodePatch extends PluginCanvasNodePatchBase {
  kind: "image";
  bytes?: ArrayBuffer;
  alt?: string;
  fileName?: string;
}

export interface PluginCanvasLabelNodePatch extends PluginCanvasNodePatchBase {
  kind: "label";
  text?: string;
  font?: string;
  size?: number;
  color?: string;
  weight?: PluginCanvasLabelNode["weight"];
  align?: PluginCanvasLabelNode["align"];
  sizing?: PluginCanvasLabelNode["sizing"];
  width?: number;
  bend?: number;
  rotation?: number;
}

export interface PluginCanvasWidgetNodePatch extends PluginCanvasNodePatchBase {
  kind: "widget";
  html?: string;
  width?: number;
  height?: number;
  live?: boolean;
  permissions?: Partial<PluginCanvasWidgetPermissions>;
  fitLimits?: PluginCanvasWidgetFitLimits;
}

export type PluginCanvasNodePatch =
  | PluginCanvasTextNodePatch
  | PluginCanvasReferenceNodePatch
  | PluginCanvasImageNodePatch
  | PluginCanvasLabelNodePatch
  | PluginCanvasWidgetNodePatch;

export interface PluginCanvasUpdateNodeInput extends PluginCanvasWriteTarget {
  nodeId: string;
  patch: PluginCanvasNodePatch;
}

export interface PluginCanvasRemoveNodeInput extends PluginCanvasWriteTarget {
  nodeId: string;
}

export type PluginCanvasEdgeFields = Omit<PluginCanvasEdge, "id">;

export type PluginCanvasAddEdgeInput = PluginCanvasWriteTarget & PluginCanvasEdgeFields;

export type PluginCanvasEdgePatch = Partial<PluginCanvasEdgeFields>;

export interface PluginCanvasUpdateEdgeInput extends PluginCanvasWriteTarget {
  edgeId: string;
  patch: PluginCanvasEdgePatch;
}

export interface PluginCanvasRemoveEdgeInput extends PluginCanvasWriteTarget {
  edgeId: string;
}

export type PluginEntityKind = "book" | "chapter" | "note" | "canvas";

export interface PluginEntityTarget {
  kind: PluginEntityKind;
  id: string;
}

export type PluginEditorEntityKind = PluginEntityKind | "ephemeral";

export interface PluginEditorEntity {
  kind: PluginEditorEntityKind;
  id: string;
}

export interface PluginRevealRange {
  from: number;
  to: number;
}

export interface PluginRoute {
  to: string;
  state?: { openChapterId?: string; reveal?: PluginRevealRange };
}

export interface PluginReturnTarget {
  to: string;
  label: string;
}

export type PluginNavigator = (to: string, options?: { state?: unknown }) => void;

export type PluginHighlightKind = PluginApiInput<"editor.setHighlights">["kind"];

export type PluginHighlightRange = PluginApiInput<"editor.setHighlights">["ranges"][number];

export interface PluginHighlightSet {
  kind: PluginHighlightKind;
  ranges: readonly PluginHighlightRange[];
}

export type PluginEditorContentResult = PluginApiOutput<"editor.getContent">;
export type PluginEditorSelectionResult = PluginApiOutput<"editor.getSelection">;
export type PluginEditorApplied = PluginApiOutput<"editor.reveal">;

export type PluginPageOpenResult = PluginApiOutput<"navigation.openPage">;

export type PluginStopReason = "throttled" | "requested";

export interface PluginHandlerContext {
  pluginId: string;
  blob?: Blob;
}

export interface PluginFileSaveRecord {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface PluginStreamResult<Output, Chunk> {
  result: Output;
  body: AsyncIterable<Chunk>;
}

export type PluginApiHandlers = {
  [M in PluginApiMethodId]?: (
    params: PluginApiInput<M>,
    context: PluginHandlerContext
  ) => M extends PluginApiStreamingMethodId
    ?
        | Promise<PluginStreamResult<PluginApiOutput<M>, PluginApiChunk<M>>>
        | PluginStreamResult<PluginApiOutput<M>, PluginApiChunk<M>>
    : Promise<PluginApiOutput<M>> | PluginApiOutput<M>;
};

export interface PluginBrokerOptions {
  pluginId: string;
  port: PluginMessagePort;
  declared: readonly PluginPermissionId[];
  granted: () => Iterable<PluginPermissionId>;
  handlers?: PluginApiHandlers;
  isLibraryAvailable?: () => boolean;
  trackLibraryWork?: <T>(work: Promise<T>) => Promise<T>;
  eventSnapshot?: (event: string) => unknown;
  hasUserActivation?: () => boolean;
  onStop?: (reason: PluginStopReason) => void;
  onCall?: (method: string) => void;
  now?: () => number;
  table?: readonly PluginApiRow[];
  events?: readonly PluginApiEventRow[];
}

export interface PluginEndpointSink {
  respond(
    status: number,
    headers: [string, string][],
    body: string | undefined,
    streaming: boolean
  ): void;
  chunk(chunk: string): boolean | Promise<boolean>;
  end(): void;
}

export type EndpointListenerState =
  | { state: "off" }
  | { state: "listening"; port: number }
  | { state: "failed"; port: number; reason: string };

export interface EndpointRequestMessage {
  requestId: string;
  pluginId: string;
  request: EndpointRequest;
}

export interface PluginBroker {
  request(method: string, params: unknown, transfer?: Transferable[]): Promise<unknown>;
  requestEndpoint(request: EndpointRequest, sink: PluginEndpointSink): void;
  hasOpenWork(): boolean;
  emit<E extends PluginApiEventId>(event: E, payload: PluginApiEventPayload<E>): boolean;
  accepts(event: PluginApiEventId): boolean;
  stop(reason: PluginStopReason): void;
  readonly stopped: boolean;
}
