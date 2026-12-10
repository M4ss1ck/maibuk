import { useTranslation } from "react-i18next";
import { MetricsSection } from "@/components/settings/MetricsSection";
import { SettingsSection } from "@/components/settings/SettingsSection";

export function MetricsSettingsSection() {
  const { t } = useTranslation();

  return (
    <SettingsSection
      sectionId="metrics"
      title={t("settings.metrics.title")}
      description={t("settings.metrics.description")}
      data-tutorial="settings.metrics"
    >
      <MetricsSection />
    </SettingsSection>
  );
}
