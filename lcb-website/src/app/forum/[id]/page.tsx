import { SubpageHeader } from "@/components/layout/SubpageHeader";
import { notFound } from "next/navigation";
import Image from "next/image";
import type { Metadata } from "next";
import { kvGetCached } from "@/lib/kv-cached";
import { siteConfig } from "@/content/site";
import type { Article } from "@/content/articles";
import { SafeHtml } from "@/components/ui/RichTextEditor";
import { FooterLive } from "@/components/layout/FooterLive";
import { BackToTop } from "@/components/ui/BackToTop";
import { ShareButtons } from "./ShareButtons";
import { jsonLdHtml } from "@/lib/json-ld";

export const revalidate = 300;

const FORUM_BASE = "https://forum.linkedincommunitybangladesh.com";

async function getArticle(id: string): Promise<Article | null> {
  try {
    const articles = await kvGetCached<Article[]>("data:articles");
    return articles.find((a) => a.id === id && a.published) ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) return { title: "Article not found · Forum" };

  const url    = `${FORUM_BASE}/${article.id}`;
  const images = article.coverImage ? [{ url: article.coverImage, width: 1200, height: 630 }] : [];

  return {
    title:       `${article.title} · Forum`,
    description: article.excerpt,
    openGraph: {
      title:       article.title,
      description: article.excerpt,
      url,
      type:        "article",
      authors:     [article.authorName],
      publishedTime: article.date,
      images,
      siteName: "LCB Forum",
    },
    twitter: {
      card:        article.coverImage ? "summary_large_image" : "summary",
      title:       article.title,
      description: article.excerpt,
      images:      article.coverImage ? [article.coverImage] : [],
    },
    alternates: { canonical: url },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) notFound();

  const shareUrl = `${FORUM_BASE}/${article.id}`;

  // ~200 words a minute, rounded, at least 1.
  const wordCount = article.content
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  const readMinutes = Math.max(1, Math.round(wordCount / 200));
  const metaLine = `${article.dateLabel} · ${readMinutes} min read`;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.excerpt,
    url: shareUrl,
    mainEntityOfPage: { "@type": "WebPage", "@id": shareUrl },
    datePublished: article.date,
    wordCount,
    ...(article.coverImage ? { image: [article.coverImage] } : {}),
    ...(article.tags?.length ? { keywords: article.tags.join(", ") } : {}),
    author: {
      "@type": "Person",
      name: article.authorName,
      ...(article.authorDesignation ? { jobTitle: article.authorDesignation } : {}),
      ...(article.authorCompany ? { worksFor: { "@type": "Organization", name: article.authorCompany } } : {}),
    },
    publisher: {
      "@type": "Organization",
      name: siteConfig.name,
      url: siteConfig.url,
      logo: { "@type": "ImageObject", url: `${siteConfig.url}/logo.svg` },
    },
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
      { "@type": "ListItem", position: 2, name: "Forum", item: `${FORUM_BASE}/` },
      { "@type": "ListItem", position: 3, name: article.title, item: shareUrl },
    ],
  };

  const initials = article.authorName
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <div className="flex min-h-screen flex-col bg-[rgb(var(--bg-base,10,10,15))] text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(articleJsonLd)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(breadcrumbJsonLd)} />
      {/* Header */}
      <SubpageHeader section="Forum" sectionHref={`${FORUM_BASE}/`} back={{ href: `${FORUM_BASE}/`, label: "All articles" }} />

      {/* Article */}
      <main id="main-content" className="relative flex-1">
        {/* Top glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-80 opacity-30"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 50% -10%, rgba(10,102,194,0.35), transparent 70%)",
          }}
        />

        <article className="relative mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          {/* Cover image */}
          {article.coverImage && (
            <div className="mb-8 overflow-hidden rounded-3xl">
              <div className="relative h-64 w-full sm:h-80">
                <Image
                  src={article.coverImage}
                  alt={article.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 768px"
                  className="object-cover"
                  loading="eager"
                  fetchPriority="high"
                />
              </div>
            </div>
          )}

          {/* Tags */}
          {article.tags && article.tags.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {article.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-[#4F9CEB]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#7BB8F0]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Title */}
          <h1 className="text-3xl font-bold leading-snug text-white sm:text-4xl">
            {article.title}
          </h1>

          {/* Author + share row */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            {/* Author */}
            <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
              {article.authorPhoto ? (
                <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border border-white/10">
                  <Image src={article.authorPhoto} alt={article.authorName} fill sizes="44px" className="object-cover" />
                </div>
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#4F9CEB]/20 bg-[#4F9CEB]/10 text-sm font-bold text-[#7BB8F0]">
                  {initials}
                </div>
              )}
              <div>
                <p className="font-semibold text-white">{article.authorName}</p>
                <p className="text-xs text-white/50">
                  {article.authorDesignation}
                  {article.authorCompany && ` · ${article.authorCompany}`}
                </p>
                <p className="mt-0.5 text-xs text-white/45 sm:hidden">{metaLine}</p>
              </div>
              <span className="ml-4 hidden text-xs text-white/55 sm:block">{metaLine}</span>
            </div>

            {/* Share buttons (client component) */}
            <ShareButtons url={shareUrl} title={article.title} />
          </div>

          {/* Content */}
          <div className="mt-10 border-t border-white/[0.06] pt-10">
            <SafeHtml
              html={article.content}
              className="prose prose-invert max-w-none text-white/75 prose-headings:text-white prose-a:text-[#7BB8F0] prose-strong:text-white/90 prose-p:leading-relaxed"
            />
          </div>

          {/* Bottom share */}
          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.06] pt-8">
            <a
              href={`${FORUM_BASE}/`}
              className="text-sm text-white/60 transition hover:text-white"
            >
              ← Back to Forum
            </a>
            <ShareButtons url={shareUrl} title={article.title} />
          </div>
        </article>
      </main>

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
