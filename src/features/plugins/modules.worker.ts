import { computePluginModulePlan } from "@/features/plugins/module-plan";
import type {
  PluginModulePlanRequest,
  PluginModulePlanResponse,
} from "@/features/plugins/module-plan";

const scope = self as unknown as {
  postMessage(message: PluginModulePlanResponse): void;
  onmessage: ((event: MessageEvent<PluginModulePlanRequest>) => void) | null;
};

scope.onmessage = (event: MessageEvent<PluginModulePlanRequest>) => {
  const message = event.data;
  if (message?.type !== "plan") {
    scope.postMessage({ type: "error", message: "Unknown module-plan request" });
    return;
  }

  computePluginModulePlan(message.files, message.entry).then(
    (plan) => scope.postMessage({ type: "result", plan }),
    (error: unknown) =>
      scope.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : String(error),
      })
  );
};
