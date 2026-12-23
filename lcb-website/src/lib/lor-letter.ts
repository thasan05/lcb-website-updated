/**
 * Recommendation letters: the rules shared by the admin screen and the API.
 * No server-only imports here.
 */

import type { LorQuestion, LorSubmission } from "@/content/lor";

export const LETTER_MODEL = "claude-opus-5-6";

export const LETTER_VARIANTS = {
  A: "Classic (universities, scholarships, visas)",
  B: "Modern (employers, fellowships, internships)",
} as const;
export type LetterVariant = keyof typeof LETTER_VARIANTS;

/** The five body paragraphs of LCB's template, in order. */
export const LETTER_SECTIONS = [
  { key: "context", title: "Introduction", hint: "Who they are, their role and period in LCB, and how you know them" },
  { key: "leadership", title: "Main example", hint: "The strongest verified piece of work, and what came of it" },
  { key: "competence", title: "Second example", hint: "Another contribution, and how they work with people" },
  { key: "readiness", title: "What comes next", hint: "Why they suit what they are applying for" },
  { key: "closing", title: "Closing", hint: "The recommendation itself, and an offer to answer questions" },
] as const;
export type SectionKey = (typeof LETTER_SECTIONS)[number]["key"];
export type LetterSections = Record<SectionKey, string>;

/** What an admin types in. Everything here is something LCB stands behind. */
export interface LetterDetails {
  candidateName: string;
  candidateRole: string;
  /** How the letter refers to them after the first mention. */
  shortName: string;
  pronouns: "he" | "she" | "they";
  period: string;
  relationship: string;
  purpose: string;
  confirmedFacts: string;
  recommenderName: string;
  recommenderTitle: string;
  recommenderEmail: string;
  recommenderLinkedin: string;
  reference: string;
  /** YYYY-MM-DD */
  date: string;
}

export const DETAIL_LIMITS: Record<keyof LetterDetails, number> = {
  candidateName: 120,
  candidateRole: 160,
  shortName: 60,
  pronouns: 4,
  period: 120,
  relationship: 400,
  purpose: 300,
  confirmedFacts: 4000,
  recommenderName: 120,
  recommenderTitle: 160,
  recommenderEmail: 254,
  recommenderLinkedin: 200,
  reference: 40,
  date: 10,
};
export const MAX_SECTION_CHARS = 3000;
export const MAX_ADMIN_NAME_CHARS = 80;

/** A statement that rests only on what the applicant wrote. */
export interface ApplicantClaim {
  statement: string;
  source: string;
}

export type Answers = { question: string; answer: string }[];

/** Contact details have no place in a letter, so they are never sent. */
const isContactQuestion = (q: Pick<LorQuestion, "id" | "label">) =>
  /e-?mail|phone|mobile|whatsapp|contact (?:no|number)|address|passport|\bnid\b|national id|date of birth/i.test(`${q.id} ${q.label}`);

export function applicantAnswers(
  submission: LorSubmission,
  questions: LorQuestion[]
): Answers {
  return [...questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => !isContactQuestion(q) && submission.answers[q.id]?.trim())
    .map((q) => ({ question: q.label, answer: submission.answers[q.id].trim() }));
}

export const needs = (what: string) => `[needs: ${what}]`;

/** Everything in square brackets: missing facts and leftover placeholders. */
export function findMarkers(text: string): string[] {
  const markers: string[] = text.match(/\[[^\[\]]*\]/g) ?? [];
  // A stray "[" or "]" is a marker somebody half-deleted.
  if (/[\[\]]/.test(text.replace(/\[[^\[\]]*\]/g, ""))) markers.push("a stray square bracket");
  return markers;
}

const HEADER_FIELDS: [keyof LetterDetails, string][] = [
  ["candidateName", "Candidate's full name"],
  ["candidateRole", "Role in LCB"],
  ["recommenderName", "Signatory's name"],
  ["recommenderTitle", "Signatory's title"],
  ["recommenderEmail", "Signatory's email"],
  ["recommenderLinkedin", "Signatory's LinkedIn"],
  ["reference", "Reference number"],
  ["date", "Date of issue"],
];

function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso);
}

/** Why this letter can't be downloaded yet. Empty when it can. */
export function letterIssues(details: LetterDetails, sections: LetterSections): string[] {
  const issues: string[] = [];
  for (const [key, label] of HEADER_FIELDS) {
    const value = details[key].trim();
    if (!value) issues.push(`${label} is missing`);
    else if (findMarkers(value).length > 0) issues.push(`${label} still has square brackets`);
  }
  if (details.recommenderEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.recommenderEmail.trim()))
    issues.push("Signatory's email doesn't look right");
  if (details.reference.trim() && !/^LCB\/LOR\/\d{4}\/\d{3,6}$/.test(details.reference.trim()))
    issues.push("Reference number must look like LCB/LOR/2026/0001");
  if (details.date.trim() && !isRealDate(details.date.trim())) issues.push("Date of issue isn't a real date");

  for (const { key, title } of LETTER_SECTIONS) {
    if (!sections[key].trim()) issues.push(`${title} is empty`);
    for (const marker of findMarkers(sections[key])) issues.push(`${title}: ${marker}`);
  }
  const name = details.candidateName.trim();
  if (name && !Object.values(sections).some((s) => s.includes(name)))
    issues.push(`The letter never mentions "${name}"`);
  return issues;
}
