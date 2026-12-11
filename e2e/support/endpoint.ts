import type { Page } from "@playwright/test";
import type { EndpointSeamAnswer } from "@/features/plugins/endpoint-seam";

export type EndpointAnswer = EndpointSeamAnswer;

export interface EndpointRequestInit {
  method?: string;
  headers?: [string, string][];
  body?: string;
}

interface EndpointSeamWindow {
  __maibukEndpointSeam?: (
    pluginId: string,
    request: { method: string; path: string; headers: [string, string][]; body?: string }
  ) => Promise<EndpointAnswer>;
  __maibukEndpointAddressSeam?: (port: number | null) => void;
}

export async function dispatchEndpoint(
  page: Page,
  pluginId: string,
  path: string,
  method = "GET",
  init: Omit<EndpointRequestInit, "method"> = {}
): Promise<EndpointAnswer> {
  await page.waitForFunction(() => {
    const seam = (window as unknown as EndpointSeamWindow).__maibukEndpointSeam;
    return typeof seam === "function";
  });
  return page.evaluate(
    ({ pluginId, path, method, headers, body }) => {
      const seam = (window as unknown as EndpointSeamWindow).__maibukEndpointSeam;
      if (seam === undefined) throw new Error("the Plugin Endpoint seam is not installed");
      return seam(pluginId, { method, path, headers, body });
    },
    { pluginId, path, method, headers: init.headers ?? [], body: init.body }
  );
}

export async function setEndpointAddress(page: Page, port: number | null): Promise<void> {
  await page.waitForFunction(() => {
    const seam = (window as unknown as EndpointSeamWindow).__maibukEndpointAddressSeam;
    return typeof seam === "function";
  });
  await page.evaluate((next) => {
    const seam = (window as unknown as EndpointSeamWindow).__maibukEndpointAddressSeam;
    if (seam === undefined) throw new Error("the Plugin Endpoint address seam is not installed");
    seam(next);
  }, port);
}
