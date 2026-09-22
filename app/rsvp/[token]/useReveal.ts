"use client";

import { useLayoutEffect } from "react";

// Sections of the invitation fade up as they scroll into view. Anything with
// the `.reveal` class under `root` is watched once and marked `.is-visible`
// when a fifth of it is on screen; the CSS does the rest, and shows it without
// motion for anyone who asked for less. Re-run whenever `key` changes, so
// sections that appear later (a reply sent, the quiz loaded) are picked up.
//
// Nothing is hidden until this has run: the root only gets `reveal-ready`
// here, before the browser paints, so a page whose script never runs still
// shows every section.
export function useReveal(root: React.RefObject<HTMLElement | null>, key: unknown) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    el.classList.add("reveal-ready");
    const targets = Array.from(el.querySelectorAll<HTMLElement>(".reveal:not(.is-visible)"));
    if (targets.length === 0) return;
    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((t) => t.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -5% 0px" }
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [root, key]);
}
