import { kvGetCounters } from "@/lib/kv";

export type DailyViews = { date: string; label: string; views: number };

/**
 * Daily visit counts for the last `days` days (UTC dates, oldest first),
 * read in one MGET. Each visit is one browser session (see /api/visitors).
 */
export async function getDailyViews(days: number, now = new Date()): Promise<DailyViews[]> {
  const dates: Array<Omit<DailyViews, "views">> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    dates.push({
      date: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    });
  }
  const counts = await kvGetCounters(dates.map((d) => `analytics:views:${d.date}`)).catch(() => dates.map(() => 0));
  return dates.map((d, i) => ({ ...d, views: counts[i] ?? 0 }));
}

export type ViewsSummary = {
  days: DailyViews[];
  allTime: number | null;
  today: number;
  last7: number;
  prev7: number;
  /** Percent change of last 7 days vs the 7 before; null when prev7 is 0. */
  change7: number | null;
  avg30: number;
  best: DailyViews | null;
};

export async function getViewsSummary(): Promise<ViewsSummary> {
  const [days, [allTime]] = await Promise.all([
    getDailyViews(30),
    kvGetCounters(["stats:pageviews"]).catch(() => [0]),
  ]);
  const sum = (xs: DailyViews[]) => xs.reduce((s, d) => s + d.views, 0);
  const last7 = sum(days.slice(-7));
  const prev7 = sum(days.slice(-14, -7));
  const best = days.reduce<DailyViews | null>((b, d) => (d.views > 0 && (!b || d.views > b.views) ? d : b), null);
  return {
    days,
    allTime: allTime ?? null,
    today: days[days.length - 1]?.views ?? 0,
    last7,
    prev7,
    change7: prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : null,
    avg30: Math.round(sum(days) / Math.max(days.length, 1)),
    best,
  };
}
