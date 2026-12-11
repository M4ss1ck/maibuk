import { executeCodecRequest } from "@/features/sync/sync-codec-dispatch";
import type { CodecRequest, CodecResponse } from "@/features/sync/sync-codec-types";

function respond(message: CodecResponse, transfer?: Transferable[]): void {
  self.postMessage(message, transfer ? { transfer } : undefined);
}

self.onmessage = (event: MessageEvent<CodecRequest>) => {
  void executeCodecRequest(event.data).then(({ message, transfer }) => respond(message, transfer));
};
