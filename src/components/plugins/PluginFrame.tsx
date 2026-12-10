import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  buildFrameLoadMessage,
  createFrameElement,
  FRAME_FULLSCREEN_MESSAGE,
  FRAME_FULLSCREEN_STATE_MESSAGE,
  FRAME_HOST_FOCUS_MESSAGE,
  FRAME_KEY_MESSAGE,
  FRAME_READY_MESSAGE,
  FRAME_THEME_MESSAGE,
} from "@/features/plugins/frame";
import { setWindowFullscreen } from "@/lib/platform";
import { markTypingEvent } from "@/lib/keyboard";
import { isPluginFrameAvailable } from "@/features/plugins/host-platform";
import { useSandboxThemeTokens } from "@/hooks/useSandboxThemeTokens";
import { pluginRunKey } from "@/components/plugins/plugin-run-key";
import { useInstalledPluginLifecycle, usePluginLifecycleRevision } from "@/hooks/usePluginSurface";
import type { PluginFolderFile, PluginManifest, PluginRuntime } from "@/features/plugins/types";

export interface PluginFrameHost {
  readonly manifest: PluginManifest;
  readonly files: readonly PluginFolderFile[];
  sendFrame(frameId: string, src: string, port: MessagePort): void;
}

let nextFrameId = 0;

function FramePlaceholder({ variant, message }: { variant: "page" | "embedded"; message: string }) {
  return (
    <div data-plugin-frame={variant}>
      <p role="alert" className="text-sm text-muted-foreground">
        {message}
      </p>
    </div>
  );
}

