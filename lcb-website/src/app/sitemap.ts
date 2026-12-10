import type { MetadataRoute } from "next";
import { siteConfig } from "@/content/site";
import { kvGet } from "@/lib/kv";
import type { Article } from "@/content/articles";
import type { Magazine } from "@/content/magazines";
import { news as staticNews, type NewsItem } from "@/content/news";

const STATIC_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "", changeFrequency: "weekly", priority: 1 },
  { path: "/forum", changeFrequency: "daily", priority: 0.8 },
  { path: "/magazine", changeFrequency: "weekly", priority: 0.7 },
  { path: "/lor/apply", changeFrequency: "monthly", priority: 0.5 },
  { path: "/structure", changeFrequency: "monthly", priority: 0.6 },
  { path: "/shout", changeFrequency: "monthly", priority: 0.4 },
];

/** An admin-typed date that doesn't parse must not break the whole sitemap. */
function safeDate(value: string | undefined, fallback: Date): Date {
  const d = value ? new Date(value) : fallback;
  return Number.isNaN(d.getTime()) ? fallback : d;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((r) => ({
    url: `${siteConfig.url}${r.path}`,
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));

  const [articles, magazines, liveNews] = await Promise.all([
    kvGet<Article[]>("data:articles").catch(() => [] as Article[]),
    kvGet<Magazine[]>("data:magazines").catch(() => [] as Magazine[]),
    kvGet<NewsItem[]>("data:news").catch(() => [] as NewsItem[]),
  ]);

  const articleEntries: MetadataRoute.Sitemap = (articles ?? [])
    .filter((a) => a.published)
    .map((a) => ({
      url: `${siteConfig.url}/forum/${a.id}`,
      lastModified: safeDate(a.date, now),
      changeFrequency: "monthly",
      priority: 0.6,
    }));

  const magazineEntries: MetadataRoute.Sitemap = (magazines ?? [])
    .filter((m) => m.published)
    .map((m) => ({
      url: `${siteConfig.url}/magazine/${m.id}`,
      lastModified: safeDate(m.uploadedAt, now),
      changeFrequency: "monthly",
      priority: 0.6,
    }));

  const allNews = liveNews && liveNews.length > 0 ? liveNews : staticNews;
  const newsEntries: MetadataRoute.Sitemap = allNews
    .filter((n) => n.published !== false)
    .map((n) => ({
      url: `${siteConfig.url}/news/${n.id}`,
      lastModified: safeDate(n.date, now),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

  return [...staticEntries, ...articleEntries, ...magazineEntries, ...newsEntries];
}
