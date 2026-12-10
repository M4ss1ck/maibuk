import { createDbWorkerHandler } from "@/lib/db/db-worker-handler";
import type { DbRequest, DbResponse } from "@/lib/db/worker-protocol";

const scope = self as unknown as {
  postMessage(message: DbResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<DbRequest>) => void) | null;
};

const handler = createDbWorkerHandler();

let queue: Promise<void> = Promise.resolve();

scope.onmessage = (event: MessageEvent<DbRequest>) => {
  const request = event.data;
  queue = queue.then(async () => {
    const { response, transfer } = await handler.handle(request);
    scope.postMessage(response, transfer);
  });
};
