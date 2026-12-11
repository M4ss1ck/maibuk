import { writeEpubFixtures } from "./fixtures/epubs";
import { writeImageFixtures } from "./fixtures/images";
import { buildPluginFixtures } from "./plugin-fixtures-build";
import { startRequestLog } from "./request-log";
import { writeSeedFiles } from "./seed/seeds";

export default async function globalSetup(): Promise<() => Promise<void>> {
  const requestLog = await startRequestLog();
  await Promise.all([
    writeSeedFiles(),
    writeEpubFixtures(),
    writeImageFixtures(),
    buildPluginFixtures({ origin: requestLog.origin }),
  ]);
  return requestLog.close;
}
