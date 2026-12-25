import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { SpeakerChannel } from "@/lib/platform/types";

const EVENT = "presentation://message";
const LABEL = "speaker";

interface Envelope {
  from: string;
  message: unknown;
}

export async function openTauriSpeakerChannel(
  listener: (message: unknown) => void
): Promise<SpeakerChannel> {
  const own = getCurrentWebviewWindow().label;
  const unlisten = await listen<Envelope>(EVENT, ({ payload }) => {
    if (payload.from !== own) listener(payload.message);
  });
  return {
    post: (message) => void emit(EVENT, { from: own, message }),
    close: unlisten,
  };
}

export async function openTauriSpeakerWindow(path: string, title: string): Promise<void> {
  const existing = await WebviewWindow.getByLabel(LABEL);
  if (existing) {
    await existing.setFocus();
    return;
  }
  new WebviewWindow(LABEL, { url: path, title, width: 960, height: 640 });
}

export async function closeTauriSpeakerWindow(): Promise<void> {
  await getCurrentWebviewWindow().close();
}
