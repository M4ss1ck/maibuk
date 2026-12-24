export type PluginUiPropKind =
  | "string"
  | "number"
  | "boolean"
  | "enum"
  | "options"
  | "keys"
  | "series"
  | "columns"
  | "aggregations"
  | "rows"
  | "node";

export interface PluginUiProp {
  kind: PluginUiPropKind;
  required?: boolean;
  maxLength?: number;
  values?: readonly string[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  integer?: boolean;
  format?: "data-url" | "url" | "plugin-path" | "hex-color";
  internal?: boolean;
  description?: string;
}

export type PluginUiEventDetail = "string" | "number" | "boolean" | "keys" | "object" | "none";

export interface PluginUiEvent {
  prop: string;
  event: string;
  detail: PluginUiEventDetail;
  description?: string;
}

export interface PluginUiPropRelation {
  smaller: string;
  larger: string;
}

export type PluginUiCategory =
  "structure" | "forms" | "actions" | "organization" | "overlays" | "feedback" | "appearance";

export interface PluginUiElement {
  tag: string;
  component: string;
  category: PluginUiCategory;
  host: string;
  interactive: boolean;
  content?: "inline";
  inline?: boolean;
  summary: string;
  props: Readonly<Record<string, PluginUiProp>>;
  events: readonly PluginUiEvent[];
  relations?: readonly PluginUiPropRelation[];
  methods: readonly string[];
}

const REOPEN_CONTRACT =
  "Fires when the host dismisses or opens the dialog. The host closes immediately, even with a stopped Worker. Once the Worker has handled this event, the Plugin's `isOpen` is authoritative again: set it from this handler. A Plugin that ignores this event and keeps `isOpen` true reopens the dialog.";

export const PLUGIN_UI_FRAME_TAG = "maibuk-frame";

export const PLUGIN_UI_TABLE: readonly PluginUiElement[] = [
  {
    tag: "maibuk-view",
    component: "View",
    category: "structure",
    host: "View",
    interactive: false,
    summary: "A responsive layout container.",
    props: {
      direction: {
        kind: "enum",
        values: ["row", "column"],
        description: "Main axis; defaults to `column`.",
      },
      gap: {
        kind: "enum",
        values: ["none", "sm", "md", "lg"],
        description: "Space between children.",
      },
      align: { kind: "enum", values: ["start", "center", "end", "stretch"] },
      justify: { kind: "enum", values: ["start", "center", "end", "between"] },
      wrap: { kind: "boolean" },
      grow: {
        kind: "boolean",
        description: "Takes the remaining space along the parent View's main axis.",
      },
      padding: { kind: "enum", values: ["none", "sm", "md", "lg"] },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-heading",
    component: "Heading",
    category: "structure",
    host: "Heading",
    interactive: false,
    summary: "A heading of level 1 to 6.",
    props: {
      level: {
        kind: "number",
        minimum: 1,
        maximum: 6,
        description: "Heading level; defaults to `2`.",
      },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-text",
    component: "Text",
    category: "structure",
    host: "Text",
    interactive: false,
    content: "inline",
    summary:
      "A run of body text; children are text and the inline elements Strong, Emphasis, Code, and Link.",
    props: {
      tone: { kind: "enum", values: ["default", "muted", "danger", "success", "primary"] },
      size: { kind: "enum", values: ["sm", "md", "lg"] },
      weight: { kind: "enum", values: ["normal", "medium", "semibold"] },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-separator",
    component: "Separator",
    category: "structure",
    host: "Separator",
    interactive: false,
    summary: "A separator between sections.",
    props: {
      orientation: { kind: "enum", values: ["horizontal", "vertical"] },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-icon",
    component: "Icon",
    category: "structure",
    host: "Icon",
    interactive: false,
    summary: "A Lucide icon, named.",
    props: {
      name: { kind: "string", required: true, maxLength: 64, description: "A Lucide icon name." },
      label: {
        kind: "string",
        maxLength: 256,
        description: "Accessible name; decorative when omitted.",
      },
      size: { kind: "enum", values: ["sm", "md", "lg"] },
      tone: { kind: "enum", values: ["default", "muted", "danger", "success", "primary"] },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-image",
    component: "Image",
    category: "structure",
    host: "Image",
    interactive: false,
    summary: "An image from a data URL.",
    props: {
      src: {
        kind: "string",
        required: true,
        maxLength: 2_000_000,
        format: "data-url",
        description: "A `data:` URL.",
      },
      alt: { kind: "string", required: true, maxLength: 512 },
      width: { kind: "number", minimum: 1, maximum: 4096 },
      height: { kind: "number", minimum: 1, maximum: 4096 },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-list",
    component: "List",
    category: "structure",
    host: "List",
    interactive: false,
    summary: "A semantic list; children are `ListItem` elements.",
    props: {
      marker: { kind: "enum", values: ["none", "bullet", "number"] },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-list-item",
    component: "ListItem",
    category: "structure",
    host: "ListItem",
    interactive: false,
    summary: "One item of a `List`.",
    props: {
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },

  {
    tag: "maibuk-code",
    component: "Code",
    category: "structure",
    host: "Code",
    interactive: false,
    inline: true,
    summary: "Inline code, or a code block; a block Code is not allowed inside Text.",
    props: {
      block: { kind: "boolean" },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-strong",
    component: "Strong",
    category: "structure",
    host: "Strong",
    interactive: false,
    inline: true,
    content: "inline",
    summary: "Strong importance, inline inside Text.",
    props: {
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-emphasis",
    component: "Emphasis",
    category: "structure",
    host: "Emphasis",
    interactive: false,
    inline: true,
    content: "inline",
    summary: "Emphasis, inline inside Text.",
    props: {
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },

  {
    tag: "maibuk-text-field",
    component: "TextField",
    category: "forms",
    host: "TextField",
    interactive: true,
    summary: "A single-line text, password, or search field.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      type: { kind: "enum", values: ["text", "password", "search"] },
      value: { kind: "string", maxLength: 100_000 },
      placeholder: { kind: "string", maxLength: 512 },
      description: { kind: "string", maxLength: 1024 },
      errorMessage: { kind: "string", maxLength: 1024 },
      isRequired: { kind: "boolean" },
      isDisabled: { kind: "boolean" },
      isReadOnly: { kind: "boolean" },
      autoFocus: { kind: "boolean" },
    },
    events: [
      {
        prop: "onInput",
        event: "input",
        detail: "string",
        description: "Fires on every keystroke with the new value.",
      },
      {
        prop: "onChange",
        event: "change",
        detail: "string",
        description: "Fires when the value is committed.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-text-area",
    component: "TextArea",
    category: "forms",
    host: "TextArea",
    interactive: true,
    summary: "A multiline text field.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      value: { kind: "string", maxLength: 1_000_000 },
      placeholder: { kind: "string", maxLength: 512 },
      rows: { kind: "number", minimum: 1, maximum: 40 },
      description: { kind: "string", maxLength: 1024 },
      errorMessage: { kind: "string", maxLength: 1024 },
      isRequired: { kind: "boolean" },
      isDisabled: { kind: "boolean" },
      isReadOnly: { kind: "boolean" },
      autoFocus: { kind: "boolean" },
    },
    events: [
      { prop: "onInput", event: "input", detail: "string" },
      { prop: "onChange", event: "change", detail: "string" },
    ],
    methods: [],
  },
  {
    tag: "maibuk-number-field",
    component: "NumberField",
    category: "forms",
    host: "NumberField",
    interactive: true,
    summary: "A numeric field with optional bounds and step.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      value: { kind: "number" },
      minValue: { kind: "number" },
      maxValue: { kind: "number" },
      step: { kind: "number" },
      description: { kind: "string", maxLength: 1024 },
      errorMessage: { kind: "string", maxLength: 1024 },
      isRequired: { kind: "boolean" },
      isDisabled: { kind: "boolean" },
    },
    events: [
      {
        prop: "onInput",
        event: "input",
        detail: "number",
        description:
          "Fires with the parsed number; it does not fire while the field is empty or holds a partial value such as `-`.",
      },
      {
        prop: "onChange",
        event: "change",
        detail: "number",
        description:
          "Fires with the parsed number when the value is committed; an empty field does not report 0.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-slider",
    component: "Slider",
    category: "forms",
    host: "Slider",
    interactive: true,
    summary: "A slider that picks one number within a range.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      value: {
        kind: "number",
        description: "The current value; defaults to `minValue`.",
      },
      minValue: {
        kind: "number",
        description: "The lowest value; defaults to `0`, and must stay below `maxValue`.",
      },
      maxValue: {
        kind: "number",
        description: "The highest value; defaults to `100`, and must stay above `minValue`.",
      },
      step: {
        kind: "number",
        exclusiveMinimum: 0,
        description: "The amount one key press moves the value; defaults to `1`.",
      },
      isDisabled: { kind: "boolean" },
    },
    relations: [{ smaller: "minValue", larger: "maxValue" }],
    events: [
      {
        prop: "onChange",
        event: "change",
        detail: "number",
        description: "Fires with the new value as the thumb moves.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-checkbox",
    component: "Checkbox",
    category: "forms",
    host: "Checkbox",
    interactive: true,
    summary: "A checkbox with a label.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      isSelected: { kind: "boolean" },
      isIndeterminate: { kind: "boolean" },
      description: { kind: "string", maxLength: 1024 },
      isDisabled: { kind: "boolean" },
    },
    events: [{ prop: "onChange", event: "change", detail: "boolean" }],
    methods: [],
  },
  {
    tag: "maibuk-switch",
    component: "Switch",
    category: "forms",
    host: "Switch",
    interactive: true,
    summary: "A switch with a label.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      isSelected: { kind: "boolean" },
      description: { kind: "string", maxLength: 1024 },
      isDisabled: { kind: "boolean" },
    },
    events: [{ prop: "onChange", event: "change", detail: "boolean" }],
    methods: [],
  },
  {
    tag: "maibuk-select",
    component: "Select",
    category: "forms",
    host: "Select",
    interactive: true,
    summary: "A single-choice select.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      options: {
        kind: "options",
        required: true,
        description:
          "Each option's value and label, plus optional swatches: up to 12 #rrggbb colors drawn as chips before the label.",
      },
      selectedKey: { kind: "string", maxLength: 512 },
      placeholder: { kind: "string", maxLength: 512 },
      description: { kind: "string", maxLength: 1024 },
      errorMessage: { kind: "string", maxLength: 1024 },
      isDisabled: { kind: "boolean" },
    },
    events: [{ prop: "onChange", event: "change", detail: "string" }],
    methods: [],
  },
  {
    tag: "maibuk-combobox",
    component: "Combobox",
    category: "forms",
    host: "Combobox",
    interactive: true,
    summary: "An editable combobox with a filtered list.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      options: { kind: "options", required: true },
      selectedKey: { kind: "string", maxLength: 512 },
      placeholder: { kind: "string", maxLength: 512 },
      isDisabled: { kind: "boolean" },
      errorMessage: { kind: "string", maxLength: 1024 },
    },
    events: [{ prop: "onChange", event: "change", detail: "string" }],
    methods: [],
  },
  {
    tag: "maibuk-multi-select-combobox",
    component: "MultiSelectCombobox",
    category: "forms",
    host: "MultiSelectCombobox",
    interactive: true,
    summary: "A combobox that selects several values.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      options: { kind: "options", required: true },
      selectedKeys: { kind: "keys" },
      placeholder: { kind: "string", maxLength: 512 },
      allowsCustomValue: { kind: "boolean" },
      isDisabled: { kind: "boolean" },
      errorMessage: { kind: "string", maxLength: 1024 },
    },
    events: [
      {
        prop: "onChange",
        event: "change",
        detail: "keys",
        description: "Fires with the selected values.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-radio-group",
    component: "RadioGroup",
    category: "forms",
    host: "RadioGroup",
    interactive: true,
    summary: "A group of radio options.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      options: { kind: "options", required: true },
      selectedKey: { kind: "string", maxLength: 512 },
      orientation: { kind: "enum", values: ["horizontal", "vertical"] },
      description: { kind: "string", maxLength: 1024 },
      errorMessage: { kind: "string", maxLength: 1024 },
      isDisabled: { kind: "boolean" },
    },
    events: [{ prop: "onChange", event: "change", detail: "string" }],
    methods: [],
  },
  {
    tag: "maibuk-color-picker",
    component: "ColorPicker",
    category: "forms",
    host: "ColorPicker",
    interactive: true,
    summary: "A color swatch that opens the app's accessible color picker.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      value: {
        kind: "string",
        maxLength: 64,
        description: "A `#rrggbb` color; an empty or invalid value shows the picker's default.",
      },
      swatches: {
        kind: "keys",
        maxLength: 12,
        format: "hex-color",
        description:
          "Up to 12 `#rrggbb` colors drawn as preset swatches, in order; equal colors collapse to one.",
      },
      isDisabled: { kind: "boolean" },
    },
    events: [
      {
        prop: "onChange",
        event: "change",
        detail: "string",
        description: "Fires with the committed `#RRGGBB` color.",
      },
    ],
    methods: [],
  },

  {
    tag: "maibuk-button",
    component: "Button",
    category: "actions",
    host: "Button",
    interactive: true,
    summary: "A button.",
    props: {
      variant: { kind: "enum", values: ["primary", "secondary", "ghost", "destructive"] },
      size: { kind: "enum", values: ["sm", "md", "lg"] },
      icon: { kind: "string", maxLength: 64, description: "An optional Lucide icon name." },
      isDisabled: { kind: "boolean" },
      children: { kind: "node" },
    },
    events: [{ prop: "onPress", event: "press", detail: "none" }],
    methods: [],
  },
  {
    tag: "maibuk-icon-button",
    component: "IconButton",
    category: "actions",
    host: "IconButton",
    interactive: true,
    summary: "A button that shows only an icon.",
    props: {
      label: { kind: "string", required: true, maxLength: 512, description: "Accessible name." },
      icon: { kind: "string", required: true, maxLength: 64 },
      variant: { kind: "enum", values: ["primary", "secondary", "ghost", "destructive"] },
      isSelected: {
        kind: "boolean",
        description:
          "Whether the button is a selected toggle: it reports its pressed state and takes the selected look. Leave it unset for a plain action.",
      },
      isDisabled: { kind: "boolean" },
    },
    events: [{ prop: "onPress", event: "press", detail: "none" }],
    methods: [],
  },
  {
    tag: "maibuk-link",
    component: "Link",
    category: "actions",
    host: "Link",
    interactive: true,
    inline: true,
    summary: "A link that opens a URL.",
    props: {
      href: { kind: "string", required: true, maxLength: 2048, format: "url" },
      isDisabled: { kind: "boolean" },
      children: { kind: "node" },
    },
    events: [{ prop: "onPress", event: "press", detail: "none" }],
    methods: [],
  },

  {
    tag: "maibuk-tabs",
    component: "Tabs",
    category: "organization",
    host: "Tabs",
    interactive: true,
    summary: "A tab list and the selected tab's panel.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name of the tab list.",
      },
      items: {
        kind: "options",
        required: true,
        description: "Tab keys and titles, in order.",
      },
      selectedKey: {
        kind: "string",
        maxLength: 512,
        description: "The selected tab's key; defaults to the first tab.",
      },
      children: { kind: "node", description: "The panel shown for the selected tab." },
    },
    events: [
      {
        prop: "onChange",
        event: "change",
        detail: "string",
        description: "Fires with the selected tab's key when the selection changes.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-disclosure",
    component: "Disclosure",
    category: "organization",
    host: "Disclosure",
    interactive: true,
    summary: "A collapsible section with a heading and a panel.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The heading that toggles it.",
      },
      isExpanded: {
        kind: "boolean",
        description: "Whether the panel is visible; defaults to collapsed.",
      },
      isDisabled: { kind: "boolean" },
      children: { kind: "node" },
    },
    events: [
      {
        prop: "onExpandedChange",
        event: "expandedchange",
        detail: "boolean",
        description: "Fires with the new expanded state.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-collection",
    component: "Collection",
    category: "organization",
    host: "Collection",
    interactive: true,
    summary: "A keyboard-navigable list of rows, with optional selection.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name of the list.",
      },
      selectionMode: {
        kind: "enum",
        values: ["none", "single", "multiple"],
        description: "Whether rows can be selected; defaults to `none`.",
      },
      selectedKeys: { kind: "keys", description: "The selected rows' ids." },
      children: { kind: "node" },
    },
    events: [
      {
        prop: "onSelectionChange",
        event: "selectionchange",
        detail: "keys",
        description: "Fires with the selected rows' ids.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-collection-row",
    component: "CollectionRow",
    category: "organization",
    host: "CollectionRow",
    interactive: true,
    summary: "One row of a `Collection`, with an optional Item Menu and expanded panel.",
    props: {
      id: { kind: "string", required: true, maxLength: 512, description: "Stable row identity." },
      itemKind: {
        kind: "string",
        maxLength: 256,
        description:
          "One of this Plugin's Plugin Item Kinds, plugin.<pluginId>.<localId>; the row's id is the item id. Maibuk adds this Plugin's Commands for the kind to the row's Item Menu and runs them on the focused row.",
      },
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The row's primary text. It keeps its width; the description truncates first.",
      },
      description: {
        kind: "string",
        maxLength: 1024,
        description:
          "Secondary text. When the label or description is cut off, hovering or focusing the row shows both in full; an expanded row shows it wrapped.",
      },
      isExpandable: {
        kind: "boolean",
        description: "Shows a toggle that reveals the row's panel.",
      },
      isExpanded: { kind: "boolean" },
      isDisabled: { kind: "boolean" },
      menuItems: {
        kind: "options",
        description: "Entries of the row's Item Menu; none hides the ⋯ button.",
      },
      children: { kind: "node", description: "The panel shown while the row is expanded." },
    },
    events: [
      { prop: "onExpandedChange", event: "expandedchange", detail: "boolean" },
      {
        prop: "onAction",
        event: "action",
        detail: "none",
        description: "Fires when the row is activated and it is not expandable.",
      },
      {
        prop: "onMenuAction",
        event: "menuaction",
        detail: "string",
        description: "Fires with the chosen Item Menu entry's value.",
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-table",
    component: "Table",
    category: "organization",
    host: "Table",
    interactive: false,
    summary:
      "Superseded by `maibuk-data-table`. A read-only table; children are `TableRow` elements.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name of the table.",
      },
      columns: {
        kind: "options",
        required: true,
        description: "Column keys and headers, in order.",
      },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-data-table",
    component: "DataTable",
    category: "organization",
    host: "DataTable",
    interactive: true,
    summary:
      "A sortable, filterable table drawn from declared columns and rows; the host owns sort, filter, and selection state, and its Export CSV button and Command save the selection, else the filtered rows, with no Plugin Permission.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name of the table.",
      },
      columns: {
        kind: "columns",
        required: true,
        description:
          "Columns in order. Each has an `id`, a `header`, an optional `kind` (`text`, `number`, `date`, `boolean`, or `custom`; defaults to `text`), optional `sortable` and `filterable` flags (both default to true), and an optional `editor` (`{ kind, options }` with kind `text`, `number`, `select`, `switch`, or `date`, and options for `select`) that makes its cells editable with Enter or F2. A `custom` column draws its cells from `DataTableCell` children and may give a `value`: the row field that sorts and filters it. Without a `value` it cannot be sorted or filtered and its header shows no sort control. Cell values are formatted by the host for the user's locale.",
      },
      rows: {
        kind: "rows",
        required: true,
        description:
          "Records keyed by a string `id`: at most 10,000 rows and 4 MB of JSON. A cell is a string, a finite number, a boolean, or null; a date cell is an ISO date string or epoch milliseconds. Reserved row fields: `parentId` (a string or null) makes the table a tree, and `hasChildren` (a boolean) marks a row whose children are not loaded yet.",
      },
      children: {
        kind: "node",
        description:
          "Custom cell nodes: one `DataTableCell` per drawn custom cell, filled for the rows in the last `rangechange` only.",
      },
      itemKind: {
        kind: "string",
        maxLength: 256,
        description:
          "One of this Plugin's Plugin Item Kinds, plugin.<pluginId>.<localId>; each root row's id is the item id. Maibuk adds this Plugin's Commands for the kind to each root row's Item Menu and runs them on the row; a tree's child rows are not items.",
      },
      moreLabel: {
        kind: "string",
        maxLength: 512,
        description:
          "When set, shows a Show more row after the rows with this label; pressing it fires `more`.",
      },
      selectable: {
        kind: "boolean",
        description: "Whether rows can be selected; defaults to false.",
      },
      mode: {
        kind: "enum",
        values: ["client", "manual"],
        description:
          "`client` (the default) sorts, filters, and pages rows in the host; `manual` sends `query` events and renders the rows each answer returns.",
      },
      groupBy: {
        kind: "string",
        description:
          "Column id the table opens grouped by; the user can change it from the column header menu. Client mode only, and not on a tree (rows with `parentId`).",
      },
      aggregations: {
        kind: "aggregations",
        description:
          "Column totals, each `{ column, fn }` with `fn` one of `sum`, `avg`, `min`, `max`, or `count`; at most 32. `sum`, `avg`, `min`, and `max` need a `number` column. Values are formatted by the host for the user's locale.",
      },
      total: {
        kind: "number",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        integer: true,
        description:
          "In manual mode, the total number of matching rows for the row count and pager.",
      },
      querySeq: {
        kind: "number",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        integer: true,
        description:
          "In manual mode, the sequence number of the query an answer is for; an answer older than the latest query sent is dropped.",
      },
    },
    events: [
      {
        prop: "onSortChange",
        event: "sort",
        detail: "object",
        description:
          "Fires with `{ sort }`, the sort entries in order, each `{ columnId, direction }` with direction `asc` or `desc`, when sorting changes.",
      },
      {
        prop: "onFilterChange",
        event: "filter",
        detail: "object",
        description:
          "Fires with `{ search, columns }`, the current filter model, when the search or a column filter changes.",
      },
      {
        prop: "onSelectionChange",
        event: "selection",
        detail: "keys",
        description: "Fires with the selected rows' ids when the selection changes.",
      },
      {
        prop: "onQuery",
        event: "query",
        detail: "object",
        description:
          "In manual mode, fires with `{ seq, sort, filter, range, search }` once on mount and whenever the sort, filter, search, or visible range changes. Answer by setting `rows`, `total`, and `querySeq` to `seq`.",
      },
      {
        prop: "onExpand",
        event: "expand",
        detail: "string",
        description:
          "Fires with the row's id when a tree row expands; answer with `upsertRows` to add its children.",
      },
      {
        prop: "onRowAction",
        event: "rowaction",
        detail: "string",
        description: "Fires with the row's id when the row is activated by Enter or click.",
      },
      {
        prop: "onCellEdit",
        event: "celledit",
        detail: "object",
        description:
          "Fires with `{ rowId, columnId, value }` when a cell edit is committed; update `rows` to accept it. Only columns with an `editor` are editable.",
      },
      {
        prop: "onMore",
        event: "more",
        detail: "none",
        description: "Fires when the show-more row is activated.",
      },
      {
        prop: "onRangeChange",
        event: "rangechange",
        detail: "object",
        description:
          "Fires with `{ start, end, ids }`, the rows the table is drawing in display order, when that window changes. Fill custom cells for these ids only; each window is capped at the Data Table node budget.",
      },
    ],
    methods: ["upsertRows", "removeRows"],
  },
  {
    tag: "maibuk-data-table-cell",
    component: "DataTableCell",
    category: "organization",
    host: "DataTableCell",
    interactive: false,
    summary:
      "One custom cell of a `DataTable`: its content is drawn in the row and column it names. A child of `DataTable`.",
    props: {
      row: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The id of the row the cell belongs to.",
      },
      column: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The id of the custom column the cell belongs to.",
      },
      children: { kind: "node", description: "The cell's content." },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-table-row",
    component: "TableRow",
    category: "organization",
    host: "TableRow",
    interactive: false,
    summary: "One row of a `Table`; its cells are keyed by column.",
    props: {
      cells: {
        kind: "options",
        required: true,
        description: "Cell text keyed by column value, in column order.",
      },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-card",
    component: "Card",
    category: "organization",
    host: "Card",
    interactive: false,
    summary: "A titled container for other nodes.",
    props: {
      title: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The card's heading.",
      },
      children: { kind: "node", description: "Content inside the card." },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-timeline",
    component: "Timeline",
    category: "organization",
    host: "Timeline",
    interactive: false,
    summary: "An ordered list of dated entries.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name.",
      },
      children: { kind: "node", description: "`TimelineItem` nodes." },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-timeline-item",
    component: "TimelineItem",
    category: "organization",
    host: "TimelineItem",
    interactive: false,
    summary: "One Timeline entry.",
    props: {
      title: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The entry's heading.",
      },
      time: {
        kind: "number",
        minimum: -8_640_000_000_000_000,
        maximum: 8_640_000_000_000_000,
        description:
          "Unix epoch milliseconds, formatted by the host as a date and time for the user's locale.",
      },
      children: { kind: "node", description: "Optional body." },
    },
    events: [],
    methods: [],
  },

  {
    tag: "maibuk-modal",
    component: "Modal",
    category: "overlays",
    host: "Modal",
    interactive: true,
    summary: "A modal dialog that contains focus and returns it to its trigger.",
    props: {
      title: { kind: "string", required: true, maxLength: 512 },
      isOpen: { kind: "boolean", description: "Whether the dialog is open." },
      openSeq: {
        kind: "number",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        integer: true,
        internal: true,
        description:
          "How many open changes the host has delivered; the host treats a newer value as the Plugin's answer.",
      },
      children: { kind: "node" },
    },
    events: [
      {
        prop: "onOpenChange",
        event: "openchange",
        detail: "boolean",
        description: REOPEN_CONTRACT,
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-confirm-dialog",
    component: "ConfirmDialog",
    category: "overlays",
    host: "ConfirmDialog",
    interactive: true,
    summary: "A confirmation dialog with a confirm and a cancel action.",
    props: {
      title: { kind: "string", required: true, maxLength: 512 },
      description: { kind: "string", maxLength: 1024 },
      confirmLabel: {
        kind: "string",
        maxLength: 512,
        description: "Defaults to the localized Confirm.",
      },
      cancelLabel: {
        kind: "string",
        maxLength: 512,
        description: "Defaults to the localized Cancel.",
      },
      isDestructive: { kind: "boolean", description: "Styles the confirm action as destructive." },
      isOpen: { kind: "boolean" },
      openSeq: {
        kind: "number",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        integer: true,
        internal: true,
        description:
          "How many open changes the host has delivered; the host treats a newer value as the Plugin's answer.",
      },
    },
    events: [
      { prop: "onConfirm", event: "confirm", detail: "none" },
      {
        prop: "onOpenChange",
        event: "openchange",
        detail: "boolean",
        description: REOPEN_CONTRACT,
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-popover",
    component: "Popover",
    category: "overlays",
    host: "Popover",
    interactive: true,
    summary: "A trigger button that opens a small panel anchored to it.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The trigger's accessible name.",
      },
      icon: {
        kind: "string",
        maxLength: 64,
        description: "An optional Lucide icon name for the trigger.",
      },
      iconOnly: {
        kind: "boolean",
        description:
          "Shows only the `icon` in the trigger, with `label` as its accessible name and tooltip. Ignored when `icon` is not set.",
      },
      isOpen: { kind: "boolean" },
      openSeq: {
        kind: "number",
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        integer: true,
        internal: true,
        description:
          "How many open changes the host has delivered; the host treats a newer value as the Plugin's answer.",
      },
      children: { kind: "node" },
    },
    events: [
      {
        prop: "onOpenChange",
        event: "openchange",
        detail: "boolean",
        description: REOPEN_CONTRACT,
      },
    ],
    methods: [],
  },
  {
    tag: "maibuk-tooltip",
    component: "Tooltip",
    category: "overlays",
    host: "Tooltip",
    interactive: true,
    summary: "A short hint shown on hover or focus of its child.",
    props: {
      content: { kind: "string", required: true, maxLength: 512 },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },

  {
    tag: "maibuk-progress-bar",
    component: "ProgressBar",
    category: "feedback",
    host: "ProgressBar",
    interactive: false,
    summary: "A determinate or indeterminate progress indicator.",
    props: {
      label: { kind: "string", required: true, maxLength: 512 },
      value: { kind: "number", minimum: 0 },
      maxValue: { kind: "number", minimum: 1 },
      isIndeterminate: { kind: "boolean" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-status",
    component: "Status",
    category: "feedback",
    host: "Status",
    interactive: false,
    summary: "An inline status or error message.",
    props: {
      tone: {
        kind: "enum",
        values: ["info", "success", "warning", "danger"],
        description: "Defaults to `info`; `danger` is announced immediately.",
      },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-empty-state",
    component: "EmptyState",
    category: "feedback",
    host: "EmptyState",
    interactive: false,
    summary: "A centered empty or nothing-here state.",
    props: {
      title: { kind: "string", required: true, maxLength: 512 },
      description: { kind: "string", maxLength: 1024 },
      icon: { kind: "string", maxLength: 64 },
      children: { kind: "node", description: "An optional call to action." },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-stat",
    component: "Stat",
    category: "feedback",
    host: "Stat",
    interactive: false,
    summary: "A labeled figure with an optional change.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "The figure's label.",
      },
      value: {
        kind: "number",
        required: true,
        description: "The figure, formatted by the host for the user's locale.",
      },
      delta: {
        kind: "number",
        description: "A signed change, formatted with its sign.",
      },
      tone: {
        kind: "enum",
        values: ["neutral", "info", "success", "warning", "danger"],
        description: "Colors the delta; defaults to `neutral`.",
      },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-chart",
    component: "Chart",
    category: "feedback",
    host: "Chart",
    interactive: true,
    summary: "A chart of labeled values across one or more series.",
    props: {
      title: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name.",
      },
      type: {
        kind: "enum",
        values: ["bar", "line", "area", "pie", "donut", "radar"],
        required: true,
        description: "The plot form.",
      },
      labels: {
        kind: "keys",
        required: true,
        maxLength: 100,
        description: "The labels along the category axis.",
      },
      series: {
        kind: "series",
        required: true,
        maxLength: 6,
        description: "Named value lists, one value per label.",
      },
      stacked: {
        kind: "boolean",
        description: "Stacks the series; only for `bar` and `area`.",
      },
      unit: {
        kind: "string",
        maxLength: 16,
        description: "Appended to formatted values.",
      },
      height: {
        kind: "enum",
        values: ["sm", "md", "lg"],
        description: "Defaults to `md`.",
      },
    },
    events: [],
    methods: [],
  },
  {
    tag: "maibuk-badge",
    component: "Badge",
    category: "feedback",
    host: "Badge",
    interactive: false,
    summary: "A short status label.",
    props: {
      label: {
        kind: "string",
        required: true,
        maxLength: 64,
        description: "The badge's text.",
      },
      tone: {
        kind: "enum",
        values: ["neutral", "info", "success", "warning", "danger"],
        description: "Colors the badge; defaults to `neutral`.",
      },
    },
    events: [],
    methods: [],
  },

  {
    tag: "maibuk-surface",
    component: "Surface",
    category: "appearance",
    host: "Surface",
    interactive: false,
    summary: "A themed region whose CSS is isolated to it.",
    props: {
      css: {
        kind: "string",
        maxLength: 200_000,
        description:
          "CSS scoped to this surface; it cannot reach Maibuk or another Plugin. Select a table part by its role, not its tag name: a data table is a grid of `div`s.",
      },
      padding: { kind: "enum", values: ["none", "sm", "md", "lg"] },
      children: { kind: "node" },
    },
    events: [],
    methods: [],
  },
  {
    tag: PLUGIN_UI_FRAME_TAG,
    component: "Frame",
    category: "appearance",
    host: "Frame",
    interactive: false,
    summary: "A sandboxed surface that runs the Plugin's own HTML from its folder (custom UI).",
    props: {
      src: {
        kind: "string",
        required: true,
        maxLength: 1024,
        format: "plugin-path",
        description: "A relative path to an .html file in the Plugin folder.",
      },
      title: {
        kind: "string",
        required: true,
        maxLength: 512,
        description: "Accessible name of the Frame's iframe.",
      },
      fill: {
        kind: "boolean",
        description: "Grows to fill the remaining height of the Plugin page, with a 16rem minimum.",
      },
    },
    events: [],
    methods: [],
  },
];

export function getPluginUiElement(tag: string): PluginUiElement | undefined {
  return PLUGIN_UI_TABLE.find((element) => element.tag === tag);
}

export interface PluginUiLimits {
  maxNodes: number;
  maxCustomCellNodes: number;
  maxRecordsPerBatch: number;
  maxBatchesPerSecond: number;
  maxOptions: number;
  maxRows: number;
  maxRowsBytes: number;
}

export const PLUGIN_UI_LIMITS: PluginUiLimits = {
  maxNodes: 10_000,
  maxCustomCellNodes: 750,
  maxRecordsPerBatch: 2_000,
  maxBatchesPerSecond: 120,
  maxOptions: 2_000,
  maxRows: 10_000,
  maxRowsBytes: 4 * 1024 * 1024,
};
