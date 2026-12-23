import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { kvGet } from "@/lib/kv";
import { requireAdmin } from "@/lib/admin-session";
import { addLorLetterEvent } from "@/lib/lor-store";
import { errorResponse, parseBody } from "@/lib/api-validation";
import { applicantAnswers } from "@/lib/lor-letter";
import { draftingStatus, draftLetter, LetterDraftError } from "@/lib/lor-letter-ai";
import { templateSections } from "@/lib/lor-letter-docx";
import { approvedSubmission, MAX_LETTER_BODY_BYTES, readLetterRequest } from "@/lib/lor-letter-request";
import type { LorConfig } from "@/content/lor";

// Drafting usually takes well under a minute; this leaves room for one retry.
export const maxDuration = 180;

/** Whether Claude can draft letters, and how many drafts are left this month. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await draftingStatus());
  } catch (e) {
    return errorResponse(e, "Failed to read the drafting status");
  }
}

/** Write a first draft, with Claude or from the plain template. */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    const { raw, id, by, variant, details } = readLetterRequest(await parseBody(req, MAX_LETTER_BODY_BYTES));
    if (raw.mode !== "ai" && raw.mode !== "template")
      return NextResponse.json({ error: "Unknown drafting mode" }, { status: 400 });
    const submission = await approvedSubmission(id);

    const draft =
      raw.mode === "template"
        ? { sections: await templateSections(variant, details), claims: [], model: "template" }
        : await draftLetter({
            variant,
            details,
            answers: applicantAnswers(submission, (await kvGet<LorConfig>("data:lor-config")).questions),
          });

    await addLorLetterEvent(id, {
      at: new Date().toISOString(),
      by,
      action: "drafted",
      source: draft.model,
      variant,
    });
    return NextResponse.json(draft);
  } catch (e) {
    if (e instanceof LetterDraftError) return NextResponse.json({ error: e.message }, { status: e.status });
    return errorResponse(e, "Failed to draft the letter");
  }
}
