import { NextResponse } from "next/server";
import { getDailyViews } from "@/lib/analytics";

// Returns daily visit counts, oldest first: last 14 days by default, up to 90
// with ?days=N. Protected by admin middleware (/api/admin/* requires auth cookie).
export async function GET(req: Request) {
  try {
    const n = Number(new URL(req.url).searchParams.get("days") ?? 14);
    const days = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 90) : 14;
    return NextResponse.json(await getDailyViews(days));
  } catch {
    return NextResponse.json([], { status: 500 });
  }
}
