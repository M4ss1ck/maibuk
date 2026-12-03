/**
 * Whether a file name ends in one of `extensions` (lowercase, no dot), ignoring
 * the name's case, the way a folder `files.pick` filters what it grants. A dot
 * file such as `.epub` names no extension.
 */
export function hasPluginFileExtension(name: string, extensions: readonly string[]): boolean {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return false;
  return extensions.includes(name.slice(dot + 1).toLowerCase());
}

/**
 * One grant per grant id, in first-seen order: picking the same file twice in
 * one pick grants it once. Both File Grant stores share this.
 */
export function uniqueGrants<T extends { grant: string }>(grants: Iterable<T>): T[] {
  const byId = new Map<string, T>();
  for (const grant of grants) if (!byId.has(grant.grant)) byId.set(grant.grant, grant);
  return [...byId.values()];
}
