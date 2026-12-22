import { getRedis, kvGet, kvUpdate } from "@/lib/kv";
import { NotFoundError } from "@/lib/api-validation";
import type { LorLetterEvent, LorSubmission } from "@/content/lor";

/**
 * LOR applications, one Redis record each.
 *
 * They used to live in a single JSON array under "data:lor-submissions" that
 * every submission rewrote. That document only grows, and once it passed
 * Upstash's per-request size limit, new applications would fail to save.
 *
 * Layout:
 *   lor:sub:<id>    one application (JSON)
 *   lor:subs        sorted set of ids, scored by submit time (newest = highest)
 *   lor:deleted     ids an admin deleted, so the legacy copy never revives them
 *
 * The legacy array is never modified or deleted: it stays as a backup.
 * Anything in it that isn't in the new layout yet is copied over the next
 * time applications are listed or submitted (see importLegacy). The copy
 * is idempotent and only adds records that don't exist yet.
 *
 * Without Redis (local dev) everything keeps using the legacy JSON file.
 */

const LEGACY_KEY = "data:lor-submissions";
const INDEX_KEY = "lor:subs";
const DELETED_KEY = "lor:deleted";
// Length of the legacy array at the last import, so a listing that finds it
// unchanged does one GET instead of re-checking every record.
const IMPORTED_LEN_KEY = "meta:lor-legacy-imported-len";

const itemKey = (id: string) => `lor:sub:${id}`;

function scoreOf(sub: Pick<LorSubmission, "submittedAt">): number {
  const t = Date.parse(sub.submittedAt);
  return Number.isFinite(t) ? t : 0;
}

/** Copy legacy applications that aren't in the per-record layout yet. */
async function importLegacy(): Promise<void> {
  const redis = await getRedis();
  if (!redis) return;
  // Raw read on purpose: kvGet would seed an absent key from the bundled file.
  const legacy = await redis.get<LorSubmission[]>(LEGACY_KEY);
  if (!Array.isArray(legacy) || legacy.length === 0) return;

  const importedLen = await redis.get<number>(IMPORTED_LEN_KEY);
  if (Number(importedLen) === legacy.length) return;

  const deleted = new Set((await redis.smembers(DELETED_KEY)) ?? []);
  const p = redis.pipeline();
  let n = 0;
  for (const sub of legacy) {
    if (!sub || typeof sub.id !== "string" || deleted.has(sub.id)) continue;
    // NX on both: an application already copied (and maybe edited since)
    // is never overwritten by the stale legacy version.
    p.set(itemKey(sub.id), JSON.stringify(sub), { nx: true });
    p.zadd(INDEX_KEY, { nx: true }, { score: scoreOf(sub), member: sub.id });
    n++;
  }
  if (n > 0) await p.exec();
  await redis.set(IMPORTED_LEN_KEY, legacy.length);
}

/** All applications, newest first. */
export async function listLorSubmissions(): Promise<LorSubmission[]> {
  const redis = await getRedis();
  if (!redis) return (await kvGet<LorSubmission[] | null>(LEGACY_KEY)) ?? [];

  await importLegacy();
  const ids = await redis.zrange<string[]>(INDEX_KEY, 0, -1, { rev: true });
  if (ids.length === 0) return [];
  const subs: LorSubmission[] = [];
  // Chunked MGET keeps each request well under the size limit.
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const vals = await redis.mget<(LorSubmission | null)[]>(...chunk.map(itemKey));
    for (const v of vals) if (v && typeof v === "object") subs.push(v);
  }
  return subs;
}

export async function addLorSubmission(sub: LorSubmission): Promise<void> {
  const redis = await getRedis();
  if (!redis) {
    await kvUpdate<LorSubmission[]>(LEGACY_KEY, (current) => [sub, ...(current ?? [])]);
    return;
  }
  // Bring old records across before the first new-style write, so a
  // deploy-time submission to the old code path is never stranded.
  await importLegacy().catch((err) => console.error("LOR legacy import failed", err));
  const tx = redis.multi();
  tx.set(itemKey(sub.id), JSON.stringify(sub), { nx: true });
  tx.zadd(INDEX_KEY, { score: scoreOf(sub), member: sub.id });
  await tx.exec();
}

/** One application, or null if there is none with this id. */
export async function getLorSubmission(id: string): Promise<LorSubmission | null> {
  const redis = await getRedis();
  if (!redis) {
    const subs = (await kvGet<LorSubmission[] | null>(LEGACY_KEY)) ?? [];
    return subs.find((s) => s.id === id) ?? null;
  }
  await importLegacy();
  return redis.get<LorSubmission>(itemKey(id));
}

export async function updateLorSubmission(
  id: string,
  patch: Pick<LorSubmission, "status"> & { notes?: string }
): Promise<void> {
  await changeSubmission(id, (s) => ({
    ...s,
    status: patch.status,
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
  }));
}

const MAX_LETTER_EVENTS = 100;

/** Add a line to the application's letter history (who, when, which model). */
export async function addLorLetterEvent(id: string, event: LorLetterEvent): Promise<void> {
  await changeSubmission(id, (s) => ({
    ...s,
    letters: [...(s.letters ?? []), event].slice(-MAX_LETTER_EVENTS),
  }));
}

async function changeSubmission(id: string, apply: (s: LorSubmission) => LorSubmission): Promise<void> {
  const redis = await getRedis();
  if (!redis) {
    await kvUpdate<LorSubmission[]>(LEGACY_KEY, (current) => {
      const subs = current ?? [];
      if (!subs.some((s) => s.id === id)) throw new NotFoundError();
      return subs.map((s) => (s.id === id ? apply(s) : s));
    });
    return;
  }

  await importLegacy();
  // Atomic per record (version-checked), so two admins can't lose each
  // other's change, and a deleted record is never recreated.
  await kvUpdate<LorSubmission | null>(itemKey(id), (current) => {
    if (!current) throw new NotFoundError();
    return apply(current);
  });
}

export async function deleteLorSubmission(id: string): Promise<void> {
  const redis = await getRedis();
  if (!redis) {
    await kvUpdate<LorSubmission[]>(LEGACY_KEY, (current) => (current ?? []).filter((s) => s.id !== id));
    return;
  }
  const tx = redis.multi();
  tx.sadd(DELETED_KEY, id);
  tx.zrem(INDEX_KEY, id);
  tx.del(itemKey(id));
  // Bump the version kvUpdate checks rather than deleting it. An update that had
  // already read this record would otherwise find "no version yet", take that as
  // unchanged, and write the deleted application back.
  tx.incr(`${itemKey(id)}:v`);
  tx.expire(`${itemKey(id)}:v`, 60 * 60);
  await tx.exec();
}
