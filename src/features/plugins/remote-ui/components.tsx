// biome-ignore-all lint/correctness/noComponentHookFactories: the factory builds each component once, never during a render.
import {
  Children,
  createContext,
  forwardRef,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  FieldError,
  Input as AriaInput,
  Label as AriaLabel,
  Text as AriaText,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
} from "react-aria-components/TextField";
import { NumberField as AriaNumberField } from "react-aria-components/NumberField";
import {
  RadioGroup as AriaRadioGroup,
  RadioButton,
  RadioField,
} from "react-aria-components/RadioGroup";
import { Link as AriaLink } from "react-aria-components/Link";
import { Tabs as AriaTabs, TabList, Tab, TabPanel } from "react-aria-components/Tabs";
import { Disclosure as AriaDisclosure, DisclosurePanel } from "react-aria-components/Disclosure";
import { Button as AriaButton } from "react-aria-components/Button";
import { Heading as AriaHeading } from "react-aria-components/Heading";
import { ProgressBar as AriaProgressBar } from "react-aria-components/ProgressBar";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from "@floating-ui/react";
import { DialogTrigger, Dialog, Popover as AriaPopover } from "react-aria-components/Popover";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  createRemoteComponentRenderer,
  type RemoteComponentRendererMap,
} from "@remote-dom/react/host";
import { Button } from "@/components/ui/Button";
import { Chart, type ChartSeries, type ChartType } from "@/components/ui/Chart";
import { Checkbox } from "@/components/ui/Checkbox";
import { ColorPickerControl } from "@/components/ui/ColorPickerControl";
import { Combobox } from "@/components/ui/Combobox";
import { ItemActionsMenu, type ItemAction } from "@/components/ui/ItemActionsMenu";
import { Modal } from "@/components/ui/Modal";
import { MultiSelectCombobox } from "@/components/ui/MultiSelectCombobox";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Stat } from "@/components/ui/Stat";
import { Switch } from "@/components/ui/Switch";
import { Tooltip } from "@/components/ui/Tooltip";
import { PluginIcon } from "@/components/plugins/PluginIcon";
import { PluginFrame, type PluginFrameHost } from "@/components/plugins/PluginFrame";
import { DataTable } from "@/components/ui/data-table/DataTable";
import type {
  DataTableCellEdit,
  DataTableColumnDef,
  DataTableWindow,
} from "@/components/ui/data-table/types";
import {
  formatCell,
  resolveTableView,
  serializeFilterModel,
  toManualQuery,
  useDataTableViewStore,
  type FilterModel,
  type SortEntry,
  type SortState,
} from "@/features/data-table";
import { scopePluginCss } from "@/features/plugins/remote-ui/css-scope";
import { createEchoTracker, type PluginEchoTracker } from "@/features/plugins/remote-ui/echo";
import {
  registerRenderedPluginItem,
  setFocusedPluginItem,
  type PluginItemKind,
} from "@/features/plugins/plugin-items";
import { useItemContextMenu, useRestoreFocus } from "@/hooks";
import { useItemCommands } from "@/hooks/useItemCommands";
import { usePluginItemMenuActions } from "@/hooks/usePluginItemMenuActions";
import { normalizeHexColor } from "@/lib/color";
import { openExternal } from "@/lib/platform";
import { isIgnoredKeyEvent } from "@/lib/shortcut-keys";
import { PLUGIN_UI_TABLE } from "@/plugin-sdk/ui-table";
import type {
  PluginUiDataTableAggregation,
  PluginUiDataTableColumn,
  PluginUiDataTableRow,
  PluginUiOption,
} from "@/plugin-sdk/ui.generated";

const INPUT_CLASS =
  "w-full px-3 py-2 border rounded-lg bg-background text-foreground transition-colors border-border focus:border-primary focus:ring-primary focus:outline-none focus:ring-2 focus:ring-offset-0 placeholder:text-muted-foreground";

function useHostValue(remote: string | undefined, onInput?: (value: string) => void) {
  const tracker = useRef<PluginEchoTracker | null>(null);
  tracker.current ??= createEchoTracker();
  const [local, setLocal] = useState(remote ?? "");
  useEffect(() => {
    if (remote === undefined) return;
    if (tracker.current?.shouldApply(remote)) setLocal(remote);
  }, [remote]);
  const send = useCallback(
    (next: string) => {
      tracker.current?.sent(next);
      setLocal(next);
      onInput?.(next);
    },
    [onInput]
  );
  return { local, send };
}

function parseNumber(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

function clampNumber(
  value: number,
  minValue: number | undefined,
  maxValue: number | undefined
): number {
  let clamped = value;
  if (minValue !== undefined && clamped < minValue) clamped = minValue;
  if (maxValue !== undefined && clamped > maxValue) clamped = maxValue;
  return clamped;
}

interface TextFieldHostProps {
  label: string;
  type?: "text" | "password" | "search";
  value?: string;
  placeholder?: string;
  description?: string;
  errorMessage?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  isReadOnly?: boolean;
  autoFocus?: boolean;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
}

function TextFieldHost({
  label,
  type = "text",
  value,
  placeholder,
  description,
  errorMessage,
  isRequired,
  isDisabled,
  isReadOnly,
  autoFocus,
  onInput,
  onChange,
}: TextFieldHostProps) {
  const { local, send } = useHostValue(value, onInput);
  return (
    <AriaTextField
      value={local}
      onChange={send}
      isRequired={isRequired}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      autoFocus={autoFocus}
      isInvalid={errorMessage !== undefined}
      className="w-full"
    >
      <AriaLabel className="block text-sm font-medium mb-1.5">{label}</AriaLabel>
      <AriaInput
        type={type}
        placeholder={placeholder}
        data-autofocus={autoFocus ? "" : undefined}
        className={INPUT_CLASS}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !isIgnoredKeyEvent(event.nativeEvent)) onChange?.(local);
        }}
        onBlur={() => onChange?.(local)}
      />
      {description && (
        <AriaText slot="description" className="mt-1 block text-sm text-muted-foreground">
          {description}
        </AriaText>
      )}
      <FieldError className="mt-1 block text-sm text-destructive">{errorMessage}</FieldError>
    </AriaTextField>
  );
}

interface TextAreaHostProps {
  label: string;
  value?: string;
  placeholder?: string;
  rows?: number;
  description?: string;
  errorMessage?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  isReadOnly?: boolean;
  autoFocus?: boolean;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
}

function TextAreaHost({
  label,
  value,
  placeholder,
  rows = 4,
  description,
  errorMessage,
  isRequired,
  isDisabled,
  isReadOnly,
  autoFocus,
  onInput,
  onChange,
}: TextAreaHostProps) {
  const { local, send } = useHostValue(value, onInput);
  return (
    <AriaTextField
      value={local}
      onChange={send}
      isRequired={isRequired}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      autoFocus={autoFocus}
      isInvalid={errorMessage !== undefined}
      className="w-full"
    >
      <AriaLabel className="block text-sm font-medium mb-1.5">{label}</AriaLabel>
      <AriaTextArea
        rows={rows}
        placeholder={placeholder}
        data-autofocus={autoFocus ? "" : undefined}
        className={INPUT_CLASS}
        onBlur={() => onChange?.(local)}
      />
      {description && (
        <AriaText slot="description" className="mt-1 block text-sm text-muted-foreground">
          {description}
        </AriaText>
      )}
      <FieldError className="mt-1 block text-sm text-destructive">{errorMessage}</FieldError>
    </AriaTextField>
  );
}

interface NumberFieldHostProps {
  label: string;
  value?: number;
  minValue?: number;
  maxValue?: number;
  step?: number;
  description?: string;
  errorMessage?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  onInput?: (value: number) => void;
  onChange?: (value: number) => void;
}

