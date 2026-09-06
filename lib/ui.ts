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
// of this theme's colour lives, and it keeps white text legible in dark mode,
// where `--color-primary` on its own lightens too far to sit under it.
export const btn: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: "var(--radius-sm)",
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

export const btnGhost: React.CSSProperties = {
  ...btn,
  background: "transparent",
  color: "var(--color-primary)",
  border: "1px solid var(--color-primary)",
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
