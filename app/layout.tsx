import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "../lib/theme";

// Self-hosted from files in app/fonts/, built by scripts/build-fonts.py from
// the same open-licence sources Google Fonts serves.
//
// These used to come through `next/font/google`, which was already
// self-hosting: it fetched the files at *build* time and served them from the
// app, so no visitor's browser ever contacted Google. What it also did was
// make every build depend on fonts.gstatic.com answering, and when it didn't,
// the build failed with a misleading "Module not found" (main after #71, #76,
// #86). Keeping the files here makes the build work offline. It changes
// nothing for privacy, because there was nothing left to fix there.
//
// Do not switch to a <link> to fonts.googleapis.com: that would send every
// visitor's IP to Google.
//
// Variable fonts, so one file covers every weight. The fallbacks are the ones
// next/font/google picked (Times New Roman for a serif, Arial otherwise),
// metric-adjusted so the swap doesn't shift the page.
const fraunces = localFont({
  src: "./fonts/fraunces.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-fraunces",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const inter = localFont({
  src: "./fonts/inter.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-inter",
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
// No `viewportFit: "cover"`, deliberately, so every `env(safe-area-inset-*)`
// in globals.css is 0 and iOS keeps the page inside the safe area itself.
// Turning it on would make those paddings live, but also put the sidebar and
// any edge-to-edge content under the notch on an iPhone held sideways. Do it
// only with a pass on a real notched iPhone, in Safari and installed, in both
// orientations (QA review P-11).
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
