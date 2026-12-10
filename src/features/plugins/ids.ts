import type { PluginContributionId, PluginRenameProblem } from "@/features/plugins/types";

export const PLUGIN_PREFIX = "plugin.";

export const PLUGIN_ID_SOURCE = "[a-z0-9-]{3,64}";
export const LOCAL_ID_SOURCE = "[a-z][a-zA-Z0-9]{0,47}";

export const PLUGIN_ID_PATTERN = new RegExp(`^${PLUGIN_ID_SOURCE}$`);
export const LOCAL_ID_PATTERN = new RegExp(`^${LOCAL_ID_SOURCE}$`);

const FULL_ID_PATTERN = new RegExp(`^plugin\\.(${PLUGIN_ID_SOURCE})\\.(${LOCAL_ID_SOURCE})$`);

export function isPluginContributionId(value: string): value is PluginContributionId {
  return FULL_ID_PATTERN.test(value);
}

export function pluginIdOfContribution(value: string): string | null {
  return FULL_ID_PATTERN.exec(value)?.[1] ?? null;
}

export function localIdOfContribution(value: string): string | null {
  return FULL_ID_PATTERN.exec(value)?.[2] ?? null;
}

export class PluginRenameError extends Error {
  readonly problem: PluginRenameProblem;
  readonly from: string;
  readonly to: string | null;

  constructor(problem: PluginRenameProblem, message: string, from: string, to: string | null) {
    super(message);
    this.name = "PluginRenameError";
    this.problem = problem;
    this.from = from;
    this.to = to;
  }
}

export function collapseContributionRenames(
  renames: Readonly<Record<string, string>>,
  declared: ReadonlySet<string>,
  kind: string
): Readonly<Record<string, string>> {
  for (const [from, to] of Object.entries(renames)) {
    if (!LOCAL_ID_PATTERN.test(from) || !LOCAL_ID_PATTERN.test(to)) {
      throw new PluginRenameError(
        "not-local-id",
        `Plugin ${kind} rename "${from}" targets "${to}", which is not a Plugin-local id`,
        from,
        to
      );
    }
    if (declared.has(from)) {
      throw new PluginRenameError(
        "source-declared",
        `Plugin ${kind} rename source "${from}" is a declared ${kind}`,
        from,
        null
      );
    }
  }
  const collapsed: Record<string, string> = {};
  for (const from of Object.keys(renames)) {
    const seen = new Set<string>([from]);
    let target = renames[from];
    while (renames[target] !== undefined) {
      if (seen.has(target)) {
        throw new PluginRenameError(
          "cycle",
          `Plugin ${kind} rename for "${from}" cycles`,
          from,
          target
        );
      }
      seen.add(target);
      target = renames[target];
    }
    if (!declared.has(target)) {
      throw new PluginRenameError(
        "target-undeclared",
        `Plugin ${kind} rename "${from}" targets "${target}", which is not a declared ${kind}`,
        from,
        target
      );
    }
    collapsed[from] = target;
  }
  return collapsed;
}
