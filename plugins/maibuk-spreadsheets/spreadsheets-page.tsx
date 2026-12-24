// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { useEffect, useRef, useState, type ComponentType } from "react";
import { ui, type PluginClient } from "@/plugin-sdk";
import { format, mediumDate, translate, useLanguage, type SpreadsheetsKey } from "./i18n";
import type { LoadResult, SpreadsheetIndexEntry, SpreadsheetStore } from "./spreadsheets";

export const SPREADSHEETS_PAGE_ID = "spreadsheets";

export interface SpreadsheetsPageDeps {
  client: PluginClient;
  store: SpreadsheetStore;
  openSpreadsheet(id: string): Promise<LoadResult["status"]>;
  removeSpreadsheet(id: string): Promise<void>;
}

const LIST_CSS = `
ul { display: flex; flex-direction: column; gap: 0.5rem; }
li { display: flex; align-items: center; gap: 0.5rem; min-width: 0; border: 1px solid var(--color-border); border-radius: 0.375rem; padding: 0.25rem; }
li > button:first-child { flex: 1; min-width: 0; height: auto; justify-content: flex-start; text-align: start; white-space: normal; font-weight: inherit; cursor: pointer; }
li > button > div { gap: 0.125rem; min-width: 0; }
li > button p { overflow-wrap: anywhere; white-space: normal; }
`;

type Dialog =
  | { kind: "create"; title: string; error: boolean }
  | { kind: "rename"; entry: SpreadsheetIndexEntry; title: string; error: boolean }
  | { kind: "delete"; entry: SpreadsheetIndexEntry }
  | null;

type FormDialog = Extract<NonNullable<Dialog>, { kind: "create" | "rename" }>;

function isForm(dialog: Dialog): dialog is FormDialog {
  return dialog?.kind === "create" || dialog?.kind === "rename";
}

