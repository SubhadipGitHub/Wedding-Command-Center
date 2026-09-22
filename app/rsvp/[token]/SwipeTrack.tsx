"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { prefersReducedMotion } from "./invitation";

// One frame you swipe through, shared by the ceremonies and the gallery.
//
// Native scroll-snap rather than a carousel library: the browser already does
// touch swiping, momentum and snapping better than any script can, it costs no
// bytes, and it keeps working with the keyboard, a trackpad and a screen
// reader. What this adds is the chrome around it — arrows, dots, ←/→ — and
// knowing which slide is showing, which an IntersectionObserver reads straight
// off the scroll position.

export default function SwipeTrack({
  count,
  label,
  initialIndex = 0,
  onIndexChange,
  renderSlide,
  slideLabel,
  renderDot,
  footer,
}: {
  count: number;
  /** What the carousel is, for screen readers: "Ceremonies", "Photos". */
  label: string;
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  renderSlide: (index: number, active: boolean) => React.ReactNode;
  /** Each slide's name, read out when it comes into view. */
  slideLabel?: (index: number) => string;
  /** Replace the plain dot; `active` is the slide showing. */
  renderDot?: (index: number, active: boolean) => React.ReactNode;
  /** Anything that belongs under the dots — a count, a shortcut. */
  footer?: React.ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(Math.min(initialIndex, Math.max(0, count - 1)));
  const onChangeRef = useRef(onIndexChange);
  onChangeRef.current = onIndexChange;

  const goTo = useCallback(
    (i: number, instant = false) => {
      const track = trackRef.current;
      const clamped = Math.max(0, Math.min(count - 1, i));
      const slide = slideRefs.current[clamped];
      if (!track || !slide) return;
      track.scrollTo({
        left: slide.offsetLeft - track.offsetLeft,
        behavior: instant || prefersReducedMotion() ? "auto" : "smooth",
      });
    },
    [count]
  );

  // Open on the slide asked for (the next ceremony, say) without an animated
  // swoosh across everything before it.
  useEffect(() => {
    if (initialIndex > 0) goTo(initialIndex, true);
    // Only when the starting slide itself changes — not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialIndex, count]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const i = slideRefs.current.indexOf(entry.target as HTMLDivElement);
          if (i >= 0) {
            setActive(i);
            onChangeRef.current?.(i);
          }
        }
      },
      { root: track, threshold: 0.6 }
    );
    slideRefs.current.slice(0, count).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [count]);

  function onKeyDown(e: React.KeyboardEvent) {
    // Only when the carousel itself has focus — never steal arrows from a
    // button or link inside a slide that wants them.
    if (e.target !== e.currentTarget) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goTo(active + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(active - 1);
    }
  }

  if (count === 0) return null;
  const single = count === 1;

  return (
    <div
      className="swipe"
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      tabIndex={single ? undefined : 0}
      onKeyDown={onKeyDown}
    >
      <div ref={trackRef} className="swipe-track">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            ref={(el) => {
              slideRefs.current[i] = el;
            }}
            className="swipe-slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}${slideLabel ? `: ${slideLabel(i)}` : ""}`}
          >
            {renderSlide(i, i === active)}
          </div>
        ))}
      </div>

      {!single && (
        <div className="swipe-controls">
          <button
            type="button"
            className="swipe-arrow btn-anim"
            onClick={() => goTo(active - 1)}
            disabled={active === 0}
            aria-label="Previous"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="swipe-dots">
            {Array.from({ length: count }, (_, i) => (
              <button
                key={i}
                type="button"
                className={`swipe-dot${i === active ? " is-active" : ""}${renderDot ? " swipe-dot--custom" : ""}`}
                onClick={() => goTo(i)}
                aria-label={`Go to ${slideLabel ? slideLabel(i) : `slide ${i + 1}`}`}
                aria-current={i === active ? "true" : undefined}
              >
                {renderDot ? renderDot(i, i === active) : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="swipe-arrow btn-anim"
            onClick={() => goTo(active + 1)}
            disabled={active === count - 1}
            aria-label="Next"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
      {footer}
    </div>
  );
}
