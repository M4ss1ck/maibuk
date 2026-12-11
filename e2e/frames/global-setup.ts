import { buildPluginFixtures } from "../support/plugin-fixtures-build";
import { writeSeedFiles } from "../support/seed/seeds";

export default async function globalSetup(): Promise<void> {
  await Promise.all([writeSeedFiles(), buildPluginFixtures({ origin: "" })]);
}
