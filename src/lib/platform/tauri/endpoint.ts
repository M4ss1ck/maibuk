import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  EndpointAdapter,
  EndpointListenerState,
  EndpointRequestMessage,
} from "@/lib/platform/types";

export const tauriPluginEndpoint: EndpointAdapter = {
  async sync(ids, onRequest) {
    const channel = new Channel<EndpointRequestMessage>();
    channel.onmessage = (message) => onRequest(message);
    return invoke<EndpointListenerState>("plugin_endpoint_sync", { ids, onRequest: channel });
  },
  async respond(requestId, status, headers, body, streaming) {
    await invoke("plugin_endpoint_respond", {
      requestId,
      status,
      headers,
      body: body ?? null,
      streaming,
    });
  },
  async chunk(requestId, chunk) {
    return invoke<boolean>("plugin_endpoint_chunk", { requestId, chunk });
  },
  async end(requestId) {
    await invoke("plugin_endpoint_end", { requestId });
  },
};
