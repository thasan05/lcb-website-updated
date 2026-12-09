import type { Metadata } from "next";
import { ShoutGenerator } from "./ShoutGenerator";
import { siteConfig } from "@/content/site";
import { getSiteStats } from "@/lib/site-stats";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Shout Out",
  description:
    "Recognise someone who made a difference. Create a personalised LCB Shout-Out card and share it in seconds.",
  openGraph: {
    title: "LCB Shout Out — Recognise Your People",
    description: "Create a personalised LCB recognition card.",
    url: `${siteConfig.url}/shout`,
    siteName: siteConfig.name,
    images: [{ url: siteConfig.ogImage, width: 1200, height: 630 }],
  },
  alternates: { canonical: "/shout" },
};

export default async function ShoutPage() {
  const { items } = await getSiteStats();
  return <ShoutGenerator milestones={items.map((s) => ({ value: `${s.value}${s.suffix ?? ""}`, label: s.label }))} />;
}
