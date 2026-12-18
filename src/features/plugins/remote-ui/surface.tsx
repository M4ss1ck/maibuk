import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RemoteRootRenderer } from "@remote-dom/react/host";
import type { PluginRemoteUi } from "@/features/plugins/remote-ui/receiver";

interface BoundaryProps {
  fallback: ReactNode;
  onError: (message: string) => void;
  children: ReactNode;
}

class RemoteUiErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError(error.message);
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function PluginRemoteUiSurface({
  ui,
  onError,
}: {
  ui: PluginRemoteUi;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <RemoteUiErrorBoundary
      onError={onError}
      fallback={
        <p role="alert" className="text-sm text-muted-foreground">
          {t("plugins.ui.couldNotDisplay")}
        </p>
      }
    >
      <div data-plugin-ui-surface="" className="contents">
        <RemoteRootRenderer receiver={ui.receiver} components={ui.components} />
      </div>
    </RemoteUiErrorBoundary>
  );
}
