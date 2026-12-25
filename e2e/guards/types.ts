export type Area =
  | "shell"
  | "books"
  | "chapters"
  | "editor"
  | "side-panel"
  | "presentations"
  | "notes"
  | "ephemeral"
  | "canvas"
  | "cover"
  | "history"
  | "library-data"
  | "settings"
  | "metrics"
  | "tutorial"
  | "embed"
  | "plugins"
  | "sync";

export type RowStatus = "planned" | "accepted" | "not-accepted";

export type RowTag =
  | "chromium-only"
  | "mac-platform"
  | "touch"
  | "pointer"
  | "sandbox"
  | "clock"
  | "download"
  | "filechooser"
  | "fault"
  | "simulated";

export interface MatrixRow {
  id: string;
  area: Area;
  workflow: string;
  edges: string[];
  terms: string[];
  shortcuts: string[];
  routes: string[];
  fixture: string;
  tags: RowTag[];
  status: RowStatus;
  issue?: string;
}

interface ExclusionBase {
  reason: string;
  owner: string;
}

export type Exclusion = ExclusionBase &
  (
    | { kind: "context-section"; section: string }
    | { kind: "term"; items: string[] }
    | { kind: "shortcut"; items: string[] }
    | { kind: "route"; items: string[] }
    | { kind: "behavior"; items: string[] }
  );

export const GITHUB_ISSUE_URL = /https:\/\/github\.com\/M4ss1ck\/maibuk\/issues\/\d+/;
