import localFont from "next/font/local";

// The calligraphic hand for the couple's names on the invitation. Loaded here
// rather than in the root layout so only the guest page (and the deck's
// preview of it) pays for it. Self-hosted from app/fonts/ like the other two —
// see the note in app/layout.tsx.
export const scriptFont = localFont({
  src: "../../fonts/pinyon-script.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-script",
  display: "swap",
});
