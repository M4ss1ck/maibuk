import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type BrowserContext, type BrowserType, test as base, expect } from "@playwright/test";
import { REPO_ROOT } from "./seed/seeds";
import {
  needsPersistentContext,
  prepareDevice,
  type BuiltInPluginSeed,
  type LibrarySeed,
  type PluginApprovalSeed,
  type PluginSeed,
  type PluginSeedEntry,
  type TutorialProgressSeed,
} from "./storage";

interface Options {
  library: LibrarySeed;
  tutorialProgress: TutorialProgressSeed;
  plugins: Iterable<PluginSeed | PluginSeedEntry>;
  unapprovedPlugins: PluginSeed[];
  pluginApprovals: PluginApprovalSeed[];
  builtInPlugins: Iterable<BuiltInPluginSeed>;
  usesPluginDirectory: boolean;
  persistentContext: boolean;
  macPlatform: boolean;
}

interface Fixtures {
  mod: "ControlOrMeta" | "Meta";
}

const VENDOR_MODELS = resolve(REPO_ROOT, "vendor/moonshine/models");
const CATALOG = JSON.parse(
  readFileSync(resolve(REPO_ROOT, "src/features/dictation/catalog.json"), "utf8")
) as { id: string; files: { name: string; url: string }[] }[];
const MODEL_FILES = new Map(
  CATALOG.flatMap((spec) =>
    spec.files.map((f) => [f.url, join(VENDOR_MODELS, spec.id, f.name)] as const)
  )
);

export async function makeHermetic(context: BrowserContext): Promise<void> {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (route) => route.abort());
  await context.route("https://api.github.com/repos/M4ss1ck/maibuk/tags*", (route) =>
    route.fulfill({ json: [] })
  );
  await context.route(/^https:\/\/(download\.moonshine\.ai|huggingface\.co)\//, (route) => {
    const file = MODEL_FILES.get(route.request().url());
    return file && existsSync(file)
      ? route.fulfill({ path: file })
      : route.fulfill({ status: 404 });
  });
}

export async function launchOnFreshProfile(
  browserType: BrowserType,
  options?: Parameters<BrowserType["launchPersistentContext"]>[1]
): Promise<{ context: BrowserContext; close: () => Promise<void> }> {
  const profile = await mkdtemp(join(tmpdir(), "maibuk-e2e-webkit-"));
  const removeProfile = () => rm(profile, { recursive: true, force: true });
  try {
    const context = await browserType.launchPersistentContext(profile, options);
    return { context, close: () => context.close().finally(removeProfile) };
  } catch (error) {
    await removeProfile();
    throw error;
  }
}

export const test = base.extend<Options & Fixtures>({
  library: ["empty", { option: true }],
  tutorialProgress: ["dismissed", { option: true }],
  plugins: [[], { option: true }],
  unapprovedPlugins: [[], { option: true }],
  pluginApprovals: [[], { option: true }],
  builtInPlugins: [[], { option: true }],
  usesPluginDirectory: [false, { option: true }],
  persistentContext: [false, { option: true }],
  macPlatform: [false, { option: true }],

  mod: async ({ macPlatform }, use) => {
    await use(macPlatform ? "Meta" : "ControlOrMeta");
  },

  context: async (
    {
      context,
      browserName,
      playwright,
      plugins,
      unapprovedPlugins,
      usesPluginDirectory,
      persistentContext,
    },
    use
  ) => {
    const wantsPersistent =
      needsPersistentContext({ browserName, plugins, unapprovedPlugins, usesPluginDirectory }) ||
      (persistentContext && browserName === "webkit");
    if (!wantsPersistent) {
      await use(context);
      return;
    }
    const persistent = await launchOnFreshProfile(playwright[browserName]);
    try {
      await use(persistent.context);
    } finally {
      await persistent.close();
    }
  },

  page: async (
    {
      page,
      library,
      tutorialProgress,
      plugins,
      unapprovedPlugins,
      pluginApprovals,
      builtInPlugins,
      macPlatform,
    },
    use
  ) => {
    await makeHermetic(page.context());
    if (macPlatform) {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel" });
        const uaData = (navigator as Navigator & { userAgentData?: object }).userAgentData;
        if (uaData) {
          Object.defineProperty(Object.getPrototypeOf(uaData), "platform", { get: () => "macOS" });
        }
      });
    }
    await prepareDevice(page, {
      library,
      tutorial: tutorialProgress,
      plugins,
      unapprovedPlugins,
      pluginApprovals,
      builtInPlugins,
    });
    await use(page);
  },
});

export { expect };
