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

/**
 * An inked divider: two hairlines and, between them, a small Prajapati — the
 * butterfly printed on every Bengali wedding card, for the god of marriage.
 */
export function InkRule({ className }: { className?: string }) {
  return (
    <svg className={className ?? "ink-rule"} viewBox="0 0 240 20" aria-hidden focusable="false">
      <line x1="8" y1="10" x2="94" y2="10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      <line x1="146" y1="10" x2="232" y2="10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      <circle cx="100" cy="10" r="1.6" fill="currentColor" opacity="0.7" />
      <circle cx="140" cy="10" r="1.6" fill="currentColor" opacity="0.7" />
      <g transform="translate(120 10)" fill="currentColor">
        {/* upper wings, lower wings, then the body and antennae */}
        <path d="M-1 -1 C-4 -8 -12 -10 -15 -7 C-17 -4 -12 1 -1 1 Z" />
        <path d="M1 -1 C4 -8 12 -10 15 -7 C17 -4 12 1 1 1 Z" />
        <path d="M-1 1 C-7 2 -11 6 -9 8.5 C-7 10 -3 7 -1 3 Z" opacity="0.75" />
        <path d="M1 1 C7 2 11 6 9 8.5 C7 10 3 7 1 3 Z" opacity="0.75" />
        <ellipse cx="0" cy="1" rx="1.1" ry="5" />
        <path d="M-0.5 -3.5 Q-2.5 -7.5 -4 -8.5 M0.5 -3.5 Q2.5 -7.5 4 -8.5" fill="none" stroke="currentColor" strokeWidth="0.7" strokeLinecap="round" />
      </g>
    </svg>
  );
}
