import { kvGet, kvSet, kvUpdate } from "@/lib/kv";
import { teamCategories, type TeamMember } from "@/data/team";

// Bump when the bundled roster JSON changes so live KV picks it up.
export const CURRENT_ROSTER_VERSION = "2026-10-19-sync-v2";

export const TEAM_KEYS: Record<string, string> = {
  central:        "team:central",
  "campus-leads": "team:campus-leads",
  heads:          "team:lcb-heads",
  professionals:  "team:professionals",
  initiatives:    "team:initiatives",
};

const VERSION_KEY = "meta:team-roster-version";
// Ids an admin has added, edited or deleted. A roster sync must not undo those.
const EDITED_KEY = "meta:team-admin-edited";

/** Record that an admin touched this member so a later roster sync keeps their change. */
export async function markAdminEdited(memberId: string): Promise<void> {
  await kvUpdate<string[] | null>(EDITED_KEY, (current) =>
    current?.includes(memberId) ? current : [...(current ?? []), memberId]
  );
}

/**
 * Merge the bundled roster into the stored one. Bundled members win, except
 * where an admin edited or deleted that id, and admin-added members are kept.
 */
export function mergeRoster(
  bundled: TeamMember[],
  stored: TeamMember[],
  edited: ReadonlySet<string>
): TeamMember[] {
  const storedById = new Map(stored.map((m) => [m.id, m]));
  const bundledIds = new Set(bundled.map((m) => m.id));
  const adminAdded = stored.filter((m) => edited.has(m.id) && !bundledIds.has(m.id));
  const merged = bundled.flatMap((m) =>
    edited.has(m.id) ? (storedById.has(m.id) ? [storedById.get(m.id)!] : []) : [m]
  );
  return [...adminAdded, ...merged];
}

/**
 * Bring KV up to the bundled roster version without wiping admin edits.
 * Returns true when a sync ran.
 */
export async function syncRosterIfStale(): Promise<boolean> {
  const stored = await kvGet<string | null>(VERSION_KEY).catch(() => null);
  if (stored === CURRENT_ROSTER_VERSION) return false;

  const edited = new Set((await kvGet<string[] | null>(EDITED_KEY).catch(() => null)) ?? []);
  await Promise.all(
    teamCategories.map(async (cat) => {
      const key = TEAM_KEYS[cat.id];
      if (!key) return;
      const current = (await kvGet<TeamMember[] | null>(key).catch(() => null)) ?? [];
      await kvSet(key, mergeRoster(cat.members, current, edited));
    })
  );
  await kvSet(VERSION_KEY, CURRENT_ROSTER_VERSION);
  return true;
}

/** Explicit admin "reset to bundled roster": overwrites everything and forgets edits. */
export async function forceSyncRoster(): Promise<void> {
  await Promise.all(
    teamCategories.map(async (cat) => {
      const key = TEAM_KEYS[cat.id];
      if (key) await kvSet(key, cat.members);
    })
  );
  await kvSet(EDITED_KEY, []);
  await kvSet(VERSION_KEY, CURRENT_ROSTER_VERSION);
}
