import { useSettingsStore } from "@/stores/settingsStore";
import type { BrandRegionId } from "@brand/config/brand";
import {
  autoSelectRegionForUnsetScopes,
  getOxeegenRegionKey,
  SCOPE_KEY_SETTERS,
} from "./brandApiKey";
import { getStoredBrandChoice } from "./brandChoice";

/**
 * Administrator-managed Oxeegen connection (VDI / MSI machine file, read by the
 * main process — see brand/helpers/machineConfig.js). The renderer only learns
 * the region(s); the keys stay behind the Oxeegen key getters.
 */
export interface ManagedOxeegenConfig {
  managed: boolean;
  region?: "eu" | "us" | "both";
  regions?: BrandRegionId[];
}

let cached: Promise<ManagedOxeegenConfig> | null = null;

export function getManagedOxeegenConfig(): Promise<ManagedOxeegenConfig> {
  if (!cached) {
    const read = window.electronAPI?.brandGetManagedConfig;
    cached = (read ? read() : Promise.resolve({ managed: false }))
      .then((c) => (c && c.managed ? c : { managed: false }))
      .catch(() => ({ managed: false }));
  }
  return cached;
}

export function isRegionManaged(config: ManagedOxeegenConfig, region: BrandRegionId): boolean {
  return Boolean(config.managed && config.regions?.includes(region));
}

/**
 * Applies the managed connection to the per-scope settings, at every startup so
 * a key the administrator rotated reaches every scope:
 * - scopes already pointed at a managed region get that region's key;
 * - scopes with no provider yet are pointed at the managed region (EU first when
 *   both are managed), with its endpoint, locked model and key.
 * Scopes the user moved to Custom are left alone. Idempotent.
 */
export async function applyManagedOxeegenConfig(): Promise<ManagedOxeegenConfig> {
  const config = await getManagedOxeegenConfig();
  if (!config.managed || !config.regions?.length) return config;

  const store = useSettingsStore.getState();
  for (const region of config.regions) {
    const key = await getOxeegenRegionKey(region);
    if (!key) continue;
    for (const [id, setter] of Object.entries(SCOPE_KEY_SETTERS)) {
      if (getStoredBrandChoice(id) === region) setter(store, key);
    }
  }
  await autoSelectRegionForUnsetScopes(config.regions.includes("eu") ? "eu" : config.regions[0]);
  return config;
}
