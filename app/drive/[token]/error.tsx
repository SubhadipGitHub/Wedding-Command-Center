"use client";

import React, { useEffect } from "react";
import { Navigation, RefreshCw } from "lucide-react";

// A crash on the driver's console.
//
// Written for someone holding a phone at a kerb, probably mid-shift. Two things
// matter and nothing else does: the trip they are on is recorded on the server
// and is not lost with this screen, and there is one button. No digest, no
// jargon, and a tap target sized for a thumb rather than a mouse.

export default function DriveError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Unhandled error on the driver console:", error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-bg)",
        padding: "clamp(16px, 4vw, 28px)",
      }}
    >
      <div
        className="scale-in"
        style={{
          width: "100%",
          maxWidth: 420,
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-md)",
          padding: "clamp(20px, 5vw, 28px)",
          textAlign: "center",
        }}
      >
        <Navigation size={28} style={{ color: "var(--color-primary)" }} />
        <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "12px 0 8px" }}>
          This screen stopped working
        </h1>
        <p style={{ color: "var(--color-text-muted)", fontSize: 15, lineHeight: 1.6, margin: "0 0 20px" }}>
          Your trip is still recorded — nothing is lost. Tap below to load the console again. If it keeps
          failing, call the family.
        </p>
        <button
          type="button"
          className="btn-anim"
          onClick={reset}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            width: "100%",
            padding: "15px 20px",
            borderRadius: "var(--radius-sm)",
            border: "none",
            background: "var(--gradient-primary)",
            color: "var(--color-on-primary)",
            fontSize: 16,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <RefreshCw size={17} /> Reload the console
        </button>
      </div>
    </div>
  );
}
