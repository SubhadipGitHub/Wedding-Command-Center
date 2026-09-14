import React from "react";
import Link from "next/link";
import { Compass, Home } from "lucide-react";
import { btn, card } from "../lib/ui";

// A URL that is nothing.
//
// Most 404s here will be a mistyped or truncated invitation link, which is why
// the copy points at that first: the guest is far more likely to be holding a
// broken link than to have gone exploring. A token that is well-formed but
// unknown is handled further in, by the RSVP and driver pages themselves, and
// those say something more specific.

export default function NotFound() {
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
      <div className="scale-in" style={{ ...card, maxWidth: 460, textAlign: "center" }}>
        <Compass size={28} style={{ color: "var(--color-primary)" }} />
        <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 24, margin: "12px 0 8px" }}>
          There&apos;s nothing at this address
        </h1>
        <p style={{ color: "var(--color-text-muted)", fontSize: 14, lineHeight: 1.6, margin: "0 0 18px" }}>
          If you were opening an invitation or a driver link, it may have been cut short when it was
          copied — use the whole link exactly as it was sent to you.
        </p>
        <Link href="/" className="btn-anim" style={{ ...btn, textDecoration: "none" }}>
          <Home size={14} /> Go to the deck
        </Link>
      </div>
    </div>
  );
}
