import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getRedis, kvIncr } from "@/lib/kv";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

// The single visit counter. One POST per browser session (FooterLive) bumps the
// all-time total shown in the footer and today's count shown in admin analytics.
const KEY = "stats:pageviews";

// GET — read current count (no increment)
export async function GET() {
  try {
    const redis = await getRedis();
    if (!redis) return NextResponse.json({ count: null });
    const count = (await redis.get<number>(KEY)) ?? 0;
    return NextResponse.json({ count });
  } catch {
    return NextResponse.json({ count: null });
  }
}

// POST — atomic increment, returns new count. Rate-limited to prevent stat inflation.
export async function POST(req: NextRequest) {
  try {
    // 20 increments per IP per hour — covers normal browsing, blocks bulk scripting
    const ip    = getClientIp(req);
    const limit = await rateLimit(`ratelimit:pageview:${ip}`, 20, 60 * 60);
    if (!limit.allowed) return NextResponse.json({ count: null });

    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const [count] = await Promise.all([kvIncr(KEY), kvIncr(`analytics:views:${today}`)]);
    return NextResponse.json({ count });
  } catch {
    return NextResponse.json({ count: null });
  }
}
