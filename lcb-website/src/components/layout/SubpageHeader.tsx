import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { siteConfig } from "@/content/site";

type Props = {
  /** Section name shown after the logo, e.g. "Forum". */
  section: string;
  /** Where the section label links to (its index page). */
  sectionHref?: string;
  /** Optional "back" link, e.g. to all articles. Defaults to the main site. */
  back?: { href: string; label: string };
};

/**
 * Shared header for standalone sections (forum, magazine, newsroom, shout).
 * Links are absolute so they work when served from a subdomain, where
 * relative paths would resolve against the subdomain's rewrites.
 */
export function SubpageHeader({ section, sectionHref, back }: Props) {
  const backLink = back ?? { href: siteConfig.url, label: "Main site" };
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#040614]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <a href={siteConfig.url} className="focus-ring shrink-0 rounded-full pl-1" aria-label="LinkedIn Community Bangladesh home">
            <Image src="/logo.svg" alt="LCB" width={80} height={24} priority className="h-6 w-auto" />
          </a>
          {sectionHref ? (
            <a href={sectionHref} className="truncate py-0.5 text-sm font-medium text-white/60 transition hover:text-white">
              / {section}
            </a>
          ) : (
            <span className="truncate text-sm font-medium text-white/60">/ {section}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <a
            href={backLink.href}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2 text-sm text-white/60 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {backLink.label}
          </a>
          <a
            href={siteConfig.socials.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 sm:inline-flex"
          >
            Join LCB
          </a>
        </div>
      </div>
    </header>
  );
}
