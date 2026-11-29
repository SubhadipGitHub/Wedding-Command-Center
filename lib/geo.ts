// Spatial helpers for the transport module.
//
// The spec reached for @turf/turf, but only two things are actually needed —
// a great-circle distance and a point-to-point interpolation — and the full
// turf bundle is ~500 KB for them. These are the same formulas, and the
// authoritative geofence check lives in Postgres (haversine_meters) anyway;
// what runs here is for instant feedback in the driver's hand, not for
// enforcement.

export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance in metres. Mirrors public.haversine_meters in SQL. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * Is `point` inside the geofence around `centre`? Returns the distance too,
 * so the driver console can say "you're 1.2 km away" rather than just "no".
 */
export function checkGeofence(
  point: LatLng | null,
  centre: LatLng | null,
  radiusMeters: number
): { inside: boolean; distanceMeters: number | null } {
  if (!point || !centre) return { inside: false, distanceMeters: null };
  const d = haversineMeters(point, centre);
  return { inside: d <= radiusMeters, distanceMeters: d };
}

/** Linear interpolation between two fixes. t = 0 → a, t = 1 → b. */
export function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  const k = Math.max(0, Math.min(1, t));
  return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k };
}

/** Bearing in degrees (0 = north), used to point the vehicle marker. */
export function bearing(a: LatLng, b: LatLng): number {
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

// ---------------------------------------------------------------------------
// Pinning a place by hand
// ---------------------------------------------------------------------------
// Hotels are pinned by the organiser rather than geocoded: a geocoder would
// see the family's whole hotel list. What people actually have to hand is a
// Google Maps link or a pair of numbers copied out of one.

export function validLatLng(lat: number, lng: number): LatLng | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

/**
 * Coordinates out of whatever was pasted: a Google Maps place or pin link
 * (`!3d…!4d…`, `@lat,lng`, `?q=` / `query=` / `ll=` / `destination=`), or a bare
 * "22.5448, 88.3426". Short links (maps.app.goo.gl) carry no coordinates and
 * can't be followed from the browser, so they come back null.
 */
export function parseMapsLink(text: string): LatLng | null {
  const t = (text || "").trim();
  if (!t) return null;
  let s = t;
  try {
    s = decodeURIComponent(t);
  } catch {
    // a stray % — read it as typed
  }
  const patterns = [
    // The place's own pin. Listed first: an @ in the same link is only where
    // the map was centred when it was copied.
    new RegExp(String.raw`!3d${NUM}!4d${NUM}`),
    new RegExp(String.raw`[?&](?:q|query|ll|destination|center)=${NUM}\s*,\s*${NUM}`),
    new RegExp(String.raw`@${NUM},${NUM}`),
    new RegExp(String.raw`^${NUM}\s*[,\s]\s*${NUM}$`),
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) {
      const p = validLatLng(parseFloat(m[1]), parseFloat(m[2]));
      if (p) return p;
    }
  }
  return null;
}

/** For matching a hotel to a Transport stop: case, punctuation and "hotel" don't count. */
export function placeNameKey(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && w !== "hotel" && w !== "the")
    .join(" ");
}

/** The first place whose name matches, by `placeNameKey`, or one containing the other. */
export function matchPlaceByName<T extends { name: string }>(name: string, places: T[]): T | null {
  const key = placeNameKey(name);
  if (!key) return null;
  const exact = places.find((p) => placeNameKey(p.name) === key);
  if (exact) return exact;
  return (
    places.find((p) => {
      const k = placeNameKey(p.name);
      return k.length >= 3 && (k.includes(key) || key.includes(k));
    }) || null
  );
}

// ---------------------------------------------------------------------------
// Road snapping
// ---------------------------------------------------------------------------
// Not wired up in this pass. OSRM's public demo server (router.project-osrm.org)
// is explicitly not for production use and is rate-limited, so the map animates
// by interpolating between raw GPS fixes instead — which at a cab's update rate
// looks smooth enough on Kolkata's road grid.
//
// If the trail ever looks visibly jagged, this is the seam: fetch a matched
// route from OSRM's /match service (or OpenRouteService with a free API key)
// and feed the returned geometry to the same interpolation loop.
