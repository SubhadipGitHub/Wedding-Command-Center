// What the three surfaces have in common when they are installed to a phone.
// ---------------------------------------------------------------------------
// This app is three apps wearing one domain: the family's deck at `/`, a
// driver's console at `/drive/<token>`, a guest's invitation at `/rsvp/<token>`.
// They share a stylesheet and almost nothing else — different people, different
// devices, different reasons to open them.
//
// So they get three manifests rather than one. A single root manifest is the
// obvious thing to write and it is wrong here: `start_url` would have to be
// `/`, and a driver who installed the app from their own console link would tap
// the icon and land on the family's sign-in screen, which is the one page they
// can never get past. Each surface instead declares its own `start_url`, `id`
// and `scope`, so every driver's link and every guest's link installs as its
// own app that opens where it should.
//
// `id` is what a browser uses to decide whether it has already installed
// something; keeping it equal to `start_url` means two drivers on one phone are
// two apps, which is correct.

import type { MetadataRoute } from "next";

type Manifest = MetadataRoute.Manifest;

// The same two colours the root layout already hands the browser for its
// pre-paint canvas (`app/layout.tsx`). `theme_color` is the system bar behind
// the app; `background_color` is what fills the screen for the moment between
// tapping the icon and the first paint, so it must match the light theme's
// page background or the launch flashes.
export const THEME_COLOR = "#a81d2e";
export const BACKGROUND_COLOR = "#fdf8f3";

// `any` and `maskable` are two different pictures, not two labels for one.
// Android crops a maskable icon to the launcher's shape and only guarantees the
// middle 80%, so it is drawn with the mark pulled in and the red bleeding off
// the edges; the `any` icon is shown whole. Declaring one file as both — the
// common shortcut — gets you a mark with its edges shaved off on one launcher
// and floating in dead space on another.
const ICONS: Manifest["icons"] = [
  { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

/**
 * Build one surface's manifest.
 *
 * @param path  Where the icon opens, and the scope it owns. No trailing slash:
 *              scope matching is a plain string prefix over the URL, and a
 *              trailing slash would put `start_url` itself outside its own
 *              scope. The tokens are uuids, so a prefix cannot collide with
 *              another driver's or guest's.
 */
export function surfaceManifest(opts: {
  path: string;
  name: string;
  shortName: string;
  description: string;
  /** Portrait unless said otherwise: right for the driver console and the
      invitation, wrong for the deck, whose tables and maps want landscape on a
      tablet. */
  orientation?: Manifest["orientation"];
}): Manifest {
  return {
    id: opts.path,
    name: opts.name,
    short_name: opts.shortName,
    description: opts.description,
    start_url: opts.path,
    scope: opts.path,
    // Standalone, not fullscreen: these are working screens with addresses
    // worth keeping, and a driver needs the status bar's clock and signal
    // strength more than they need forty extra pixels.
    display: "standalone",
    orientation: opts.orientation ?? "portrait",
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    icons: ICONS,
  };
}

/** `Content-Type` a manifest must be served with for a browser to honour it. */
export const MANIFEST_CONTENT_TYPE = "application/manifest+json";
