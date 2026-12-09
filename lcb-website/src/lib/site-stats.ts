import { kvGetCachedOr } from "@/lib/kv-cached";
import { getStructureData } from "@/lib/structure-sheet";
import { stats as fallbackStats, withLiveCampusLeads, type Stat, type StatsConfig } from "@/content/stats";

/**
 * The one set of headline numbers: admin-edited stats (/admin/stats) with the
 * campus-lead count from the live structure sheet. Every surface that shows
 * member or campus-lead figures should read from here.
 */
export async function getSiteStats(): Promise<{ updatedLabel: string; items: Stat[] }> {
  const [config, structure] = await Promise.all([
    kvGetCachedOr<StatsConfig | null>("data:stats", null),
    getStructureData(),
  ]);
  return {
    updatedLabel: config?.updatedLabel ?? "",
    items: withLiveCampusLeads(config?.items?.length ? config.items : fallbackStats, structure.n_cl),
  };
}
