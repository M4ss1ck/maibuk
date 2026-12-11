import type { WidgetFitLimits, WidgetPermissions } from "@/features/canvas/types";
import { buildWidgetDocument } from "@/features/canvas/widgetDocument";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";
import {
  WIDGET_INIT_MESSAGE,
  WIDGET_MEASURE_MESSAGE,
  WIDGET_SIZE_MESSAGE,
} from "@/features/canvas/widgetShim";

const MEASURE_TIMEOUT_MS = 3000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function measureWidget(
  html: string,
  permissions: WidgetPermissions,
  limits: WidgetFitLimits,
  tokens: Record<string, string>
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const { sandbox, csp } = buildWidgetSandbox(permissions);
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", sandbox);
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    iframe.srcdoc = buildWidgetDocument(html, csp, tokens);
    Object.assign(iframe.style, {
      position: "fixed",
      left: "-100000px",
      top: "0",
      visibility: "hidden",
      width: `${limits.maxWidth}px`,
      height: `${limits.maxHeight}px`,
    });

    let settled = false;
    let port: MessagePort | null = null;
    let timeout: ReturnType<typeof setTimeout> | null = null;

    const finish = (size: { width: number; height: number } | null) => {
      if (settled) return;
      settled = true;
      if (timeout !== null) clearTimeout(timeout);
      port?.close();
      iframe.remove();
      resolve(size);
    };

    timeout = setTimeout(() => finish(null), MEASURE_TIMEOUT_MS);

    iframe.addEventListener("load", () => {
      if (settled) return;
      const channel = new MessageChannel();
      port = channel.port2;
      port.onmessage = (event: MessageEvent) => {
        const data: unknown = event.data;
        if (!isRecord(data) || data.kind !== WIDGET_SIZE_MESSAGE) return;
        const { width, height } = data;
        if (
          typeof width !== "number" ||
          !Number.isFinite(width) ||
          typeof height !== "number" ||
          !Number.isFinite(height)
        ) {
          finish(null);
          return;
        }
        finish({ width, height });
      };
      iframe.contentWindow?.postMessage({ kind: WIDGET_INIT_MESSAGE }, "*", [channel.port1]);
      port.postMessage({ kind: WIDGET_MEASURE_MESSAGE });
    });

    document.body.append(iframe);
  });
}
