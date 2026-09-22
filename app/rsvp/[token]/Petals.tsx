"use client";

import React, { useEffect, useState } from "react";

// Marigold and rose petals drifting down over the hero, with a little gold
// dust. CSS-animated on transform and opacity only, so it composites off the
// main thread; paused while the tab is hidden and absent entirely for anyone
// who has asked their device for less motion (see .petal in globals.css).
//
// The positions and timings are fixed per index rather than random, so the
// same petals fall the same way on every render and nothing jumps when React
// re-renders the hero.

const PETALS = Array.from({ length: 12 }, (_, i) => {
  const kind = i % 3 === 0 ? "rose" : i % 5 === 0 ? "dust" : "marigold";
  return {
    kind,
    left: (i * 37 + 11) % 100,
    delay: -((i * 1.7) % 11),
    duration: 9 + ((i * 2.3) % 6),
    drift: ((i % 4) - 1.5) * 26,
    size: kind === "dust" ? 5 : 11 + ((i * 3) % 7),
    spin: i % 2 === 0 ? 1 : -1,
  };
});

function Shape({ kind }: { kind: string }) {
  if (kind === "dust") {
    return <circle cx="5" cy="5" r="2.4" fill="var(--color-gold-leaf)" />;
  }
  if (kind === "rose") {
    // A rounded heart-ish petal, darker at the base.
    return (
      <path
        d="M10 18 C3 13 1 7 5 3.5 C7.5 1.5 9.5 2.5 10 4.5 C10.5 2.5 12.5 1.5 15 3.5 C19 7 17 13 10 18 Z"
        fill="var(--color-primary-light)"
        opacity="0.9"
      />
    );
  }
  // A marigold petal: a narrow ruffled teardrop.
  return (
    <path
      d="M10 1 C14 5 15.5 10 13.5 15 C12.5 17.5 7.5 17.5 6.5 15 C4.5 10 6 5 10 1 Z"
      fill="var(--color-accent)"
      opacity="0.92"
    />
  );
}

export default function Petals({ active = true }: { active?: boolean }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (!active) return null;

  return (
    <div className={`petals${hidden ? " is-paused" : ""}`} aria-hidden>
      {PETALS.map((p, i) => (
        <span
          key={i}
          className="petal"
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.size,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              ["--petal-drift" as any]: `${p.drift}px`,
              ["--petal-spin" as any]: `${p.spin * 540}deg`,
            } as React.CSSProperties
          }
        >
          <svg viewBox={p.kind === "dust" ? "0 0 10 10" : "0 0 20 20"} width="100%" height="100%">
            <Shape kind={p.kind} />
          </svg>
        </span>
      ))}
    </div>
  );
}
