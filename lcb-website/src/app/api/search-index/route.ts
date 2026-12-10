import { NextResponse } from "next/server";
import { kvGetCachedOr } from "@/lib/kv-cached";
import type { Article } from "@/content/articles";
import type { Magazine } from "@/content/magazines";

// Admin-managed content the ⌘K search can't bundle: published forum articles
// and magazine issues. Titles and short lines only; fetched by the search
// modal on first open. Cached with the page data (ISR + KV tags).
export const revalidate = 300;

const FORUM_BASE = "https://forum.linkedincommunitybangladesh.com";
const MAGAZINE_BASE = "https://magazine.linkedincommunitybangladesh.com";

export type RemoteSearchEntry = {
  id: string;
  title: string;
  subtitle: string;
  section: "Forum" | "Magazine";
  href: string;
  keywords?: string;
};

export async function GET() {
  const [articles, magazines] = await Promise.all([
    kvGetCachedOr<Article[] | null>("data:articles", null),
    kvGetCachedOr<Magazine[] | null>("data:magazines", null),
  ]);

  const entries: RemoteSearchEntry[] = [
    ...(articles ?? [])
      .filter((a) => a.published)
      .map((a) => ({
        id: `article-${a.id}`,
        title: a.title,
        subtitle: `${a.authorName}${a.dateLabel ? ` · ${a.dateLabel}` : ""}`,
        section: "Forum" as const,
        href: `${FORUM_BASE}/${encodeURIComponent(a.id)}`,
        keywords: [a.excerpt?.slice(0, 160), ...(a.tags ?? [])].filter(Boolean).join(" "),
      })),
    ...(magazines ?? [])
      .filter((m) => m.published)
      .map((m) => ({
        id: `magazine-${m.id}`,
        title: m.title,
        subtitle: "LCB Magazine issue",
        section: "Magazine" as const,
        href: `${MAGAZINE_BASE}/${encodeURIComponent(m.id)}`,
      })),
  ];

  return NextResponse.json(entries, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400" },
  });
}
