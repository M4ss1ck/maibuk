import {
  NODE_TYPE_ELEMENT,
  UPDATE_PROPERTY_TYPE_ATTRIBUTE,
  UPDATE_PROPERTY_TYPE_EVENT_LISTENER,
  UPDATE_PROPERTY_TYPE_PROPERTY,
  MUTATION_TYPE_INSERT_CHILD,
  MUTATION_TYPE_REMOVE_CHILD,
  MUTATION_TYPE_UPDATE_PROPERTY,
  MUTATION_TYPE_UPDATE_TEXT,
  type RemoteConnection,
  type RemoteMutationRecord,
  type RemoteNodeSerialization,
} from "@remote-dom/core";
import type {
  RemoteReceiver,
  RemoteReceiverNode,
  RemoteReceiverRoot,
} from "@remote-dom/core/receivers";
import { relativeFileProblem } from "@/features/plugins/manifest-validate";
import { getPluginUiElement, PLUGIN_UI_LIMITS } from "@/plugin-sdk/ui-table";
import type { PluginUiElement, PluginUiLimits, PluginUiProp } from "@/plugin-sdk/ui-table";

export type PluginUiViolationCode =
  | "unknown-element"
  | "unknown-prop"
  | "invalid-prop"
  | "invalid-child"
  | "unknown-event"
  | "unknown-method"
  | "too-many-nodes"
  | "too-many-records"
  | "too-many-batches";

export interface PluginUiViolation {
  code: PluginUiViolationCode;
  message: string;
  tag?: string;
  prop?: string;
}

export interface PluginUiValidatorOptions {
  receiver: RemoteReceiver;
  onViolation: (violation: PluginUiViolation) => void;
  limits?: PluginUiLimits;
  now?: () => number;
}

const MAX_STRING = 1_000_000;

const BATCH_WINDOW_MS = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface TreeShadow {
  tags: Map<string, string>;
  children: Map<string, string[]>;
  props: Map<string, Record<string, unknown>>;
  nodes: number;
}

interface BatchTracking {
  inserted: Set<string>;
  setProps: Map<string, Set<string>>;
}

function rememberProp(tracking: BatchTracking, id: string, name: string): void {
  let names = tracking.setProps.get(id);
  if (names === undefined) {
    names = new Set();
    tracking.setProps.set(id, names);
  }
  names.add(name);
}

function buildShadow(root: RemoteReceiverRoot): TreeShadow {
  const shadow: TreeShadow = {
    tags: new Map(),
    children: new Map(),
    props: new Map(),
    nodes: 0,
  };
  function visit(node: RemoteReceiverRoot | RemoteReceiverNode): void {
    shadow.nodes += 1;
    const ids: string[] = [];
    if (node.type === NODE_TYPE_ELEMENT) {
      shadow.tags.set(node.id, node.element);
      shadow.props.set(node.id, { ...node.properties });
    }
    for (const child of "children" in node ? node.children : []) {
      ids.push(child.id);
      visit(child);
    }
    shadow.children.set(node.id, ids);
  }
  visit(root);
  shadow.nodes -= 1;
  return shadow;
}

function unindexSubtree(id: string, shadow: TreeShadow, tracking: BatchTracking): void {
  const children = shadow.children.get(id) ?? [];
  for (const child of children) unindexSubtree(child, shadow, tracking);
  shadow.children.delete(id);
  shadow.tags.delete(id);
  shadow.props.delete(id);
  tracking.inserted.delete(id);
  tracking.setProps.delete(id);
  shadow.nodes -= 1;
}

function dataTableWindowProblem(shadow: TreeShadow, rootId: string, limit: number): string | null {
  const counts = new Map<string, number>();
  function visit(id: string, tables: readonly string[], inCell: boolean): void {
    const tag = shadow.tags.get(id);
    const nextTables = tag === "maibuk-data-table" ? [...tables, id] : tables;
    const nextInCell = inCell || tag === "maibuk-data-table-cell";
    if (nextInCell) {
      for (const tableId of nextTables) {
        counts.set(tableId, (counts.get(tableId) ?? 0) + 1);
      }
    }
    for (const child of shadow.children.get(id) ?? []) visit(child, nextTables, nextInCell);
  }
  visit(rootId, [], false);
  for (const count of counts.values()) {
    if (count > limit) {
      return `The Data Table has more than ${limit} custom-cell nodes in one window`;
    }
  }
  return null;
}

