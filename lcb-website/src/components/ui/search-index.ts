import { allMembers } from "@/data/team";
import { events } from "@/content/events";
import { news } from "@/content/news";

/**
 * Search index for the ⌘K modal. Kept in its own module so the modal can
 * import() it on first open: the full team roster is not shipped in the
 * initial page bundle.
 */

export type SearchKind = "page" | "section" | "member" | "event" | "news" | "article" | "magazine";

export type SearchEntry = {
  id: string;
  title: string;
  subtitle: string;
  section: string;
  /** "#anchor" for a homepage section, "/path" for a route, or an absolute URL. */
  href: string;
  kind: SearchKind;
  /** Lower-cased title + subtitle + section + keywords, built once. */
  haystack: string;
  titleLower: string;
};

type RawEntry = Omit<SearchEntry, "haystack" | "titleLower"> & { keywords?: string };

const DESTINATIONS: RawEntry[] = [
  { id: "nav-about", title: "About LCB", subtitle: "Our story, mission and nationwide vision", section: "About", href: "#story", kind: "section", keywords: "story mission vision who we are" },
  { id: "nav-events", title: "Events", subtitle: "Upcoming and past community events", section: "Events", href: "#events", kind: "section", keywords: "sessions workshops meetups calendar" },
  { id: "nav-team", title: "Team", subtitle: "Heads, central team, campus leads and initiatives", section: "Team", href: "#team", kind: "section", keywords: "members people leaders campus leads" },
  { id: "nav-gallery", title: "Gallery", subtitle: "Photos from LCB events", section: "Gallery", href: "#gallery", kind: "section", keywords: "photos pictures images" },
  { id: "nav-news", title: "Newsroom", subtitle: "Announcements, spotlights and recaps", section: "Newsroom", href: "#news", kind: "section", keywords: "news announcements spotlight recap" },
  { id: "nav-forum", title: "LCB Forum", subtitle: "Articles and insights from the community", section: "Forum", href: "/forum", kind: "page", keywords: "articles blog insights writing" },
  { id: "nav-magazine", title: "LCB Magazine", subtitle: "Official community publication and PDF issues", section: "Magazine", href: "/magazine", kind: "page", keywords: "issues pdf publication editorial" },
  { id: "nav-lor", title: "Letter of Recommendation (LOR)", subtitle: "Apply for an official recommendation letter", section: "LOR", href: "/lor/apply", kind: "page", keywords: "lor recommendation letter apply certificate" },
  { id: "nav-structure", title: "Organisation structure", subtitle: "Departments, universities and how LCB is organised", section: "Structure", href: "/structure", kind: "page", keywords: "structure organization organisation departments universities" },
  { id: "nav-shout", title: "Shoutout card studio", subtitle: "Make member badges and social graphics", section: "Tools", href: "/shout", kind: "page", keywords: "shout card badge graphic generator" },
  { id: "nav-join", title: "Join LCB", subtitle: "Become part of the community", section: "Join", href: "#cta", kind: "section", keywords: "join apply member signup become" },
];

function finish(e: RawEntry): SearchEntry {
  const { keywords, ...rest } = e;
  return {
    ...rest,
    titleLower: e.title.toLowerCase(),
    haystack: [e.title, e.subtitle, e.section, keywords ?? ""].join(" ").toLowerCase(),
  };
}

let cached: SearchEntry[] | null = null;

export function getSearchIndex(): SearchEntry[] {
  if (cached) return cached;
  const members: RawEntry[] = allMembers.map((m) => ({
    id: `member-${m.id}`,
    title: m.name,
    subtitle: m.role + (m.university ? ` · ${m.university}` : ""),
    section: "Team",
    href: "#team",
    kind: "member",
  }));
  const eventEntries: RawEntry[] = events
    .filter((e) => e.published !== false)
    .map((e) => ({
      id: `event-${e.id}`,
      title: e.title,
      subtitle: `${e.dateLabel} · ${e.location}`,
      section: "Events",
      href: "#events",
      kind: "event",
    }));
  const newsEntries: RawEntry[] = news
    .filter((n) => n.published !== false)
    .map((n) => ({
      id: `news-${n.id}`,
      title: n.title,
      subtitle: `${n.category} · ${n.date}`,
      section: "Newsroom",
      href: `/news/${n.id}`,
      kind: "news",
    }));
  cached = [...DESTINATIONS, ...members, ...eventEntries, ...newsEntries].map(finish);
  return cached;
}

/**
 * Forum articles and magazine issues live only in KV, so they come from
 * /api/search-index. A failed fetch just leaves them out.
 */
export async function loadRemoteEntries(): Promise<SearchEntry[]> {
  try {
    const res = await fetch("/api/search-index");
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      id: string; title: string; subtitle: string; section: string; href: string; keywords?: string;
    }>;
    if (!Array.isArray(data)) return [];
    return data.map((d) =>
      finish({
        id: d.id,
        title: d.title,
        subtitle: d.subtitle,
        section: d.section,
        href: d.href,
        kind: d.section === "Magazine" ? "magazine" : "article",
        keywords: d.keywords,
      })
    );
  } catch {
    return [];
  }
}

/**
 * Every whitespace-separated term must appear somewhere in the entry. Title
 * matches rank above subtitle matches, and a title that starts with the query
 * ranks highest. Ties keep index order (pages first).
 */
export function searchIndex(index: SearchEntry[], q: string, limit = 8): SearchEntry[] {
  const query = q.trim().toLowerCase();
  if (!query) return [];
  const terms = query.split(/\s+/);
  const scored: Array<{ e: SearchEntry; score: number; i: number }> = [];
  index.forEach((e, i) => {
    if (!terms.every((t) => e.haystack.includes(t))) return;
    let score = 0;
    if (e.titleLower.startsWith(query)) score += 100;
    else if (e.titleLower.includes(query)) score += 50;
    for (const t of terms) {
      if (e.titleLower.split(/\s+/).some((w) => w.startsWith(t))) score += 10;
      else if (e.titleLower.includes(t)) score += 5;
    }
    if (e.kind === "page" || e.kind === "section") score += 3;
    scored.push({ e, score, i });
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, limit).map((s) => s.e);
}
