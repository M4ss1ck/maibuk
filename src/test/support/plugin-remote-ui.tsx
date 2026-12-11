import { act, render } from "@testing-library/react";
import { RemoteRootRenderer } from "@remote-dom/react/host";
import { createRoot, type Root } from "react-dom/client";
import type { ComponentType, ReactNode } from "react";
import { createPluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import type { PluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import type { PluginFrameHost } from "@/components/plugins/PluginFrame";
import { PluginUiMutationObserver } from "@/plugin-sdk/ui-observer";

export interface RemoteUiHarness {
  ui: PluginRemoteUi;
  violations: PluginUiViolation[];
  mount(node: ReactNode): Promise<void>;
  stopWorker(): void;
  cleanup(): void;
}

export function renderRemoteUi(options?: {
  wrapper?: ComponentType<{ children: ReactNode }>;
  frameHost?: PluginFrameHost;
}): RemoteUiHarness {
  const violations: PluginUiViolation[] = [];
  const ui = createPluginRemoteUi({
    onViolation: (violation) => violations.push(violation),
    ...(options?.frameHost === undefined ? {} : { frameHost: options.frameHost }),
  });

  const container = document.createElement("div");
  const observer = new PluginUiMutationObserver(ui.connection);
  observer.observe(container);
  let root: Root | null = createRoot(container);

  const host = <RemoteRootRenderer receiver={ui.receiver} components={ui.components} />;
  render(options?.wrapper ? <options.wrapper>{host}</options.wrapper> : host);

  return {
    ui,
    violations,
    async mount(node) {
      await act(async () => {
        root?.render(node);
      });
    },
    stopWorker() {
      act(() => {
        root?.unmount();
      });
      root = null;
      observer.disconnect();
    },
    cleanup() {
      act(() => {
        root?.unmount();
      });
      root = null;
      observer.disconnect();
      ui.dispose();
    },
  };
}
