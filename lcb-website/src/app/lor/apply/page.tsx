import type { Metadata } from "next";
import { kvGetCached } from "@/lib/kv-cached";
import type { LorConfig } from "@/content/lor";
import { LorApplyForm } from "./LorApplyForm";
import { Navbar } from "@/components/layout/Navbar";
import { FooterLive } from "@/components/layout/FooterLive";
import { BackToTop } from "@/components/ui/BackToTop";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Apply for a Letter of Recommendation",
  description:
    "LCB Campus Leads, volunteers and members can apply here for a Letter of Recommendation from LinkedIn Community Bangladesh.",
  alternates: { canonical: "/lor/apply" },
};

export default async function LorApplyPage() {
  let config: LorConfig | null = null;
  try {
    config = await kvGetCached<LorConfig>("data:lor-config");
  } catch {
    /* fall through */
  }

  if (!config) {
    return (
      <>
        <Navbar />
        <main id="main-content" className="flex min-h-[70vh] items-center justify-center bg-[#0a0a0f] px-4">
          <p className="text-sm text-white/60">
            Configuration unavailable — please try again later.
          </p>
        </main>
        <FooterLive />
      </>
    );
  }

  return (
    <div className="bg-[#0a0a0f]">
      <Navbar />
      <LorApplyForm config={config} />
      <FooterLive />
      <BackToTop />
    </div>
  );
}
