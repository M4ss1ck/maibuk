import { useState } from "react";
import { ui } from "@/plugin-sdk";
import { formatRange, formatValue, parseRange, parseValue, type SheetName } from "./a1";
import { CHART_TYPES, type Chart, type ChartType, newId, type Threshold } from "./charts";
import { format, type SpreadsheetsKey, translate } from "./i18n";

export interface ChartFormProps {
  language: string;
  chart: Chart;
  isNew: boolean;
  sheets: readonly SheetName[];
  onSubmit(chart: Chart): void;
  onDelete(): void;
  onSavePng(): void;
  onInsert(): void;
  onCancel(): void;
}

interface Row {
  id: string;
  label: string;
  value: string;
}

const TYPE_KEYS: Readonly<Record<ChartType, SpreadsheetsKey>> = {
  line: "chartForm.line",
  bar: "chartForm.bar",
  radar: "chartForm.radar",
};

const RANGE_ERRORS = {
  empty: "chartForm.rangeRequired",
  invalid: "chartForm.rangeInvalid",
  "no-sheet": "chartForm.noSheet",
} as const;

const RANGE = "range";

export function ChartForm(props: ChartFormProps) {
  const { language, chart, isNew, sheets } = props;
  const t = (key: SpreadsheetsKey) => translate(language, key);
  const [draft, setDraft] = useState(() => ({
    type: chart.type,
    title: chart.title,
    range: chart.range ? formatRange(chart.range, sheets, chart.sheetId) : "",
    orientation: chart.orientation,
    headerRow: chart.headerRow,
    headerColumn: chart.headerColumn,
    horizontal: chart.horizontal,
    stacked: chart.stacked,
  }));
  const [rows, setRows] = useState<Row[]>(() =>
    chart.thresholds.map(({ id, label, value }) => ({
      id,
      label,
      value: formatValue(value, language, sheets, chart.sheetId),
    }))
  );
  const [errors, setErrors] = useState<Record<string, SpreadsheetsKey | undefined>>({});
  // A field takes focus by mounting again: the Worker cannot focus a host element.
  const [focus, setFocus] = useState<Record<string, number>>({});
  const hasThresholds = draft.type !== "radar";

  function rangeError(text: string): SpreadsheetsKey | undefined {
    const parsed = parseRange(text, sheets, chart.sheetId);
    return parsed.ok ? undefined : RANGE_ERRORS[parsed.reason];
  }

  function valueError(text: string): SpreadsheetsKey | undefined {
    return parseValue(text, language, sheets, chart.sheetId) === null
      ? "chartForm.valueInvalid"
      : undefined;
  }

  const check = (field: string, error: SpreadsheetsKey | undefined) =>
    setErrors((current) => ({ ...current, [field]: error }));

  const change = (patch: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  function changeRow(id: string, patch: Partial<Row>): void {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function submit(): void {
    const found: Record<string, SpreadsheetsKey | undefined> = {
      [RANGE]: rangeError(draft.range),
    };
    if (hasThresholds) for (const row of rows) found[row.id] = valueError(row.value);
    setErrors(found);
    const bad = Object.keys(found).find((field) => found[field] !== undefined);
    const parsed = parseRange(draft.range, sheets, chart.sheetId);
    if (bad !== undefined || !parsed.ok) {
      if (bad !== undefined) {
        setFocus((current) => ({ ...current, [bad]: (current[bad] ?? 0) + 1 }));
      }
      return;
    }
    const thresholds: Threshold[] = hasThresholds
      ? rows.map((row) => ({
          ...chart.thresholds.find(({ id }) => id === row.id),
          id: row.id,
          label: row.label.trim(),
          value: parseValue(row.value, language, sheets, chart.sheetId),
        }))
      : chart.thresholds;
    props.onSubmit({
      ...chart,
      ...draft,
      title: draft.title.trim(),
      range: parsed.range,
      thresholds,
    });
  }

  const error = (field: string) => {
    const key = errors[field];
    return key === undefined ? undefined : t(key);
  };

  const checkbox = (field: "headerRow" | "headerColumn" | "horizontal" | "stacked") => (
    <ui.Checkbox
      label={t(`chartForm.${field}`)}
      isSelected={draft[field]}
      onChange={(event) => change({ [field]: event.detail })}
    />
  );

  return (
    <ui.View direction="column" gap="md">
      {!isNew && chart.range === null ? (
        <ui.Status tone="warning">{t("chartForm.rangeDeleted")}</ui.Status>
      ) : null}
      <ui.Select
        label={t("chartForm.type")}
        options={CHART_TYPES.map((type) => ({ value: type, label: t(TYPE_KEYS[type]) }))}
        selectedKey={draft.type}
        onChange={(event) => change({ type: event.detail as ChartType })}
      />
      <ui.TextField
        label={t("chartForm.title")}
        value={draft.title}
        onInput={(event) => change({ title: event.detail })}
      />
      <ui.TextField
        key={`${RANGE}-${focus[RANGE] ?? 0}`}
        label={t("chartForm.range")}
        description={t("chartForm.rangeHint")}
        value={draft.range}
        autoFocus={focus[RANGE] !== undefined}
        errorMessage={error(RANGE)}
        onInput={(event) => {
          change({ range: event.detail });
          check(RANGE, undefined);
        }}
        onChange={(event) => check(RANGE, rangeError(event.detail))}
      />
      <ui.RadioGroup
        label={t("chartForm.series")}
        orientation="horizontal"
        options={[
          { value: "columns", label: t("chartForm.columns") },
          { value: "rows", label: t("chartForm.rows") },
        ]}
        selectedKey={draft.orientation}
        onChange={(event) => change({ orientation: event.detail as Chart["orientation"] })}
      />
      {checkbox("headerRow")}
      {checkbox("headerColumn")}
      {draft.type === "bar" ? (
        <>
          {checkbox("horizontal")}
          {checkbox("stacked")}
        </>
      ) : null}
      {hasThresholds ? (
        <ui.View direction="column" gap="sm" align="start">
          <ui.Text weight="semibold">{t("chartForm.thresholds")}</ui.Text>
          {rows.map((row, index) => (
            <ui.View key={row.id} direction="row" gap="sm" align="start">
              <ui.TextField
                label={format(t("chartForm.label"), { number: index + 1 })}
                value={row.label}
                autoFocus={row.label === "" && row.value === ""}
                onInput={(event) => changeRow(row.id, { label: event.detail })}
              />
              <ui.TextField
                key={`${row.id}-${focus[row.id] ?? 0}`}
                label={format(t("chartForm.value"), { number: index + 1 })}
                value={row.value}
                autoFocus={focus[row.id] !== undefined}
                errorMessage={error(row.id)}
                onInput={(event) => {
                  changeRow(row.id, { value: event.detail });
                  check(row.id, undefined);
                }}
                onChange={(event) => check(row.id, valueError(event.detail))}
              />
              <ui.IconButton
                label={format(t("chartForm.removeThreshold"), { number: index + 1 })}
                icon="x"
                onPress={() => setRows((current) => current.filter(({ id }) => id !== row.id))}
              />
            </ui.View>
          ))}
          <ui.Button
            variant="secondary"
            size="sm"
            icon="plus"
            onPress={() =>
              setRows((current) => [...current, { id: newId(), label: "", value: "" }])
            }
          >
            {t("chartForm.addThreshold")}
          </ui.Button>
        </ui.View>
      ) : null}
      <ui.View direction="row" gap="sm" justify="end" wrap>
        {isNew ? null : (
          <>
            <ui.Button variant="destructive" icon="trash-2" onPress={props.onDelete}>
              {t("chartForm.delete")}
            </ui.Button>
            <ui.Button variant="secondary" icon="download" onPress={props.onSavePng}>
              {t("insert.savePng")}
            </ui.Button>
            <ui.Button variant="secondary" icon="file-input" onPress={props.onInsert}>
              {t("insert.title")}
            </ui.Button>
          </>
        )}
        <ui.Button variant="secondary" onPress={props.onCancel}>
          {t("dialog.cancel")}
        </ui.Button>
        <ui.Button variant="primary" onPress={submit}>
          {t(isNew ? "chartForm.add" : "chartForm.save")}
        </ui.Button>
      </ui.View>
    </ui.View>
  );
}
