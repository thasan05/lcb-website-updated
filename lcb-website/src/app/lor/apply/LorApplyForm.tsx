"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileText } from "lucide-react";
import type { LorConfig } from "@/content/lor";

const DRAFT_KEY = "lcb:lor-draft";
/** Matches MAX_FIELD_CHARS in /api/lor/submit. */
const MAX_FIELD_CHARS = 2000;

// Browser autofill and mobile keyboard hints for the default question ids.
// Questions an admin adds with other ids fall back to a plain text input.
const FIELD_HINTS: Record<string, { type?: string; autoComplete?: string; inputMode?: "email" | "tel" | "text" }> = {
  "full-name":  { autoComplete: "name" },
  email:        { type: "email", autoComplete: "email", inputMode: "email" },
  phone:        { type: "tel", autoComplete: "tel", inputMode: "tel" },
  university:   { autoComplete: "organization" },
};

interface Props {
  config: LorConfig;
}

export function LorApplyForm({ config }: Props) {
  const [answers,    setAnswers]    = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted,  setSubmitted]  = useState(false);
  const [error,      setError]      = useState("");
  const [restored,   setRestored]   = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  // Keep a local draft so a refresh or a dropped connection doesn't wipe long
  // answers. Cleared once the application is submitted.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as unknown;
      if (draft && typeof draft === "object" && !Array.isArray(draft)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(draft as Record<string, unknown>)) {
          if (typeof v === "string") clean[k] = v.slice(0, MAX_FIELD_CHARS);
        }
        if (Object.values(clean).some((v) => v.trim())) {
          setAnswers(clean);
          setRestored(true);
        }
      }
    } catch { /* storage unavailable or corrupt: start empty */ }
  }, []);

  useEffect(() => {
    if (submitted) return;
    const t = setTimeout(() => {
      try {
        if (Object.values(answers).some((v) => v.trim())) localStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
      } catch { /* quota or private mode */ }
    }, 400);
    return () => clearTimeout(t);
  }, [answers, submitted]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    setAnswers({});
    setRestored(false);
  }

  if (!config.open) {
    return (
      <main id="main-content" className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04]">
            <FileText className="h-7 w-7 text-white/55" />
          </div>
          <h2 className="text-xl font-bold text-white">Applications Closed</h2>
          <p className="mt-2 text-sm text-white/50">{config.closedMessage}</p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/[0.08] px-5 py-2.5 text-sm text-white/60 transition hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to site
          </Link>
        </div>
      </main>
    );
  }

  if (submitted) {
    return (
      <main id="main-content" className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/[0.08]">
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-white">Application Submitted!</h2>
          <p className="mt-2 max-w-sm text-sm text-white/50">
            Your LOR application has been received. We will review it and get back to you
            within 7–14 business days.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/[0.08] px-5 py-2.5 text-sm text-white/60 transition hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to site
          </Link>
        </div>
      </main>
    );
  }

  const sorted = [...config.questions].sort((a, b) => a.order - b.order);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/lor/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          data.error ??
            (res.status === 429
              ? "Too many attempts. Please wait a few minutes and try again."
              : "Submission failed. Please try again; your answers are saved on this device.")
        );
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Couldn't reach the server. Check your connection and try again; your answers are saved on this device."
          : (err as Error).message
      );
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    "w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-white/45 outline-none transition focus:border-[#4F9CEB]/40 focus:bg-white/[0.06]";
  const labelCls = "block text-xs font-medium uppercase tracking-wider text-white/60 mb-1.5";

  return (
    <main id="main-content" className="min-h-screen px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        {/* Back link */}
        <Link
          href="/"
          className="mb-8 inline-flex min-h-6 items-center gap-1.5 text-sm text-white/60 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to site
        </Link>

        {/* Header */}
        <div className="mb-8 flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/[0.08]">
            <FileText className="h-5 w-5 text-amber-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">LOR Application</h1>
            <p className="mt-1 text-sm text-white/60">
              LinkedIn Community Bangladesh — Letter of Recommendation
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className="rounded-xl border border-red-500/20 bg-red-500/[0.08] px-4 py-3 text-sm text-red-300 outline-none"
            >
              {error}
            </div>
          )}
          {restored && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#4F9CEB]/20 bg-[#4F9CEB]/[0.06] px-4 py-2.5 text-xs text-white/70" role="status">
              <span>We restored the draft you started on this device.</span>
              <button type="button" onClick={clearDraft} className="shrink-0 font-medium text-[#7BB8F0] hover:text-white">
                Start over
              </button>
            </div>
          )}

          {sorted.map((q) => {
            const fieldId = `lor-${q.id}`;
            return (
            <div key={q.id}>
              <label className={labelCls} htmlFor={q.type === "radio" ? undefined : fieldId}>
                {q.label}
                {q.required && <span className="ml-1 text-red-400/70">*</span>}
              </label>

              {q.type === "textarea" ? (
                <>
                  <textarea
                    id={fieldId}
                    className={inputCls + " resize-y min-h-[7rem]"}
                    rows={4}
                    placeholder={q.placeholder}
                    required={q.required}
                    maxLength={MAX_FIELD_CHARS}
                    aria-describedby={`${fieldId}-count`}
                    value={answers[q.id] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                  />
                  <p id={`${fieldId}-count`} className="mt-1 text-right text-[11px] text-white/40">
                    {(answers[q.id] ?? "").length.toLocaleString()} / {MAX_FIELD_CHARS.toLocaleString()}
                  </p>
                </>
              ) : q.type === "select" ? (
                <select
                  id={fieldId}
                  className={inputCls}
                  required={q.required}
                  value={answers[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                >
                  <option value="">Select…</option>
                  {(q.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : q.type === "radio" ? (
                <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-legend`}>
                  <span id={`${fieldId}-legend`} className="sr-only">{q.label}</span>
                  {(q.options ?? []).map((opt) => (
                    <label key={opt} className="flex cursor-pointer items-center gap-2.5">
                      <input
                        type="radio"
                        name={q.id}
                        value={opt}
                        required={q.required}
                        checked={answers[q.id] === opt}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                        }
                        className="accent-[#4F9CEB]"
                      />
                      <span className="text-sm text-white/70">{opt}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <input
                  id={fieldId}
                  type={FIELD_HINTS[q.id]?.type ?? "text"}
                  autoComplete={FIELD_HINTS[q.id]?.autoComplete}
                  inputMode={FIELD_HINTS[q.id]?.inputMode}
                  className={inputCls}
                  placeholder={q.placeholder}
                  required={q.required}
                  maxLength={MAX_FIELD_CHARS}
                  value={answers[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                  }
                />
              )}
            </div>
            );
          })}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0a66c2] py-3.5 text-sm font-bold text-white transition hover:bg-[#0958a8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Submitting…" : "Submit Application"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
