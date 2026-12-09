import { SubpageHeader } from "@/components/layout/SubpageHeader";
import { kvGetCached } from "@/lib/kv-cached";
import { siteConfig } from "@/content/site";
import type { Article } from "@/content/articles";
import { Forum } from "@/components/sections/Forum";
import { FooterLive } from "@/components/layout/FooterLive";
import { BackToTop } from "@/components/ui/BackToTop";

export const revalidate = 300;

export const metadata = {
  title: "Forum",
  description:
    "Thought leadership, career stories, and professional wisdom from Bangladesh's top professionals.",
  alternates: { canonical: "/forum" },
  openGraph: {
    title: "LCB Forum",
    description: "Thought leadership, career stories, and professional wisdom from Bangladesh's top professionals.",
    url: `${siteConfig.url}/forum`,
    siteName: siteConfig.name,
    images: [{ url: siteConfig.ogImage, width: 1200, height: 630 }],
  },
};

function ForumEmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-32 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
        <svg
          className="h-7 w-7 text-white/55"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 01-2.25 2.25M16.5 7.5V18a2.25 2.25 0 002.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 002.25 2.25h13.5M6 7.5h3v3H6v-3z"
          />
        </svg>
      </div>
      <h2 className="text-lg font-semibold text-white/60">No articles yet</h2>
      <p className="mt-2 text-sm text-white/55">
        The first thought leadership articles will appear here soon.
      </p>
    </div>
  );
}

export default async function ForumPage() {
  const articles = await kvGetCached<Article[]>("data:articles").catch(() => [] as Article[]);
  const published = (articles ?? []).filter((a) => a.published);

  return (
    <div className="flex min-h-screen flex-col bg-[rgb(var(--bg-base))] text-white">
      {/* Header */}
      <SubpageHeader section="Forum" />

      {/* Content */}
      <main id="main-content" className="relative flex-1">
        <h1 className="sr-only">Forum — Thought Leadership &amp; Career Stories</h1>
        {/* Atmospheric top glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-40"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% -10%, rgba(10,102,194,0.3), transparent 70%)",
          }}
        />

        {published.length === 0 ? (
          <ForumEmptyState />
        ) : (
          <Forum articles={articles ?? []} asLinks />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-white/60 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} {siteConfig.shortName}. All rights reserved.</p>
          <FooterLive />
        </div>
      </footer>

      <BackToTop />
    </div>
  );
}
