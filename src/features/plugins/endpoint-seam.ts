import { getPluginApproval } from "@/features/plugins/approvals";
import { collectEndpointAnswer, dispatchEndpointRequest } from "@/features/plugins/endpoint";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { usePluginManagementStore } from "@/features/plugins/management";
import { bytesToBase64 } from "@/plugin-sdk/protocol";

export interface EndpointSeamRequest {
  method?: string;
  path: string;
  headers?: [string, string][];
  body?: string;
}

export interface EndpointSeamAnswer {
  status: number;
  headers: [string, string][];
  chunks: string[];
  text: string;
}

declare global {
  interface Window {
    __maibukEndpointSeam?: (
      pluginId: string,
      request: EndpointSeamRequest
    ) => Promise<EndpointSeamAnswer>;
    __maibukEndpointAddressSeam?: (port: number | null) => void;
  }
}

let nextRequestId = 1;

export async function dispatchSeamEndpointRequest(
  pluginId: string,
  request: EndpointSeamRequest
): Promise<EndpointSeamAnswer> {
  const answer = await collectEndpointAnswer((sink) => {
    dispatchEndpointRequest(
      {
        runtime: (id) => getPluginLifecycle()?.runtime(id) ?? null,
        approval: (id) => getPluginApproval(id),
      },
      {
        requestId: String(nextRequestId++),
        pluginId,
        request: {
          method: request.method ?? "GET",
          path: request.path,
          headers: [...(request.headers ?? [])],
          body: bytesToBase64(
            request.body === undefined ? new Uint8Array() : new TextEncoder().encode(request.body)
          ),
        },
      },
      sink
    );
  });
  const chunkDecoder = new TextDecoder();
  return {
    status: answer.status,
    headers: answer.headers,
    chunks: answer.chunks.map((chunk) => chunkDecoder.decode(chunk, { stream: true })),
    text: new TextDecoder().decode(answer.body),
  };
}

export function setSeamEndpointPort(port: number | null): void {
  usePluginManagementStore
    .getState()
    .setEndpoint(port === null ? { state: "off" } : { state: "listening", port });
}

export function installEndpointSeam(): void {
  window.__maibukEndpointSeam = dispatchSeamEndpointRequest;
  window.__maibukEndpointAddressSeam = setSeamEndpointPort;
}
