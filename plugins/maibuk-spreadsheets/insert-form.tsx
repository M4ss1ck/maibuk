import { useEffect, useState } from "react";
import { PLUGIN_UI_LIMITS, ui, type PluginClient } from "@/plugin-sdk";
import { type SpreadsheetsKey, format, translate } from "./i18n";
import { RANGE_CHOICE, type SpreadsheetSession } from "./session";
import { type PlaceTarget, type Transfer, chartName, listPlaceTargets } from "./transfer";

interface InsertFormProps {
  client: PluginClient;
  session: SpreadsheetSession;
  transfer: Transfer;
  language: string;
  initialChoice: string;
}

export function InsertForm(props: InsertFormProps) {
  const { client, session, transfer, language } = props;
  const t = (key: SpreadsheetsKey) => translate(language, key);
  const [choice, setChoice] = useState(props.initialChoice);
  const [targets, setTargets] = useState<PlaceTarget[] | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [isFailed, setIsFailed] = useState(false);

  useEffect(() => {
    let active = true;
    listPlaceTargets(client, language).then(
      (next) => {
        if (!active) return;
        setTargets(next.slice(0, PLUGIN_UI_LIMITS.maxOptions));
        setTargetId(next[0]?.id ?? null);
      },
      () => {
        if (active) setIsFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [client, language]);

  const charts = session.charts();
  const options = [
    {
      value: RANGE_CHOICE,
      label: format(t("insert.range"), { range: session.getState().view?.selection ?? "" }),
    },
    ...charts.map((chart) => ({
      value: chart.id,
      label: format(t("insert.chart"), { title: chartName(language, charts, chart) }),
    })),
  ];
  const target = targets?.find((one) => one.id === targetId);

  function submit(): void {
    if (target === undefined) return;
    session.closeInsertForm();
    void transfer.insert(choice, target);
  }

  function savePng(): void {
    session.closeInsertForm();
    void transfer.savePng(choice);
  }

  return (
    <ui.View direction="column" gap="md">
      <ui.Select
        label={t("insert.what")}
        options={options}
        selectedKey={choice}
        onChange={(event) => setChoice(event.detail)}
      />
      {isFailed ? <ui.Status tone="danger">{t("insert.failed")}</ui.Status> : null}
      {targets === null ? (
        isFailed ? null : (
          <ui.Text tone="muted">{t("insert.loading")}</ui.Text>
        )
      ) : targets.length === 0 ? (
        <ui.Text tone="muted">{t("insert.noTargets")}</ui.Text>
      ) : (
        <ui.Select
          label={t("insert.target")}
          options={targets.map(({ id, label }) => ({ value: id, label }))}
          selectedKey={targetId ?? undefined}
          onChange={(event) => setTargetId(event.detail)}
        />
      )}
      <ui.View direction="row" gap="sm" justify="end" wrap>
        {choice === RANGE_CHOICE ? null : (
          <ui.Button variant="secondary" icon="download" onPress={savePng}>
            {t("insert.savePng")}
          </ui.Button>
        )}
        <ui.Button variant="secondary" onPress={session.closeInsertForm}>
          {t("dialog.cancel")}
        </ui.Button>
        <ui.Button variant="primary" isDisabled={target === undefined} onPress={submit}>
          {t("insert.submit")}
        </ui.Button>
      </ui.View>
    </ui.View>
  );
}
