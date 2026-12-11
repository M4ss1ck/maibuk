import {
  useSettingsRevealStore,
  type SettingsRowAlign,
} from "@/features/settings/settings-reveal-store";
import type { SettingsRowId } from "@/components/settings/settings-sections";

export function focusSettingsRow(
  id: SettingsRowId,
  { align = "row" }: { align?: SettingsRowAlign } = {}
): void {
  useSettingsRevealStore.getState().requestRow(id, align);
}

export function requestPluginReview(pluginId: string): void {
  useSettingsRevealStore.getState().requestPluginReview(pluginId);
}
