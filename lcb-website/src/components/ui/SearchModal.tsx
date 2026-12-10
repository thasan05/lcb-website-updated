"use client";

import { useEffect, useId, useMemo, useRef, useState, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Search, X, Users, Newspaper, Calendar, Compass, ArrowUpRight, PenLine, BookOpen } from "lucide-react";
import { useLenis } from "@/components/motion/SmoothScroll";
import type { SearchEntry, SearchKind } from "./search-index";

type IndexModule = typeof import("./search-index");

// The index (full team roster, events, news) loads on first open or on
// hover/focus of the trigger, not with the page.
let indexPromise: Promise<IndexModule> | null = null;
function loadIndex(): Promise<IndexModule> {
  indexPromise ??= import("./search-index");
  return indexPromise;
}

let remotePromise: Promise<SearchEntry[]> | null = null;
function loadRemote(mod: IndexModule): Promise<SearchEntry[]> {
  remotePromise ??= mod.loadRemoteEntries();
  return remotePromise;
}

const ICONS: Record<SearchKind, React.ReactNode> = {
  page:    <ArrowUpRight className="h-3.5 w-3.5" />,
  section: <Compass className="h-3.5 w-3.5" />,
  member:  <Users className="h-3.5 w-3.5" />,
  event:   <Calendar className="h-3.5 w-3.5" />,
  news:    <Newspaper className="h-3.5 w-3.5" />,
  article: <PenLine className="h-3.5 w-3.5" />,
  magazine: <BookOpen className="h-3.5 w-3.5" />,
};

const SUGGESTIONS = ["Events", "Campus Lead", "Magazine", "LOR", "Newsroom"];

