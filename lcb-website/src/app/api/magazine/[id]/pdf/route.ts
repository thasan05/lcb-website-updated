import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { kvGet } from "@/lib/kv";
import type { Magazine } from "@/content/magazines";

export const dynamic = "force-dynamic";

const ALLOWED_PDF_HOSTS = new Set(["res.cloudinary.com"]);

function isAllowedPdfUrl(url: URL): boolean {
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  if (!ALLOWED_PDF_HOSTS.has(url.hostname.toLowerCase())) return false;
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  return !cloud || url.pathname.startsWith(`/${cloud}/`);
}

/**
 * Fetches the magazine PDF from Cloudinary and re-serves it with
 * Content-Disposition: inline so Chrome renders it in an <iframe>
 * rather than triggering a download.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const magazines = await kvGet<Magazine[]>("data:magazines");
    const mag = magazines?.find((m) => m.id === id && m.published);
    if (!mag) return NextResponse.json({ error: "Not found" }, { status: 404 });

    // Validate target URL against SSRF attacks
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(mag.fileUrl);
    } catch {
      return NextResponse.json({ error: "Invalid PDF URL" }, { status: 400 });
    }

    if (parsedUrl.protocol !== "https:") {
      return NextResponse.json({ error: "Insecure protocol" }, { status: 400 });
    }

    // Allowlist, not denylist: magazine PDFs are uploaded to Cloudinary, so the
    // proxy only ever fetches from there (and only from our own cloud when set).
    if (!isAllowedPdfUrl(parsedUrl)) {
      return NextResponse.json({ error: "Forbidden upstream host" }, { status: 403 });
    }

    // redirect: "error" stops an allowed host from bouncing us somewhere else.
    const upstream = await fetch(parsedUrl.toString(), { redirect: "error" });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "PDF unavailable", status: upstream.status },
        { status: 502 }
      );
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