function NumberFieldHost({
  label,
  value,
  minValue,
  maxValue,
  step,
  description,
  errorMessage,
  isRequired,
  isDisabled,
  onInput,
  onChange,
}: NumberFieldHostProps) {
  const [committed, setCommitted] = useState<number | undefined>(value);
  const tracker = useRef<PluginEchoTracker | null>(null);
  tracker.current ??= createEchoTracker();
  const reported = useRef<number | undefined>(value);
  useEffect(() => {
    if (value === undefined) return;
    if (!tracker.current?.shouldApply(String(value))) return;
    reported.current = value;
    setCommitted(value);
  }, [value]);
  const report = useCallback(
    (next: number | undefined) => {
      if (next === undefined) return;
      tracker.current?.sent(String(next));
      if (reported.current === next) return;
      reported.current = next;
      setCommitted(next);
      onChange?.(next);
    },
    [onChange]
  );
  return (
    <AriaNumberField
      value={committed}
      onChange={(next) => {
        if (Number.isFinite(next)) report(clampNumber(next, minValue, maxValue));
      }}
      minValue={minValue}
      maxValue={maxValue}
      step={step}
      isRequired={isRequired}
      isDisabled={isDisabled}
      isInvalid={errorMessage !== undefined}
      className="w-full"
    >
      <AriaLabel className="block text-sm font-medium mb-1.5">{label}</AriaLabel>
      <AriaInput
        className={INPUT_CLASS}
        onInput={(event) => {
          const parsed = parseNumber(event.currentTarget.value);
          if (parsed === undefined) return;
          tracker.current?.sent(String(parsed));
          onInput?.(parsed);
        }}
      />
      {description && (
        <AriaText slot="description" className="mt-1 block text-sm text-muted-foreground">
          {description}
        </AriaText>
      )}
      <FieldError className="mt-1 block text-sm text-destructive">{errorMessage}</FieldError>
    </AriaNumberField>
  );
}

interface SliderHostProps {
  label: string;
  value?: number;
  minValue?: number;
  maxValue?: number;
  step?: number;
  isDisabled?: boolean;
  onChange?: (value: number) => void;
}

function SliderHost({
  label,
  value,
  minValue,
  maxValue,
  step,
  isDisabled,
  onChange,
}: SliderHostProps) {
  return (
    <Slider
      label={label}
      value={value ?? minValue ?? 0}
      minValue={minValue}
      maxValue={maxValue}
      step={step}
      isDisabled={isDisabled}
      onChange={(next) => onChange?.(next)}
    />
  );
}

interface CheckboxHostProps {
  label: string;
  isSelected?: boolean;
  isIndeterminate?: boolean;
  description?: string;
  isDisabled?: boolean;
  onChange?: (checked: boolean) => void;
}

