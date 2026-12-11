import type { DbWorkerHandler } from "@/lib/db/db-worker-handler";
import type { DbRequestPayload } from "@/lib/db/worker-protocol";
import { rebuildDbError } from "@/lib/db/worker-protocol";
import { WebDatabaseAdapter } from "@/lib/platform/web/database";
import type { DbWorkerTransport } from "@/lib/platform/web/db-client";

export function createInProcessTransport(handler: DbWorkerHandler): DbWorkerTransport {
  let nextId = 1;
  return {
    async request<T>(payload: DbRequestPayload): Promise<T> {
      const { response } = await handler.handle({ ...payload, id: nextId++ });
      if (!response.ok) throw rebuildDbError(response.error);
      return response.value as T;
    },
    terminate() {},
  };
}

export function createTestWebDatabase(handler: DbWorkerHandler): WebDatabaseAdapter {
  return new WebDatabaseAdapter(createInProcessTransport(handler));
}
