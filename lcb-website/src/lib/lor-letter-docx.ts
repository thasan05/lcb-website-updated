import fs from "fs/promises";
import path from "path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  LETTER_SECTIONS,
  findMarkers,
  needs,
  type LetterDetails,
  type LetterSections,
  type LetterVariant,
} from "@/lib/lor-letter";

/**
 * Fills LCB's official Word letterheads (templates/lor/*.docx).
 *
 * A .docx is a zip of XML files. Only word/document.xml and the file properties
 * are changed: header and signatory placeholders are filled where they stand,
 * and each body paragraph is rebuilt from the template's own paragraph and text
 * styles. Letterhead, footer, fonts and spacing are left as they are, and the
 * signature space stays empty.
 */

const TEMPLATE_FILES: Record<LetterVariant, string> = {
  A: "variant-a-classic.docx",
  B: "variant-b-modern.docx",
};

const DOCUMENT = "word/document.xml";
const PROPERTIES = "docProps/core.xml";
const SALUTATION = "TO WHOM IT MAY CONCERN,";
const SIGN_OFF = "Sincerely,";

type Files = Record<string, Uint8Array>;

async function openTemplate(variant: LetterVariant): Promise<{ files: Files; xml: string }> {
  const file = path.join(/*turbopackIgnore: true*/ process.cwd(), "templates", "lor", TEMPLATE_FILES[variant]);
  const files = unzipSync(new Uint8Array(await fs.readFile(file)));
  return { files, xml: strFromU8(files[DOCUMENT]) };
}

// ── XML helpers ──────────────────────────────────────────────────────────────

const PARAGRAPH = /<w:p[ >][\s\S]*?<\/w:p>/g;
const RUN = /<w:r[ >][\s\S]*?<\/w:r>/g;
const TEXT = /(<w:t(?: [^>]*)?>)([^<]*)(<\/w:t>)/g;

const unescapeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const escapeXml = (s: string) =>
  s
    // Characters XML 1.0 can't hold; one of these and Word refuses the file.
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const textOf = (xml: string) => unescapeXml([...xml.matchAll(TEXT)].map((m) => m[2]).join(""));

const styleOf = (run: string) => /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(run)?.[0] ?? "";

