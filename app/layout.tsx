import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "../lib/theme";

// These two are self-hosted, despite the import path saying "google".
//
// Worth being explicit about, because "fonts.googleapis.com in the <head>" is
// the first thing a privacy review looks for and this line reads like it. What
// `next/font/google` actually does is fetch the font files once at *build*
// time, emit them into the app's own static output, and write a local
// @font-face block. No visitor's browser ever contacts Google, no visitor's IP
// or Referer reaches Google, and there is no stylesheet request to block or
// consent to — which is the substance of the German Google-Fonts rulings.
//
// The build machine contacts Google, once, for files under an open licence.
// Nobody's personal data is in that request.
//
// So: do not "fix" this by switching to a <link> to fonts.googleapis.com, and
// if you ever move to next/font/local, the only thing it buys is a build that
// works offline — not a privacy improvement, because there is none left to make.
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  weight: ["500", "600", "700"],
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

// The origin the browser should warm up during HTML parse. Derived from the same
// env var the client uses so a preview or self-hosted deployment preconnects to
// its own project rather than to the default one below.
const SUPABASE_ORIGIN = (() => {
  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    return new URL(configured || "https://chyuonjrkiozevgweizd.supabase.co").origin;
  } catch {
    return "https://chyuonjrkiozevgweizd.supabase.co";
  }
})();

export const metadata: Metadata = {
  title: "Wedding Command Deck",
  description: "Rooms, guests and vendor tracker for the Dutta wedding, Dec 10-13 2026",
};

// Tells the browser to paint form controls, scrollbars and the pre-hydration
// canvas in the right theme. The stylesheet sets `color-scheme` per theme too;
// this covers the moment before the stylesheet applies.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fdf8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#16110f" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        {/* Every page here fetches its own data from Supabase after hydration, so
            the connection to that origin — DNS, TCP, TLS — is on the critical
            path of the first thing anyone sees, and it doesn't start until the
            JS runs. Opening it during HTML parse takes that handshake off the
            critical path entirely. The map tiles and avatars are the same story
            one tier down, so they get the cheaper DNS-only hint. */}
        <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />
        <link rel="dns-prefetch" href={SUPABASE_ORIGIN} />
        <link rel="dns-prefetch" href="https://tile.openstreetmap.org" />
        <link rel="dns-prefetch" href="https://www.gravatar.com" />
        {/* Runs before the first paint so someone who chose dark never sees a
            white flash. suppressHydrationWarning above is because this script
            mutates <html> before React looks at it. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
