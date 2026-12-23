"use client";

import { useEffect, useState } from "react";
import type { LorLetterEvent, LorQuestion, LorSubmission } from "@/content/lor";
import { errorFromResponse } from "@/lib/admin-error";
import {
  DETAIL_LIMITS,
  LETTER_SECTIONS,
  LETTER_VARIANTS,
  MAX_ADMIN_NAME_CHARS,
  MAX_SECTION_CHARS,
  applicantAnswers,
  letterIssues,
  type ApplicantClaim,
  type LetterDetails,
  type LetterSections,
  type LetterVariant,
} from "@/lib/lor-letter";
import { btnCls, ghostCls, inputCls, labelCls } from "./styles";

type Draft = { sections: LetterSections; claims: ApplicantClaim[]; model: string };
type Status = { enabled: boolean; remaining: number };

/** Today in Dhaka, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

function startingDetails(answers: Record<string, string>): LetterDetails {
  return {
    candidateName: (answers["full-name"] ?? "").trim().slice(0, DETAIL_LIMITS.candidateName),
    candidateRole: (answers["role-in-lcb"] ?? "").trim().slice(0, DETAIL_LIMITS.candidateRole),
    shortName: "",
    pronouns: "they",
    period: "",
    relationship: "",
    purpose: "",
    confirmedFacts: "",
    recommenderName: "",
    recommenderTitle: "",
    recommenderEmail: "",
    recommenderLinkedin: "",
    reference: "",
    date: today(),
  };
}

function describe(e: LorLetterEvent) {
  const when = new Date(e.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const how = e.source === "template" ? "from the template" : `with ${e.source}`;
  return `${when}: ${e.by} ${e.action} a letter ${how}${e.reference ? ` (${e.reference})` : ""}`;
}

export function LetterPanel({ submission, questions }: { submission: LorSubmission; questions: LorQuestion[] }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [by, setBy] = useState("");
  const [variant, setVariant] = useState<LetterVariant>("A");
  const [details, setDetails] = useState(() => startingDetails(submission.answers));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState<"" | "ai" | "template" | "docx">("");
  const [error, setError] = useState("");
  /** Something was typed or drafted since the last download. */
  const [unsaved, setUnsaved] = useState(false);

  // The text is never stored, so closing the tab would lose it without a word.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  useEffect(() => {
    if (!open) return;
    fetch("/api/admin/lor/letter")
      .then((r) => (r.ok ? r.json() : null))
      .then((s: Status | null) => setStatus(s ?? { enabled: false, remaining: 0 }))
      .catch(() => setStatus({ enabled: false, remaining: 0 }));
  }, [open]);

  const history = submission.letters ?? [];

  if (!open) {
    return (
      <div className="border-t border-white/[0.06] pt-4">
        <button type="button" onClick={() => setOpen(true)} className={btnCls}>Draft letter</button>
        {history.length > 0 && <p className="mt-2 text-xs text-white/40">{describe(history[history.length - 1])}</p>}
      </div>
    );
  }

  const set = (key: keyof LetterDetails, value: string) => {
    setDetails((d) => ({ ...d, [key]: value }));
    setVerified(false);
    setUnsaved(true);
  };

  function field(
    key: keyof LetterDetails,
    label: string,
    opts: { type?: string; placeholder?: string; note?: string } = {}
  ) {
    const id = `letter-${submission.id}-${key}`;
    return (
      <div>
        <label htmlFor={id} className={labelCls}>{label}</label>
        <input id={id} type={opts.type ?? "text"} className={inputCls} placeholder={opts.placeholder}
          maxLength={DETAIL_LIMITS[key]} value={details[key]} onChange={(e) => set(key, e.target.value)} />
        {opts.note && <p className="mt-1 text-xs text-amber-300/80">{opts.note}</p>}
      </div>
    );
  }

  async function send(url: string, body: object): Promise<Response> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: submission.id, by, variant, details, ...body }),
    });
    if (!res.ok) throw new Error(await errorFromResponse(res, "Something went wrong. Try again."));
    return res;
  }

  async function write(mode: "ai" | "template") {
    if (draft && !confirm("Replace the current letter text? Your edits will be lost.")) return;
    setBusy(mode); setError("");
    try {
      const next = (await (await send("/api/admin/lor/letter", { mode })).json()) as Draft;
      setDraft(next);
      setVerified(false);
      setUnsaved(true);
      if (mode === "ai") setStatus((s) => s && { ...s, remaining: Math.max(0, s.remaining - 1) });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(""); }
  }

  async function download() {
    if (!draft) return;
    setBusy("docx"); setError("");
    try {
      const res = await send("/api/admin/lor/letter/docx", {
        sections: draft.sections,
        source: draft.model,
        verified,
      });
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "LCB-LOR.docx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setUnsaved(false);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(""); }
  }

  const issues = draft ? letterIssues(details, draft.sections) : [];
  const claimed = applicantAnswers(submission, questions);
  const needsName = by.trim() === "";
  const roleIsClaim = details.candidateRole !== "" && claimed.some((c) => c.answer === details.candidateRole.trim());

  return (
    <div className="space-y-5 border-t border-white/[0.06] pt-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">Recommendation letter</h3>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-white/50 hover:text-white">Hide</button>
      </div>

      <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4">
        <p className="text-sm font-semibold text-amber-300">Claimed by applicant, please verify</p>
        <dl className="mt-2 space-y-2">
          {claimed.map((c) => (
            <div key={c.question}>
              <dt className="text-xs text-white/40">{c.question}</dt>
              <dd className="whitespace-pre-wrap text-sm text-white/75">{c.answer}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {field("candidateName", "Candidate's full name")}
        {field("candidateRole", "Role in LCB", roleIsClaim ? { note: "Claimed by applicant, please verify" } : {})}
        {field("shortName", "Name used after the first mention", { placeholder: "Leave empty to use the full name" })}
        <div>
          <label htmlFor={`letter-${submission.id}-pronouns`} className={labelCls}>Pronouns</label>
          <select id={`letter-${submission.id}-pronouns`} className={inputCls} value={details.pronouns}
            onChange={(e) => set("pronouns", e.target.value)}>
            <option value="they">They / them</option>
            <option value="he">He / him</option>
            <option value="she">She / her</option>
          </select>
        </div>
        {field("period", "Period with LCB, from your records", { placeholder: "Month YYYY to Month YYYY" })}
        {field("purpose", "What the letter is for", { placeholder: "e.g. graduate studies" })}
      </div>
      {field("relationship", "How the signatory knows them", { placeholder: "e.g. supervised their campus team" })}
      <div>
        <label htmlFor={`letter-${submission.id}-facts`} className={labelCls}>Facts LCB has confirmed</label>
        <textarea id={`letter-${submission.id}-facts`} className={inputCls + " resize-y"} rows={4}
          maxLength={DETAIL_LIMITS.confirmedFacts} value={details.confirmedFacts}
          placeholder="Events, duties and results you have checked, one per line"
          onChange={(e) => set("confirmedFacts", e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {field("recommenderName", "Signatory's name")}
        {field("recommenderTitle", "Signatory's title")}
        {field("recommenderEmail", "Signatory's email", { type: "email" })}
        {field("recommenderLinkedin", "Signatory's LinkedIn", { placeholder: "linkedin.com/in/…" })}
        {field("reference", "Reference number", { placeholder: "LCB/LOR/2026/0001" })}
        {field("date", "Date of issue", { type: "date" })}
        <div>
          <label htmlFor={`letter-${submission.id}-variant`} className={labelCls}>Letterhead</label>
          <select id={`letter-${submission.id}-variant`} className={inputCls} value={variant}
            onChange={(e) => setVariant(e.target.value as LetterVariant)}>
            {Object.entries(LETTER_VARIANTS).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`letter-${submission.id}-by`} className={labelCls}>Your name, for the record</label>
          <input id={`letter-${submission.id}-by`} className={inputCls} maxLength={MAX_ADMIN_NAME_CHARS}
            value={by} onChange={(e) => setBy(e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {status?.enabled && (
          <button type="button" onClick={() => write("ai")} className={btnCls}
            disabled={busy !== "" || needsName || status.remaining === 0}>
            {busy === "ai" ? "Drafting… up to a minute or two" : "Draft with Claude"}
          </button>
        )}
        <button type="button" onClick={() => write("template")} disabled={busy !== "" || needsName}
          className={(status?.enabled ? ghostCls : btnCls) + " disabled:opacity-50"}>
          {busy === "template" ? "Loading…" : "Use the template letter"}
        </button>
        <span className="text-xs text-white/40">
          {needsName ? "Enter your name first." : status?.enabled ? `${status.remaining} Claude drafts left this month.` : ""}
        </span>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-4 py-3 text-sm text-red-300">{error}</p>}

      {draft && (
        <div className="space-y-4">
          {draft.claims.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4">
              <p className="text-sm font-semibold text-amber-300">
                In this draft, claimed by applicant, please verify
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/75">
                {draft.claims.map((c, i) => (
                  <li key={i}>{c.statement} <span className="text-white/40">({c.source})</span></li>
                ))}
              </ul>
            </div>
          )}

          {LETTER_SECTIONS.map(({ key, title, hint }) => (
            <div key={key}>
              <label htmlFor={`letter-${submission.id}-s-${key}`} className={labelCls}>{title}</label>
              <textarea id={`letter-${submission.id}-s-${key}`} className={inputCls + " resize-y"} rows={6}
                maxLength={MAX_SECTION_CHARS} placeholder={hint} value={draft.sections[key]}
                onChange={(e) => {
                  const value = e.target.value;
                  setDraft((d) => d && { ...d, sections: { ...d.sections, [key]: value } });
                  setVerified(false);
                  setUnsaved(true);
                }} />
            </div>
          ))}

          {issues.length > 0 && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
              <p className="text-sm font-semibold text-white">Before you can download</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/60">
                {issues.map((issue, i) => <li key={i}>{issue}</li>)}
              </ul>
            </div>
          )}

          <label className="flex items-start gap-2.5 text-sm text-white/70">
            <input type="checkbox" className="mt-0.5 accent-[#4F9CEB]" checked={verified}
              onChange={(e) => setVerified(e.target.checked)} />
            I have read the whole letter and checked every claim in it against LCB records.
          </label>
          <button type="button" onClick={download} className={btnCls}
            disabled={busy !== "" || needsName || !verified || issues.length > 0}>
            {busy === "docx" ? "Preparing…" : "Download Word file"}
          </button>
          <p className="text-xs text-white/40">
            The file is unsigned and this page doesn&apos;t save the text, so download it before you leave.
          </p>
        </div>
      )}

      {history.length > 0 && (
        <ul className="space-y-1 text-xs text-white/40">
          {history.map((e, i) => <li key={i}>{describe(e)}</li>)}
        </ul>
      )}
    </div>
  );
}
