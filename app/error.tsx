"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { btn, btnGhost, card } from "../lib/ui";

// What the family sees when a screen throws.
//
// Without this file, a render error anywhere in the deck lands on Next's own
// error page — a stack trace in development, a bare "Application error" in
// production. Neither tells the reader whether their data is safe, and neither
// offers a way back. This does both: `reset()` re-renders the subtree, which is
// usually enough because most crashes here come from one bad row rather than
// from anything persistently wrong.
//
// Deliberately NOT a place to show `error.message`. A React render error is a
// programming mistake, not something the reader did, and the text is always
// about our code ("Cannot read properties of undefined") rather than about
// their wedding. The digest is shown instead, small, because it is the one
// thing that makes a bug report actionable.

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // No error-reporting service is wired up, so the console is the record. It
    // is worth logging rather than swallowing: this is the only trace of a
    // crash that happened on somebody else's laptop.
    console.error("Unhandled error in the deck:", error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-bg)",
        padding: 20,
      }}
    >
      <div className="scale-in" style={{ ...card, maxWidth: 480, textAlign: "center" }}>
        <AlertTriangle size={28} style={{ color: "var(--color-danger-fg)" }} />
        <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "12px 0 8px" }}>
          Something went wrong on this screen
        </h1>
        <p style={{ color: "var(--color-text-muted)", fontSize: 14, lineHeight: 1.6, margin: "0 0 18px" }}>
          Nothing has been lost — everything is saved on the server, and this is only the page in front of
          you. Try it again, and if it keeps happening, move to another tab and let us know.
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn-anim" style={btn} onClick={reset}>
            <RefreshCw size={14} /> Try again
          </button>
          <Link href="/" className="btn-anim" style={{ ...btnGhost, textDecoration: "none" }}>
            <Home size={14} /> Back to the deck
          </Link>
        </div>
        {error.digest && (
          <p style={{ fontSize: 11.5, color: "var(--color-text-faint)", margin: "16px 0 0" }}>
            Reference: {error.digest}
          </p>
        )}
      </div>
    </div>
  );
}
