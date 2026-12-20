import { RadioButton, RadioField, RadioGroup } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { SidebarModeIcon } from "@/components/SidebarModeIcon";
import { SettingRow } from "@/components/settings/SettingRow";
import { SETTINGS_ROW_CLASS } from "@/components/settings/SettingsSection";
import { useSettingsStore } from "@/features/settings/store";
import { MAIN_SIDEBAR_MODES, type MainSidebarMode } from "@/features/settings/types";

export function SidebarModeRow() {
  const { t } = useTranslation();
  const mode = useSettingsStore((state) => state.mainSidebarMode);
  const setMode = useSettingsStore((state) => state.setMainSidebarMode);

  return (
    <SettingRow id="mainSidebarMode" className={SETTINGS_ROW_CLASS}>
      <RadioGroup
        aria-label={t("settings.mainSidebarMode")}
        orientation="horizontal"
        value={mode}
        onChange={(value) => setMode(value as MainSidebarMode)}
        className="flex flex-wrap items-center gap-2"
      >
        {MAIN_SIDEBAR_MODES.map((option) => (
          <RadioField key={option} value={option} className="contents">
            <RadioButton className="inline-flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-lg border-2 border-transparent px-3 py-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground data-selected:border-primary data-selected:text-foreground data-focus-visible:ring-2 data-focus-visible:ring-primary data-focus-visible:ring-offset-1">
              <SidebarModeIcon mode={option} className="w-4 h-4" />
              <span>{t(`nav.sidebarModes.${option}`)}</span>
            </RadioButton>
          </RadioField>
        ))}
      </RadioGroup>
    </SettingRow>
  );
}
