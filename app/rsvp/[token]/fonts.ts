import { Pinyon_Script } from "next/font/google";

// The calligraphic hand for the couple's names on the invitation. Loaded here
// rather than in the root layout so only the guest page (and the deck's
// preview of it) pays for it. Self-hosted at build time like the other two —
// see the note in app/layout.tsx.
export const scriptFont = Pinyon_Script({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-script",
  display: "swap",
});
