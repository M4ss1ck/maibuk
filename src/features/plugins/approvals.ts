import {
  NETWORK_PERMISSION_PREFIX,
  isPluginPermissionId,
} from "@/features/plugins/manifest-constants";
import { startupErrorValue } from "@/features/plugins/startup-error";
import type {
  PluginActivationRefusal,
  PluginApproval,
  PluginEnableResult,
  PluginManifest,
  PluginManagementEntry,
  PluginPermissionId,
} from "@/features/plugins/types";

export const PLUGIN_APPROVALS_STORAGE_KEY = "maibuk-plugins";

interface StoredApprovals {
  version: 2;
  approvals: readonly PluginApproval[];
}

function isPermissionList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((permission) => typeof permission === "string");
}

function hasBaseFields(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.pluginId === "string" &&
    typeof record.pinnedHash === "string" &&
    isPermissionList(record.granted)
  );
}

function permissionIdList(value: unknown): PluginPermissionId[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (permission): permission is PluginPermissionId =>
      typeof permission === "string" && isPluginPermissionId(permission)
  );
}

function readApprovedPermissions(
  value: unknown,
  granted: PluginPermissionId[]
): { required: PluginPermissionId[]; optional: PluginPermissionId[] } {
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (isPermissionList(record.required) && isPermissionList(record.optional)) {
      return {
        required: permissionIdList(record.required),
        optional: permissionIdList(record.optional),
      };
    }
  }
  return { required: [...granted], optional: [] };
}

function readApprovedFiles(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const files: Record<string, string> = {};
  for (const [path, digest] of Object.entries(value as Record<string, unknown>)) {
    if (typeof digest === "string") files[path] = digest;
  }
  return files;
}

function readBuiltIn(value: unknown): PluginApproval["builtIn"] {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.shippedHash !== "string") return undefined;
  return {
    shippedHash: record.shippedHash,
    ...(typeof record.keptModifiedHash === "string"
      ? { keptModifiedHash: record.keptModifiedHash }
      : {}),
  };
}

function normalizeApproval(record: Record<string, unknown>): PluginApproval {
  const granted = permissionIdList(record.granted);
  const approval: PluginApproval = {
    pluginId: record.pluginId as string,
    pinnedHash: record.pinnedHash as string,
    granted,
    enabled: typeof record.enabled === "boolean" ? record.enabled : true,
    approvedVersion: typeof record.approvedVersion === "string" ? record.approvedVersion : "",
    approvedPermissions: readApprovedPermissions(record.approvedPermissions, granted),
    approvedFiles: readApprovedFiles(record.approvedFiles),
  };
  const builtIn = readBuiltIn(record.builtIn);
  if (builtIn) approval.builtIn = builtIn;
  if (typeof record.startupError === "string") approval.startupError = record.startupError;
  if (typeof record.notifiedHash === "string") approval.notifiedHash = record.notifiedHash;
  if (typeof record.notifiedBuiltInHash === "string") {
    approval.notifiedBuiltInHash = record.notifiedBuiltInHash;
  }
  return approval;
}

