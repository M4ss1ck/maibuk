import { useTranslation } from "react-i18next";
import { BackupSection } from "@/components/settings/BackupSection";
import { SettingsSection } from "@/components/settings/SettingsSection";

export function BackupsSection() {
  const { t } = useTranslation();

  return (
    <SettingsSection
      sectionId="backups"
      title={t("backup.title")}
      description={t("backup.description")}
      data-tutorial="settings.backups"
    >
      <BackupSection />
    </SettingsSection>
  );
}
