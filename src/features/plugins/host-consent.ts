import { create } from "zustand";

export interface PluginHostConsentRequest {
  id: number;
  pluginId: string;
  pluginName: string;
  host: string;
}

interface PluginHostConsentState {
  requests: PluginHostConsentRequest[];
}

export const usePluginHostConsentStore = create<PluginHostConsentState>()(() => ({
  requests: [],
}));

let nextRequestId = 1;
const resolvers = new Map<number, (approved: boolean) => void>();

export function requestNetworkHostConsent(input: {
  pluginId: string;
  pluginName: string;
  host: string;
}): Promise<boolean> {
  const id = nextRequestId++;
  return new Promise<boolean>((resolve) => {
    resolvers.set(id, resolve);
    usePluginHostConsentStore.setState((state) => ({
      requests: [...state.requests, { id, ...input }],
    }));
  });
}

export function answerNetworkHostConsent(id: number, approved: boolean): void {
  const resolve = resolvers.get(id);
  if (resolve === undefined) return;
  resolvers.delete(id);
  usePluginHostConsentStore.setState((state) => ({
    requests: state.requests.filter((request) => request.id !== id),
  }));
  resolve(approved);
}

export function isLocalOrPrivateHost(host: string): boolean {
  const lowered = host.toLowerCase();
  if (lowered === "localhost" || lowered.endsWith(".localhost") || lowered.endsWith(".local")) {
    return true;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lowered);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((octet) => octet > 255)) return false;
  const [a, b] = octets;
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}
