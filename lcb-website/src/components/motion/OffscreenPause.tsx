"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Pauses looping CSS animations (marquees, pulses, shimmers, network drift)
 * inside any <section> or <footer> that is off screen. Browsers keep ticking
 * those animations' style and paint work even when nobody can see them, which
 * is most of the main-thread cost of the homepage on mid-range phones.
 * The CSS half lives in globals.css under [data-offscreen].
 */
export function OffscreenPause() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) e.target.toggleAttribute("data-offscreen", !e.isIntersecting);
      },
      { rootMargin: "200px 0px" }
    );
    const els = document.querySelectorAll("section, footer");
    els.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      els.forEach((el) => el.removeAttribute("data-offscreen"));
    };
  }, [pathname]);

  return null;
}