function CheckboxHost({
  label,
  isSelected = false,
  isIndeterminate,
  description,
  isDisabled,
  onChange,
}: CheckboxHostProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={isSelected}
          indeterminate={isIndeterminate}
          disabled={isDisabled}
          label={label}
          onChange={(checked) => onChange?.(checked)}
        />
        <label htmlFor={id} className="text-sm text-foreground">
          {label}
        </label>
      </div>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

interface SwitchHostProps {
  label: string;
  isSelected?: boolean;
  description?: string;
  isDisabled?: boolean;
  onChange?: (checked: boolean) => void;
}

function SwitchHost({
  label,
  isSelected = false,
  description,
  isDisabled,
  onChange,
}: SwitchHostProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Switch
          id={id}
          checked={isSelected}
          disabled={isDisabled}
          onChange={(checked) => onChange?.(checked)}
        />
        <label htmlFor={id} className="text-sm text-foreground">
          {label}
        </label>
      </div>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

function optionMaps(options: readonly PluginUiOption[]) {
  const labelToValue = new Map<string, string>();
  for (const option of options) labelToValue.set(option.label, option.value);
  return { labels: options.map((option) => option.label), labelToValue };
}

interface SelectHostProps {
  label: string;
  options: readonly PluginUiOption[];
  selectedKey?: string;
  placeholder?: string;
  description?: string;
  isDisabled?: boolean;
  errorMessage?: string;
  onChange?: (value: string) => void;
}

function SelectHost({
  label,
  options,
  selectedKey = "",
  placeholder,
  description,
  isDisabled,
  errorMessage,
  onChange,
}: SelectHostProps) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  const describedBy = [description ? descriptionId : null, errorMessage ? errorId : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="w-full">
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">
        {label}
      </label>
      <Select
        id={id}
        value={selectedKey}
        options={[...options]}
        ariaLabel={label}
        isDisabled={isDisabled}
        isInvalid={errorMessage !== undefined}
        ariaDescribedBy={describedBy || undefined}
        onChange={(value) => onChange?.(String(value))}
        {...(placeholder === undefined ? {} : { placeholder })}
      />
      {description && (
        <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {errorMessage && (
        <p id={errorId} className="mt-1 text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

interface ComboboxHostProps {
  label: string;
  options: readonly PluginUiOption[];
  selectedKey?: string;
  placeholder?: string;
  isDisabled?: boolean;
  errorMessage?: string;
  onChange?: (value: string) => void;
}

function ComboboxHost({
  label,
  options,
  selectedKey = "",
  placeholder,
  errorMessage,
  isDisabled,
  onChange,
}: ComboboxHostProps) {
  const { labels, labelToValue } = optionMaps(options);
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="w-full">
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">
        {label}
      </label>
      <Combobox
        value={selectedKey}
        options={labels}
        ariaLabel={label}
        id={id}
        inputClasses="w-40"
        isDisabled={isDisabled}
        isInvalid={errorMessage !== undefined}
        ariaDescribedBy={errorMessage ? errorId : undefined}
        {...(placeholder === undefined ? {} : { placeholder })}
        onChange={(next) => onChange?.(labelToValue.get(next) ?? next)}
      />
      {errorMessage && (
        <p id={errorId} className="mt-1 text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

interface MultiSelectComboboxHostProps {
  label: string;
  options: readonly PluginUiOption[];
  selectedKeys?: readonly string[];
  placeholder?: string;
  allowsCustomValue?: boolean;
  isDisabled?: boolean;
  errorMessage?: string;
  onChange?: (values: readonly string[]) => void;
}

function MultiSelectComboboxHost({
  label,
  options,
  selectedKeys = [],
  placeholder,
  allowsCustomValue,
  isDisabled,
  errorMessage,
  onChange,
}: MultiSelectComboboxHostProps) {
  const { t } = useTranslation();
  const { labels, labelToValue } = optionMaps(options);
  const value = selectedKeys.map((key) => labelToValue.get(key) ?? key);
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="w-full">
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">
        {label}
      </label>
      <MultiSelectCombobox
        id={id}
        value={[...value]}
        options={labels}
        allowCustom={allowsCustomValue}
        ariaLabel={label}
        isDisabled={isDisabled}
        isInvalid={errorMessage !== undefined}
        ariaDescribedBy={errorMessage ? errorId : undefined}
        removeLabel={(item) => t("plugins.ui.removeValue", { value: item })}
        onChange={(next) => onChange?.(next.map((item) => labelToValue.get(item) ?? item))}
        {...(placeholder === undefined ? {} : { placeholder })}
      />
      {errorMessage && (
        <p id={errorId} className="mt-1 text-sm text-destructive">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

interface RadioGroupHostProps {
  label: string;
  options: readonly PluginUiOption[];
  selectedKey?: string;
  orientation?: "horizontal" | "vertical";
  description?: string;
  errorMessage?: string;
  isDisabled?: boolean;
  onChange?: (value: string) => void;
}

function RadioGroupHost({
  label,
  options,
  selectedKey = "",
  orientation = "vertical",
  description,
  errorMessage,
  isDisabled,
  onChange,
}: RadioGroupHostProps) {
  return (
    <AriaRadioGroup
      value={selectedKey}
      onChange={(value) => onChange?.(value)}
      orientation={orientation}
      isDisabled={isDisabled}
      isInvalid={errorMessage !== undefined}
      className="w-full"
    >
      <AriaLabel className="block text-sm font-medium mb-1.5">{label}</AriaLabel>
      <div
        className={orientation === "horizontal" ? "flex flex-wrap gap-4" : "flex flex-col gap-2"}
      >
        {options.map((option) => (
          <RadioField key={option.value} value={option.value} className="contents">
            <RadioButton className="group flex items-center gap-2 text-sm text-foreground data-focus-visible:ring-2 data-focus-visible:ring-primary">
              <span className="flex size-4 items-center justify-center rounded-full border border-muted-foreground">
                <span className="size-2 rounded-full bg-current opacity-0 group-data-selected:opacity-100" />
              </span>
              {option.label}
            </RadioButton>
          </RadioField>
        ))}
      </div>
      {description && (
        <AriaText slot="description" className="mt-1 text-sm text-muted-foreground">
          {description}
        </AriaText>
      )}
      {errorMessage && (
        <FieldError className="mt-1 text-sm text-destructive">{errorMessage}</FieldError>
      )}
    </AriaRadioGroup>
  );
}

interface ColorPickerHostProps {
  label: string;
  value?: string;
  swatches?: readonly string[];
  isDisabled?: boolean;
  onChange?: (color: string) => void;
}

function ColorPickerHost({ label, value, swatches, isDisabled, onChange }: ColorPickerHostProps) {
  const presets =
    swatches === undefined
      ? undefined
      : [...new Set(swatches.map((color) => normalizeHexColor(color)!))];
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <ColorPickerControl
        label={label}
        value={value ?? ""}
        presets={presets}
        isDisabled={isDisabled}
        onCommit={(color) => onChange?.(color)}
      />
    </div>
  );
}

interface ButtonHostProps {
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  icon?: string;
  isDisabled?: boolean;
  children?: ReactNode;
  onPress?: () => void;
}

function ButtonHost({
  variant = "primary",
  size = "md",
  icon,
  isDisabled,
  children,
  onPress,
}: ButtonHostProps) {
  return (
    <Button variant={variant} size={size} disabled={isDisabled} onClick={() => onPress?.()}>
      {icon && <PluginIcon icon={icon} className="h-4 w-4" />}
      {children}
    </Button>
  );
}

interface IconButtonHostProps {
  label: string;
  icon: string;
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  isSelected?: boolean;
  isDisabled?: boolean;
  onPress?: () => void;
}

const ICON_BUTTON_SELECTED_CLASS = "ring-1 ring-inset ring-primary bg-primary/10! text-primary";

function IconButtonHost({
  label,
  icon,
  variant = "ghost",
  isSelected,
  isDisabled,
  onPress,
}: IconButtonHostProps) {
  return (
    <Tooltip content={label}>
      <Button
        variant={variant}
        size="sm"
        aria-label={label}
        aria-pressed={isSelected}
        disabled={isDisabled}
        onClick={() => onPress?.()}
        className={`px-2 pointer-coarse:min-h-10 pointer-coarse:min-w-10 ${
          isSelected === true ? ICON_BUTTON_SELECTED_CLASS : ""
        }`}
      >
        <PluginIcon icon={icon} className="h-4 w-4" />
      </Button>
    </Tooltip>
  );
}

interface LinkHostProps {
  href: string;
  isDisabled?: boolean;
  children?: ReactNode;
  onPress?: () => void;
}

function LinkHost({ href, isDisabled, children, onPress }: LinkHostProps) {
  return (
    <AriaLink
      href={href}
      isDisabled={isDisabled}
      onClick={(event) => {
        event.preventDefault();
        void openExternal(href);
      }}
      onPress={() => onPress?.()}
      className="text-primary underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-primary"
    >
      {children}
    </AriaLink>
  );
}

const ALIGN: Record<string, string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
};
const JUSTIFY: Record<string, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};
const GAP: Record<string, string> = { none: "gap-0", sm: "gap-2", md: "gap-4", lg: "gap-6" };
const PADDING: Record<string, string> = { none: "p-0", sm: "p-2", md: "p-4", lg: "p-6" };

function ViewHost({
  direction = "column",
  gap = "md",
  align = "stretch",
  justify = "start",
  wrap,
  grow,
  padding = "none",
  children,
}: {
  direction?: "row" | "column";
  gap?: keyof typeof GAP;
  align?: keyof typeof ALIGN;
  justify?: keyof typeof JUSTIFY;
  wrap?: boolean;
  grow?: boolean;
  padding?: keyof typeof PADDING;
  children?: ReactNode;
}) {
  return (
    <div
      className={`flex ${direction === "row" ? "flex-row" : "flex-col"} ${GAP[gap]} ${ALIGN[align]} ${JUSTIFY[justify]} ${PADDING[padding]} ${wrap ? "flex-wrap" : ""} ${grow ? "min-h-0 min-w-0 flex-1" : ""}`}
    >
      {children}
    </div>
  );
}

const TEXT_TONE: Record<string, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  danger: "text-destructive",
  success: "text-success",
  primary: "text-primary",
};
const TEXT_SIZE: Record<string, string> = { sm: "text-sm", md: "text-base", lg: "text-lg" };
const TEXT_WEIGHT: Record<string, string> = {
  normal: "font-normal",
  medium: "font-medium",
  semibold: "font-semibold",
};

function TextHost({
  tone = "default",
  size = "md",
  weight = "normal",
  children,
}: {
  tone?: keyof typeof TEXT_TONE;
  size?: keyof typeof TEXT_SIZE;
  weight?: keyof typeof TEXT_WEIGHT;
  children?: ReactNode;
}) {
  return (
    <p className={`${TEXT_TONE[tone]} ${TEXT_SIZE[size]} ${TEXT_WEIGHT[weight]}`}>{children}</p>
  );
}

function HeadingHost({ level = 2, children }: { level?: number; children?: ReactNode }) {
  const safe = Math.min(6, Math.max(1, Math.round(level)));
  return (
    <AriaHeadingTag level={safe} className="font-semibold tracking-tight">
      {children}
    </AriaHeadingTag>
  );
}

function AriaHeadingTag({ level, ...props }: { level: number; [key: string]: unknown }) {
  const Tag = `h${level}` as "h1";
  return <Tag {...(props as Record<string, unknown>)} />;
}

function SeparatorHost({
  orientation = "horizontal",
}: {
  orientation?: "horizontal" | "vertical";
}) {
  return orientation === "vertical" ? (
    <span aria-hidden="true" className="mx-2 inline-block h-4 w-px bg-border" />
  ) : (
    <hr className="my-2 border-border" />
  );
}

const ICON_SIZE: Record<string, string> = { sm: "h-4 w-4", md: "h-5 w-5", lg: "h-6 w-6" };

function IconHost({
  name,
  label,
  size = "md",
  tone = "default",
}: {
  name: string;
  label?: string;
  size?: keyof typeof ICON_SIZE;
  tone?: keyof typeof TEXT_TONE;
}) {
  if (label === undefined) {
    return (
      <span aria-hidden="true" className={`inline-flex ${TEXT_TONE[tone]}`}>
        <PluginIcon icon={name} className={ICON_SIZE[size]} />
      </span>
    );
  }
  return (
    <span role="img" aria-label={label} className={`inline-flex ${TEXT_TONE[tone]}`}>
      <PluginIcon icon={name} className={ICON_SIZE[size]} />
    </span>
  );
}

function ImageHost({
  src,
  alt,
  width,
  height,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}) {
  return (
    <img src={src} alt={alt} width={width} height={height} className="max-w-full rounded-lg" />
  );
}

function ListHost({
  marker = "bullet",
  children,
}: {
  marker?: "none" | "bullet" | "number";
  children?: ReactNode;
}) {
  if (marker === "number") return <ol className="list-decimal pl-5">{children}</ol>;
  return <ul className={marker === "bullet" ? "list-disc pl-5" : "list-none"}>{children}</ul>;
}

function ListItemHost({ children }: { children?: ReactNode }) {
  return <li>{children}</li>;
}

function StrongHost({ children }: { children?: ReactNode }) {
  return <strong className="font-semibold">{children}</strong>;
}

function EmphasisHost({ children }: { children?: ReactNode }) {
  return <em>{children}</em>;
}

function CodeHost({ block, children }: { block?: boolean; children?: ReactNode }) {
  if (block) {
    return (
      <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-sm">
        <code className="font-mono text-foreground">{children}</code>
      </pre>
    );
  }
  return (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-sm text-foreground">
      {children}
    </code>
  );
}

function useMirroredOpen(
  isOpen: boolean | undefined,
  onOpenChange?: (open: boolean) => void,
  openSeq?: number
): [boolean, (next: boolean) => void] {
  const [open, setOpen] = useState(isOpen ?? false);
  const previousIsOpen = useRef(isOpen);
  const previousOpenSeq = useRef(openSeq);
  useEffect(() => {
    const isOpenChanged = isOpen !== previousIsOpen.current;
    const openSeqChanged =
      openSeq !== undefined && isOpen !== undefined && openSeq !== previousOpenSeq.current;
    if (!isOpenChanged && !openSeqChanged) return;
    previousIsOpen.current = isOpen;
    previousOpenSeq.current = openSeq;
    setOpen(isOpen ?? false);
  }, [isOpen, openSeq]);
  const set = useCallback(
    (next: boolean) => {
      setOpen(next);
      try {
        void Promise.resolve(onOpenChange?.(next)).catch(() => {});
      } catch {}
    },
    [onOpenChange]
  );
  return [open, set];
}

function Chevron({ expanded }: { expanded: boolean }) {
  return expanded ? (
    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
  ) : (
    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
  );
}

interface TabsHostProps {
  label: string;
  items: readonly PluginUiOption[];
  selectedKey?: string;
  children?: ReactNode;
  onChange?: (key: string) => void;
}

function TabsHost({ label, items, selectedKey, children, onChange }: TabsHostProps) {
  const activeKey = selectedKey ?? items[0]?.value ?? "";
  return (
    <AriaTabs
      selectedKey={activeKey}
      onSelectionChange={(key) => onChange?.(String(key))}
      className="w-full"
    >
      <TabList aria-label={label} className="flex flex-wrap gap-1 border-b border-border pb-px">
        {items.map((item) => (
          <Tab
            key={item.value}
            id={item.value}
            className="-mb-px cursor-pointer rounded-t-lg border-b-2 border-transparent px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors data-selected:border-primary data-selected:text-foreground data-focus-visible:ring-2 data-focus-visible:ring-primary"
          >
            {item.label}
          </Tab>
        ))}
      </TabList>
      <TabPanel id={activeKey} className="pt-3 outline-none">
        {children}
      </TabPanel>
    </AriaTabs>
  );
}

interface DisclosureHostProps {
  label: string;
  isExpanded?: boolean;
  isDisabled?: boolean;
  children?: ReactNode;
  onExpandedChange?: (expanded: boolean) => void;
}

function DisclosureHost({
  label,
  isExpanded,
  isDisabled,
  children,
  onExpandedChange,
}: DisclosureHostProps) {
  const [expanded, setExpanded] = useMirroredOpen(isExpanded, onExpandedChange);
  return (
    <AriaDisclosure
      isExpanded={expanded}
      onExpandedChange={setExpanded}
      isDisabled={isDisabled}
      className="w-full"
    >
      <AriaHeading className="m-0">
        <AriaButton
          slot="trigger"
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-medium text-foreground outline-none transition-colors hover:bg-muted data-focus-visible:ring-2 data-focus-visible:ring-primary"
        >
          <Chevron expanded={expanded} />
          {label}
        </AriaButton>
      </AriaHeading>
      <DisclosurePanel className="px-2 py-1.5 text-sm text-foreground outline-none">
        {children}
      </DisclosurePanel>
    </AriaDisclosure>
  );
}

interface CollectionHostProps {
  label: string;
  selectionMode?: "none" | "single" | "multiple";
  selectedKeys?: readonly string[];
  children?: ReactNode;
  onSelectionChange?: (keys: readonly string[]) => void;
}

const COLLECTION_MIN_HEIGHT_PX = 192;
const COLLECTION_FALLBACK_HEIGHT_PX = 320;

function findScrollableAncestor(start: HTMLElement): HTMLElement | null {
  for (let node = start.parentElement; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

function trailingSpaceAfter(list: HTMLElement, scroller: HTMLElement): number {
  const listBottom = list.getBoundingClientRect().bottom;
  let contentBottom: number | null = null;
  let enclosing = 0;
  let node: Element = list;
  for (let parent = node.parentElement; parent; parent = node.parentElement) {
    let levelBottom: number | null = null;
    for (let next = node.nextElementSibling; next; next = next.nextElementSibling) {
      const rect = next.getBoundingClientRect();
      if (rect.bottom - rect.top <= 0) continue;
      const nextStyle = getComputedStyle(next);
      if (nextStyle.position === "absolute" || nextStyle.position === "fixed") continue;
      const bottom = rect.bottom + pixelsOf(nextStyle.marginBottom);
      levelBottom = Math.max(levelBottom ?? bottom, bottom);
    }
    if (levelBottom !== null) {
      contentBottom = levelBottom;
      enclosing = 0;
    }
    if (parent === scroller) break;
    const style = getComputedStyle(parent);
    enclosing += pixelsOf(style.paddingBottom) + pixelsOf(style.borderBottomWidth);
    node = parent;
  }
  const after = contentBottom === null ? 0 : Math.max(0, contentBottom - listBottom);
  return after + enclosing;
}

function pixelsOf(value: string | undefined): number {
  return Number.parseFloat(value ?? "") || 0;
}

function useCollectionMaxHeight(listRef: RefObject<HTMLElement | null>): number {
  const [maxHeight, setMaxHeight] = useState(COLLECTION_FALLBACK_HEIGHT_PX);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const measure = () => {
      const scroller = findScrollableAncestor(list);
      const listRect = list.getBoundingClientRect();
      const scrollerRect = scroller?.getBoundingClientRect() ?? {
        top: 0,
        bottom: window.innerHeight,
      };
      const scrollerHeight = scrollerRect.bottom - scrollerRect.top;
      if (listRect.bottom - listRect.top <= 0 || scrollerHeight <= 0) return;
      const style = scroller ? getComputedStyle(scroller) : null;
      const borderTop = pixelsOf(style?.borderTopWidth);
      const borderBottom = pixelsOf(style?.borderBottomWidth);
      const paddingBottom = pixelsOf(style?.paddingBottom);
      const trailing = scroller ? trailingSpaceAfter(list, scroller) : 0;
      const listTop = listRect.top - scrollerRect.top - borderTop + (scroller?.scrollTop ?? 0);
      const innerHeight = scrollerHeight - borderTop - borderBottom;
      const available = innerHeight - listTop - paddingBottom - trailing;
      setMaxHeight(Math.max(COLLECTION_MIN_HEIGHT_PX, available));
    };

    measure();

    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== "undefined") {
      const scroller = findScrollableAncestor(list);
      for (const target of [scroller, list.parentElement]) {
        if (!target) continue;
        const observer = new ResizeObserver(measure);
        observer.observe(target);
        observers.push(observer);
      }
    }
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      for (const observer of observers) observer.disconnect();
    };
  }, [listRef]);

  return maxHeight;
}

function CollectionHost({
  label,
  selectionMode = "none",
  selectedKeys,
  children,
  onSelectionChange,
}: CollectionHostProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const maxHeight = useCollectionMaxHeight(listRef);
  return (
    <ListBox
      ref={listRef}
      aria-label={label}
      selectionMode={selectionMode}
      selectedKeys={selectedKeys}
      onSelectionChange={(keys) => onSelectionChange?.([...keys].map(String))}
      style={{ maxHeight }}
      className="w-full overflow-auto rounded-lg border border-border py-1 outline-none"
    >
      {children}
    </ListBox>
  );
}

interface CollectionRowHostProps {
  id: string;
  label: string;
  description?: string;
  itemKind?: string;
  isExpandable?: boolean;
  isExpanded?: boolean;
  isDisabled?: boolean;
  menuItems?: readonly PluginUiOption[];
  children?: ReactNode;
  onExpandedChange?: (expanded: boolean) => void;
  onAction?: () => void;
  onMenuAction?: (value: string) => void;
  pluginId?: string;
}

function ownPluginItemKind(
  pluginId: string | undefined,
  itemKind: string | undefined,
  isDisabled: boolean | undefined
): PluginItemKind | null {
  if (isDisabled === true || pluginId === undefined || itemKind === undefined) return null;
  const prefix = `plugin.${pluginId}.`;
  if (!itemKind.startsWith(prefix) || itemKind.length === prefix.length) return null;
  return itemKind as PluginItemKind;
}

function CollectionRowHost({
  id,
  label,
  description,
  itemKind,
  isExpandable,
  isExpanded,
  isDisabled,
  menuItems,
  children,
  onExpandedChange,
  onAction,
  onMenuAction,
  pluginId,
}: CollectionRowHostProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useMirroredOpen(isExpanded, onExpandedChange);
  const [menuOpen, setMenuOpen] = useState(false);
  const [labelEl, setLabelEl] = useState<HTMLSpanElement | null>(null);
  const [descriptionEl, setDescriptionEl] = useState<HTMLSpanElement | null>(null);
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const measure = () =>
      setTruncated(isTextOverflowing(labelEl) || isTextOverflowing(descriptionEl));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    if (labelEl) observer.observe(labelEl);
    if (descriptionEl) observer.observe(descriptionEl);
    return () => observer.disconnect();
  }, [labelEl, descriptionEl, label, description, expanded]);
  const [tipOpen, setTipOpen] = useState(false);
  const tip = useFloating({
    open: tipOpen && truncated,
    onOpenChange: setTipOpen,
    placement: "top",
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip(), shift({ padding: 4 })],
  });
  const tipDismiss = useDismiss(tip.context);
  const tipRole = useRole(tip.context, { role: "tooltip" });
  const { getFloatingProps } = useInteractions([tipDismiss, tipRole]);
  const tipId = useId();
  useLayoutEffect(() => {
    const row = tip.refs.domReference.current;
    if (!(row instanceof HTMLElement) || !tipOpen || !truncated) return;
    row.setAttribute("aria-describedby", tipId);
    return () => row.removeAttribute("aria-describedby");
  }, [tip.refs.domReference, tipOpen, truncated, tipId]);
  const ownKind = ownPluginItemKind(pluginId, itemKind, isDisabled);
  useEffect(() => {
    if (ownKind === null) return;
    return registerRenderedPluginItem({ kind: ownKind, id });
  }, [ownKind, id]);
  const ownActions: ItemAction[] = (menuItems ?? []).map(
    // command-exempt: a Plugin row action runs the Plugin's own event, not a Maibuk Command (ADR 0019).
    (item) => ({
      id: item.value,
      label: item.label,
      onAction: () => onMenuAction?.(item.value),
    })
  );
  const buildPluginActions = usePluginItemMenuActions(ownKind);
  const pluginActions: ItemAction[] =
    ownKind === null || pluginId === undefined
      ? []
      : buildPluginActions({ kind: ownKind, id }).filter(
          (action) => action.commandId?.startsWith(`plugin.${pluginId}.`) ?? false
        );
  const actions = [...ownActions, ...pluginActions];
  const { itemProps, setOwnerRef } = useItemContextMenu({
    onOpen: () => setMenuOpen(true),
    isDisabled: actions.length === 0,
  });
  const commandRef = useRef<HTMLElement | null>(null);
  const setCommandRef = useCallback((node: HTMLElement | null) => {
    commandRef.current = node;
  }, []);
  useItemCommands(commandRef, pluginActions);
  const setRowRef = useMergeRefs([setOwnerRef, tip.refs.setReference, setCommandRef]);
  return (
    <ListBoxItem
      key={id}
      ref={setRowRef}
      {...itemProps}
      id={id}
      textValue={label}
      isDisabled={isDisabled}
      aria-expanded={isExpandable ? expanded : undefined}
      onHoverStart={() => setTipOpen(true)}
      onHoverEnd={() => setTipOpen(false)}
      onFocus={() => {
        setTipOpen(true);
        if (ownKind !== null) setFocusedPluginItem({ kind: ownKind, id });
      }}
      onBlur={(event) => {
        setTipOpen(false);
        if (ownKind === null) return;
        const next = event.relatedTarget;
        if (!(next instanceof Element)) return;
        if (event.currentTarget.contains(next) || next.closest('[role="dialog"]') !== null) return;
        setFocusedPluginItem(null);
      }}
      onAction={() => {
        if (isExpandable) {
          setExpanded(!expanded);
          return;
        }
        if (ownActions.length > 0) {
          setMenuOpen(true);
          return;
        }
        onAction?.();
      }}
      className="flex cursor-pointer flex-col gap-1 px-2 py-1.5 text-sm text-foreground outline-none data-focused:bg-muted data-selected:bg-primary/10 data-disabled:cursor-default data-disabled:opacity-50"
    >
      <div className="flex items-center gap-2">
        {isExpandable ? <Chevron expanded={expanded} /> : null}
        <span
          ref={setLabelEl}
          className={
            description ? "min-w-0 max-w-[60%] shrink-0 truncate" : "min-w-0 flex-1 truncate"
          }
        >
          {label}
        </span>
        {description && !expanded ? (
          <span
            ref={setDescriptionEl}
            className="min-w-0 flex-1 truncate text-sm text-muted-foreground"
          >
            {description}
          </span>
        ) : null}
        {actions.length > 0 ? (
          <ItemActionsMenu
            label={t("common.moreActionsFor", { title: label })}
            actions={actions}
            isOpen={menuOpen}
            onOpenChange={setMenuOpen}
          />
        ) : null}
      </div>
      {expanded && description ? (
        <div className="pl-7">
          <span className="whitespace-normal break-words text-sm text-muted-foreground">
            {description}
          </span>
        </div>
      ) : null}
      {expanded && children ? <div className="pl-7 text-muted-foreground">{children}</div> : null}
      {tipOpen && truncated ? (
        <FloatingPortal>
          <div
            ref={tip.refs.setFloating}
            className="z-60"
            style={tip.floatingStyles}
            {...getFloatingProps()}
            id={tipId}
          >
            <div className="flex max-w-xs flex-col gap-0.5 whitespace-normal break-words rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground shadow-lg">
              <span>{label}</span>
              {description ? <span className="text-muted-foreground">{description}</span> : null}
            </div>
          </div>
        </FloatingPortal>
      ) : null}
    </ListBoxItem>
  );
}

function isTextOverflowing(element: HTMLElement | null): boolean {
  return !!element && element.scrollWidth > element.clientWidth;
}

interface TableHostProps {
  label: string;
  columns: readonly PluginUiOption[];
  children?: ReactNode;
}

interface TableRowRegistry {
  register: (index: number, cells: readonly PluginUiOption[]) => void;
  unregister: (index: number, cells: readonly PluginUiOption[]) => void;
}

const TableRowRegistryContext = createContext<TableRowRegistry | null>(null);
const TableRowIndexContext = createContext(0);

function TableHost({ label, columns, children }: TableHostProps) {
  const tableId = `plugin.table.${useId()}`;
  const [rowsByIndex, setRowsByIndex] = useState<ReadonlyMap<number, readonly PluginUiOption[]>>(
    () => new Map()
  );
  const register = useCallback((index: number, cells: readonly PluginUiOption[]) => {
    setRowsByIndex((current) => {
      if (current.get(index) === cells) return current;
      const next = new Map(current);
      next.set(index, cells);
      return next;
    });
  }, []);
  const unregister = useCallback((index: number, cells: readonly PluginUiOption[]) => {
    setRowsByIndex((current) => {
      if (current.get(index) !== cells) return current;
      const next = new Map(current);
      next.delete(index);
      return next;
    });
  }, []);
  const registry = useMemo(() => ({ register, unregister }), [register, unregister]);
  const rowElements = Children.toArray(children).map((child, index) => (
    <TableRowIndexContext.Provider key={isValidElement(child) ? child.key : index} value={index}>
      {child}
    </TableRowIndexContext.Provider>
  ));
  const columnDefs = useMemo<readonly DataTableColumnDef<PluginUiDataTableRow>[]>(
    () =>
      columns.map((column) => ({
        id: column.value,
        kind: "custom" as const,
        header: column.label,
        searchable: false,
        cell: (row: PluginUiDataTableRow) => row[column.value] ?? "",
      })),
    [columns]
  );
  const rows = useMemo<PluginUiDataTableRow[]>(
    () =>
      [...rowsByIndex.entries()]
        .sort(([left], [right]) => left - right)
        .map(([index, cells]) => {
          const row: PluginUiDataTableRow = { id: `row-${index}` };
          for (const cell of cells) row[cell.value] = cell.label;
          return row;
        }),
    [rowsByIndex]
  );
  return (
    <TableRowRegistryContext.Provider value={registry}>
      {rowElements}
      <DataTable
        tableId={tableId}
        label={label}
        columns={columnDefs}
        rows={rows}
        getRowId={dataTableRowId}
        readOnly
      />
    </TableRowRegistryContext.Provider>
  );
}

function TableRowHost({ cells }: { cells: readonly PluginUiOption[] }) {
  const registry = useContext(TableRowRegistryContext);
  const index = useContext(TableRowIndexContext);
  useLayoutEffect(() => {
    if (registry === null) return;
    registry.register(index, cells);
    return () => registry.unregister(index, cells);
  }, [registry, index, cells]);
  return null;
}

interface DataTableQueryDetail {
  seq: number;
  sort: SortState;
  filter: FilterModel;
  range: { start: number; end: number };
  search: string;
}

interface DataTableRangeDetail {
  start: number;
  end: number;
  ids: readonly string[];
}

interface DataTableCellEditDetail {
  rowId: string;
  columnId: string;
  value: unknown;
}

interface DataTableHostProps {
  label: string;
  columns: readonly PluginUiDataTableColumn[];
  rows: readonly PluginUiDataTableRow[];
  itemKind?: string;
  moreLabel?: string;
  selectable?: boolean;
  mode?: "client" | "manual";
  groupBy?: string;
  aggregations?: readonly PluginUiDataTableAggregation[];
  total?: number;
  querySeq?: number;
  children?: ReactNode;
  onSortChange?: (detail: { sort: SortEntry[] }) => void;
  onFilterChange?: (detail: FilterModel) => void;
  onSelectionChange?: (keys: readonly string[]) => void;
  onQuery?: (detail: DataTableQueryDetail) => void;
  onRangeChange?: (detail: DataTableRangeDetail) => void;
  onExpand?: (id: string) => void;
  onRowAction?: (id: string) => void;
  onCellEdit?: (detail: DataTableCellEditDetail) => void;
  onMore?: () => void;
  pluginId?: string;
}

interface DataTableCellRegistry {
  register: (owner: string, key: string, content: ReactNode) => void;
  unregister: (owner: string) => void;
}

const DataTableCellRegistryContext = createContext<DataTableCellRegistry | null>(null);

function dataTableCellKey(row: string, column: string): string {
  return JSON.stringify([row, column]);
}

function DataTableCellHost({
  row,
  column,
  children,
}: {
  row: string;
  column: string;
  children?: ReactNode;
}) {
  const registry = useContext(DataTableCellRegistryContext);
  const owner = useId();
  useLayoutEffect(() => {
    if (registry === null) return;
    registry.register(owner, dataTableCellKey(row, column), children);
    return () => registry.unregister(owner);
  }, [registry, owner, row, column, children]);
  return null;
}

function isItemRow(row: PluginUiDataTableRow): boolean {
  return typeof row.parentId !== "string";
}

function dataTableRowId(row: PluginUiDataTableRow): string {
  return row.id;
}

interface DataTableHandle {
  upsertRows(rows: readonly PluginUiDataTableRow[]): void;
  removeRows(ids: readonly string[]): void;
}

const DataTableHost = forwardRef<DataTableHandle, DataTableHostProps>(function DataTableHost(
  {
    label,
    columns,
    rows,
    itemKind,
    moreLabel,
    selectable = false,
    mode = "client",
    groupBy,
    aggregations,
    total,
    querySeq,
    children,
    onSortChange,
    onFilterChange,
    onSelectionChange,
    onQuery,
    onRangeChange,
    onExpand,
    onRowAction,
    onCellEdit,
    onMore,
    pluginId,
  },
  ref
) {
  const { t, i18n } = useTranslation();
  const isManual = mode === "manual";
  const [currentRows, setCurrentRows] = useState<readonly PluginUiDataTableRow[]>(rows);
  const [currentTotal, setCurrentTotal] = useState(total ?? rows.length);
  const ownKind = ownPluginItemKind(pluginId, itemKind, undefined);
  useEffect(() => {
    if (ownKind === null) return;
    const releases = currentRows
      .filter(isItemRow)
      .map((row) => registerRenderedPluginItem({ kind: ownKind, id: row.id }));
    return () => {
      for (const release of releases) release();
    };
  }, [ownKind, currentRows]);
  const buildPluginActions = usePluginItemMenuActions(ownKind);
  const rowActions = useMemo<((row: PluginUiDataTableRow) => ItemAction[]) | undefined>(() => {
    if (ownKind === null || pluginId === undefined) return undefined;
    const kind = ownKind;
    const prefix = `plugin.${pluginId}.`;
    return (row) =>
      isItemRow(row)
        ? buildPluginActions({ kind, id: row.id }).filter(
            (action) => action.commandId?.startsWith(prefix) ?? false
          )
        : [];
  }, [ownKind, pluginId, buildPluginActions]);
  const treeMode = useMemo(
    () => currentRows.some((row) => Object.hasOwn(row, "parentId")),
    [currentRows]
  );
  const getParentId = useCallback((row: PluginUiDataTableRow) => {
    const parentId = row.parentId;
    return typeof parentId === "string" ? parentId : null;
  }, []);
  const aggregationSpecs = useMemo(
    () =>
      treeMode || aggregations === undefined
        ? undefined
        : aggregations.map(({ column, fn }) => ({ columnId: column, fn })),
    [aggregations, treeMode]
  );
  const hasChildren = useCallback((row: PluginUiDataTableRow) => row.hasChildren === true, []);
  const showMore = useMemo(
    () => (moreLabel === undefined ? undefined : { label: moreLabel, onPress: () => onMore?.() }),
    [moreLabel, onMore]
  );
  const handleRowAction = useCallback(
    (row: PluginUiDataTableRow) => onRowAction?.(row.id),
    [onRowAction]
  );
  const handleCellEdit = useCallback(
    (change: DataTableCellEdit<PluginUiDataTableRow>) =>
      onCellEdit?.({
        rowId: change.rowId,
        columnId: change.columnId,
        value: change.value,
      }),
    [onCellEdit]
  );
  const latestSeq = useRef(0);
  const nextSeq = useRef(0);
  const previousQueryKey = useRef<string | null>(null);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const onQueryRef = useRef(onQuery);
  onQueryRef.current = onQuery;
  useEffect(() => {
    if (!isManual) {
      setCurrentRows(rows);
      return;
    }
    if (querySeq !== undefined && querySeq < latestSeq.current) return;
    setCurrentRows(rows);
    setCurrentTotal(total ?? rows.length);
  }, [isManual, rows, total, querySeq]);
  useImperativeHandle(
    ref,
    () => ({
      upsertRows(next) {
        setCurrentRows((current) => {
          const merged = new Map(current.map((row) => [row.id, row]));
          for (const row of next) merged.set(row.id, row);
          return [...merged.values()];
        });
      },
      removeRows(ids) {
        const drop = new Set(ids);
        setCurrentRows((current) => current.filter((row) => !drop.has(row.id)));
      },
    }),
    []
  );
  const locale = i18n.language;
  const fallbackTableId = useId();
  const tableId =
    pluginId === undefined
      ? `plugin.data-table.${label}.${fallbackTableId}`
      : `plugin.${pluginId}.${label}`;
  const views = useDataTableViewStore((state) => state.views);
  const resetView = useDataTableViewStore((state) => state.resetView);
  const view = useMemo(() => resolveTableView(views, tableId), [views, tableId]);

  const [customCells, setCustomCells] = useState<
    ReadonlyMap<string, { key: string; content: ReactNode }>
  >(() => new Map());
  const registerCell = useCallback((owner: string, key: string, content: ReactNode) => {
    setCustomCells((current) => {
      const existing = current.get(owner);
      if (existing !== undefined && existing.key === key && existing.content === content) {
        return current;
      }
      const next = new Map(current);
      next.set(owner, { key, content });
      return next;
    });
  }, []);
  const unregisterCell = useCallback((owner: string) => {
    setCustomCells((current) => {
      if (!current.has(owner)) return current;
      const next = new Map(current);
      next.delete(owner);
      return next;
    });
  }, []);
  const cellRegistry = useMemo<DataTableCellRegistry>(
    () => ({ register: registerCell, unregister: unregisterCell }),
    [registerCell, unregisterCell]
  );
  const cellsByKey = useMemo(() => {
    const map = new Map<string, ReactNode>();
    for (const entry of customCells.values()) map.set(entry.key, entry.content);
    return map;
  }, [customCells]);
  const customCellsRef = useRef(cellsByKey);
  customCellsRef.current = cellsByKey;
  const hasCustomColumns = useMemo(
    () => columns.some((column) => column.kind === "custom"),
    [columns]
  );
  const handleWindowChange = useCallback(
    (window: DataTableWindow) => {
      onRangeChange?.({ start: window.start, end: window.end, ids: window.rowIds });
    },
    [onRangeChange]
  );

  const handleRangeChange = useCallback((next: { start: number; end: number }) => {
    setRange((current) =>
      current !== null && current.start === next.start && current.end === next.end ? current : next
    );
  }, []);
  const queryKey = useMemo(
    () => JSON.stringify({ sort: view.sort, filter: view.filter, range }),
    [view.sort, view.filter, range]
  );
  useEffect(() => {
    if (!isManual) {
      previousQueryKey.current = null;
      return;
    }
    if (range === null) return;
    if (previousQueryKey.current === queryKey) return;
    previousQueryKey.current = queryKey;
    nextSeq.current += 1;
    const seq = nextSeq.current;
    latestSeq.current = seq;
    const query = toManualQuery({ sort: view.sort, filter: view.filter, range });
    onQueryRef.current?.({
      seq,
      sort: query.sort,
      filter: query.filter,
      range: query.range ?? range,
      search: query.filter.search,
    });
  }, [isManual, queryKey, range, view.sort, view.filter]);

  const columnDefs = useMemo<readonly DataTableColumnDef<PluginUiDataTableRow>[]>(() => {
    const formatContext = {
      locale,
      now: Date.now(),
      labels: { true: t("common.yes"), false: t("common.no") },
    };
    return columns.map((column) => {
      const kind = column.kind ?? "text";
      const editor = column.editor === undefined ? undefined : { ...column.editor };
      if (kind === "custom") {
        const valueField = column.value;
        return {
          id: column.id,
          kind: "custom" as const,
          header: column.header,
          rich: true,
          sortable: column.sortable,
          filterable: column.filterable,
          searchable: column.filterable !== false && valueField !== undefined,
          editor,
          value:
            valueField === undefined ? undefined : (row: PluginUiDataTableRow) => row[valueField],
          cell: (row: PluginUiDataTableRow) => {
            const key = dataTableCellKey(row.id, column.id);
            if (customCellsRef.current.has(key)) return customCellsRef.current.get(key) ?? null;
            return valueField === undefined
              ? null
              : formatCell({ id: column.id, kind: "text" }, row[valueField], formatContext);
          },
        };
      }
      return {
        id: column.id,
        kind,
        header: column.header,
        sortable: column.sortable,
        filterable: column.filterable,
        value: (row: PluginUiDataTableRow) => row[column.id],
        searchable: column.filterable ?? kind === "text",
        editor,
      };
    });
  }, [columns, locale, t]);

  const sortJson = JSON.stringify(view.sort);
  const filterJson = serializeFilterModel(view.filter);
  const previousSortJson = useRef(sortJson);
  const previousFilterJson = useRef(filterJson);
  useEffect(() => {
    if (previousSortJson.current === sortJson) return;
    previousSortJson.current = sortJson;
    onSortChange?.({ sort: JSON.parse(sortJson) as SortEntry[] });
  }, [sortJson, onSortChange]);
  useEffect(() => {
    if (previousFilterJson.current === filterJson) return;
    previousFilterJson.current = filterJson;
    onFilterChange?.(JSON.parse(filterJson) as FilterModel);
  }, [filterJson, onFilterChange]);
  useEffect(() => {
    if (pluginId !== undefined) return;
    return () => resetView(tableId);
  }, [pluginId, resetView, tableId]);

  const focusPluginItem = useCallback(
    (target: EventTarget | null) => {
      if (ownKind === null) return;
      if (!(target instanceof Element)) {
        setFocusedPluginItem(null);
        return;
      }
      if (target.closest('[role="dialog"]') !== null) return;
      const rowId = target.closest('[role="row"]')?.getAttribute("data-row-id") ?? null;
      const row =
        rowId === null ? undefined : currentRows.find((candidate) => candidate.id === rowId);
      if (row !== undefined && isItemRow(row)) {
        setFocusedPluginItem({ kind: ownKind, id: row.id });
        return;
      }
      setFocusedPluginItem(null);
    },
    [currentRows, ownKind]
  );

  return (
    <div
      className="contents"
      onFocus={(event) => focusPluginItem(event.target)}
      onBlur={(event) => {
        if (ownKind === null) return;
        const next = event.relatedTarget;
        if (!(next instanceof Element)) return;
        if (event.currentTarget.contains(next) || next.closest('[role="dialog"]') !== null) return;
        setFocusedPluginItem(null);
      }}
    >
      <DataTableCellRegistryContext.Provider value={cellRegistry}>
        {children}
        <DataTable
          tableId={tableId}
          label={label}
          columns={columnDefs}
          rows={currentRows}
          getRowId={dataTableRowId}
          locale={locale}
          selectable={selectable}
          onSelectionChange={onSelectionChange}
          manual={isManual}
          rowCount={isManual ? currentTotal : undefined}
          onRangeChange={isManual ? handleRangeChange : undefined}
          onWindowChange={hasCustomColumns ? handleWindowChange : undefined}
          getParentId={treeMode ? getParentId : undefined}
          groupBy={treeMode ? undefined : groupBy}
          aggregations={aggregationSpecs}
          hasChildren={treeMode ? hasChildren : undefined}
          onExpand={onExpand}
          onRowAction={handleRowAction}
          onCellEdit={handleCellEdit}
          showMore={showMore}
          rowActions={rowActions}
        />
      </DataTableCellRegistryContext.Provider>
    </div>
  );
});

interface ModalHostProps {
  title: string;
  isOpen?: boolean;
  openSeq?: number;
  children?: ReactNode;
  onOpenChange?: (open: boolean) => void;
}

function popoverTriggerOfFocus(): HTMLElement | null {
  const id = document.activeElement?.closest('[role="dialog"]')?.id;
  return id ? document.querySelector<HTMLElement>(`[aria-controls="${id}"]`) : null;
}

function ModalHost({ title, isOpen, openSeq, children, onOpenChange }: ModalHostProps) {
  const [open, setOpen] = useMirroredOpen(isOpen, onOpenChange, openSeq);
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <Modal isOpen={open} onClose={close} title={title} restoreFocusTarget={popoverTriggerOfFocus}>
      {children}
    </Modal>
  );
}

interface ConfirmDialogHostProps {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  isOpen?: boolean;
  openSeq?: number;
  onConfirm?: () => void;
  onOpenChange?: (open: boolean) => void;
}

function ConfirmDialogHost({
  title,
  description,
  confirmLabel,
  cancelLabel,
  isDestructive,
  isOpen,
  openSeq,
  onConfirm,
  onOpenChange,
}: ConfirmDialogHostProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useMirroredOpen(isOpen, onOpenChange, openSeq);
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <Modal
      isOpen={open}
      onClose={close}
      title={title}
      role="alertdialog"
      restoreFocusTarget={popoverTriggerOfFocus}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {cancelLabel ?? t("common.cancel")}
          </Button>
          <Button
            variant={isDestructive ? "destructive" : "primary"}
            onClick={() => {
              onConfirm?.();
              close();
            }}
          >
            {confirmLabel ?? t("common.confirm")}
          </Button>
        </>
      }
    >
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
    </Modal>
  );
}

interface PopoverHostProps {
  label: string;
  icon?: string;
  iconOnly?: boolean;
  isOpen?: boolean;
  openSeq?: number;
  children?: ReactNode;
  onOpenChange?: (open: boolean) => void;
}

function PopoverHost({
  label,
  icon,
  iconOnly,
  isOpen,
  openSeq,
  children,
  onOpenChange,
}: PopoverHostProps) {
  const [open, setOpen] = useMirroredOpen(isOpen, onOpenChange, openSeq);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useRestoreFocus(open, {
    getTarget: () => triggerRef.current,
    onlyFromBody: true,
  });
  const iconOnlyTrigger = iconOnly === true && icon !== undefined && icon !== "";
  const trigger = (
    <AriaButton
      ref={triggerRef}
      aria-label={iconOnlyTrigger ? label : undefined}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card ${
        iconOnlyTrigger ? "px-2 pointer-coarse:min-h-10 pointer-coarse:min-w-10" : "px-3"
      } py-1.5 text-sm text-foreground outline-none transition-colors hover:bg-muted data-focus-visible:ring-2 data-focus-visible:ring-primary`}
    >
      {icon ? <PluginIcon icon={icon} className="h-4 w-4" /> : null}
      {iconOnlyTrigger ? null : label}
    </AriaButton>
  );
  return (
    <DialogTrigger isOpen={open} onOpenChange={setOpen}>
      {iconOnlyTrigger ? <Tooltip content={label}>{trigger}</Tooltip> : trigger}
      <AriaPopover className="z-50 max-w-xs rounded-lg border border-border bg-card p-3 shadow-lg">
        <Dialog className="outline-none">{children}</Dialog>
      </AriaPopover>
    </DialogTrigger>
  );
}

function TooltipHost({ content, children }: { content: string; children?: ReactNode }) {
  return (
    <Tooltip content={content}>
      <span className="inline-flex">{children}</span>
    </Tooltip>
  );
}

function ProgressBarHost({
  label,
  value,
  maxValue,
  isIndeterminate,
}: {
  label: string;
  value?: number;
  maxValue?: number;
  isIndeterminate?: boolean;
}) {
  return (
    <AriaProgressBar
      aria-label={label}
      value={value}
      maxValue={maxValue}
      isIndeterminate={isIndeterminate}
      className="w-full"
    >
      {({ percentage, valueText, isIndeterminate: indeterminate }) => (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-foreground">{label}</span>
            {!indeterminate ? <span className="text-muted-foreground">{valueText}</span> : null}
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full bg-primary ${
                indeterminate ? "w-2/5 animate-pulse" : "transition-[width]"
              }`}
              style={indeterminate ? undefined : { width: `${percentage ?? 0}%` }}
            />
          </div>
        </>
      )}
    </AriaProgressBar>
  );
}