export const MAX_OPTION_SWATCHES = 12;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const HEX_COLOR_SHORT = /^#[0-9a-fA-F]{3}$/;

function isHexColor(value: unknown): boolean {
  return typeof value === "string" && (HEX_COLOR.test(value) || HEX_COLOR_SHORT.test(value));
}

function inlineChildProblem(
  parent: PluginUiElement,
  childTag: string,
  childProps: Readonly<Record<string, unknown>> | undefined
): string | null {
  if (parent.tag === "maibuk-data-table" && childTag !== "maibuk-data-table-cell") {
    return `The element ${childTag} cannot be a child of ${parent.tag}: ${parent.tag} accepts only maibuk-data-table-cell children`;
  }
  if (childTag === "maibuk-data-table-cell" && parent.tag !== "maibuk-data-table") {
    return `The element ${childTag} can only be a child of maibuk-data-table`;
  }
  if (parent.content !== "inline") return null;
  const child = getPluginUiElement(childTag);
  if (child === undefined) return null;
  if (child.inline !== true) {
    return `The element ${childTag} cannot be a child of ${parent.tag}: ${parent.tag} accepts only inline children`;
  }
  if (childTag === "maibuk-code" && childProps?.block === true) {
    return `The element ${childTag} cannot be a child of ${parent.tag}: a block Code is not allowed inside inline content`;
  }
  return null;
}

function findParentId(children: Map<string, string[]>, id: string): string | undefined {
  for (const [parentId, ids] of children) {
    if (ids.includes(id)) return parentId;
  }
  return undefined;
}

const DATA_TABLE_COLUMN_KINDS: ReadonlySet<string> = new Set([
  "text",
  "number",
  "date",
  "boolean",
  "custom",
]);
const DATA_TABLE_EDITOR_KINDS: ReadonlySet<string> = new Set([
  "text",
  "number",
  "select",
  "switch",
  "date",
]);
const DATA_TABLE_AGGREGATION_FNS: ReadonlySet<string> = new Set([
  "sum",
  "avg",
  "min",
  "max",
  "count",
]);
const DATA_TABLE_NUMBER_AGGREGATION_FNS: ReadonlySet<string> = new Set([
  "sum",
  "avg",
  "min",
  "max",
]);
const MAX_DATA_TABLE_AGGREGATIONS = 32;
const JSON_ENCODER = new TextEncoder();

function jsonByteLength(value: unknown): number | null {
  try {
    return JSON_ENCODER.encode(JSON.stringify(value)).length;
  } catch {
    return null;
  }
}

