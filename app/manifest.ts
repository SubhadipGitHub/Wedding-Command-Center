// The family's deck, installed.
//
// The one manifest that can use Next's root file convention, because it is the
// only surface whose address is fixed. The driver and guest manifests carry a
// token in their `start_url` and so have to be built per request — see
// `app/drive/[token]/manifest/route.ts`.

import type { MetadataRoute } from "next";
import { surfaceManifest } from "../lib/pwa";

export default function manifest(): MetadataRoute.Manifest {
  return surfaceManifest({
    path: "/",
    name: "Wedding Command Deck",
    shortName: "Command Deck",
    description: "Guests, rooms, vendors and transport for a multi-day wedding.",
    // Not locked to portrait: on a tablet the deck is used both ways up.
    orientation: "any",
  });
}
