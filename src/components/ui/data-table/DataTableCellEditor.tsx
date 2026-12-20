import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import type { DataTableColumnDef } from "./types";

export interface DataTableCellEditorProps<Row> {
  column: DataTableColumnDef<Row>;
  value: unknown;
  error?: string;
  pending: boolean;
  focusToken: number;
  onCommit: (value: unknown) => void;
  onCancel: () => void;
  onChangeDraft: (value: unknown) => void;
}

const CONTROL_CLASS =
  "w-full min-w-0 rounded border border-border bg-background px-1 py-0.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50";

export function DataTableCellEditor<Row>({
  column,
  value,
  error,
  pending,
  focusToken,
  onCommit,
  onCancel,
  onChangeDraft,
}: DataTableCellEditorProps<Row>) {
  const { t } = useTranslation();
  const controlRef = useRef<HTMLElement | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const kind = column.editor?.kind;
  const label = t("dataTable.editCell", { column: column.header });
  const message = localError ?? error;

  useEffect(() => {
    controlRef.current?.focus();
  }, [focusToken]);

  useEffect(() => {
    if (localError !== null) controlRef.current?.focus();
  }, [localError]);

  if (kind === undefined) return null;

  const commitDraft = () => {
    if (pending) return;
    if (kind === "number") {
      const raw = String(value ?? "").trim();
      if (raw === "") {
        onCommit(null);
        return;
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        setLocalError(t("dataTable.invalidNumber"));
        return;
      }
      onCommit(parsed);
      return;
    }
    if (kind === "date") {
      const raw = String(value ?? "");
      onCommit(raw === "" ? null : raw);
      return;
    }
    if (kind === "switch") {
      onCommit(Boolean(value));
      return;
    }
    onCommit(String(value ?? ""));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!pending) onCancel();
      return;
    }
    if (event.key === "Enter") {
      if (isIgnoredKeyEvent(event.nativeEvent)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!pending) commitDraft();
    }
  };

  const handleBlur = () => {
    if (pending || kind === "switch") return;
    commitDraft();
  };

  const registerControl = (node: HTMLElement | null) => {
    controlRef.current = node;
  };

  const messageNode =
    message === null || message === undefined ? null : (
      <span role="alert" className="text-xs text-destructive">
        {message}
      </span>
    );

  const pendingNode = pending ? (
    <span role="status" aria-live="polite" className="text-xs text-muted-foreground">
      {t("dataTable.savingCell")}
    </span>
  ) : null;

  if (kind === "switch") {
    return (
      <>
        <input
          ref={registerControl}
          type="checkbox"
          role="switch"
          aria-label={label}
          aria-checked={Boolean(value)}
          aria-invalid={message === null || message === undefined ? undefined : true}
          checked={Boolean(value)}
          disabled={pending}
          className="h-4 w-4 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
          onChange={(event) => {
            const next = event.target.checked;
            setLocalError(null);
            onChangeDraft(next);
            onCommit(next);
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        />
        {messageNode}
        {pendingNode}
      </>
    );
  }

  if (kind === "select") {
    return (
      <>
        <select
          ref={registerControl}
          aria-label={label}
          aria-invalid={message === null || message === undefined ? undefined : true}
          value={String(value ?? "")}
          disabled={pending}
          className={CONTROL_CLASS}
          onChange={(event) => {
            const next = event.target.value;
            setLocalError(null);
            onChangeDraft(next);
            onCommit(next);
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        >
          {(column.editor?.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {messageNode}
        {pendingNode}
      </>
    );
  }

  return (
    <>
      <input
        ref={registerControl}
        type={kind === "date" ? "date" : "text"}
        inputMode={kind === "number" ? "decimal" : undefined}
        aria-label={label}
        aria-invalid={message === null || message === undefined ? undefined : true}
        value={String(value ?? "")}
        disabled={pending}
        className={CONTROL_CLASS}
        onChange={(event) => {
          setLocalError(null);
          onChangeDraft(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />
      {messageNode}
      {pendingNode}
    </>
  );
}