const makeRun = (style: string, text: string) =>
  `<w:r>${style}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;

// ── Reading the body ─────────────────────────────────────────────────────────

interface BodyParagraph {
  /** Paragraph settings: spacing, alignment. */
  settings: string;
  /** Variant B starts each paragraph with a bold heading, e.g. "Conclusion: ". */
  heading: string;
  /** Text without the heading. */
  text: string;
  plainStyle: string;
  nameStyle: string;
}

function readBody(xml: string): { start: number; end: number; paragraphs: BodyParagraph[] } {
  const all = [...xml.matchAll(PARAGRAPH)].map((m) => ({ xml: m[0], start: m.index, end: m.index + m[0].length }));
  const first = all.findIndex((p) => textOf(p.xml) === SALUTATION) + 1;
  const last = all.findIndex((p) => textOf(p.xml) === SIGN_OFF);
  const body = all.slice(first, last);
  if (first === 0 || body.length !== LETTER_SECTIONS.length) throw new Error("Unexpected letter template layout");

  const paragraphs = body.map(({ xml: p }): BodyParagraph => {
    const runs: string[] = p.match(RUN) ?? [];
    const placeholder = runs.find((r) => textOf(r).startsWith("["));
    const heading = runs.slice(0, 1).find((r) => /^[^[]+: $/.test(textOf(r))) ?? "";
    const plain = runs.find((r) => r !== heading && !textOf(r).startsWith("["));
    if (!plain || !placeholder) throw new Error("Unexpected letter template layout");
    return {
      settings: /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p)?.[0] ?? "",
      heading,
      text: textOf(p).slice(textOf(heading).length),
      plainStyle: styleOf(plain),
      nameStyle: styleOf(placeholder),
    };
  });
  return { start: body[0].start, end: body[body.length - 1].end, paragraphs };
}

// ── The template's own wording, with gaps marked ─────────────────────────────

const PRONOUNS = {
  he: { "he/she/they": "he", "his/her/their": "his", "himself/herself/themselves": "himself" },
  she: { "he/she/they": "she", "his/her/their": "her", "himself/herself/themselves": "herself" },
  they: { "he/she/they": "", "his/her/their": "their", "himself/herself/themselves": "themselves" },
} as const;

function fillToken(token: string, d: LetterDetails): string {
  const lower = token.toLowerCase();
  if (lower in PRONOUNS.he) {
    const name = d.shortName.trim() || d.candidateName.trim() || needs("candidate's name");
    // The template's verbs are singular ("communicates"), so "they" becomes the name.
    const word = PRONOUNS[d.pronouns][lower as keyof (typeof PRONOUNS)["he"]] || name;
    return /^[A-Z]/.test(token) ? word[0].toUpperCase() + word.slice(1) : word;
  }
  const known: [string, string, string][] = [
    ["candidate full name", d.candidateName, "candidate's full name"],
    ["candidate first name", d.shortName || d.candidateName, "candidate's name"],
    ["candidate role", d.candidateRole, "role in LCB"],
    ["period of association", d.period, "period with LCB, from LCB records"],
    ["recommender's designation", d.recommenderTitle, "signatory's title"],
    ["verified example 1", "", "a project or event they led, checked against LCB records"],
    ["verified example 2", "", "a second contribution, checked against LCB records"],
    ["describe responsibilities", "", "what they were responsible for"],
    ["describe scope", "", "what they were responsible for"],
    ["quantifiable result", "", "the result, with a source"],
    ["concrete outcome", "", "the result, with a source"],
    ["academic pursuits", d.purpose, "what the letter is for, such as graduate studies"],
  ];
  const match = known.find(([start]) => lower.startsWith(start));
  return match ? match[1].trim() || needs(match[2]) : needs(token);
}

/** LCB's standard letter text: known details filled in, the rest marked. */
export async function templateSections(variant: LetterVariant, details: LetterDetails): Promise<LetterSections> {
  const { paragraphs } = readBody((await openTemplate(variant)).xml);
  const sections = {} as LetterSections;
  LETTER_SECTIONS.forEach(({ key }, i) => {
    sections[key] = paragraphs[i].text.replace(/\[([^\]]+)\]/g, (_, token: string) => fillToken(token, details));
  });
  return sections;
}

// ── Building the file ────────────────────────────────────────────────────────

function buildParagraphs(p: BodyParagraph, text: string, name: string): string {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return lines
    .map((line, i) => {
      // The template prints the candidate's full name in its accent style.
      const runs = line
        .split(name)
        .flatMap((part, j) => [
          ...(j > 0 ? [makeRun(p.nameStyle, name)] : []),
          ...(part ? [makeRun(p.plainStyle, part)] : []),
        ])
        .join("");
      return `<w:p>${p.settings}${i === 0 ? p.heading : ""}${runs}</w:p>`;
    })
    .join("");
}

function headerValue(token: string, d: LetterDetails): string | null {
  const values: [string, string][] = [
    ["Date:", new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d.date.trim()}T00:00:00Z`))],
    ["LCB/LOR/", d.reference],
    ["CANDIDATE FULL NAME", d.candidateName],
    ["CANDIDATE ROLE", d.candidateRole],
    ["RECOMMENDER FULL NAME", d.recommenderName],
    ["Official Designation", d.recommenderTitle],
    ["recommender.email", d.recommenderEmail],
    ["linkedin.com/in/", d.recommenderLinkedin],
  ];
  return values.find(([start]) => token.startsWith(start))?.[1].trim() ?? null;
}

/**
 * The finished, unsigned letter as a Word file. Callers check letterIssues()
 * first; this still refuses to produce a file with a placeholder left in it.
 */
export async function buildLetterDocx(
  variant: LetterVariant,
  details: LetterDetails,
  sections: LetterSections
): Promise<Uint8Array<ArrayBuffer>> {
  const { files, xml } = await openTemplate(variant);
  const { start, end, paragraphs } = readBody(xml);
  const name = details.candidateName.trim();

  const fillHeader = (part: string) =>
    part.replace(TEXT, (_, open: string, text: string, close: string) => {
      const filled = unescapeXml(text).replace(/\[([^\]]+)\]/g, (all, token: string) => headerValue(token, details) ?? all);
      return open + escapeXml(filled) + close;
    });
  const body = LETTER_SECTIONS.map(({ key }, i) => buildParagraphs(paragraphs[i], sections[key], name)).join("");
  const document = fillHeader(xml.slice(0, start)) + body + fillHeader(xml.slice(end));

  const left = findMarkers(textOf(document));
  if (left.length > 0) throw new Error(`Letter still has placeholders: ${left.join(", ")}`);
  files[DOCUMENT] = strToU8(document);

  // The template's properties are its generator's defaults, dated 2013.
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  files[PROPERTIES] = strToU8(
    strFromU8(files[PROPERTIES])
      .replace("<dc:title/>", `<dc:title>${escapeXml(`Letter of Recommendation - ${name}`)}</dc:title>`)
      .replace(/<dc:creator>[^<]*</, "<dc:creator>LinkedIn Community Bangladesh<")
      .replace(/<dc:description>[^<]*</, "<dc:description><")
      .replace(/(<dcterms:(?:created|modified)[^>]*>)[^<]*</g, `$1${now}<`)
  );
  return new Uint8Array(zipSync(files, { level: 6 }));
}
