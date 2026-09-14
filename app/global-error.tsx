"use client";

import React from "react";

// The boundary of last resort: a crash in the root layout itself, which
// `app/error.tsx` cannot catch because it renders *inside* that layout.
//
// This one replaces the whole document, so it has to supply its own <html> and
// <body> — and it cannot rely on anything the layout sets up. No fonts, no
// theme script, no globals.css custom properties: if the layout is what threw,
// none of that is guaranteed to have run. Hence the hard-coded colours below,
// which is the one place in this codebase where that is the right call.
//
// It should essentially never be seen. It exists so that when it is, the reader
// gets a sentence and a button rather than a blank white page.

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#fdf8f3",
          color: "#211a17",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          padding: 20,
        }}
      >
        <div style={{ maxWidth: 440, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 10px", fontWeight: 600 }}>The app couldn&apos;t start</h1>
          <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "#6b5f57", margin: "0 0 20px" }}>
            Reloading usually fixes this. Your wedding data is on the server and is not affected.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "9px 18px",
              borderRadius: 6,
              border: "none",
              background: "#a81d2e",
              color: "#fffaf7",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {error.digest && (
            <p style={{ fontSize: 11.5, color: "#a3948a", margin: "18px 0 0" }}>Reference: {error.digest}</p>
          )}
        </div>
      </body>
    </html>
  );
}
