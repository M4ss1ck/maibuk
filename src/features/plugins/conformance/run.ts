import { currentToastMessages } from "@/components/ui/Toast";
import { listPluginApprovals } from "@/features/plugins/approvals";
import { PLUGIN_BLAME_WINDOW_MS } from "@/features/plugins/crash-containment";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { runConformanceChecks } from "@/features/plugins/conformance/checks";
import { createReporter } from "@/features/plugins/conformance/reporter";
import { createRuntimeSeam, readEngine, readPlatform } from "@/features/plugins/conformance/seam";
import type { ConformanceResult } from "@/features/plugins/conformance/types";

const LIFECYCLE_INSTALL_TIMEOUT_MS = 10_000;

const LIFECYCLE_POLL_MS = 50;

const BLAME_WINDOW_MARGIN_MS = 2_000;

async function waitForPluginLifecycle(): Promise<void> {
  const deadline = Date.now() + LIFECYCLE_INSTALL_TIMEOUT_MS;
  while (getPluginLifecycle() === null && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, LIFECYCLE_POLL_MS));
  }
}

export async function runConformance(): Promise<ConformanceResult> {
  const reporter = createReporter();
  await waitForPluginLifecycle();
  const plan = await reporter.launch({
    plugins: listPluginApprovals().map((approval) => ({
      id: approval.pluginId,
      enabled: approval.enabled,
    })),
    notices: currentToastMessages(),
  });

  if (plan === "launch-only") {
    await reporter.done();
    return { engine: readEngine(readPlatform()), checks: [] };
  }

  const seam = await createRuntimeSeam({
    heartbeat: () => reporter.heartbeat(),
    leaks: () => reporter.leaks(),
  });
  try {
    if (plan === "t8-only") {
      await new Promise((resolve) =>
        setTimeout(resolve, PLUGIN_BLAME_WINDOW_MS + BLAME_WINDOW_MARGIN_MS)
      );
    }
    const checks = await runConformanceChecks(seam, (check) => reporter.progress(check), { plan });
    const result: ConformanceResult = {
      engine: seam.engine,
      checks,
      ...(seam.timings === undefined ? {} : { timings: seam.timings }),
    };
    await reporter.result(result);
    await reporter.done();
    return result;
  } finally {
    seam.dispose?.();
  }
}
