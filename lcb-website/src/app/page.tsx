import type { Metadata } from "next";
import { jsonLdHtml } from "@/lib/json-ld";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { BackToTop } from "@/components/ui/BackToTop";
import { Hero } from "@/components/sections/Hero";
import { Story } from "@/components/sections/Story";
import { Stats } from "@/components/sections/Stats";
import { getStructureData } from "@/lib/structure-sheet";
import { getSiteStats } from "@/lib/site-stats";
import { Events } from "@/components/sections/Events";
import { Team } from "@/components/sections/Team";
import { Gallery } from "@/components/sections/Gallery";
import { News } from "@/components/sections/News";
import { Forum } from "@/components/sections/Forum";
import { Press } from "@/components/sections/Press";
import { LorSection } from "@/components/sections/LorSection";
import { StructureSection } from "@/components/sections/StructureSection";
import { Testimonials } from "@/components/sections/Testimonials";
import { CTA } from "@/components/sections/CTA";
import type { ApplicationsConfig } from "@/lib/admin";
import { kvGetCached, kvGetCachedOr } from "@/lib/kv-cached";
import { kvGet } from "@/lib/kv";
import { siteConfig } from "@/content/site";
import { teamCategories, type TeamMember } from "@/data/team";
import { TEAM_KEYS, syncRosterIfStale } from "@/lib/team-roster";
import { effectiveEventStatus, events as staticEvents, type Event } from "@/content/events";
import { news as staticNews, type NewsItem } from "@/content/news";
import type { Article } from "@/content/articles";
import type { PressItem } from "@/content/press";
import type { LorConfig } from "@/content/lor";
import type { GalleryItem } from "@/content/gallery";

type GalleryCategory = { id: string; label: string };
type GalleryImage    = { id: string; src: string; category: string; alt: string; caption?: string };
type GalleryManifest = { version: number; categories: GalleryCategory[]; images: GalleryImage[] };

// ISR: served from cache, rebuilt at most every 5 min. Admin writes call
// revalidateContent() so saves appear immediately rather than after the window.
export const revalidate = 300;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": [{ url: "/feed.xml", title: `${siteConfig.name} — Newsroom` }] },
  },
};

async function getTeamData(): Promise<Record<string, TeamMember[]>> {
  try {
    // Merge the bundled roster into KV, keeping admin edits. Read straight from
    // KV after a sync: the cached copies predate it.
    const synced = await syncRosterIfStale();
    const read = synced ? kvGet : kvGetCached;
    const entries = await Promise.all(
      Object.entries(TEAM_KEYS).map(async ([id, key]) => [id, await read<TeamMember[]>(key)] as const)
    );
    return Object.fromEntries(entries);
  } catch (err) {
    console.error("getTeamData fallback to static teamCategories:", err);
    return Object.fromEntries(teamCategories.map((c) => [c.id, c.members]));
  }
}

