import { siteConfig } from "@/content/site";
import { kvGetCachedOr } from "@/lib/kv-cached";
import { news as staticNews, type NewsItem } from "@/content/news";

// RSS 2.0 feed of the LCB Newsroom, for feed readers, LinkedIn/Slack/Discord
// feed bots and search engines. Rebuilt with the rest of the site (ISR) and
// purged on newsroom saves (see lib/revalidate.ts).
export const revalidate = 300;

const MAX_ITEMS = 50;

function xml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Strip control characters XML 1.0 does not allow.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function absolute(src: string): string {
  if (/^https?:\/\//.test(src)) return src;
  return `${siteConfig.url}${src.startsWith("/") ? "" : "/"}${src}`;
}

function mimeFor(src: string): string {
  const ext = src.split("?")[0].split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "avif") return "image/avif";
  if (ext === "gif") return "image/gif";
  return "image/jpeg";
}

export async function GET() {
  const live = await kvGetCachedOr<NewsItem[] | null>("data:news", null);
  const all = live && live.length > 0 ? live : staticNews;
  const items = all
    .filter((n) => n.published !== false)
    .filter((n) => !Number.isNaN(new Date(n.date).getTime()))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, MAX_ITEMS);

  const feedUrl = `${siteConfig.url}/feed.xml`;
  const lastBuild = items[0] ? new Date(items[0].date) : new Date();

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(`${siteConfig.name} — Newsroom`)}</title>
    <link>${xml(`${siteConfig.url}/#news`)}</link>
    <description>${xml("Announcements, spotlights, partnerships and event recaps from LinkedIn Community Bangladesh.")}</description>
    <language>en</language>
    <lastBuildDate>${lastBuild.toUTCString()}</lastBuildDate>
    <atom:link href="${xml(feedUrl)}" rel="self" type="application/rss+xml" />
${items
  .map((n) => {
    const url = `${siteConfig.url}/news/${encodeURIComponent(n.id)}`;
    return `    <item>
      <title>${xml(n.title)}</title>
      <link>${xml(url)}</link>
      <guid isPermaLink="true">${xml(url)}</guid>
      <pubDate>${new Date(n.date).toUTCString()}</pubDate>
      <category>${xml(n.category)}</category>
      <description>${xml(n.summary ?? "")}</description>${
        n.image ? `\n      <enclosure url="${xml(absolute(n.image))}" type="${mimeFor(n.image)}" length="0" />` : ""
      }
    </item>`;
  })
  .join("\n")}
  </channel>
</rss>
`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
    },
  });
}
