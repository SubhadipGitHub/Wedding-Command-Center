// Shared types for the transport module, used by all three surfaces: the
// family admin app (app/page.tsx → TransportTab), the driver console
// (/drive/<token>) and the guest travel tab (/rsvp/<token>).
//
// These mirror supabase/migrations/20260907_transport_fleet.sql. Where the
// original spec put vehicleName/vehiclePlate on the driver, they live on
// FleetVehicle instead — that is the row that carries the hire cost and links
// to the transport vendor, the same way room_bookings links to its
// accommodation vendor.

export type LocationType = "AIRPORT" | "STATION" | "HOTEL" | "VENUE" | "OTHER";

export type RideStatus =
  | "PENDING_DISPATCH"
  | "SCHEDULED"
  | "EN_ROUTE"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type OverrideStatus = "NONE" | "PENDING" | "APPROVED" | "DENIED";

export type AuthorizedLocation = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius_meters: number;
  type: LocationType;
  notes?: string | null;
};

export type FleetVehicle = {
  id: string;
  vendor_id: string | null;
  vehicle_name: string;
  vehicle_plate: string;
  seats: number;
  hire_start: string | null;
  hire_end: string | null;
  total_cost: number | null;
  amount_paid: number;
  notes: string | null;
};

export type Driver = {
  driver_id: string;
  name: string;
  phone: string | null;
  vehicle_id: string | null;
  driver_token: string;
  is_active: boolean;
  total_kms_completed: number;
  notes: string | null;
};

export type DriverLocation = {
  driver_id: string;
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  last_updated: string;
};

export type Ride = {
  ride_id: string;
  driver_id: string | null;
  vehicle_id: string | null;
  requested_by_guest_id: string | null;
  pickup_location_id: string | null;
  dropoff_location_id: string | null;
  scheduled_time: string;
  status: RideStatus;
  party_size: number;
  flight_train_ref: string | null;
  start_time: string | null;
  end_time: string | null;
  total_duration_minutes: number | null;
  total_distance_km: number | null;
  override_status: OverrideStatus;
  override_requested_at: string | null;
  override_reason: string | null;
  notes: string | null;
};

/** One row of rsvp_transport_lookup — what a guest sees about their own ride. */
export type GuestRide = {
  ride_id: string;
  status: RideStatus;
  scheduled_time: string;
  pickup_name: string | null;
  dropoff_name: string | null;
  party_size: number;
  flight_train_ref: string | null;
  my_pin: string;
  driver_name: string | null;
  driver_phone: string | null;
  vehicle_name: string | null;
  vehicle_plate: string | null;
  can_track: boolean;
};

/** One row of driver_manifest. Note: no PIN — the guest reads that out. */
export type ManifestRide = {
  ride_id: string;
  status: RideStatus;
  scheduled_time: string;
  pickup_name: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  pickup_radius: number | null;
  dropoff_name: string | null;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  dropoff_radius: number | null;
  party_size: number;
  flight_train_ref: string | null;
  guest_names: string | null;
  guest_phone: string | null;
  override_status: OverrideStatus;
};

export const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  PENDING_DISPATCH: "Finding a driver",
  SCHEDULED: "Driver assigned",
  EN_ROUTE: "Driver on the way",
  IN_PROGRESS: "On the trip",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  AIRPORT: "Airport",
  STATION: "Railway station",
  HOTEL: "Hotel",
  VENUE: "Venue",
  OTHER: "Other",
};

/** Background/foreground pair per status, matching the globals.css tokens. */
export function rideStatusColors(status: RideStatus): { bg: string; fg: string } {
  switch (status) {
    case "PENDING_DISPATCH":
      return { bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" };
    case "SCHEDULED":
      return { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" };
    case "EN_ROUTE":
    case "IN_PROGRESS":
      return { bg: "var(--color-accent-light)", fg: "var(--color-warning-fg)" };
    case "COMPLETED":
      return { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" };
    default:
      return { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" };
  }
}

/**
 * Turn-by-turn hand-off to whatever maps app the driver actually uses.
 * Leaflet draws the picture; Google Maps does the navigating.
 */
export function navigationUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

/** The wedding travel window — the same bounds the RSVP form already uses. */
export const TRAVEL_WINDOW_START = "2026-12-08";
export const TRAVEL_WINDOW_END = "2026-12-16";

/** All timestamps in this app are Kolkata time. */
export const IST_TIME_ZONE = "Asia/Calcutta";

export function formatRideTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: IST_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatClock(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: IST_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