function propertyProblem(
  prop: PluginUiProp,
  value: unknown,
  limits: PluginUiLimits
): string | null {
  const maxOptions = limits.maxOptions;
  if (value === null || value === undefined) return null;
  switch (prop.kind) {
    case "string": {
      if (typeof value !== "string") return "must be a string";
      if (value.length > (prop.maxLength ?? MAX_STRING)) return "is longer than allowed";
      if (prop.format === "data-url" && !value.startsWith("data:")) return "must be a data URL";
      if (prop.format === "url") {
        try {
          const url = new URL(value);
          if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "mailto:") {
            return "must be an http, https, or mailto URL";
          }
        } catch {
          return "is not a valid URL";
        }
      }
      if (prop.format === "plugin-path") {
        const problem = relativeFileProblem(value, ".html");
        if (problem !== null) return problem;
      }
      return null;
    }
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number";
      if (prop.integer === true && !Number.isInteger(value)) return "must be a whole number";
      if (prop.minimum !== undefined && value < prop.minimum) return "is below its minimum";
      if (prop.maximum !== undefined && value > prop.maximum) return "is above its maximum";
      if (prop.exclusiveMinimum !== undefined && value <= prop.exclusiveMinimum) {
        return `must be greater than ${prop.exclusiveMinimum}`;
      }
      return null;
    }
    case "boolean":
      return typeof value === "boolean" ? null : "must be a boolean";
    case "enum":
      return typeof value === "string" && (prop.values ?? []).includes(value)
        ? null
        : "is not one of its allowed values";
    case "options": {
      if (!Array.isArray(value)) return "is not a valid option list";
      if (value.length > maxOptions) return `has more than ${maxOptions} entries`;
      const valid = value.every(
        (option) =>
          isRecord(option) && typeof option.value === "string" && typeof option.label === "string"
      );
      if (!valid) return "is not a valid option list";
      for (const option of value as Record<string, unknown>[]) {
        if (option.swatches === undefined) continue;
        if (!Array.isArray(option.swatches)) {
          return "has an option whose swatches are not a list";
        }
        if (option.swatches.length > MAX_OPTION_SWATCHES) {
          return `has an option with more than ${MAX_OPTION_SWATCHES} swatches`;
        }
        const hex = option.swatches.every(
          (swatch) => typeof swatch === "string" && HEX_COLOR.test(swatch)
        );
        if (!hex) return "has an option with a swatch that is not a #rrggbb color";
      }
      return null;
    }
    case "keys": {
      if (!Array.isArray(value)) return "is not a valid key list";
      const maxKeys = Math.min(prop.maxLength ?? maxOptions, maxOptions);
      if (value.length > maxKeys) return `has more than ${maxKeys} entries`;
      if (!value.every((key) => typeof key === "string")) return "is not a valid key list";
      if (prop.format === "hex-color" && !value.every(isHexColor)) {
        return "has an entry that is not a hex color";
      }
      return null;
    }
    case "series": {
      if (!Array.isArray(value)) return "is not a valid series list";
      const maxSeries = Math.min(prop.maxLength ?? maxOptions, maxOptions);
      if (value.length > maxSeries) return `has more than ${maxSeries} entries`;
      for (const series of value) {
        if (!isRecord(series)) return "is not a valid series list";
        if (typeof series.name !== "string") return "has a series without a name";
        if (series.name.length > 512) return "has a series with a name that is longer than allowed";
        if (!Array.isArray(series.values)) return "has a series whose values are not a list";
        if (series.values.length > maxOptions) {
          return `has a series with more than ${maxOptions} values`;
        }
        if (
          !series.values.every(
            (point) => point === null || (typeof point === "number" && Number.isFinite(point))
          )
        ) {
          return "has a series with a value that is not a finite number";
        }
      }
      return null;
    }
    case "columns": {
      if (!Array.isArray(value)) return "is not a valid column list";
      if (value.length === 0) return "has no columns";
      if (value.length > maxOptions) return `has more than ${maxOptions} entries`;
      const ids = new Set<string>();
      for (const column of value) {
        if (!isRecord(column)) return "is not a valid column list";
        if (typeof column.id !== "string" || column.id === "" || column.id.length > 512) {
          return "has a column without a valid id";
        }
        if (ids.has(column.id)) return "has duplicate column ids";
        ids.add(column.id);
        if (typeof column.header !== "string" || column.header.length > 512) {
          return "has a column without a header";
        }
        if (
          column.kind !== undefined &&
          (typeof column.kind !== "string" || !DATA_TABLE_COLUMN_KINDS.has(column.kind))
        ) {
          return "has a column with an unknown kind";
        }
        if (
          column.value !== undefined &&
          (typeof column.value !== "string" || column.value === "" || column.value.length > 512)
        ) {
          return "has a column with an invalid value field";
        }
        if (column.sortable !== undefined && typeof column.sortable !== "boolean") {
          return "has a column whose sortable flag is not a boolean";
        }
        if (column.filterable !== undefined && typeof column.filterable !== "boolean") {
          return "has a column whose filterable flag is not a boolean";
        }
        if (column.editor !== undefined) {
          if (!isRecord(column.editor)) return "has a column with an invalid editor";
          if (
            typeof column.editor.kind !== "string" ||
            !DATA_TABLE_EDITOR_KINDS.has(column.editor.kind)
          ) {
            return "has a column with an unknown editor kind";
          }
          const options = column.editor.options;
          if (options !== undefined) {
            if (!Array.isArray(options)) return "has a column editor with an invalid option list";
            if (options.length > maxOptions) {
              return `has a column editor with more than ${maxOptions} entries`;
            }
            if (
              !options.every(
                (option) =>
                  isRecord(option) &&
                  typeof option.value === "string" &&
                  typeof option.label === "string"
              )
            ) {
              return "has a column editor with an invalid option list";
            }
          }
        }
      }
      return null;
    }
    case "aggregations": {
      if (!Array.isArray(value)) return "is not a valid aggregation list";
      if (value.length > MAX_DATA_TABLE_AGGREGATIONS) {
        return `has more than ${MAX_DATA_TABLE_AGGREGATIONS} entries`;
      }
      for (const aggregation of value) {
        if (!isRecord(aggregation)) return "is not a valid aggregation list";
        if (
          typeof aggregation.column !== "string" ||
          aggregation.column === "" ||
          aggregation.column.length > 512
        ) {
          return "has an aggregation without a valid column";
        }
        if (typeof aggregation.fn !== "string" || !DATA_TABLE_AGGREGATION_FNS.has(aggregation.fn)) {
          return "has an aggregation with an unknown function";
        }
      }
      return null;
    }
    case "rows": {
      if (!Array.isArray(value)) return "is not a valid row list";
      if (value.length > limits.maxRows) return `has more than ${limits.maxRows} rows`;
      const bytes = jsonByteLength(value);
      if (bytes === null) return "has rows that are not JSON data";
      if (bytes > limits.maxRowsBytes) {
        return `is more than ${limits.maxRowsBytes} bytes of JSON`;
      }
      const ids = new Set<string>();
      for (const row of value) {
        if (!isRecord(row)) return "is not a valid row list";
        if (typeof row.id !== "string" || row.id === "" || row.id.length > 512) {
          return "has a row without a string id";
        }
        if (ids.has(row.id)) return "has duplicate row ids";
        ids.add(row.id);
        for (const [key, cell] of Object.entries(row)) {
          if (key === "id") continue;
          if (cell === null || cell === undefined) continue;
          if (typeof cell === "string" || typeof cell === "boolean") continue;
          if (typeof cell === "number" && Number.isFinite(cell)) continue;
          return "has a row with a cell value that is not text, a number, a boolean, or null";
        }
      }
      return null;
    }
    case "node":
      return "is a child slot, not a value";
  }
}

