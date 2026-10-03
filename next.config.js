/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  async headers() {
    return [
      {
        // Three headers that cost nothing and close the cheap attacks. Added
        // alongside the service worker rather than before it because a worker
        // with scope over the whole origin raises the price of ever serving
        // something unexpected from it.
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Nothing here is meant to be embedded — no iframes anywhere in the
          // app — and a guest's invitation or a driver's console framed by
          // somebody else is only ever a trick.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // The invitation's artwork. Every file name carries a hash of the
        // painting it came from (scripts/build-invite-art.mjs), so a file at a
        // given URL never changes — a repainted piece gets a new name — and a
        // guest's phone can keep it for good instead of asking again on every
        // visit.
        source: "/invite/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          // Never cached. A stale service worker is the one bug in this whole
          // area with no way out from the user's side: it keeps serving itself,
          // and a driver cannot clear it from a phone. The browser re-checks
          // this file on every registration, and this makes sure the answer
          // comes from us rather than from a CDN edge.
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