export function createSpreadsheetsPage(deps: SpreadsheetsPageDeps): ComponentType {
  const { client, store, openSpreadsheet, removeSpreadsheet } = deps;

  return function SpreadsheetsPage() {
    const language = useLanguage(client);
    const t = (key: SpreadsheetsKey) => translate(language, key);
    const [entries, setEntries] = useState<SpreadsheetIndexEntry[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [dialog, setDialog] = useState<Dialog>(null);
    const [menuId, setMenuId] = useState<string | null>(null);
    const [notice, setNotice] = useState<SpreadsheetsKey | null>(null);
    const [busy, setBusy] = useState(false);
    const working = useRef(false);

    useEffect(() => {
      let active = true;
      setLoadFailed(false);
      void store
        .list()
        .then((next) => {
          if (active) setEntries(next);
        })
        .catch(() => {
          if (active) setLoadFailed(true);
        });
      return () => {
        active = false;
      };
    }, [attempt]);

    async function exclusive(task: () => Promise<void>): Promise<void> {
      if (working.current) return;
      working.current = true;
      setNotice(null);
      setBusy(true);
      try {
        await task();
      } finally {
        working.current = false;
        setBusy(false);
      }
    }

    function write(task: () => Promise<unknown>): void {
      void exclusive(async () => {
        try {
          await task();
          setDialog(null);
        } catch (error) {
          if (error instanceof Error && error.message === "empty-name") {
            setDialog((current) => (isForm(current) ? { ...current, error: true } : current));
            return;
          }
          setDialog(null);
          setNotice("list.saveFailed");
        }
        await store.list().then(setEntries, () => setLoadFailed(true));
      });
    }

    function open(id: string): void {
      void exclusive(async () => {
        try {
          const status = await openSpreadsheet(id);
          if (status === "damaged") setNotice("list.damaged");
          if (status === "missing") setNotice("list.openFailed");
        } catch {
          setNotice("list.openFailed");
        }
      });
    }

    function submit(): void {
      if (dialog?.kind === "create") write(() => store.create(dialog.title));
      else if (dialog?.kind === "rename") {
        write(() => store.rename(dialog.entry.id, dialog.title));
      } else if (dialog?.kind === "delete") write(() => removeSpreadsheet(dialog.entry.id));
    }

    function choose(next: Dialog): void {
      setMenuId(null);
      setDialog(next);
    }

    function duplicate(entry: SpreadsheetIndexEntry): void {
      setMenuId(null);
      write(() => store.duplicate(entry.id, format(t("duplicate.title"), { title: entry.title })));
    }

    if (loadFailed) {
      return (
        <ui.View direction="column" gap="md">
          <ui.Heading>{t("list.heading")}</ui.Heading>
          <ui.Status tone="danger">{t("list.loadFailed")}</ui.Status>
          <ui.View direction="row">
            <ui.Button variant="secondary" onPress={() => setAttempt((n) => n + 1)}>
              {t("list.retry")}
            </ui.Button>
          </ui.View>
        </ui.View>
      );
    }

    if (entries === null) return <ui.Text tone="muted">{t("list.loading")}</ui.Text>;

    const newButton = (
      <ui.Button
        variant="primary"
        icon="plus"
        isDisabled={busy}
        onPress={() => setDialog({ kind: "create", title: "", error: false })}
      >
        {t("list.new")}
      </ui.Button>
    );

    return (
      <ui.View direction="column" gap="lg">
        <ui.View direction="row" gap="md" align="center" justify="between" wrap>
          <ui.Heading>{t("list.heading")}</ui.Heading>
          {entries.length === 0 ? null : newButton}
        </ui.View>

        {notice === null ? null : <ui.Status tone="warning">{t(notice)}</ui.Status>}

        {entries.length === 0 ? (
          <ui.EmptyState
            title={t("list.emptyTitle")}
            description={t("list.emptyDescription")}
            icon="table-2"
          >
            {newButton}
          </ui.EmptyState>
        ) : (
          <ui.Surface css={LIST_CSS}>
            <ui.List marker="none">
              {entries.map((entry) => (
                <ui.ListItem key={entry.id}>
                  <ui.Button variant="ghost" isDisabled={busy} onPress={() => open(entry.id)}>
                    <ui.View direction="column">
                      <ui.Text weight="semibold">{entry.title}</ui.Text>
                      <ui.Text size="sm" tone="muted">
                        {format(t("list.edited"), {
                          when: mediumDate(language, entry.updatedAt),
                        })}
                      </ui.Text>
                    </ui.View>
                  </ui.Button>
                  <ui.Popover
                    label={format(t("list.actions"), { title: entry.title })}
                    icon="ellipsis"
                    iconOnly
                    isOpen={menuId === entry.id}
                    onOpenChange={(event) => setMenuId(event.detail ? entry.id : null)}
                  >
                    <ui.View direction="column" gap="sm">
                      <ui.Button
                        variant="ghost"
                        icon="pencil"
                        isDisabled={busy}
                        onPress={() =>
                          choose({ kind: "rename", entry, title: entry.title, error: false })
                        }
                      >
                        {t("list.rename")}
                      </ui.Button>
                      <ui.Button
                        variant="ghost"
                        icon="copy"
                        isDisabled={busy}
                        onPress={() => duplicate(entry)}
                      >
                        {t("list.duplicate")}
                      </ui.Button>
                      <ui.Button
                        variant="ghost"
                        icon="trash-2"
                        isDisabled={busy}
                        onPress={() => choose({ kind: "delete", entry })}
                      >
                        {t("list.delete")}
                      </ui.Button>
                    </ui.View>
                  </ui.Popover>
                </ui.ListItem>
              ))}
            </ui.List>
          </ui.Surface>
        )}

        <ui.Modal
          title={t(dialog?.kind === "rename" ? "rename.title" : "create.title")}
          isOpen={isForm(dialog)}
          onOpenChange={(event) => {
            if (!event.detail) setDialog(null);
          }}
        >
          {isForm(dialog) ? (
            <ui.View direction="column" gap="md">
              <ui.TextField
                label={t("create.name")}
                value={dialog.title}
                autoFocus
                isRequired
                errorMessage={dialog.error ? t("dialog.emptyName") : undefined}
                onInput={(event) =>
                  setDialog((current) =>
                    isForm(current) ? { ...current, title: event.detail, error: false } : current
                  )
                }
              />
              <ui.View direction="row" gap="sm" justify="end">
                <ui.Button variant="secondary" onPress={() => setDialog(null)}>
                  {t("dialog.cancel")}
                </ui.Button>
                <ui.Button variant="primary" isDisabled={busy} onPress={submit}>
                  {t(dialog.kind === "create" ? "create.submit" : "rename.submit")}
                </ui.Button>
              </ui.View>
            </ui.View>
          ) : null}
        </ui.Modal>

        <ui.ConfirmDialog
          title={
            dialog?.kind === "delete"
              ? format(t("delete.title"), { title: dialog.entry.title })
              : t("delete.confirm")
          }
          description={t("delete.description")}
          confirmLabel={t("delete.confirm")}
          cancelLabel={t("dialog.cancel")}
          isDestructive
          isOpen={dialog?.kind === "delete"}
          onConfirm={submit}
          onOpenChange={(event) => {
            if (!event.detail)
              setDialog((current) => (current?.kind === "delete" ? null : current));
          }}
        />
      </ui.View>
    );
  };
}