function chartProblem(
  props: Readonly<Record<string, unknown>>
): { prop: string; message: string } | null {
  const labels = props.labels;
  const type = props.type;
  if (!Array.isArray(labels) || typeof type !== "string") return null;
  if (type === "radar" && labels.length < 3) {
    return { prop: "labels", message: "must have at least 3 entries for a radar chart" };
  }
  if ((type === "pie" || type === "donut") && labels.length > 6) {
    return { prop: "labels", message: `has more than 6 entries for a ${type} chart` };
  }
  const series = props.series;
  if (!Array.isArray(series)) return null;
  if ((type === "pie" || type === "donut") && series.length !== 1) {
    return { prop: "series", message: `must have exactly 1 series for a ${type} chart` };
  }
  for (const item of series) {
    if (!isRecord(item) || !Array.isArray(item.values)) continue;
    if (item.values.length !== labels.length) {
      return { prop: "series", message: "must have one value per label in every series" };
    }
    if (
      (type === "pie" || type === "donut") &&
      item.values.some((value) => typeof value === "number" && value < 0)
    ) {
      return { prop: "series", message: `cannot have a negative value for a ${type} chart` };
    }
  }
  if (props.stacked === true && type !== "bar" && type !== "area") {
    return { prop: "stacked", message: "can only be true for bar or area charts" };
  }
  return null;
}

function dataTableColumnKinds(
  props: Readonly<Record<string, unknown>>
): Map<string, string> | null {
  const columns = props.columns;
  if (!Array.isArray(columns)) return null;
  const kinds = new Map<string, string>();
  for (const column of columns) {
    if (!isRecord(column) || typeof column.id !== "string") return null;
    kinds.set(column.id, typeof column.kind === "string" ? column.kind : "text");
  }
  return kinds;
}

