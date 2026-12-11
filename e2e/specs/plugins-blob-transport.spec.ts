import {
  PLUGIN_BLOB_BYTES,
  PLUGIN_BLOB_TYPE,
  type BlobTransportRun,
  runBlobTransport,
} from "../support/plugins-sandbox";
import { expect, test } from "../support/test";

function expectIntactBlob(run: BlobTransportRun): void {
  expect(run.isBlob, "the blob message must carry a real Blob, not a plain object").toBe(true);
  expect(run.id).toBe(1);
  expect(run.size).toBe(PLUGIN_BLOB_BYTES);
  expect(run.type).toBe(PLUGIN_BLOB_TYPE);
  expect(run.afterPostSize).toBe(PLUGIN_BLOB_BYTES);
  expect(run.firstMismatch).toBe(-1);
}

test.describe("Plugin sandbox Blob transport @wf:plugins-sandbox @sandbox", () => {
  test("a Blob from a Plugin Worker arrives byte-for-byte", async ({ page }) => {
    await page.goto("/");
    expectIntactBlob(await runBlobTransport(page, "worker"));
  });

  test("a Blob from a Plugin Frame's Worker arrives byte-for-byte", async ({ page }) => {
    await page.goto("/");
    expectIntactBlob(await runBlobTransport(page, "frame"));
  });
});
