// A driver's console, installed.
//
// A route handler rather than Next's `manifest.ts` file convention, because
// that convention only exists at the root of `app/` and this manifest has to
// carry the driver's own token in `start_url`. The page points at it with
// `metadata.manifest`.
//
// No token validation here on purpose. A manifest is a description of how to
// install a page, not a way into it — everything behind the console is gated on
// `driver_link_check` and then a PIN, exactly as before. Checking the token
// would mean a database round trip on a file the browser fetches speculatively,
// to protect nothing.

import { MANIFEST_CONTENT_TYPE, surfaceManifest } from "../../../../lib/pwa";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const manifest = surfaceManifest({
    path: `/drive/${encodeURIComponent(token)}`,
    // Named for the job, not the wedding: this sits on the home screen of
    // someone who is working, next to their maps app.
    name: "Wedding Driver",
    shortName: "Driver",
    description: "Your trips, live tracking and trip history.",
  });

  return Response.json(manifest, {
    headers: {
      "Content-Type": MANIFEST_CONTENT_TYPE,
      // Private and short-lived: the URL contains a driver's token, so no
      // shared cache should ever hold it, and a driver whose link is reissued
      // should not be handed the old one.
      "Cache-Control": "private, max-age=300",
    },
  });
}
