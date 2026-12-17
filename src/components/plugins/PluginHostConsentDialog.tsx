import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  answerNetworkHostConsent,
  isLocalOrPrivateHost,
  usePluginHostConsentStore,
} from "@/features/plugins/host-consent";

export function PluginHostConsentDialog() {
  const { t } = useTranslation();
  const request = usePluginHostConsentStore((state) => state.requests[0]);

  if (request === undefined) return null;

  const deny = () => answerNetworkHostConsent(request.id, false);
  const allow = () => answerNetworkHostConsent(request.id, true);

  return (
    <Modal
      isOpen
      onClose={deny}
      title={t("plugins.hostConsent.title", { plugin: request.pluginName, host: request.host })}
      role="alertdialog"
      footer={
        <>
          <Button variant="secondary" data-autofocus onClick={deny}>
            {t("plugins.hostConsent.deny")}
          </Button>
          <Button onClick={allow}>{t("plugins.hostConsent.allow")}</Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("plugins.hostConsent.body")}</p>
      {isLocalOrPrivateHost(request.host) && (
        <p className="mt-2 text-sm text-muted-foreground">{t("plugins.hostConsent.local")}</p>
      )}
    </Modal>
  );
}