function dataTableProblem(
  props: Readonly<Record<string, unknown>>
): { prop: string; message: string } | null {
  const columns = dataTableColumnKinds(props);
  const groupBy = props.groupBy;
  if (typeof groupBy === "string") {
    if (columns !== null && !columns.has(groupBy)) {
      return { prop: "groupBy", message: "must name one of the table's columns" };
    }
    if (props.mode !== undefined && props.mode !== null && props.mode !== "client") {
      return { prop: "groupBy", message: "can only be set in client mode" };
    }
    const rows = props.rows;
    if (
      Array.isArray(rows) &&
      rows.some((row) => isRecord(row) && Object.hasOwn(row, "parentId"))
    ) {
      return { prop: "groupBy", message: "cannot be set on a tree: rows have parentId" };
    }
  }
  const aggregations = props.aggregations;
  if (Array.isArray(aggregations) && columns !== null) {
    for (const aggregation of aggregations) {
      if (
        !isRecord(aggregation) ||
        typeof aggregation.column !== "string" ||
        typeof aggregation.fn !== "string"
      ) {
        continue;
      }
      if (!columns.has(aggregation.column)) {
        return { prop: "aggregations", message: "must name one of the table's columns" };
      }
      if (
        DATA_TABLE_NUMBER_AGGREGATION_FNS.has(aggregation.fn) &&
        columns.get(aggregation.column) !== "number"
      ) {
        return { prop: "aggregations", message: `needs a number column for ${aggregation.fn}` };
      }
    }
  }
  return null;
}

