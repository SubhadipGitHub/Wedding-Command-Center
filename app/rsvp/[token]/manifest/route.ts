// A guest's invitation, installed.
//
// Same reasoning as the driver's: a route handler because the token belongs in
// `start_url`, and no validation because a manifest is not an entry point.
//
// Worth installing for the same reason the transport tab exists — a guest
// waiting at arrivals wants their driver's name and position on a home screen,
// not buried in a browser tab they closed three days ago.

import { MANIFEST_CONTENT_TYPE, surfaceManifest } from "../../../../lib/pwa";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const manifest = surfaceManifest({
    path: `/rsvp/${encodeURIComponent(token)}`,
    name: "Wedding invitation",
    shortName: "Wedding",
    description: "Your invitation, your stay and your transport.",
  });

  return Response.json(manifest, {
    headers: {
      "Content-Type": MANIFEST_CONTENT_TYPE,
      "Cache-Control": "private, max-age=300",
    },
  });
}
