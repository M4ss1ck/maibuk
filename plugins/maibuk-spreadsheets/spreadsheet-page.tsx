// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { useEffect, useState, type ComponentType } from "react";
import { ui, type PluginClient } from "@/plugin-sdk";
import { translate, useLanguage } from "./i18n";
import type { SpreadsheetStore } from "./spreadsheets";

export const SPREADSHEET_PAGE_ID = "spreadsheet";

export interface SpreadsheetPageDeps {
  client: PluginClient;
  store: SpreadsheetStore;
  runtime: { readonly currentId: string | null; backToList(): Promise<void> };
}

export function createSpreadsheetPage(deps: SpreadsheetPageDeps): ComponentType {
  const { client, store, runtime } = deps;

  return function SpreadsheetPage() {
    const language = useLanguage(client);
    const [title, setTitle] = useState("");

    useEffect(() => {
      let active = true;
      void store
        .list()
        .then((entries) => {
          const entry = entries.find((candidate) => candidate.id === runtime.currentId);
          if (active && entry !== undefined) setTitle(entry.title);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, []);

    return (
      <ui.View direction="column" gap="md">
        <ui.View direction="row" gap="sm" align="center">
          <ui.IconButton
            label={translate(language, "editor.back")}
            icon="arrow-left"
            onPress={() => void runtime.backToList()}
          />
          <ui.Heading>{title}</ui.Heading>
        </ui.View>
      </ui.View>
    );
  };
}