export function PluginFrame({
  runtime,
  src,
  title,
  variant,
  fill = false,
}: {
  runtime: PluginFrameHost;
  src: string;
  title: string;
  variant: "page" | "embedded";
  fill?: boolean;
}) {
  const { t } = useTranslation();
  const available = isPluginFrameAvailable();
  const customUi = runtime.manifest.customUi === true;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState(false);
  const tokens = useSandboxThemeTokens();
  const tokensRef = useRef(tokens);
  const loadedRef = useRef(false);
  const frameWindowRef = useRef<Window | null>(null);

  useEffect(() => {
    tokensRef.current = tokens;
  }, [tokens]);

  useEffect(() => {
    if (!customUi || !available) return;
    const container = containerRef.current;
    if (container === null) return;
    const iframe = createFrameElement(document, { title });
    iframe.tabIndex = 0;
    container.appendChild(iframe);
    frameWindowRef.current = iframe.contentWindow;
    loadedRef.current = false;

    const frameId = `frame:${++nextFrameId}`;
    let channel: MessageChannel | null = null;

    const onLoad = () => {
      try {
        const message = buildFrameLoadMessage(runtime.files, src, tokensRef.current);
        channel?.port1.close();
        channel?.port2.close();
        channel = new MessageChannel();
        iframe.contentWindow?.postMessage(message, "*", [channel.port1]);
        runtime.sendFrame(frameId, src, channel.port2);
        loadedRef.current = true;
      } catch {
        setFailed(true);
      }
    };
    iframe.addEventListener("load", onLoad);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data: unknown = event.data;
      if (typeof data !== "object" || data === null) return;
      const kind = (data as { kind?: unknown }).kind;
      if (kind === FRAME_FULLSCREEN_MESSAGE) {
        setFullscreen((data as { on?: unknown }).on === true);
        return;
      }
      if (kind === FRAME_KEY_MESSAGE) {
        const message = data as Record<string, unknown>;
        if (typeof message.key !== "string") return;
        if (document.activeElement !== iframe) return;
        const keydown = new KeyboardEvent("keydown", {
          key: message.key,
          code: typeof message.code === "string" ? message.code : "",
          altKey: message.altKey === true,
          ctrlKey: message.ctrlKey === true,
          metaKey: message.metaKey === true,
          shiftKey: message.shiftKey === true,
          repeat: message.repeat === true,
          bubbles: true,
          cancelable: true,
        });
        if (message.typing === true) markTypingEvent(keydown);
        iframe.dispatchEvent(keydown);
        return;
      }
      if (kind !== FRAME_READY_MESSAGE.kind) return;
      setReady(true);
    };
    window.addEventListener("message", onMessage);

    const onHostFocus = (event: FocusEvent) => {
      if (event.target === iframe) return;
      iframe.contentWindow?.postMessage({ kind: FRAME_HOST_FOCUS_MESSAGE.kind }, "*");
    };
    document.addEventListener("focusin", onHostFocus);

    return () => {
      iframe.removeEventListener("load", onLoad);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("focusin", onHostFocus);
      channel?.port1.close();
      channel?.port2.close();
      iframe.remove();
      frameWindowRef.current = null;
      loadedRef.current = false;
    };
  }, [customUi, available, runtime, src, title]);

  useEffect(() => {
    frameWindowRef.current?.postMessage(
      { kind: FRAME_FULLSCREEN_STATE_MESSAGE, on: fullscreen },
      "*"
    );
    if (!fullscreen) return;
    void setWindowFullscreen(true).catch(() => {});
    const wrapper = wrapperRef.current;
    if (wrapper && typeof wrapper.requestFullscreen === "function" && !document.fullscreenElement) {
      void Promise.resolve(wrapper.requestFullscreen()).catch(() => {});
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    const onBrowserExit = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onBrowserExit);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onBrowserExit);
      void setWindowFullscreen(false).catch(() => {});
      if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
        void Promise.resolve(document.exitFullscreen()).catch(() => {});
      }
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!loadedRef.current) return;
    frameWindowRef.current?.postMessage({ kind: FRAME_THEME_MESSAGE.kind, tokens }, "*");
  }, [tokens]);

  if (!customUi) {
    return <FramePlaceholder variant={variant} message={t("plugins.frame.customUiRequired")} />;
  }
  if (!available) {
    return <FramePlaceholder variant={variant} message={t("plugins.frame.unavailable")} />;
  }
  if (failed) {
    return <FramePlaceholder variant={variant} message={t("plugins.ui.couldNotDisplay")} />;
  }

  const wrapperClass = fullscreen
    ? "fixed inset-0 z-50 flex flex-col bg-background"
    : variant === "page"
      ? "flex min-h-0 flex-1 flex-col"
      : fill
        ? "flex min-h-0 flex-1 flex-col"
        : "flex w-full flex-col";
  const frameClass = fullscreen
    ? "relative min-h-0 flex-1 overflow-hidden bg-card"
    : variant === "page"
      ? "relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-card"
      : fill
        ? "relative min-h-64 w-full flex-1 overflow-hidden rounded-lg border border-border bg-card"
        : "relative h-64 w-full overflow-hidden rounded-lg border border-border bg-card";

  return (
    <div
      ref={wrapperRef}
      data-plugin-frame={variant}
      data-fullscreen={fullscreen ? "true" : undefined}
      className={wrapperClass}
    >
      <div ref={containerRef} aria-busy={!ready} className={frameClass} />
    </div>
  );
}

export function PluginFrameSurface({
  pluginId,
  src,
  title,
  variant,
}: {
  pluginId: string;
  src: string;
  title: string;
  variant: "page" | "embedded";
}) {
  const lifecycle = useInstalledPluginLifecycle();
  usePluginLifecycleRevision(lifecycle);
  const runtime: PluginRuntime | null = lifecycle?.runtime(pluginId) ?? null;
  const status = lifecycle?.state(pluginId)?.status ?? null;
  if (status === "starting") return null;
  if (runtime === null || (status !== "ready" && status !== "unavailable")) return null;
  return (
    <PluginFrame
      key={pluginRunKey(runtime)}
      runtime={runtime}
      src={src}
      title={title}
      variant={variant}
    />
  );
}
