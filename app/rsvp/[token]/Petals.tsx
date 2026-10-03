"use client";

import React, { useEffect, useState } from "react";

// Marigold and rose petals drifting down over the hero, with white
// rajanigandha (tuberose) petals, the odd mango leaf, grains of rice — what
// gets thrown at a Bengali wedding — and a little gold dust. CSS-animated on transform and opacity only, so it composites off the
// main thread; paused while the tab is hidden and absent entirely for anyone
// who has asked their device for less motion (see .petal in globals.css).
//
// The positions and timings are fixed per index rather than random, so the
// same petals fall the same way on every render and nothing jumps when React
// re-renders the hero.

// The first eight are the ones a small phone keeps (see .petal in
// globals.css), so they carry one of each kind.
const KINDS = [
  "marigold",
  "rose",
  "tuberose",
  "marigold",
  "leaf",
  "rice",
  "marigold",
  "dust",
  "rose",
  "tuberose",
  "marigold",
  "rice",
  "leaf",
  "marigold",
] as const;

const PETALS = KINDS.map((kind, i) => ({
  kind,
  left: (i * 37 + 11) % 100,
  delay: -((i * 1.7) % 11),
  duration: 9 + ((i * 2.3) % 6),
  drift: ((i % 4) - 1.5) * 26,
  size: kind === "dust" ? 5 : kind === "rice" ? 7 : 11 + ((i * 3) % 7),
  spin: i % 2 === 0 ? 1 : -1,
}));

function Shape({ kind }: { kind: string }) {
  if (kind === "dust") {
    return <circle cx="5" cy="5" r="2.4" fill="var(--color-gold-leaf)" />;
  }
  if (kind === "rice") {
    return <ellipse cx="5" cy="5" rx="1.5" ry="3.6" fill="var(--shola)" />;
  }
  if (kind === "tuberose") {
    // A long, narrow white petal with a hairline edge so it reads on a pale photo.
    return (
      <path
        d="M10 1 C13.5 6 14 12 10 19 C6 12 6.5 6 10 1 Z"
        fill="var(--shola)"
        stroke="var(--shola-shadow)"
        strokeWidth="0.6"
      />
    );
  }
  if (kind === "leaf") {
    return (
      <>
        <path d="M10 1 C15.5 6 15.5 13 10 19 C4.5 13 4.5 6 10 1 Z" fill="var(--leaf)" />
        <path d="M10 3 L10 17" stroke="var(--leaf-deep)" strokeWidth="0.8" />
      </>
    );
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

// A burst is the same petals thrown once, quickly, down the whole screen —
// as the opening scroll unrolls — and then gone.
const BURST = KINDS.map((_, i) => ({
  delay: (i * 0.29) % 1.5,
  duration: 3.4 + ((i * 0.53) % 1.8),
}));

// Whole marigold heads in a burst, painted (--art-obj-marigold). Heavier than
// petals: they fall straighter and turn slower.
const HEADS = Array.from({ length: 6 }, (_, i) => ({
  left: (i * 19 + 6) % 96,
  delay: 0.15 + ((i * 0.37) % 1.2),
  duration: 2.8 + ((i * 0.41) % 1),
  size: 24 + ((i * 5) % 12),
  drift: ((i % 3) - 1) * 18,
  spin: i % 2 ? 200 : -200,
}));

export default function Petals({
  active = true,
  burst = false,
  heads = false,
}: {
  active?: boolean;
  /** Fall once over the whole screen instead of drifting forever. */
  burst?: boolean;
  /** In a burst, throw a few whole marigold heads too. */
  heads?: boolean;
}) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (!active) return null;

  return (
    <div className={`petals${burst ? " is-burst" : ""}${hidden ? " is-paused" : ""}`} aria-hidden>
      {PETALS.map((p, i) => (
        <span
          key={i}
          className="petal"
          style={
            {
              left: `${p.left}%`,
              width: p.size * (burst ? 1.3 : 1),
              height: p.size * (burst ? 1.3 : 1),
              animationDelay: `${burst ? BURST[i].delay : p.delay}s`,
              animationDuration: `${burst ? BURST[i].duration : p.duration}s`,
              ["--petal-drift" as any]: `${p.drift}px`,
              ["--petal-spin" as any]: `${p.spin * 540}deg`,
            } as React.CSSProperties
          }
        >
          <svg viewBox={p.kind === "dust" || p.kind === "rice" ? "0 0 10 10" : "0 0 20 20"} width="100%" height="100%">
            <Shape kind={p.kind} />
          </svg>
        </span>
      ))}
      {burst &&
        heads &&
        HEADS.map((h, i) => (
          <span
            key={`head-${i}`}
            className="petal petal--head"
            style={
              {
                left: `${h.left}%`,
                width: h.size,
                height: h.size,
                animationDelay: `${h.delay}s`,
                animationDuration: `${h.duration}s`,
                ["--petal-drift" as any]: `${h.drift}px`,
                ["--petal-spin" as any]: `${h.spin}deg`,
              } as React.CSSProperties
            }
          />
        ))}
    </div>
  );
}
