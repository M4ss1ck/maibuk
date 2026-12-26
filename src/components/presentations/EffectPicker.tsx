import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Autocomplete,
  Input,
  ListBox,
  ListBoxItem,
  SearchField,
  useFilter,
} from "react-aria-components";
import { useTranslation } from "react-i18next";
import { effectLabel } from "@/components/presentations/effect-label";
import { Modal } from "@/components/ui/Modal";
import {
  type EffectId,
  effectsFor,
  type EffectUse,
} from "@/features/presentations/effects/catalogue";

export interface EffectPickerProps {
  use: EffectUse;
  current: EffectId | null;
  text: boolean;
  onPick: (effect: EffectId | null) => void;
  onClose: () => void;
}

const NONE = "none";

export function EffectPicker({ use, current, text, onPick, onClose }: EffectPickerProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { contains } = useFilter({ sensitivity: "base" });
  const options = useMemo(() => {
    const effects = effectsFor(use, { text }).map((id) => ({
      id: id as string,
      label: effectLabel(t, id, use),
    }));
    return use === "slide"
      ? effects
      : [{ id: NONE, label: t("presentations.effects.none") }, ...effects];
  }, [t, use, text]);
  const label = t(`presentations.effectPicker.${use}`);
  return (
    <Modal isOpen onClose={onClose} title={label}>
      <Autocomplete inputValue={query} onInputChange={setQuery} filter={contains}>
        <SearchField aria-label={t("presentations.effectPicker.search")} autoFocus>
          <Input
            data-autofocus=""
            placeholder={t("presentations.effectPicker.search")}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </SearchField>
        <ListBox
          aria-label={label}
          items={options}
          onAction={(key) => {
            onClose();
            onPick(key === NONE && use !== "slide" ? null : (key as EffectId));
          }}
          renderEmptyState={() => (
            <p className="p-3 text-sm text-muted-foreground">
              {t("presentations.effectPicker.empty")}
            </p>
          )}
          className="mt-2 grid max-h-80 grid-cols-2 gap-1 overflow-auto outline-none sm:grid-cols-3"
        >
          {({ id, label: name }) => (
            <ListBoxItem
              id={id}
              textValue={name}
              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm outline-none data-focused:bg-muted pointer-coarse:py-3"
            >
              {name}
              {id === (current ?? NONE) && (
                <Check
                  role="img"
                  aria-label={t("presentations.effectPicker.current")}
                  className="h-4 w-4 shrink-0 text-primary"
                />
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Autocomplete>
    </Modal>
  );
}
