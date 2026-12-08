import type { TFunction } from "i18next";
import { BRAND } from "@brand/config/brand";
import type { SettingsNavEntry, SettingsSectionType } from "@/lib/settingsNav";

/**
 * Account-less builds reshape upstream's settings sidebar: no Account or Plan &
 * Billing pages, no Help (support) page when support is hidden, and an
 * "<Brand> API key" page right after the language models.
 */
export function brandSettingsNav(nav: SettingsNavEntry[]): SettingsNavEntry[] {
  if (BRAND.showAccount) return nav;
  const hidden = new Set<SettingsSectionType>(["account", "plansBilling"]);
  if (!BRAND.showSupport) hidden.add("help");
  const entries = nav.filter((entry) => !hidden.has(entry.id));
  const llms = entries.findIndex((entry) => entry.id === "llms");
  entries.splice(llms + 1, 0, { id: "apiKey", group: "aiModels" });
  return entries;
}

/** Sidebar label overrides for account-less builds (no account wording). */
export function brandSettingsSidebarOverrides(
  id: SettingsSectionType,
  group: SettingsNavEntry["group"],
  t: TFunction
): { label?: string; description?: string; group?: string } {
  if (BRAND.showAccount) return {};
  const overrides: { label?: string; description?: string; group?: string } = {};
  if (id === "apiKey") {
    overrides.label = `${BRAND.modelBrandName} ${t("common.apiKey")}`;
    overrides.description = t("brand.apiKey.sidebarDesc", {
      defaultValue: `${BRAND.modelBrandName} API key`,
    });
  } else if (id === "privacyData") {
    overrides.label = t("brand.settings.dataLabel", { defaultValue: "Data" });
    overrides.description = t("brand.settings.dataDescription", {
      defaultValue: "Permissions & data",
    });
  }
  if (group === "account") {
    overrides.group = t("brand.settings.groupApp", { defaultValue: "App" });
  }
  return overrides;
}
