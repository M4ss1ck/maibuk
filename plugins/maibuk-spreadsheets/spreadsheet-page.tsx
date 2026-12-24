// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import { useEffect, useState, useSyncExternalStore, type ComponentType } from "react";
import { ui, type PluginClient } from "@/plugin-sdk";
import { ChartForm } from "./chart-form";
import { InsertForm } from "./insert-form";
import { type SpreadsheetsKey, translate, useLanguage } from "./i18n";
import type { SaveStatus, SessionFailure, SpreadsheetSession } from "./session";
import { MAX_NAME_LENGTH } from "./spreadsheets";
import type { Transfer } from "./transfer";

export const SPREADSHEET_PAGE_ID = "spreadsheet";
export const SPREADSHEET_FRAME_SRC = "assets/ui/spreadsheet.html";

const SAVE_KEYS: Readonly<Record<SaveStatus, SpreadsheetsKey>> = {
  saved: "editor.saved",
  saving: "editor.saving",
  failed: "editor.saveFailed",
};

const FAILURE_KEYS: Readonly<Record<SessionFailure, SpreadsheetsKey>> = {
  unreadable: "editor.unreadable",
  engine: "editor.stopped",
  deleted: "editor.deleted",
};

const BAR_CSS = `
div:has(> div > label) { padding-bottom: 0.5rem; }
div:has(> label) { width: auto; flex: 0 1 20rem; min-width: 8rem; margin-inline-end: auto; }
label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
input { border-color: transparent; background: transparent; font-weight: 600; text-overflow: ellipsis; }
input:hover, input:focus { border-color: var(--color-border); }
`;

export interface SpreadsheetPageDeps {
  client: PluginClient;
  runtime: {
    readonly session: SpreadsheetSession | null;
    readonly transfer: Transfer | null;
    saveOnLeave(session: SpreadsheetSession): Promise<void>;
    backToList(): Promise<void>;
    reopen(): Promise<void>;
  };
}

