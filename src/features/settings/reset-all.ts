import { useDataTableViewStore } from "@/features/data-table/view-store";
import { clearPluginApprovals } from "@/features/plugins/approvals";
import { getPluginFileGrantStore } from "@/features/plugins/file-grants";
import { clearKnownPlugins } from "@/features/plugins/known";
import { getPluginLifecycle } from "@/features/plugins/lifecycle-instance";
import { usePluginManagementStore } from "@/features/plugins/management";
import { getPluginSecretStore } from "@/features/plugins/secret-store";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";

export interface ResetAllSettingsOptions {
  settings?: () => void;
  shortcuts?: () => void;
  approvals?: () => void;
  tableViews?: () => void;
  known?: () => void;
  clearCredentials?: () => Promise<void>;
  clearFileGrants?: () => Promise<void>;
  stopPlugins?: () => void;
  refreshPlugins?: () => Promise<void>;
}

async function clearPluginCredentials(): Promise<void> {
  await getPluginSecretStore()?.clearAll();
}

async function clearPluginFileGrants(): Promise<void> {
  await getPluginFileGrantStore()?.clearAll();
}

function stopRunningPlugins(): void {
  const lifecycle = getPluginLifecycle();
  if (lifecycle === null) return;
  for (const installed of lifecycle.installed()) lifecycle.uninstall(installed.pluginId);
}

export async function resetAllSettings(options: ResetAllSettingsOptions = {}): Promise<void> {
  const stopPlugins = options.stopPlugins ?? stopRunningPlugins;
  const resetSettingsStore =
    options.settings ?? (() => useSettingsStore.getState().resetSettings());
  const resetShortcuts =
    options.shortcuts ?? (() => useShortcutSettingsStore.getState().resetAllShortcuts());
  const clearApprovals = options.approvals ?? clearPluginApprovals;
  const clearKnown = options.known ?? clearKnownPlugins;
  const clearTableViews = options.tableViews ?? (() => useDataTableViewStore.getState().clearAll());
  const clearCredentials = options.clearCredentials ?? clearPluginCredentials;
  const clearGrants = options.clearFileGrants ?? clearPluginFileGrants;
  const refreshPlugins =
    options.refreshPlugins ?? (() => usePluginManagementStore.getState().refresh());

  stopPlugins();
  resetSettingsStore();
  resetShortcuts();
  clearApprovals();
  clearKnown();
  clearTableViews();
  let credentialsError: unknown;
  let credentialsFailed = false;
  try {
    await clearCredentials();
  } catch (error) {
    credentialsFailed = true;
    credentialsError = error;
  }
  try {
    await clearGrants();
  } catch (error) {
    if (!credentialsFailed) {
      credentialsFailed = true;
      credentialsError = error;
    }
  }
  await refreshPlugins();
  if (credentialsFailed) throw credentialsError;
}
