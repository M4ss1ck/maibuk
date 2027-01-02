import type { PluginToolDef } from "@/features/plugins/contributions-registry";
import { PLUGIN_PREFIX } from "@/features/plugins/ids";
import type {
  PluginApiOutput,
  PluginBroker,
  PluginContributionId,
  PluginLifecycle,
  PluginManifest,
} from "@/features/plugins/types";
import { PLUGIN_TOOL_CALL_REQUEST, PluginApiError } from "@/plugin-sdk/protocol";

export const PLUGIN_TOOL_TIMEOUT_MS = 25_000;

export const PLUGIN_TOOL_MAX_TEXT = 50_000;

const MAX_REPORTED_ISSUES = 5;

export type StartPluginToolOwner = (tool: PluginToolDef) => Promise<Pick<PluginBroker, "request">>;

export function pluginToolDefs(manifest: PluginManifest): PluginToolDef[] {
  return (manifest.contributes?.tools ?? []).map((tool) => ({
    pluginId: manifest.id,
    displayName: manifest.name,
    localId: tool.id,
    id: `${PLUGIN_PREFIX}${manifest.id}.${tool.id}` as PluginContributionId,
    summary: tool.summary,
    description: tool.description,
    input: tool.input,
    writes: tool.writes,
  }));
}

export function describePluginTools(
  tools: readonly PluginToolDef[]
): PluginApiOutput<"tools.list"> {
  return tools.map(({ id, pluginId, displayName, summary, description, input, writes }) => ({
    id,
    pluginId,
    pluginName: displayName,
    summary,
    description,
    input,
    writes,
  }));
}

async function checkInput(tool: PluginToolDef, input: unknown): Promise<void> {
  const { z } = await import("zod");
  const schema = z.fromJSONSchema(tool.input as Parameters<typeof z.fromJSONSchema>[0]);
  const parsed = schema.safeParse(input);
  if (parsed.success) return;
  const reasons = parsed.error.issues.slice(0, MAX_REPORTED_ISSUES).map((issue) => {
    const path = issue.path.map(String).join(".");
    return path === "" ? issue.message : `${path}: ${issue.message}`;
  });
  throw new PluginApiError({ code: "invalid-params", message: reasons.join("; ") });
}

function toolFailure(tool: PluginToolDef, error: unknown): PluginApiError {
  const message = error instanceof Error ? error.message : String(error);
  return new PluginApiError({
    code:
      error instanceof PluginApiError && error.code === "library-unavailable"
        ? "library-unavailable"
        : "internal-error",
    message: `${tool.displayName} could not run ${tool.id}: ${message}`,
  });
}

function answerText(answer: unknown): string {
  if (typeof answer !== "string") throw new Error("it did not answer with text");
  if (answer.length > PLUGIN_TOOL_MAX_TEXT) {
    throw new Error(
      `its answer has ${answer.length} characters, over the limit of ${PLUGIN_TOOL_MAX_TEXT}`
    );
  }
  return answer;
}

export async function callPluginTool(
  tools: readonly PluginToolDef[],
  startOwner: StartPluginToolOwner,
  call: { id: string; input: Record<string, unknown> }
): Promise<{ text: string }> {
  const tool = tools.find((candidate) => candidate.id === call.id);
  if (tool === undefined) {
    throw new PluginApiError({
      code: "invalid-params",
      message: `No Plugin Tool ${call.id} is available`,
    });
  }
  await checkInput(tool, call.input);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error(`it did not answer within ${PLUGIN_TOOL_TIMEOUT_MS / 1000} seconds`));
    }, PLUGIN_TOOL_TIMEOUT_MS);
  });
  const run = async (): Promise<unknown> => {
    const broker = await startOwner(tool);
    if (expired) return null;
    return broker.request(PLUGIN_TOOL_CALL_REQUEST, { tool: tool.localId, input: call.input });
  };
  try {
    return { text: answerText(await Promise.race([run(), timeout])) };
  } catch (error) {
    throw toolFailure(tool, error);
  } finally {
    clearTimeout(timer);
  }
}

export function startOwnerWith(lifecycle: PluginLifecycle | null): StartPluginToolOwner {
  return async ({ pluginId }) => {
    if (lifecycle === null) throw new Error("no Plugin is running");
    if (lifecycle.state(pluginId)?.status !== "ready") {
      const started = await lifecycle.start(pluginId, "warmStart");
      if (!started.ok) throw new Error("it could not start");
    }
    const runtime = lifecycle.runtime(pluginId);
    if (runtime === null) throw new Error("it is not running");
    return runtime.broker;
  };
}