export function SearchModal() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState(0);
  const [mod, setMod] = useState<IndexModule | null>(null);
  const [isMac, setIsMac] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { scrollTo } = useLenis();
  const listId = useId();

  const [remote, setRemote] = useState<SearchEntry[]>([]);
  const fullIndex = useMemo(() => (mod ? [...mod.getSearchIndex(), ...remote] : []), [mod, remote]);
  const results: SearchEntry[] = mod ? mod.searchIndex(fullIndex, q) : [];

  const prefetch = useCallback(() => {
    loadIndex()
      .then((m) => {
        setMod(m);
        return loadRemote(m).then(setRemote);
      })
      .catch(() => { indexPromise = null; });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setSelected(0);
    // Drop a ?q= deep link so a reload doesn't reopen the modal.
    const url = new URL(window.location.href);
    if (url.searchParams.has("q")) {
      url.searchParams.delete("q");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const go = useCallback((href: string) => {
    close();
    if (href.startsWith("#")) {
      if (pathname === "/") {
        const el = document.querySelector<HTMLElement>(href);
        if (el) {
          scrollTo(el, { offset: -70, duration: 1.3 });
          history.pushState(null, "", href);
        }
      } else {
        router.push("/" + href);
      }
    } else if (/^https?:\/\//.test(href)) {
      window.location.assign(href);
    } else {
      router.push(href);
    }
  }, [close, pathname, router, scrollTo]);

  // ⌘K / Ctrl+K toggles, "/" opens (when not typing), Escape closes.
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if (!typing) {
          e.preventDefault();
          setOpen(true);
        }
        return;
      }
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [close]);

  // Deep link: /?q=term opens the modal with the query filled in. This is the
  // target of the WebSite SearchAction in the homepage JSON-LD.
  useEffect(() => {
    const term = new URLSearchParams(window.location.search).get("q");
    if (term && term.trim()) {
      setQ(term.slice(0, 100));
      setOpen(true);
    }
  }, []);

  // Load the index, focus the input, and hand focus back to the trigger on close.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      prefetch();
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      wasOpen.current = true;
      return () => clearTimeout(t);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, [open, prefetch]);

  // Keep the highlighted option in view while arrowing through a long list.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && results[selected]) {
      e.preventDefault();
      go(results[selected].href);
    }
  };

  // Keep Tab focus cycling inside the dialog while it is open.
  const trapFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const nodes = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>("input, button:not([disabled])")
    );
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <>
      {/* Trigger button — shown in Navbar */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        onMouseEnter={prefetch}
        onFocus={prefetch}
        aria-haspopup="dialog"
        aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
        className="group flex items-center gap-2 rounded-full border border-white/[0.10] bg-white/[0.04] px-3 py-1.5 text-xs text-white/60 backdrop-blur transition-all hover:border-white/[0.18] hover:text-white/70 focus-ring"
      >
        <Search className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only sm:not-sr-only">Search</span>
        <kbd aria-hidden className="hidden rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] sm:inline" suppressHydrationWarning>
          {isMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              key="search-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[9990] bg-ink-100/80 backdrop-blur-md"
              onClick={close}
              aria-hidden
            />

            {/* Modal */}
            <motion.div
              key="search-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Search the site"
              initial={{ opacity: 0, scale: 0.96, y: -16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-x-4 top-[10vh] z-[9991] mx-auto max-w-xl overflow-hidden rounded-2xl border border-white/[0.12] bg-[#080d24]/95 shadow-2xl backdrop-blur-2xl"
              data-lenis-prevent
              onKeyDown={trapFocus}
            >
              {/* Search input */}
              <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-white/60" aria-hidden />
                <input
                  ref={inputRef}
                  type="search"
                  role="combobox"
                  aria-expanded={results.length > 0}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={results[selected] ? optionId(selected) : undefined}
                  aria-label="Search team, events, news and pages"
                  value={q}
                  onChange={(e) => { setQ(e.target.value); setSelected(0); }}
                  onKeyDown={onKey}
                  placeholder="Search team, events, news…"
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 outline-none [&::-webkit-search-cancel-button]:hidden"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => { setQ(""); inputRef.current?.focus(); }}
                    aria-label="Clear search"
                    className="text-white/55 hover:text-white/70"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={close}
                  className="rounded border border-white/[0.08] px-1.5 py-0.5 text-[10px] text-white/55 hover:text-white/80"
                  aria-label="Close search"
                >
                  ESC
                </button>
              </div>

              {/* Results */}
              {results.length > 0 ? (
                <ul ref={listRef} id={listId} role="listbox" aria-label="Search results" className="max-h-72 overflow-y-auto overscroll-contain py-2">
                  {results.map((r, i) => (
                    <li
                      key={r.id}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === selected}
                      data-index={i}
                    >
                      <a
                        href={r.href.startsWith("#") && pathname !== "/" ? "/" + r.href : r.href}
                        tabIndex={-1}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                          e.preventDefault();
                          go(r.href);
                        }}
                        onMouseEnter={() => setSelected(i)}
                        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
                          i === selected ? "bg-brand-500/20" : "hover:bg-white/[0.04]"
                        }`}
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-white/50" aria-hidden>
                          {ICONS[r.kind]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-white/90">{r.title}</p>
                          <p className="truncate text-xs text-white/60">{r.subtitle}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] uppercase tracking-wide text-white/55">
                          {r.section}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : q.trim() && mod ? (
                <div className="py-10 text-center text-sm text-white/55" role="status">
                  No results for &ldquo;{q}&rdquo;
                </div>
              ) : q.trim() ? (
                <div className="py-10 text-center text-sm text-white/55" role="status">Loading…</div>
              ) : (
                <div className="px-4 py-6">
                  <p className="mb-3 text-center text-sm text-white/55">Type to search team members, events, news and pages</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => { setQ(s); setSelected(0); inputRef.current?.focus(); }}
                        className="rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1 text-xs text-white/65 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer hint */}
              <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2">
                <div className="flex items-center gap-3 text-[10px] text-white/50" aria-hidden>
                  <span><kbd className="rounded bg-white/[0.06] px-1">↑↓</kbd> navigate</span>
                  <span><kbd className="rounded bg-white/[0.06] px-1">↵</kbd> go</span>
                </div>
                <span className="text-[10px] text-white/50" role="status" aria-live="polite">
                  {q.trim() ? `${results.length} result${results.length === 1 ? "" : "s"}` : ""}
                </span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
