"use client";

import React, { useEffect } from "react";
import { HeartHandshake, RefreshCw } from "lucide-react";

// A crash on a guest's invitation.
//
// Guests are not users of a product — they are people who were sent a link, and
// they have no account, no support channel and no reason to care that something
// called Supabase exists. So this says nothing technical, offers no digest, and
// does not suggest anything they cannot do: there is a Try again, and there is
// the family, whom they already know how to contact.
//
// Styled from scratch rather than from `lib/ui.ts` because those styles carry
// the deck's chrome. This page is only ever the whole screen.

export default function RsvpError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Unhandled error on the RSVP page:", error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-bg)",
        padding: "clamp(16px, 4vw, 32px)",
      }}
    >
      <div
        className="scale-in"
        style={{
          width: "100%",
          maxWidth: 480,
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-md)",
          padding: "clamp(20px, 5vw, 30px)",
          textAlign: "center",
        }}
      >
        <HeartHandshake size={28} style={{ color: "var(--color-primary)" }} />
        <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "12px 0 8px" }}>
          This page didn&apos;t open properly
        </h1>
        <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, lineHeight: 1.6, margin: "0 0 20px" }}>
          Sorry about that — it&apos;s our end, not yours. Your reply hasn&apos;t been lost. Try again, and if it
          still won&apos;t open, just message the family and they&apos;ll take your RSVP directly.
        </p>
        <button
          type="button"
          className="btn-anim"
          onClick={reset}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "11px 20px",
            borderRadius: "var(--radius-sm)",
            border: "none",
            background: "var(--gradient-primary)",
            color: "var(--color-on-primary)",
            fontSize: 15,
            fontWeight: 500,
            cursor: "pointer",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <RefreshCw size={15} /> Try again
        </button>
      </div>
    </div>
  );
}
