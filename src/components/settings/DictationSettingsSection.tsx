import { useTranslation } from "react-i18next";
import { DictationSection } from "@/components/settings/DictationSection";
import { SettingsSection } from "@/components/settings/SettingsSection";

export function DictationSettingsSection() {
  const { t } = useTranslation();

  return (
    <SettingsSection
      id="dictation"
      sectionId="dictation"
      title={t("dictation.section.title")}
      titleAttributes={{ "data-tutorial": "dictation.overview" }}
    >
      <DictationSection />
    </SettingsSection>
  );
}
