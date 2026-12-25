import type { SpeakerChannel } from "@/lib/platform/types";

const CHANNEL = "maibuk-presentation";

export function openWebSpeakerChannel(listener: (message: unknown) => void): SpeakerChannel {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event) => listener(event.data);
  return {
    post: (message) => channel.postMessage(message),
    close: () => channel.close(),
  };
}
