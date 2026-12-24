import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button as AriaButton, Disclosure, DisclosurePanel } from "react-aria-components";
import { PluginPermissionList } from "@/components/plugins/PluginPermissionList";
import { PluginSettingsRowBody } from "@/components/plugins/PluginSettingsRowBody";
import {
  pluginStartupErrorText,
  pluginStoppedReasonText,
} from "@/components/plugins/plugin-startup-error";
import { PluginSurface } from "@/components/plugins/PluginSurface";
import { SettingRow } from "@/components/settings/SettingRow";
import { formatPluginDataSize } from "@/components/settings/plugin-data-size";
import { asPluginTranslate } from "@/components/settings/plugin-translate";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { hasMissingRequired, runtimeNetworkHosts } from "@/features/plugins/approvals";
import { currentUILanguage } from "@/features/plugins/contributions-registry";
import {
  PLUGIN_DATA_SIZE_WARNING_BYTES,
  localizedPluginManifest,
  usePluginManagementStore,
} from "@/features/plugins/management";
import type { PluginManagementEntry } from "@/features/plugins/types";
import {
  getPluginSettingsRows,
  pluginCardRowId,
  rowOnPlatform,
  type SettingsPlatform,
} from "@/features/settings/rows";
import { useStoppedPlugin } from "@/hooks";
import { usePluginSecrets } from "@/hooks/usePluginSecrets";

const BADGE_CLASS =
  "inline-flex items-center rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground";
const ISSUE_BADGE_CLASS =
  "inline-flex items-center rounded-full border border-destructive/40 px-2 py-0.5 text-xs text-destructive";

export const PLUGIN_DISCLOSURE_PANEL_CLASS =
  "flow-root h-(--disclosure-panel-height) overflow-clip opacity-100 transition-[height,opacity] duration-200 ease-out motion-reduce:transition-none aria-hidden:opacity-0 [&[hidden=until-found]]:invisible [&[hidden=until-found]]:[content-visibility:visible]";

interface PluginRowProps {
  entry: PluginManagementEntry;
  open: boolean;
  onToggle: () => void;
  onReview: () => void;
  onReplace: () => void;
  onRemove: () => void;
  onReinstall: () => void;
  onDeleteData: () => void;
  platform: SettingsPlatform;
}

