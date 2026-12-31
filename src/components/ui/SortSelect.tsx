import { Button, ListBox, ListBoxItem, Popover, Select } from "react-aria-components";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

export interface SortSelectOption<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
}

export interface SortSelectProps<T extends string> {
  value: T;
  options: readonly SortSelectOption<T>[];
  onChange: (value: T) => void;
  triggerLabel: string;
  look: "icon" | "labeled" | "responsive" | "responsive-wide";
}

const TRIGGER_BASE =
  "transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2";

const RESPONSIVE_BASE = `inline-flex h-9 w-9 items-center justify-center gap-2 rounded-lg border border-border bg-background text-sm font-medium text-foreground pointer-coarse:h-11 pointer-coarse:w-11 ${TRIGGER_BASE}`;

const TRIGGER_LOOK: Record<SortSelectProps<string>["look"], string> = {
  icon: `inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground pointer-coarse:h-11 pointer-coarse:w-11 ${TRIGGER_BASE}`,
  labeled: `inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground ${TRIGGER_BASE}`,
  responsive: `${RESPONSIVE_BASE} @min-[700px]:w-auto @min-[700px]:px-4 pointer-coarse:@min-[700px]:w-auto`,
  "responsive-wide": `${RESPONSIVE_BASE} @min-[1060px]:w-auto @min-[1060px]:px-4 pointer-coarse:@min-[1060px]:w-auto`,
};

export function SortSelect<T extends string>({
  value,
  options,
  onChange,
  triggerLabel,
  look,
}: SortSelectProps<T>) {
  const current = options.find((option) => option.value === value) ?? options[0];
  const CurrentIcon = current.icon;
  const isResponsive = look === "responsive" || look === "responsive-wide";

  return (
    <Select
      aria-label={triggerLabel}
      value={value}
      onChange={(key) => {
        const option = options.find((item) => item.value === key);
        if (option && option.value !== value) onChange(option.value);
      }}
    >
      <div className="relative">
        <Tooltip content={triggerLabel}>
          <Button aria-label={triggerLabel} className={TRIGGER_LOOK[look]}>
            <CurrentIcon className="h-4 w-4 shrink-0" />
            {look === "labeled" && (
              <>
                <span className="truncate">{current.label}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              </>
            )}
            {isResponsive && (
              <span
                className={`hidden min-w-0 items-center gap-2 ${look === "responsive" ? "@min-[700px]:inline-flex" : "@min-[1060px]:inline-flex"}`}
              >
                <span className="truncate">{current.label}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              </span>
            )}
          </Button>
        </Tooltip>

        <Popover
          placement="bottom end"
          className={`z-50 mt-1 ${isResponsive ? "w-64" : "w-52"} overflow-auto rounded-lg border border-border bg-background shadow-lg focus:outline-none`}
        >
          <ListBox items={options}>
            {(option) => (
              <ListBoxItem
                id={option.value}
                textValue={option.label}
                className="relative flex cursor-pointer select-none items-center gap-2 px-3 py-1.5 text-sm text-foreground outline-none data-focused:bg-muted data-selected:text-primary"
              >
                {({ isSelected }) => {
                  const OptionIcon = option.icon;
                  return (
                    <>
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${isSelected ? "opacity-100" : "opacity-0"}`}
                      />
                      <OptionIcon className="h-4 w-4 shrink-0" />
                      <span className={`truncate ${isSelected ? "font-medium" : "font-normal"}`}>
                        {option.label}
                      </span>
                    </>
                  );
                }}
              </ListBoxItem>
            )}
          </ListBox>
        </Popover>
      </div>
    </Select>
  );
}
