import type React from "react";

// The handful of inline styles shared across the deck. They live here rather
// than in app/page.tsx so the sign-in screen and the sharing panel look like
// the rest of the app without importing the page itself.

export const card: React.CSSProperties = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  padding: 18,
  boxShadow: "var(--shadow-sm)",
};

/** A card that leads a screen: more lift, and a gold hairline along the top. */
export const cardLead: React.CSSProperties = {
  ...card,
  boxShadow: "var(--shadow-md)",
};

export const input: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  fontSize: 14,
  fontFamily: "var(--font-body)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
};

// The primary action. Gradient rather than a flat brand fill: it is where most
// of this theme's colour lives, and `--color-on-primary` is only promised to
// read on `--gradient-primary` — white on maroon on the guest pages, ink on
// gold in the deck. The shape is a token too: a pill in the deck.
export const btn: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: "var(--radius-control)",
  border: "none",
  background: "var(--gradient-primary)",
  color: "var(--color-on-primary)",
  fontSize: 14,
  fontWeight: 500,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  boxShadow: "var(--shadow-sm)",
};

// The secondary action. In the deck it is a neutral chip rather than a second
// colour, so the one gold button on a screen stays the obvious next step; the
// guest pages keep the brand outline. Both through the `--ghost-*` tokens.
export const btnGhost: React.CSSProperties = {
  ...btn,
  background: "var(--ghost-bg)",
  color: "var(--ghost-fg)",
  border: "1px solid var(--ghost-border)",
  boxShadow: "none",
};

export const th: React.CSSProperties = {
  padding: "10px 8px",
  color: "var(--color-text-muted)",
  fontWeight: 600,
  fontSize: 12,
  letterSpacing: 0.3,
  textTransform: "uppercase",
};

export const td: React.CSSProperties = { padding: "10px 8px", verticalAlign: "top" };