export function createValidatedConnection(options: PluginUiValidatorOptions): RemoteConnection {
  const { receiver, onViolation } = options;
  const limits = options.limits ?? PLUGIN_UI_LIMITS;
  const now = options.now ?? (() => performance.now());
  let tags = new Map<string, string>();
  const batchTimes: number[] = [];
  const methodRows = new Map<string, readonly unknown[]>();
  let tripped = false;

  function refuse(violation: PluginUiViolation): false {
    if (tripped) return false;
    tripped = true;
    onViolation(violation);
    return false;
  }

  function checkSerialization(
    serialization: RemoteNodeSerialization,
    shadow: TreeShadow,
    tracking: BatchTracking
  ): boolean {
    if (serialization.type === NODE_TYPE_ELEMENT) {
      const element = getPluginUiElement(serialization.element);
      if (element === undefined) {
        return refuse({
          code: "unknown-element",
          message: `The element ${serialization.element} is not part of the Maibuk UI kit`,
          tag: serialization.element,
        });
      }
      shadow.tags.set(serialization.id, serialization.element);
      shadow.props.set(serialization.id, { ...serialization.properties });
      tracking.inserted.add(serialization.id);
      for (const name of Object.keys(serialization.attributes ?? {})) {
        return refuse({
          code: "unknown-prop",
          message: `${serialization.element} does not allow the attribute ${name}`,
          tag: serialization.element,
          prop: name,
        });
      }
      for (const [name, value] of Object.entries(serialization.properties ?? {})) {
        if (value !== undefined) rememberProp(tracking, serialization.id, name);
      }
      for (const [name, value] of Object.entries(serialization.properties ?? {})) {
        const prop = element.props[name];
        if (prop === undefined) {
          return refuse({
            code: "unknown-prop",
            message: `${serialization.element} does not have the prop ${name}`,
            tag: serialization.element,
            prop: name,
          });
        }
        const problem = propertyProblem(prop, value, limits);
        if (problem !== null) {
          return refuse({
            code: "invalid-prop",
            message: `The prop ${serialization.element}.${name} ${problem}`,
            tag: serialization.element,
            prop: name,
          });
        }
      }
      for (const name of Object.keys(serialization.eventListeners ?? {})) {
        if (!element.events.some((event) => event.event === name)) {
          return refuse({
            code: "unknown-event",
            message: `${serialization.element} does not have the event ${name}`,
            tag: serialization.element,
            prop: name,
          });
        }
      }
      const ids: string[] = [];
      for (const child of serialization.children) {
        ids.push(child.id);
        if (serialization.element === "maibuk-data-table") {
          if (child.type !== NODE_TYPE_ELEMENT || child.element !== "maibuk-data-table-cell") {
            return refuse({
              code: "invalid-child",
              message: "The element maibuk-data-table accepts only maibuk-data-table-cell children",
              tag: serialization.element,
            });
          }
        }
        if (child.type === NODE_TYPE_ELEMENT) {
          const problem = inlineChildProblem(element, child.element, child.properties);
          if (problem !== null) {
            return refuse({ code: "invalid-child", message: problem, tag: child.element });
          }
        }
        if (!checkSerialization(child, shadow, tracking)) return false;
      }
      shadow.children.set(serialization.id, ids);
      shadow.nodes += 1;
    } else {
      shadow.children.set(serialization.id, []);
      shadow.nodes += 1;
    }
    return true;
  }

  function applyRecords(records: readonly RemoteMutationRecord[]): void {
    const shadow = buildShadow(receiver.root);
    const tracking: BatchTracking = { inserted: new Set(), setProps: new Map() };

    for (const record of records) {
      switch (record[0]) {
        case MUTATION_TYPE_INSERT_CHILD: {
          const parentId = record[1];
          const child = record[2];
          const index = record[3];
          if (!checkSerialization(child, shadow, tracking)) return;
          const parentTag = shadow.tags.get(parentId);
          const parentElement = parentTag === undefined ? undefined : getPluginUiElement(parentTag);
          if (parentTag === "maibuk-data-table") {
            if (child.type !== NODE_TYPE_ELEMENT || child.element !== "maibuk-data-table-cell") {
              return void refuse({
                code: "invalid-child",
                message:
                  "The element maibuk-data-table accepts only maibuk-data-table-cell children",
                tag: parentTag,
              });
            }
          }
          if (
            child.type === NODE_TYPE_ELEMENT &&
            child.element === "maibuk-data-table-cell" &&
            parentElement?.tag !== "maibuk-data-table"
          ) {
            return void refuse({
              code: "invalid-child",
              message:
                "The element maibuk-data-table-cell can only be a child of maibuk-data-table",
              tag: child.element,
            });
          }
          if (parentElement !== undefined && child.type === NODE_TYPE_ELEMENT) {
            const problem = inlineChildProblem(parentElement, child.element, child.properties);
            if (problem !== null) {
              return void refuse({ code: "invalid-child", message: problem, tag: child.element });
            }
          }
          const children = shadow.children.get(parentId);
          if (children === undefined) {
            return void refuse({
              code: "unknown-element",
              message: "A child was inserted under an element the interface never declared",
            });
          }
          const at = Math.max(0, Math.min(index ?? children.length, children.length));
          children.splice(at, 0, child.id);
          break;
        }
        case MUTATION_TYPE_REMOVE_CHILD: {
          const children = shadow.children.get(record[1]);
          const childId = children?.[record[2]];
          if (children !== undefined && childId !== undefined) {
            children.splice(record[2], 1);
            unindexSubtree(childId, shadow, tracking);
          }
          break;
        }
        case MUTATION_TYPE_UPDATE_TEXT:
          break;
        case MUTATION_TYPE_UPDATE_PROPERTY: {
          const id = record[1];
          const name = record[2];
          const value = record[3];
          const updateType = record[4] ?? UPDATE_PROPERTY_TYPE_PROPERTY;
          const tag = shadow.tags.get(id);
          const element = tag === undefined ? undefined : getPluginUiElement(tag);
          if (element === undefined) {
            return void refuse({
              code: "unknown-element",
              message: "A property was sent for an element the interface never inserted",
            });
          }
          if (updateType === UPDATE_PROPERTY_TYPE_EVENT_LISTENER) {
            if (!element.events.some((event) => event.event === name)) {
              return void refuse({
                code: "unknown-event",
                message: `${tag} does not have the event ${name}`,
                tag,
                prop: name,
              });
            }
            break;
          }
          if (updateType === UPDATE_PROPERTY_TYPE_ATTRIBUTE) {
            return void refuse({
              code: "unknown-prop",
              message: `${tag} does not allow the attribute ${name}`,
              tag,
              prop: name,
            });
          }
          const prop = element.props[name];
          if (prop === undefined) {
            return void refuse({
              code: "unknown-prop",
              message: `${tag} does not have the prop ${name}`,
              tag,
              prop: name,
            });
          }
          const problem = propertyProblem(prop, value, limits);
          if (problem !== null) {
            return void refuse({
              code: "invalid-prop",
              message: `The prop ${tag}.${name} ${problem}`,
              tag,
              prop: name,
            });
          }
          if (tag === "maibuk-code" && name === "block" && value === true) {
            const parentId = findParentId(shadow.children, id);
            const parentTag = parentId === undefined ? undefined : shadow.tags.get(parentId);
            const parentElement =
              parentTag === undefined ? undefined : getPluginUiElement(parentTag);
            const problem =
              parentElement === undefined
                ? null
                : inlineChildProblem(parentElement, tag, { block: true });
            if (problem !== null) {
              return void refuse({
                code: "invalid-child",
                message: problem,
                tag,
                prop: name,
              });
            }
          }
          if (value === undefined) {
            tracking.setProps.get(id)?.delete(name);
          } else {
            rememberProp(tracking, id, name);
          }
          const props = shadow.props.get(id) ?? {};
          if (value === undefined) delete props[name];
          else props[name] = value;
          shadow.props.set(id, props);
          break;
        }
      }
    }

    for (const id of tracking.inserted) {
      const tag = shadow.tags.get(id);
      if (tag === undefined) continue;
      const element = getPluginUiElement(tag);
      if (element === undefined) continue;
      const set = tracking.setProps.get(id);
      for (const [name, prop] of Object.entries(element.props)) {
        if (prop.required !== true || prop.kind === "node") continue;
        if (set?.has(name) === true) continue;
        refuse({
          code: "invalid-prop",
          message: `${tag} is missing the required prop ${name}`,
          tag,
          prop: name,
        });
        return;
      }
    }

    for (const id of tracking.setProps.keys()) {
      const tag = shadow.tags.get(id);
      if (tag === undefined) continue;
      const element = getPluginUiElement(tag);
      if (element?.relations === undefined) continue;
      const props = shadow.props.get(id) ?? {};
      for (const relation of element.relations) {
        const smaller = props[relation.smaller];
        const larger = props[relation.larger];
        if (typeof smaller !== "number" || typeof larger !== "number") continue;
        if (!Number.isFinite(smaller) || !Number.isFinite(larger)) continue;
        if (smaller < larger) continue;
        refuse({
          code: "invalid-prop",
          message: `The prop ${tag}.${relation.smaller} must be smaller than ${relation.larger}`,
          tag,
          prop: relation.smaller,
        });
        return;
      }
    }

    for (const id of tracking.setProps.keys()) {
      const tag = shadow.tags.get(id);
      if (tag !== "maibuk-chart") continue;
      const problem = chartProblem(shadow.props.get(id) ?? {});
      if (problem === null) continue;
      refuse({
        code: "invalid-prop",
        message: `The prop ${tag}.${problem.prop} ${problem.message}`,
        tag,
        prop: problem.prop,
      });
      return;
    }

    for (const id of tracking.setProps.keys()) {
      const tag = shadow.tags.get(id);
      if (tag !== "maibuk-data-table") continue;
      const problem = dataTableProblem(shadow.props.get(id) ?? {});
      if (problem === null) continue;
      refuse({
        code: "invalid-prop",
        message: `The prop ${tag}.${problem.prop} ${problem.message}`,
        tag,
        prop: problem.prop,
      });
      return;
    }

    if (shadow.nodes > limits.maxNodes) {
      refuse({
        code: "too-many-nodes",
        message: `The interface has more than ${limits.maxNodes} elements`,
      });
      return;
    }

    const windowProblem = dataTableWindowProblem(
      shadow,
      receiver.root.id,
      limits.maxCustomCellNodes
    );
    if (windowProblem !== null) {
      refuse({ code: "too-many-nodes", message: windowProblem });
      return;
    }

    receiver.connection.mutate(records);
    tags = shadow.tags;
    for (const id of methodRows.keys()) {
      if (!shadow.tags.has(id)) methodRows.delete(id);
    }
    for (const [id, names] of tracking.setProps) {
      if (names.has("rows")) methodRows.delete(id);
    }
  }

  function dataTableRowsCall(
    id: string,
    method: string,
    args: readonly unknown[],
    element: PluginUiElement
  ): { rows: readonly unknown[] } | { violation: PluginUiViolation } {
    const rowsProp = element.props.rows;
    const node = receiver.get({ id });
    const nodeProps = node !== undefined && "properties" in node ? node.properties : undefined;
    const tracked = methodRows.get(id);
    const base = tracked ?? nodeProps?.rows;
    const current = Array.isArray(base) ? base : [];
    const invalid = (message: string): { violation: PluginUiViolation } => ({
      violation: {
        code: "invalid-prop",
        message,
        tag: "maibuk-data-table",
        prop: "rows",
      },
    });
    let result: unknown[];
    if (method === "upsertRows") {
      const incoming = args[0];
      const incomingProblem =
        rowsProp === undefined ? null : propertyProblem(rowsProp, incoming, limits);
      if (incomingProblem !== null) {
        return invalid(`The prop maibuk-data-table.rows ${incomingProblem}`);
      }
      const merged = new Map<string, unknown>();
      for (const row of current) {
        if (isRecord(row) && typeof row.id === "string") merged.set(row.id, row);
      }
      for (const row of incoming as readonly unknown[]) {
        if (isRecord(row) && typeof row.id === "string") merged.set(row.id, row);
      }
      result = [...merged.values()];
    } else {
      const ids = args[0];
      if (!Array.isArray(ids) || !ids.every((entry) => typeof entry === "string")) {
        return invalid("The method maibuk-data-table.removeRows expects a list of row ids");
      }
      const drop = new Set(ids);
      result = current.filter(
        (row) => !(isRecord(row) && typeof row.id === "string" && drop.has(row.id))
      );
    }
    const resultingProblem =
      rowsProp === undefined ? null : propertyProblem(rowsProp, result, limits);
    if (resultingProblem !== null) {
      return invalid(`The prop maibuk-data-table.rows ${resultingProblem}`);
    }
    return { rows: result };
  }

  return {
    mutate(records) {
      if (tripped) return;
      if (records.length > limits.maxRecordsPerBatch) {
        refuse({
          code: "too-many-records",
          message: `The interface sent ${records.length} changes at once`,
        });
        return;
      }
      const t = now();
      while (batchTimes.length > 0 && batchTimes[0] <= t - BATCH_WINDOW_MS) {
        batchTimes.shift();
      }
      if (batchTimes.length >= limits.maxBatchesPerSecond) {
        refuse({
          code: "too-many-batches",
          message: `The interface sent more than ${limits.maxBatchesPerSecond} updates in a second`,
        });
        return;
      }
      batchTimes.push(t);
      applyRecords(records);
    },
    call(id, method, ...args) {
      if (tripped) return undefined;
      const tag = tags.get(id);
      const element = tag === undefined ? undefined : getPluginUiElement(tag);
      if (element === undefined || !element.methods.includes(method)) {
        refuse({
          code: "unknown-method",
          message: `${tag ?? "The element"} does not have the method ${method}`,
          tag,
          prop: method,
        });
        return undefined;
      }
      let nextRows: readonly unknown[] | undefined;
      if (tag === "maibuk-data-table" && (method === "upsertRows" || method === "removeRows")) {
        const outcome = dataTableRowsCall(id, method, args, element);
        if ("violation" in outcome) {
          refuse(outcome.violation);
          return undefined;
        }
        nextRows = outcome.rows;
      }
      const result = receiver.connection.call(id, method, ...args);
      if (nextRows !== undefined) methodRows.set(id, nextRows);
      return result;
    },
  };
}
