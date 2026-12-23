import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin-session";
import { addLorLetterEvent } from "@/lib/lor-store";
import { errorResponse, parseBody } from "@/lib/api-validation";
import { LETTER_MODEL, letterIssues } from "@/lib/lor-letter";
import { buildLetterDocx } from "@/lib/lor-letter-docx";
import { approvedSubmission, MAX_LETTER_BODY_BYTES, readLetterRequest, readSections } from "@/lib/lor-letter-request";

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Turn the edited letter into an unsigned Word file on LCB's letterhead. */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    const { raw, id, by, variant, details } = readLetterRequest(await parseBody(req, MAX_LETTER_BODY_BYTES));
    const sections = readSections(raw.sections);
    if (raw.source !== LETTER_MODEL && raw.source !== "template")
      return NextResponse.json({ error: "Unknown draft source" }, { status: 400 });
    if (raw.verified !== true)
      return NextResponse.json({ error: "Confirm that you checked the applicant's claims first" }, { status: 400 });
    const issues = letterIssues(details, sections);
    if (issues.length > 0)
      return NextResponse.json({ error: `The letter isn't finished: ${issues.join("; ")}`, issues }, { status: 422 });
    await approvedSubmission(id);

    const file = await buildLetterDocx(variant, details, sections);
    // Recorded before the file is handed over: no letter leaves without a trace.
    await addLorLetterEvent(id, {
      at: new Date().toISOString(),
      by,
      action: "downloaded",
      source: raw.source,
      variant,
      reference: details.reference,
    });

    const slug = details.candidateName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Letter";
    return new NextResponse(file, {
      headers: {
        "Content-Type": DOCX_TYPE,
        "Content-Disposition": `attachment; filename="LCB-LOR-${slug}.docx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return errorResponse(e, "Failed to create the Word file");
  }
}
