import { diffPluginPermissions } from "@/features/plugins/manifest-compat";
import { compareSemver, parseSemver } from "@/features/plugins/semver";
import type { PluginFileDiff, PluginReview, PluginReviewInput } from "@/features/plugins/types";

function diffFiles(
  approvedFiles: Record<string, string>,
  digests: ReadonlyMap<string, string>
): PluginFileDiff {
  const added: string[] = [];
  const changed: string[] = [];
  for (const [path, digest] of digests) {
    const previous = approvedFiles[path];
    if (previous === undefined) added.push(path);
    else if (previous !== digest) changed.push(path);
  }
  const removed = Object.keys(approvedFiles).filter((path) => !digests.has(path));
  return { added: added.sort(), removed: removed.sort(), changed: changed.sort() };
}

function isOlder(approvedVersion: string, currentVersion: string): boolean {
  const approved = parseSemver(approvedVersion);
  const current = parseSemver(currentVersion);
  if (approved === null || current === null) return false;
  return compareSemver(current, approved) < 0;
}

export function reviewPluginCopy(input: PluginReviewInput): PluginReview {
  const { approval, digests, hash, manifest } = input;
  if (approval === null) {
    return {
      status: "not-approved",
      files: diffFiles({}, digests),
      permissions: diffPluginPermissions(null, manifest.permissions),
      olderVersion: false,
    };
  }
  return {
    status: approval.pinnedHash === hash ? "approved" : "review-required",
    files: diffFiles(approval.approvedFiles, digests),
    permissions: diffPluginPermissions(approval.approvedPermissions, manifest.permissions),
    olderVersion: isOlder(approval.approvedVersion, manifest.version),
  };
}
