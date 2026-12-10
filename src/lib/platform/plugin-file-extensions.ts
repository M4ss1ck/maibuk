export function hasPluginFileExtension(name: string, extensions: readonly string[]): boolean {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return false;
  return extensions.includes(name.slice(dot + 1).toLowerCase());
}

export function uniqueGrants<T extends { grant: string }>(grants: Iterable<T>): T[] {
  const byId = new Map<string, T>();
  for (const grant of grants) if (!byId.has(grant.grant)) byId.set(grant.grant, grant);
  return [...byId.values()];
}