export default async function HomePage() {
  // Reads go through the Data Cache (see kv-cached.ts): one Upstash round trip
  // per key per window instead of 14 per visitor. Admin writes drop the matching
  // tag, so edits still show up immediately.
  const [appsConfig, teamData, liveEvents, liveNews, liveGallery, liveArticles, livePress, lorConfig, liveStory, siteStats, structure] = await Promise.all([
    kvGetCachedOr<ApplicationsConfig | undefined>("data:applications", undefined),
    getTeamData(),
    kvGetCachedOr<Event[] | null>("data:events", null),
    kvGetCachedOr<NewsItem[] | null>("data:news", null),
    kvGetCachedOr<GalleryManifest | null>("data:gallery-manifest", null),
    kvGetCachedOr<Article[] | null>("data:articles", null),
    kvGetCachedOr<PressItem[] | null>("data:press", null),
    kvGetCachedOr<LorConfig | null>("data:lor-config", null),
    kvGetCachedOr<GalleryItem[] | null>("data:story-gallery", null),
    getSiteStats(),
    getStructureData(),
  ]);
  const statItems = siteStats.items;
  // Resolve each team tab on the server: the live roster when KV has one,
  // the bundled JSON otherwise.
  const teamTabs = teamCategories.map((c) => {
    const live = teamData[c.id];
    const members = live && live.length > 0 ? live : c.members;
    // Keep the campus-lead tab in step with the headline figure.
    const description =
      c.id === "campus-leads" && structure.n_cl > 0
        ? `${structure.n_cl}+ student leaders representing LCB across ${structure.n_uni}+ universities nationwide.`
        : c.description;
    return { ...c, members, description };
  });
  const structureSummary = {
    people: 2 + structure.n_central + structure.n_cl,
    departments: structure.depts.length,
    universities: structure.n_uni,
  };

  // JSON-LD structured data
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "LinkedIn Community Bangladesh",
    alternateName: "LCB",
    url: siteConfig.url,
    logo: `${siteConfig.url}/logo.svg`,
    description: siteConfig.description,
    sameAs: [
      siteConfig.socials.linkedin,
      siteConfig.socials.facebookPage,
      siteConfig.socials.instagram,
    ],
    contactPoint: {
      "@type": "ContactPoint",
      email: siteConfig.contact.email,
      contactType: "customer support",
      areaServed: "BD",
      availableLanguage: ["English", "Bengali"],
    },
  };

  const eventsJsonLd = (liveEvents ?? [])
    .filter((e) => e.published !== false && effectiveEventStatus(e) === "upcoming")
    .slice(0, 5)
    .map((e) => ({
      "@context": "https://schema.org",
      "@type": "Event",
      name: e.title,
      startDate: e.date,
      description: e.description,
      url: e.href || `${siteConfig.url}/#events`,
      ...(e.image
        ? { image: [e.image.startsWith("http") ? e.image : `${siteConfig.url}${e.image.startsWith("/") ? "" : "/"}${e.image}`] }
        : {}),
      ...(e.speaker?.name ? { performer: { "@type": "Person", name: e.speaker.name } } : {}),
      // Online events need a VirtualLocation; hybrid ones list both.
      location:
        e.format === "Online"
          ? { "@type": "VirtualLocation", url: e.href || `${siteConfig.url}/#events` }
          : e.format === "Hybrid"
          ? [
              { "@type": "Place", name: e.location, address: { "@type": "PostalAddress", streetAddress: e.location, addressCountry: "BD" } },
              { "@type": "VirtualLocation", url: e.href || `${siteConfig.url}/#events` },
            ]
          : { "@type": "Place", name: e.location, address: { "@type": "PostalAddress", streetAddress: e.location, addressCountry: "BD" } },
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode:
        e.format === "Online"
          ? "https://schema.org/OnlineEventAttendanceMode"
          : e.format === "Hybrid"
          ? "https://schema.org/MixedEventAttendanceMode"
          : "https://schema.org/OfflineEventAttendanceMode",
      organizer: {
        "@type": "Organization",
        name: "LinkedIn Community Bangladesh",
        url: siteConfig.url,
      },
    }));

  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "LinkedIn Community Bangladesh",
    alternateName: "LCB",
    url: siteConfig.url,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteConfig.url}/?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(orgJsonLd)}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(websiteJsonLd)}
      />
      {eventsJsonLd.map((ev, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={jsonLdHtml(ev)}
        />
      ))}
      <Navbar />
      <main id="main-content" className="relative">
        <Hero applicationsConfig={appsConfig} stats={statItems.slice(0, 3)} />
        <Story items={liveStory ?? undefined} />
        <Stats config={siteStats} />
        <Events events={liveEvents ?? staticEvents} />
        <Team categories={teamTabs} />
        <Gallery liveManifest={liveGallery ?? undefined} />
        <News items={liveNews ?? staticNews} />
        <Press items={livePress ?? []} />
        <Forum articles={liveArticles ?? []} />
        {lorConfig && (
          <LorSection config={{ open: lorConfig.open, closedMessage: lorConfig.closedMessage, rules: lorConfig.rules }} />
        )}
        <StructureSection summary={structureSummary} />
        <Testimonials />
        <CTA />
      </main>
      <Footer />
      <BackToTop />
    </>
  );
}
