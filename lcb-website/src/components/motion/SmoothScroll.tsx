"use client";

import { useEffect, useRef, useState, useCallback, createContext, useContext, ReactNode } from "react";
import Lenis from "lenis";

type LenisContextType = {
  lenis: Lenis | null;
  scrollTo: (target: string | number | HTMLElement, options?: { offset?: number; duration?: number }) => void;
};

const LenisContext = createContext<LenisContextType>({
  lenis: null,
  scrollTo: () => {},
});

export function useLenis() {
  return useContext(LenisContext);
}

/** Native fallback for touch devices and reduced motion, honouring the same offset. */
function nativeScrollTo(target: string | number | HTMLElement, offset: number) {
  const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : typeof target === "number" ? null : target;
  if (typeof target !== "number" && !el) return;
  const top = typeof target === "number" ? target : el!.getBoundingClientRect().top + window.scrollY + offset;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
}

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  const scrollTo = useCallback((target: string | number | HTMLElement, options?: { offset?: number; duration?: number }) => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, {
        offset: options?.offset ?? -70,
        duration: options?.duration ?? 1.3,
      });
    } else {
      nativeScrollTo(target, typeof target === "number" ? 0 : options?.offset ?? -70);
    }
  }, []);

  // In-page anchor links (#story, #events, …) land below the fixed navbar
  // whether or not Lenis is running.
  useEffect(() => {
    const handleAnchorClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      const href = anchor?.getAttribute("href");
      // The skip link stays native so keyboard focus moves into <main>.
      if (!href || !href.startsWith("#") || href.length < 2 || href === "#main-content") return;
      const elem = document.querySelector<HTMLElement>(href);
      if (!elem) return;
      e.preventDefault();
      scrollTo(elem, { offset: -70, duration: 1.4 });
      history.pushState(null, "", href);
    };
    document.addEventListener("click", handleAnchorClick, { capture: true });
    return () => document.removeEventListener("click", handleAnchorClick, { capture: true });
  }, [scrollTo]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Lenis only smooths wheel input, so touch screens gain nothing from it,
    // while its never-ending rAF loop kept phones rendering frames even when idle.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    // Initialize Lenis with Apple-signature inertia curve
    const instance = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), // Apple exponential glide
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      wheelMultiplier: 1.05,
      touchMultiplier: 1.4,
      infinite: false,
    });

    lenisRef.current = instance;
    setLenis(instance);

    let rafId: number;
    function raf(time: number) {
      instance.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      instance.destroy();
      lenisRef.current = null;
      setLenis(null);
    };
  }, []);

  return (
    <LenisContext.Provider value={{ lenis, scrollTo }}>
      {children}
    </LenisContext.Provider>
  );
}
