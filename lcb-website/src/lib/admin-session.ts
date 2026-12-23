import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/token";

/**
 * Checks the admin session inside a route. Returns the 401 to send, or null
 * when the visitor is signed in.
 *
 * middleware.ts already guards /api/admin/*. This is a second check for routes
 * that handle applicants' data or spend money, so they stay closed even if a
 * request ever reaches them without passing through the middleware.
 */
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const token = request.cookies.get("lcb_admin_session")?.value;
  const secret = process.env.SESSION_SECRET;
  const valid = token && secret ? await verifySessionToken(token, secret) : false;
  return valid ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
