import React from "react";

// The small pieces of the parchment motif that carry on past the opening
// scroll: the hand-torn edge the hero sits on, and the inked rule between
// sections. Drawn inline so they take their colour from the theme tokens.

// A deckled edge, as if the page were torn from the scroll. Fixed points rather
// than random ones so it renders identically on the server and the client.
const TORN_PATH = (() => {
  const w = 400;
  const step = 8;
  let d = `M0 18 L0 ${9}`;
  for (let x = step, i = 1; x <= w; x += step, i++) {
    const y = 6 + ((i * 7) % 5) + (i % 3 === 0 ? 3 : 0) - (i % 7 === 0 ? 3 : 0);
    d += ` L${x} ${y}`;
  }
  return d + ` L${w} 18 Z`;
})();

export function TornEdge({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 400 18" preserveAspectRatio="none" aria-hidden focusable="false">
      <path d={TORN_PATH} fill="currentColor" />
    </svg>
  );
}

/** An inked divider: two hairlines and a small lotus between them. */
export function InkRule({ className }: { className?: string }) {
  return (
    <svg className={className ?? "ink-rule"} viewBox="0 0 240 20" aria-hidden focusable="false">
      <line x1="8" y1="10" x2="96" y2="10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      <line x1="144" y1="10" x2="232" y2="10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      <g transform="translate(120 10)" fill="currentColor">
        <path d="M0 -8 C4 -4 4 2 0 6 C-4 2 -4 -4 0 -8 Z" />
        <path d="M-2 5 C-9 4 -13 -1 -13 -4 C-8 -4 -4 -1 -2 5 Z" opacity="0.8" />
        <path d="M2 5 C9 4 13 -1 13 -4 C8 -4 4 -1 2 5 Z" opacity="0.8" />
        <circle cx="-20" cy="0" r="1.6" opacity="0.7" />
        <circle cx="20" cy="0" r="1.6" opacity="0.7" />
      </g>
    </svg>
  );
}