function read(): PluginApproval[] {
  try {
    const raw = localStorage.getItem(PLUGIN_APPROVALS_STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return [];
    const approvals = (parsed as { approvals?: unknown }).approvals;
    if (!Array.isArray(approvals)) return [];
    return approvals.filter(hasBaseFields).map(normalizeApproval);
  } catch {
    return [];
  }
}

function write(approvals: PluginApproval[]): void {
  localStorage.setItem(PLUGIN_APPROVALS_STORAGE_KEY, serializePluginApprovals(approvals));
}

export function serializePluginApprovals(approvals: readonly PluginApproval[]): string {
  return JSON.stringify({ version: 2, approvals } satisfies StoredApprovals);
}

export function listPluginApprovals(): PluginApproval[] {
  return read();
}

export function getPluginApproval(pluginId: string): PluginApproval | null {
  return read().find((approval) => approval.pluginId === pluginId) ?? null;
}

export function savePluginApproval(approval: PluginApproval): void {
  write([...read().filter((current) => current.pluginId !== approval.pluginId), approval]);
}

export function removePluginApproval(pluginId: string): void {
  write(read().filter((approval) => approval.pluginId !== pluginId));
}

export function clearPluginApprovals(): void {
  localStorage.removeItem(PLUGIN_APPROVALS_STORAGE_KEY);
}

export function approvePluginCopy(
  manifest: PluginManifest,
  hash: string,
  digests: ReadonlyMap<string, string>,
  optionalGranted: readonly PluginPermissionId[] = []
): PluginApproval {
  const optional = manifest.permissions.optional.filter((permission) =>
    optionalGranted.includes(permission)
  );
  const granted = [...manifest.permissions.required, ...optional];
  return {
    pluginId: manifest.id,
    pinnedHash: hash,
    granted,
    enabled: true,
    approvedVersion: manifest.version,
    approvedPermissions: {
      required: [...manifest.permissions.required],
      optional: [...manifest.permissions.optional],
    },
    approvedFiles: Object.fromEntries(digests),
  };
}

export function approveBuiltInCopy(
  manifest: PluginManifest,
  hash: string,
  digests: ReadonlyMap<string, string>,
  shippedHash: string
): PluginApproval {
  const optionalGranted = manifest.permissions.optional;
  return {
    ...approvePluginCopy(manifest, hash, digests, optionalGranted),
    enabled: false,
    builtIn: { shippedHash },
  };
}

function declaredNetworkHosts(manifest: Pick<PluginManifest, "permissions">): ReadonlySet<string> {
  return new Set(
    [...manifest.permissions.required, ...manifest.permissions.optional].filter((permission) =>
      permission.startsWith(NETWORK_PERMISSION_PREFIX)
    )
  );
}

export function runtimeNetworkHosts(
  approval: PluginApproval,
  manifest: Pick<PluginManifest, "permissions">
): string[] {
  const declared = declaredNetworkHosts(manifest);
  return approval.granted
    .filter(
      (permission) => permission.startsWith(NETWORK_PERMISSION_PREFIX) && !declared.has(permission)
    )
    .map((permission) => permission.slice(NETWORK_PERMISSION_PREFIX.length));
}

export function grantRuntimeNetworkHost(approval: PluginApproval, host: string): PluginApproval {
  const permission = `${NETWORK_PERMISSION_PREFIX}${host}` as PluginPermissionId;
  if (approval.granted.includes(permission)) return approval;
  return { ...approval, granted: [...approval.granted, permission] };
}

export function keepRuntimeNetworkHosts(
  previous: PluginApproval | null,
  next: PluginApproval,
  manifest: PluginManifest
): PluginApproval {
  if (previous === null || !next.granted.includes("hosts:request")) return next;
  let kept = next;
  for (const host of runtimeNetworkHosts(previous, manifest)) {
    kept = grantRuntimeNetworkHost(kept, host);
  }
  return kept;
}

export function revokePermission(
  approval: PluginApproval,
  permission: PluginPermissionId,
  manifest: PluginManifest
): PluginApproval {
  if (!approval.granted.includes(permission)) return approval;
  let granted = approval.granted.filter((current) => current !== permission);
  if (permission === "hosts:request") {
    const runtime = new Set(
      runtimeNetworkHosts(approval, manifest).map((host) => `${NETWORK_PERMISSION_PREFIX}${host}`)
    );
    granted = granted.filter((current) => !runtime.has(current));
  }
  const required = manifest.permissions.required.includes(permission);
  return required ? { ...approval, granted, enabled: false } : { ...approval, granted };
}

export function disablePlugin(approval: PluginApproval): PluginApproval {
  return { ...approval, enabled: false };
}

export function hasMissingRequired(
  entry: Pick<PluginManagementEntry, "approval" | "manifest">
): boolean {
  if (entry.approval === null) return false;
  return entry.manifest.permissions.required.some(
    (permission) => !entry.approval?.granted.includes(permission)
  );
}

export function recordStartupError(pluginId: string, refusal: PluginActivationRefusal): void {
  const message = startupErrorValue(refusal);
  if (message === null) return;
  const approval = getPluginApproval(pluginId);
  if (!approval || approval.startupError === message) return;
  savePluginApproval({ ...approval, startupError: message });
}

export function clearStartupError(pluginId: string): void {
  const approval = getPluginApproval(pluginId);
  if (!approval || approval.startupError === undefined) return;
  const cleared: PluginApproval = { ...approval };
  delete cleared.startupError;
  savePluginApproval(cleared);
}

export function enablePlugin(
  approval: PluginApproval,
  manifest: PluginManifest
): PluginEnableResult {
  const missing = manifest.permissions.required.filter(
    (permission) => !approval.granted.includes(permission)
  );
  if (missing.length > 0) {
    return { ok: false, reason: "required-permissions-missing", missing, approval };
  }
  return { ok: true, approval: { ...approval, enabled: true } };
}