type StatusTone = "info" | "success" | "warning" | "danger";

const STATUS_TONE: Record<StatusTone, string> = {
  info: "bg-info-bg text-info-text",
  success: "bg-feedback-success-bg text-feedback-success-text",
  warning: "bg-warning-bg text-warning-text",
  danger: "bg-feedback-error-bg text-feedback-error-text",
};

function StatusHost({ tone = "info", children }: { tone?: StatusTone; children?: ReactNode }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={`rounded-lg px-3 py-2 text-sm ${STATUS_TONE[tone]}`}
    >
      {children}
    </p>
  );
}

function EmptyStateHost({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center">
      {icon ? <PluginIcon icon={icon} className="h-8 w-8 text-muted-foreground" /> : null}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {children}
    </div>
  );
}

type StatTone = "neutral" | "info" | "success" | "warning" | "danger";

function StatHost({
  label,
  value,
  delta,
  tone,
}: {
  label: string;
  value: number;
  delta?: number;
  tone?: StatTone;
}) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  return (
    <Stat
      label={label}
      value={new Intl.NumberFormat(locale).format(value)}
      delta={
        typeof delta === "number"
          ? new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(delta)
          : undefined
      }
      tone={tone}
    />
  );
}

function ChartHost({
  title,
  type,
  labels,
  series,
  stacked,
  unit,
  height,
}: {
  title: string;
  type: ChartType;
  labels: readonly string[];
  series: readonly ChartSeries[];
  stacked?: boolean;
  unit?: string;
  height?: "sm" | "md" | "lg";
}) {
  return (
    <Chart
      title={title}
      type={type}
      labels={labels}
      series={series}
      stacked={stacked}
      unit={unit}
      height={height}
    />
  );
}

