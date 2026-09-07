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
