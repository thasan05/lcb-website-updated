import { getLorSubmission } from "@/lib/lor-store";
import { isValidId, NotFoundError, ValidationError } from "@/lib/api-validation";
import type { LorSubmission } from "@/content/lor";
import {
  DETAIL_LIMITS,
  LETTER_SECTIONS,
  LETTER_VARIANTS,
  MAX_ADMIN_NAME_CHARS,
  MAX_SECTION_CHARS,
  type LetterDetails,
  type LetterSections,
  type LetterVariant,
} from "@/lib/lor-letter";

export const MAX_LETTER_BODY_BYTES = 48 * 1024;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The fields both letter routes share, checked and copied field by field. */
export function readLetterRequest(body: unknown): {
  raw: Record<string, unknown>;
  id: string;
  by: string;
  variant: LetterVariant;
  details: LetterDetails;
} {
  if (!isObject(body)) throw new ValidationError("Invalid body");
  const { id, by, variant, details } = body;
  if (!isValidId(id)) throw new ValidationError("A submission id is required");
  if (typeof by !== "string" || by.trim() === "" || by.length > MAX_ADMIN_NAME_CHARS)
    throw new ValidationError(`Your name is required (at most ${MAX_ADMIN_NAME_CHARS} characters)`);
  if (typeof variant !== "string" || !Object.hasOwn(LETTER_VARIANTS, variant))
    throw new ValidationError("Unknown letter style");
  if (!isObject(details)) throw new ValidationError("Letter details are required");

  const clean = {} as Record<keyof LetterDetails, string>;
  for (const [key, max] of Object.entries(DETAIL_LIMITS) as [keyof LetterDetails, number][]) {
    const value = details[key] ?? "";
    if (typeof value !== "string") throw new ValidationError(`Invalid ${key}`);
    if (value.length > max) throw new ValidationError(`${key} is too long (at most ${max} characters)`);
    clean[key] = value.trim();
  }
  if (!["he", "she", "they"].includes(clean.pronouns)) throw new ValidationError("Choose the pronouns to use");
  return { raw: body, id, by: by.trim(), variant: variant as LetterVariant, details: clean as LetterDetails };
}

export function readSections(value: unknown): LetterSections {
  if (!isObject(value)) throw new ValidationError("The letter text is required");
  const sections = {} as LetterSections;
  for (const { key, title } of LETTER_SECTIONS) {
    const text = value[key];
    if (typeof text !== "string") throw new ValidationError(`${title} is missing`);
    if (text.length > MAX_SECTION_CHARS)
      throw new ValidationError(`${title} is too long (at most ${MAX_SECTION_CHARS} characters)`);
    sections[key] = text.trim();
  }
  return sections;
}

/** Letters are only for applications an admin has approved. */
export async function approvedSubmission(id: string): Promise<LorSubmission> {
  const submission = await getLorSubmission(id);
  if (!submission) throw new NotFoundError();
  if (submission.status !== "approved")
    throw new ValidationError("Approve this application before writing its letter");
  return submission;
}