type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  info: STATUS_TONE.info,
  success: STATUS_TONE.success,
  warning: STATUS_TONE.warning,
  danger: STATUS_TONE.danger,
};

function BadgeHost({ label, tone = "neutral" }: { label: string; tone?: BadgeTone }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_TONE[tone]}`}
    >
      {label}
    </span>
  );
}

function CardHost({ title, children }: { title: string; children?: ReactNode }) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a titled card, not a form fieldset.
    <div
      role="group"
      aria-labelledby={id}
      className="rounded-lg border border-border bg-card p-4 flex flex-col gap-2"
    >
      <p id={id} className="text-sm font-medium text-foreground">
        {title}
      </p>
      {children}
    </div>
  );
}

function TimelineHost({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <ol aria-label={label} className="ml-1 flex flex-col gap-3 border-l border-border pl-4">
      {children}
    </ol>
  );
}

function TimelineItemHost({
  title,
  time,
  children,
}: {
  title: string;
  time?: number;
  children?: ReactNode;
}) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  return (
    <li className="relative">
      <span
        aria-hidden="true"
        className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-primary"
      />
      <p className="text-sm font-medium text-foreground">{title}</p>
      {typeof time === "number" ? (
        <time dateTime={new Date(time).toISOString()} className="text-xs text-muted-foreground">
          {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
            time
          )}
        </time>
      ) : null}
      {children ? <div className="text-sm text-muted-foreground">{children}</div> : null}
    </li>
  );
}

let nextSurfaceScope = 0;

function nextSurfaceId(): string {
  nextSurfaceScope += 1;
  return `plugin-ui-${nextSurfaceScope}`;
}

function SurfaceHost({
  css,
  padding = "none",
  children,
}: {
  css?: string;
  padding?: keyof typeof PADDING;
  children?: ReactNode;
}) {
  const scope = useRef<string | null>(null);
  if (scope.current === null) scope.current = nextSurfaceId();
  const scopeId = scope.current;
  const { scoped, drops } = useMemo(() => {
    if (!css) return { scoped: "", drops: [] as string[] };
    const reasons: string[] = [];
    const out = scopePluginCss(css, `[data-plugin-ui="${scopeId}"]`, (reason) => {
      reasons.push(reason);
    });
    return { scoped: out, drops: reasons };
  }, [css, scopeId]);

  useEffect(() => {
    if (drops.length > 0) {
      console.warn("Plugin CSS was partly or wholly dropped from a Surface:", drops);
    }
  }, [drops]);

  return (
    <div data-plugin-ui={scopeId} className={`w-full ${PADDING[padding]}`}>
      {children}
      {scoped ? <style>{scoped}</style> : null}
    </div>
  );
}

function FrameHost({
  src,
  title,
  fill,
  host,
}: {
  src: string;
  title: string;
  fill?: boolean;
  host?: PluginFrameHost;
}): ReactNode {
  if (host === undefined) return null;
  return <PluginFrame runtime={host} src={src} title={title} variant="embedded" fill={fill} />;
}

export function createPluginUiComponents(
  host?: PluginFrameHost,
  pluginId?: string
): RemoteComponentRendererMap {
  const components: RemoteComponentRendererMap = new Map();
  const hosts: Record<string, ComponentType<any>> = {
    View: ViewHost,
    Heading: HeadingHost,
    Text: TextHost,
    Separator: SeparatorHost,
    Icon: IconHost,
    Image: ImageHost,
    List: ListHost,
    ListItem: ListItemHost,
    Code: CodeHost,
    Strong: StrongHost,
    Emphasis: EmphasisHost,
    TextField: TextFieldHost,
    TextArea: TextAreaHost,
    NumberField: NumberFieldHost,
    Slider: SliderHost,
    Checkbox: CheckboxHost,
    Switch: SwitchHost,
    Select: SelectHost,
    Combobox: ComboboxHost,
    MultiSelectCombobox: MultiSelectComboboxHost,
    RadioGroup: RadioGroupHost,
    ColorPicker: ColorPickerHost,
    Button: ButtonHost,
    IconButton: IconButtonHost,
    Link: LinkHost,
    Tabs: TabsHost,
    Disclosure: DisclosureHost,
    Collection: CollectionHost,
    CollectionRow: (props: Omit<CollectionRowHostProps, "pluginId">) => (
      <CollectionRowHost {...props} pluginId={pluginId} />
    ),
    Table: TableHost,
    DataTable: forwardRef<DataTableHandle, Omit<DataTableHostProps, "pluginId">>(
      function DataTableEntry(props, ref) {
        return <DataTableHost {...props} ref={ref} pluginId={pluginId} />;
      }
    ),
    DataTableCell: DataTableCellHost,
    TableRow: TableRowHost,
    Modal: ModalHost,
    ConfirmDialog: ConfirmDialogHost,
    Popover: PopoverHost,
    Tooltip: TooltipHost,
    ProgressBar: ProgressBarHost,
    Status: StatusHost,
    EmptyState: EmptyStateHost,
    Stat: StatHost,
    Chart: ChartHost,
    Badge: BadgeHost,
    Card: CardHost,
    Timeline: TimelineHost,
    TimelineItem: TimelineItemHost,
    Surface: SurfaceHost,
    Frame: (props: { src: string; title: string; fill?: boolean }) => (
      <FrameHost {...props} host={host} />
    ),
  };
  for (const element of PLUGIN_UI_TABLE) {
    const Host = hosts[element.host];
    if (Host === undefined) throw new Error(`The UI kit has no host component for ${element.tag}`);
    components.set(
      element.tag,
      createRemoteComponentRenderer(
        Host as never,
        {
          eventProps: Object.fromEntries(
            element.events.map((event) => [event.prop, { event: event.event }])
          ),
        } as never
      )
    );
  }
  return components;
}