export function PluginRow({
  entry,
  open,
  onToggle,
  onReview,
  onReplace,
  onRemove,
  onReinstall,
  onDeleteData,
  platform,
}: PluginRowProps) {
  const { t, i18n } = useTranslation();
  const translate = asPluginTranslate(t);
  const store = usePluginManagementStore.getState();
  const dataSize = usePluginManagementStore((state) => state.dataSizes[entry.pluginId] ?? 0);
  const secrets = usePluginSecrets(entry.pluginId, open);
  const manifest = entry.manifest;
  const localized = localizedPluginManifest(entry, currentUILanguage());
  const name = localized.name;
  const description = localized.description;
  const approval = entry.approval;
  const required = manifest.permissions.required;
  const optional = manifest.permissions.optional;
  const requiredMissing = hasMissingRequired(entry);
  const needsApproval = entry.review.status !== "approved" || requiredMissing;
  const enabled = approval?.enabled === true;
  const reviewApproved = entry.review.status === "approved";
  const rows = getPluginSettingsRows(entry.pluginId).filter((row) => rowOnPlatform(row, platform));
  const declared = [
    ...required,
    ...optional.filter((permission) => !required.includes(permission)),
  ];
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const permissionsIssue = entry.installed && (requiredMissing || !reviewApproved);
  const canRememberSecrets = declared.includes("secrets") && secrets.canRemember;
  const optionalGranted =
    approval?.granted.filter((permission) => optional.includes(permission)) ?? [];
  const runtimeHosts = approval === null ? [] : runtimeNetworkHosts(approval, manifest);
  const enableable = entry.installed && entry.duplicateFolders.length === 0 && !entry.unsupported;
  const stoppedPlugin = useStoppedPlugin(entry.pluginId);
  const showCustomUi = manifest.customUi === true;
  const canReinstall = !entry.installed && entry.builtIn;
  const canDeleteData = !entry.installed && entry.removed && dataSize > 0;
  const facts = [
    {
      label: t("plugins.management.data"),
      value: formatPluginDataSize(dataSize, i18n.language, translate),
    },
    {
      label: t("plugins.management.files"),
      value: t(entry.installed ? "plugins.management.yes" : "plugins.management.no"),
    },
    {
      label: t("plugins.management.credentials"),
      value: t(secrets.names.length > 0 ? "plugins.management.yes" : "plugins.management.none"),
    },
    {
      label: t("plugins.management.approval"),
      value: t(
        entry.review.status === "approved" ? "plugins.management.yes" : "plugins.management.none"
      ),
    },
    {
      label: t("plugins.management.preferences"),
      value: t("plugins.management.kept"),
    },
  ];
  const issueExplanation = requiredMissing
    ? t("plugins.permissions.issueRequiredMissing")
    : entry.review.status === "review-required"
      ? t("plugins.permissions.issueReview")
      : t("plugins.permissions.issueNotApproved");

  useEffect(() => {
    if (!open) return;
    void Promise.resolve(usePluginManagementStore.getState().refreshDataSize(entry.pluginId)).catch(
      () => {}
    );
  }, [open, entry.pluginId]);

  return (
    <Disclosure
      isExpanded={open}
      onExpandedChange={onToggle}
      data-settings-row={pluginCardRowId(entry.pluginId)}
      className="rounded-lg border border-border bg-card"
    >
      <div className="flex w-full items-center gap-4 rounded-lg px-3 py-2 hover:bg-muted/40">
        <AriaButton
          slot="trigger"
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded py-1 text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="truncate">{name}</span>
          <span className="shrink-0 text-sm font-normal text-muted-foreground">
            {t("plugins.management.version", { version: manifest.version })}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {entry.builtIn && <span className={BADGE_CLASS}>{t("plugins.builtInBadge")}</span>}
            {entry.modified && (
              <span className={BADGE_CLASS}>{t("plugins.management.modified")}</span>
            )}
            {entry.updateAvailable && <span className={BADGE_CLASS}>{t("plugins.available")}</span>}
            {entry.removed && (
              <span className={BADGE_CLASS}>{t("plugins.management.filters.removed")}</span>
            )}
            {entry.unsupported && (
              <span className={ISSUE_BADGE_CLASS}>
                {t("plugins.management.filters.unsupported")}
              </span>
            )}
            {stoppedPlugin !== null && (
              <span className={ISSUE_BADGE_CLASS}>{t("plugins.management.stopped")}</span>
            )}
            {approval?.startupError !== undefined && stoppedPlugin === null && (
              <span className={ISSUE_BADGE_CLASS}>{t("plugins.management.failedToStart")}</span>
            )}
            {entry.review.status === "review-required" && (
              <span className={ISSUE_BADGE_CLASS}>{t("plugins.reviewRequired")}</span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          />
        </AriaButton>
        {entry.installed && (
          <>
            <span aria-hidden="true" className="h-6 w-px shrink-0 bg-border" />
            <Switch
              checked={enabled}
              disabled={!enableable}
              onChange={(next) => {
                if (next) {
                  if (needsApproval) onReview();
                  else void store.enable(entry.pluginId);
                } else {
                  store.disable(entry.pluginId);
                }
              }}
              label={t("plugins.management.enableSwitch", { name })}
              data-command="settings.togglePlugin"
            />
          </>
        )}
      </div>

      <DisclosurePanel className={PLUGIN_DISCLOSURE_PANEL_CLASS}>
        <div className="px-3 pb-3">
          <p className="text-sm">{description}</p>

          {stoppedPlugin !== null ? (
            <div className="mt-3">
              <p className="text-sm text-destructive">
                {pluginStoppedReasonText(stoppedPlugin.reason, manifest.name, translate)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {stoppedPlugin.action === "tryAgain" ? (
                  <Button
                    variant="secondary"
                    className="pointer-coarse:min-h-12"
                    data-command="settings.restartPlugin"
                    onClick={() => void store.restart(entry.pluginId)}
                  >
                    {t("plugins.stoppedPanel.tryAgain")}
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    className="pointer-coarse:min-h-12"
                    data-command="settings.reviewPlugin"
                    onClick={onReview}
                  >
                    {t("plugins.permissions.review")}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            approval?.startupError !== undefined && (
              <p className="mt-3 text-sm text-destructive">
                {pluginStartupErrorText(approval.startupError, translate)}
              </p>
            )
          )}
          {entry.unsupported && (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("plugins.management.unsupportedText")}
            </p>
          )}
          {entry.duplicateFolders.length > 0 && (
            <p className="mt-3 text-sm text-destructive">
              {t("plugins.management.duplicateText", {
                folders: entry.duplicateFolders.join(", "),
              })}
            </p>
          )}
          {dataSize >= PLUGIN_DATA_SIZE_WARNING_BYTES && (
            <p className="mt-3 text-sm text-destructive">{t("plugins.management.sizeWarning")}</p>
          )}
          {entry.updateAvailable && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                data-command="settings.keepMyCopy"
                onClick={() => void store.keepMyCopy(entry.pluginId)}
              >
                {t("plugins.keep")}
              </Button>
              <Button
                variant="secondary"
                data-command="settings.replaceBuiltIn"
                onClick={onReplace}
              >
                {t("plugins.replace")}
              </Button>
            </div>
          )}
          {showCustomUi && (
            <p className="mt-3 text-sm text-muted-foreground">{t("plugins.management.custom")}</p>
          )}
          {!entry.installed && !entry.builtIn && (
            <p className="mt-3 text-sm text-muted-foreground">{t("plugins.management.manual")}</p>
          )}

          <PluginSurface pluginId={entry.pluginId} surface="settings" />
          {rows.map((row) => (
            <SettingRow key={row.id} id={row.id} className="flex flex-col gap-2 py-3">
              <PluginSettingsRowBody pluginId={entry.pluginId} rowId={row.localId} />
            </SettingRow>
          ))}

          {declared.length > 0 && (
            <Disclosure
              isExpanded={permissionsOpen}
              onExpandedChange={setPermissionsOpen}
              className="mt-3 rounded-lg border border-border"
            >
              <AriaButton
                slot="trigger"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>{t("plugins.permissions.grantTitle")}</span>
                {permissionsIssue && (
                  <span className={ISSUE_BADGE_CLASS}>
                    {t("plugins.permissions.needsAttention")}
                  </span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={`ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${
                    permissionsOpen ? "rotate-180" : ""
                  }`}
                />
              </AriaButton>
              <DisclosurePanel className={PLUGIN_DISCLOSURE_PANEL_CLASS}>
                <div className="px-3 pb-3">
                  {permissionsIssue && (
                    <p className="text-sm text-destructive">{issueExplanation}</p>
                  )}
                  {approval !== null && (
                    <>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t("plugins.permissions.grantIntro")}
                      </p>
                      <PluginPermissionList
                        declared={declared}
                        required={required}
                        checked={(permission) => approval.granted.includes(permission)}
                        disabled={(permission) => required.includes(permission) || !reviewApproved}
                        onToggle={(permission, next) => {
                          if (next) {
                            void store.approve(entry.pluginId, [...optionalGranted, permission]);
                          } else {
                            void store.revoke(entry.pluginId, permission);
                          }
                        }}
                        renderAction={(permission) =>
                          required.includes(permission) && approval.granted.includes(permission) ? (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => void store.revoke(entry.pluginId, permission)}
                            >
                              {t("plugins.permissions.revokeRequired")}
                            </Button>
                          ) : null
                        }
                        renderDetail={(_permission, info) =>
                          info.isRequired && !info.checked ? (
                            <p className="mt-1 pl-6 text-sm text-destructive">
                              {t("plugins.permissions.requiredMissing")}
                            </p>
                          ) : (
                            <p className="mt-1 pl-6 text-sm text-muted-foreground">{info.detail}</p>
                          )
                        }
                        rowClassName="border-b border-border py-2 last:border-b-0"
                        rowFlexClassName="flex items-center gap-2"
                      />
                    </>
                  )}
                  {runtimeHosts.length > 0 && (
                    <div className="mt-3">
                      <h3 className="text-sm font-medium">
                        {t("plugins.permissions.runtimeHosts")}
                      </h3>
                      <ul className="mt-2">
                        {runtimeHosts.map((host) => (
                          <li
                            key={host}
                            className="flex items-center gap-2 border-b border-border py-2 last:border-b-0"
                          >
                            <span className="min-w-0 flex-1 text-sm">{host}</span>
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={t("plugins.permissions.revokeHostLabel", { host })}
                              onClick={() => void store.revoke(entry.pluginId, `network:${host}`)}
                            >
                              {t("plugins.permissions.revokeHost")}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {canRememberSecrets && (
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{t("plugins.management.remember")}</p>
                        <p className="text-sm text-muted-foreground">
                          {t("plugins.management.rememberDescription")}
                        </p>
                      </div>
                      <Switch
                        checked={secrets.remembered}
                        onChange={(next) => secrets.setRemembered(next)}
                        label={t("plugins.management.remember")}
                      />
                    </div>
                  )}
                  {permissionsIssue && (
                    <div className="mt-3">
                      <Button
                        className="pointer-coarse:min-h-12"
                        data-command="settings.reviewPlugin"
                        disabled={!enableable}
                        onClick={onReview}
                      >
                        {t("plugins.permissions.review")}
                      </Button>
                    </div>
                  )}
                </div>
              </DisclosurePanel>
            </Disclosure>
          )}

          <div className="mt-3">
            <h3 className="text-sm font-medium">{t("plugins.management.details")}</h3>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-muted-foreground sm:grid-cols-3">
              {facts.map((fact) => (
                <div key={fact.label} className="flex flex-col">
                  <dt>{fact.label}</dt>
                  <dd className="font-medium text-foreground">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {(entry.installed || canReinstall || canDeleteData) && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
              {entry.installed && (
                <Button
                  variant="destructive"
                  className="pointer-coarse:min-h-12"
                  data-command="settings.removePlugin"
                  onClick={onRemove}
                >
                  {t("plugins.management.remove")}
                </Button>
              )}
              {canReinstall && (
                <Button
                  variant="secondary"
                  className="pointer-coarse:min-h-12"
                  data-command="settings.reinstallBuiltIn"
                  onClick={onReinstall}
                >
                  {t("plugins.management.reinstall")}
                </Button>
              )}
              {canDeleteData && (
                <Button
                  variant="destructive"
                  className="pointer-coarse:min-h-12"
                  data-command="settings.deletePluginData"
                  onClick={onDeleteData}
                >
                  {t("plugins.management.delete")}
                </Button>
              )}
            </div>
          )}
        </div>
      </DisclosurePanel>
    </Disclosure>
  );
}
