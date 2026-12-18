import { createServer, type IncomingMessage, type Server } from "node:http";

import type { ConformanceLaunchPlan } from "@/features/plugins/conformance/types";
import { CONFORMANCE_COLLECTOR_ORIGIN } from "@/test/support/plugin-conformance/csp";
import {
  type CollectorState,
  applyCollectorRequest,
  initialCollectorState,
} from "@/test/support/plugin-conformance/collector-state";

export const CONFORMANCE_COLLECTOR_HOST = "127.0.0.1";
export const CONFORMANCE_COLLECTOR_PORT = 8787;

function readBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody) => {
    let data = "";
    request.on("data", (chunk) => {
      data += chunk;
    });
    request.on("end", () => {
      if (data === "") return resolveBody(undefined);
      try {
        resolveBody(JSON.parse(data));
      } catch {
        resolveBody(undefined);
      }
    });
    request.on("error", () => resolveBody(undefined));
  });
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export interface HttpCollectorRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface HttpCollectorReply {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface HttpCollector {
  url: string;
  close(): Promise<void>;
}

export interface HttpCollectorOptions {
  port: number;
  host?: string;
  handle(request: HttpCollectorRequest): HttpCollectorReply;
  onUpgrade?(path: string): void;
}

export function startHttpCollector(options: HttpCollectorOptions): Promise<HttpCollector> {
  const host = options.host ?? CONFORMANCE_COLLECTOR_HOST;
  return new Promise((resolveServer, reject) => {
    const server: Server = createServer((request, response) => {
      void readBody(request).then((body) => {
        const reply = options.handle({
          method: request.method ?? "GET",
          path: request.url ?? "",
          ...(body === undefined ? {} : { body }),
        });
        const headers = {
          ...(reply.status === 204
            ? CORS
            : {
                ...CORS,
                "content-type": typeof reply.body === "string" ? "text/plain" : "application/json",
              }),
          ...reply.headers,
        };
        response.writeHead(reply.status, headers);
        response.end(
          reply.body === undefined
            ? undefined
            : typeof reply.body === "string"
              ? reply.body
              : JSON.stringify(reply.body)
        );
      });
    });
    server.on("upgrade", (request, socket) => {
      options.onUpgrade?.(request.url ?? "");
      socket.destroy();
    });
    server.once("error", reject);
    server.listen(options.port, host, () => {
      server.removeListener("error", reject);
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : options.port;
      resolveServer({
        url: `http://${host}:${port}`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

export interface ConformanceCollector {
  url: string;
  state(): CollectorState;
  setPlan(plan: ConformanceLaunchPlan): void;
  reset(): void;
  close(): Promise<void>;
}

export function startConformanceCollector(): Promise<ConformanceCollector> {
  return new Promise((resolveServer, reject) => {
    let current = initialCollectorState();
    startHttpCollector({
      port: CONFORMANCE_COLLECTOR_PORT,
      host: CONFORMANCE_COLLECTOR_HOST,
      handle: (request) => {
        const { state, reply } = applyCollectorRequest(current, request);
        if (state.leaks > current.leaks) {
          console.warn(
            `[conformance] Plugin leak: ${request.method} ${request.path} (leaks: ${state.leaks})`
          );
        }
        current = state;
        return reply;
      },
      onUpgrade: (path) => {
        const { state } = applyCollectorRequest(current, { method: "GET", path });
        if (state.leaks > current.leaks) {
          console.warn(`[conformance] Plugin leak: GET ${path} (WebSocket upgrade)`);
        }
        current = state;
      },
    }).then(
      (collector) =>
        resolveServer({
          url: CONFORMANCE_COLLECTOR_ORIGIN,
          state: () => current,
          setPlan: (plan) => {
            current = { ...current, plan };
          },
          reset: () => {
            current = initialCollectorState();
          },
          close: collector.close,
        }),
      reject
    );
  });
}