export function createSpreadsheetPage(deps: SpreadsheetPageDeps): ComponentType {
  const { client, runtime } = deps;

  function Editor({ session, transfer }: { session: SpreadsheetSession; transfer: Transfer }) {
    const isUnready = () => state.view === null || state.failure !== null;
    const language = useLanguage(client);
    const t = (key: SpreadsheetsKey) => translate(language, key);
    const state = useSyncExternalStore(session.subscribe, session.getState);
    const [title, setTitle] = useState(state.title);
    const [renameFailed, setRenameFailed] = useState(false);

    useEffect(
      () => () => {
        session.closeChartForm();
        session.closeInsertForm();
        void runtime.saveOnLeave(session);
      },
      [session]
    );

    function rename(): void {
      const next = title.trim().slice(0, MAX_NAME_LENGTH);
      if (next === "" || next === state.title) {
        setTitle(state.title);
        return;
      }
      setTitle(next);
      session.rename(next).then(
        () => setRenameFailed(false),
        () => {
          setTitle(state.title);
          setRenameFailed(true);
        }
      );
    }

    return (
      <ui.View direction="column" gap="none">
        <ui.Surface css={BAR_CSS}>
          <ui.View direction="row" gap="sm" align="center">
            <ui.IconButton
              label={t("editor.back")}
              icon="arrow-left"
              onPress={() => void runtime.backToList()}
            />
            <ui.TextField
              label={t("editor.name")}
              value={title}
              onInput={(event) => setTitle(event.detail)}
              onChange={rename}
            />
            {state.failure === "deleted" ? null : state.save === "failed" ? (
              <>
                <ui.Status tone="danger">{t("editor.saveFailed")}</ui.Status>
                <ui.Button variant="secondary" size="sm" onPress={() => void session.save()}>
                  {t("editor.retry")}
                </ui.Button>
              </>
            ) : (
              <ui.Text tone="muted">{t(SAVE_KEYS[state.save])}</ui.Text>
            )}
            {renameFailed ? <ui.Status tone="danger">{t("editor.renameFailed")}</ui.Status> : null}
            {state.chartFailed ? (
              <ui.Status tone="danger">{t("editor.chartFailed")}</ui.Status>
            ) : null}
            <ui.Button
              variant="secondary"
              size="sm"
              icon="chart-column"
              isDisabled={isUnready()}
              onPress={() => void session.insertChart()}
            >
              {t("editor.chart")}
            </ui.Button>
            <ui.IconButton
              label={t("editor.import")}
              icon="upload"
              isDisabled={isUnready()}
              onPress={() => void transfer.importCsv()}
            />
            <ui.IconButton
              label={t("editor.export")}
              icon="download"
              isDisabled={isUnready()}
              onPress={() => void transfer.exportCsv()}
            />
            <ui.Button
              variant="secondary"
              size="sm"
              icon="file-input"
              isDisabled={isUnready()}
              onPress={() => session.openInsertForm("range")}
            >
              {t("editor.insert")}
            </ui.Button>
          </ui.View>
        </ui.Surface>
        {state.failure === null ? (
          <ui.Frame src={SPREADSHEET_FRAME_SRC} title={t("editor.frameTitle")} fill />
        ) : (
          <ui.View direction="column" gap="md" align="start">
            <ui.Status tone="danger">{t(FAILURE_KEYS[state.failure])}</ui.Status>
            {state.failure === "deleted" ? (
              <ui.Button onPress={() => void runtime.backToList()}>{t("editor.back")}</ui.Button>
            ) : null}
          </ui.View>
        )}
        <ui.Modal
          title={t(
            state.chartForm?.isNew === false ? "chartForm.editTitle" : "chartForm.insertTitle"
          )}
          isOpen={state.chartForm !== null}
          onOpenChange={(event) => {
            if (!event.detail) session.closeChartForm();
          }}
        >
          {state.chartForm === null ? null : (
            <ChartForm
              key={state.chartForm.chart.id}
              language={language}
              chart={state.chartForm.chart}
              isNew={state.chartForm.isNew}
              sheets={state.view?.sheets ?? []}
              onSubmit={session.putChart}
              onDelete={() => session.removeChart(state.chartForm?.chart.id ?? "")}
              onCancel={session.closeChartForm}
              onSavePng={() => {
                const id = state.chartForm?.chart.id ?? "";
                session.closeChartForm();
                void transfer.savePng(id);
              }}
              onInsert={() => session.openInsertForm(state.chartForm?.chart.id ?? "range")}
            />
          )}
        </ui.Modal>
        <ui.Modal
          title={t("insert.title")}
          isOpen={state.insertForm !== null}
          onOpenChange={(event) => {
            if (!event.detail) session.closeInsertForm();
          }}
        >
          {state.insertForm === null ? null : (
            <InsertForm
              client={client}
              session={session}
              transfer={transfer}
              language={language}
              initialChoice={state.insertForm.choice}
            />
          )}
        </ui.Modal>
      </ui.View>
    );
  }

  return function SpreadsheetPage() {
    const language = useLanguage(client);
    const [isReopening, setIsReopening] = useState(runtime.session === null);
    useEffect(() => {
      if (!isReopening) return;
      void runtime
        .reopen()
        .catch(() => {})
        .finally(() => setIsReopening(false));
    }, [isReopening]);
    const { session, transfer } = runtime;
    if (isReopening && session === null) return <ui.View direction="column" gap="none" />;
    if (session !== null && transfer !== null) {
      return <Editor key={session.id} session={session} transfer={transfer} />;
    }
    return (
      <ui.View direction="column" gap="md" align="start">
        <ui.Text>{translate(language, "editor.none")}</ui.Text>
        <ui.Button onPress={() => void runtime.backToList()}>
          {translate(language, "editor.back")}
        </ui.Button>
      </ui.View>
    );
  };
}
