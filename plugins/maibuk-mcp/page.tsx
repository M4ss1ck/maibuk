// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { ui, type PluginClient } from "@/plugin-sdk";
import { LiveIndicator, LiveSections } from "./connections-panel";
import { translate, type McpKey } from "./i18n";
import { mcpUrl, snippet, SNIPPET_KINDS, type SnippetKind } from "./snippets";

export const CONNECT_PAGE_ID = "connect";

export const SHOWN_ADDRESS_STORAGE_KEY = "shownAddress";

export interface ConnectSnapshot {
  key: string | null;
  keyUnavailable: boolean;
  address: string | null;
}

export interface ConnectStore {
  get(): ConnectSnapshot;
  subscribe(listener: () => void): () => void;
  setKey(key: string | null): void;
  setKeyUnavailable(): void;
  setAddress(address: string | null): void;
}

export function createConnectStore(): ConnectStore {
  let state: ConnectSnapshot = { key: null, keyUnavailable: false, address: null };
  const listeners = new Set<() => void>();
  function publish(next: ConnectSnapshot): void {
    if (
      next.key === state.key &&
      next.address === state.address &&
      next.keyUnavailable === state.keyUnavailable
    ) {
      return;
    }
    state = next;
    for (const listener of listeners) listener();
  }
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setKey(key) {
      publish({ ...state, key, keyUnavailable: false });
    },
    setKeyUnavailable() {
      publish({ ...state, keyUnavailable: true });
    },
    setAddress(address) {
      publish({ ...state, address });
    },
  };
}

export interface ConnectActions {
  makeNewKey(): Promise<void>;
  copy(kind: SnippetKind): Promise<void>;
}

const COPIED_MS = 2_000;

export function createConnectPage(
  client: PluginClient,
  store: ConnectStore,
  actions: ConnectActions
): ComponentType {
  return function ConnectPage() {
    const language = useLanguage(client);
    const { key, address, keyUnavailable } = useSyncExternalStore(
      store.subscribe,
      store.get,
      store.get
    );
    const [copied, setCopied] = useState<SnippetKind | null>(null);
    const [notice, setNotice] = useState(false);
    const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
      () => () => {
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
      },
      []
    );

    useEffect(() => {
      let active = true;
      void (async () => {
        let stored: unknown;
        try {
          stored = await client.storage.get({ key: SHOWN_ADDRESS_STORAGE_KEY });
        } catch {
          return;
        }
        if (!active) return;
        if (typeof stored === "string" && stored !== "") {
          setNotice(address !== null && address !== stored);
          return;
        }
        if (address === null) return;
        try {
          await client.storage.set({ key: SHOWN_ADDRESS_STORAGE_KEY, value: address });
        } catch {}
        if (active) setNotice(false);
      })();
      return () => {
        active = false;
      };
    }, [client, address]);

    const t = (key: McpKey) => translate(language, key);

    async function copy(kind: SnippetKind): Promise<void> {
      await actions.copy(kind);
      setCopied(kind);
      if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), COPIED_MS);
    }

    async function dismissNotice(): Promise<void> {
      if (address !== null) {
        try {
          await client.storage.set({ key: SHOWN_ADDRESS_STORAGE_KEY, value: address });
        } catch {}
      }
      setNotice(false);
    }

    return (
      <ui.View direction="column" gap="lg" padding="md">
        <ui.View direction="row" gap="md" align="center" wrap>
          <ui.Heading level={2}>{t("heading")}</ui.Heading>
          <LiveIndicator language={language} />
        </ui.View>
        <ui.Text>{t("intro")}</ui.Text>

        {notice ? (
          <ui.View direction="row" gap="md" align="center" wrap>
            <ui.Status tone="warning">{t("reconnect")}</ui.Status>
            <ui.Button variant="secondary" onPress={() => void dismissNotice().catch(() => {})}>
              {t("done")}
            </ui.Button>
          </ui.View>
        ) : null}

        {address === null ? (
          <ui.Status tone="info">{t("unavailable")}</ui.Status>
        ) : key !== null ? (
          <ui.View direction="column" gap="lg">
            {SNIPPET_KINDS.map((kind) => (
              <ui.View key={kind} direction="column" gap="sm">
                <ui.Heading level={3}>{t(kind)}</ui.Heading>
                <ui.Code block>{snippet(kind, { url: mcpUrl(address), key })}</ui.Code>
                <ui.View direction="row" gap="md" align="center">
                  <ui.Button
                    variant="secondary"
                    size="sm"
                    onPress={() => void copy(kind).catch(() => {})}
                  >
                    {t("copy")}
                  </ui.Button>
                  {copied === kind ? <ui.Status tone="success">{t("copied")}</ui.Status> : null}
                </ui.View>
              </ui.View>
            ))}
          </ui.View>
        ) : keyUnavailable ? (
          <ui.Status tone="warning">{t("snippetsUnavailable")}</ui.Status>
        ) : (
          <ui.Status tone="info">{t("loading")}</ui.Status>
        )}

        <ui.View direction="row" gap="md" align="center" wrap>
          <ui.Button onPress={() => void actions.makeNewKey().catch(() => {})}>
            {t("newKey")}
          </ui.Button>
          <ui.Text tone="muted" size="sm">
            {t("newKeyNote")}
          </ui.Text>
        </ui.View>

        <LiveSections language={language} />
      </ui.View>
    );
  };
}

function useLanguage(client: PluginClient): string {
  const [language, setLanguage] = useState("en");
  useEffect(() => {
    let active = true;
    const apply = (next: string) => {
      if (active) setLanguage(next);
    };
    void client.language
      .get()
      .then((value) => apply(value.language))
      .catch(() => {});
    let unsubscribe: (() => Promise<void>) | null = null;
    void client
      .on("language.changed", (payload) => apply(payload.language))
      .then((off) => {
        unsubscribe = off;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unsubscribe !== null) void unsubscribe();
    };
  }, [client]);
  return language;
}
