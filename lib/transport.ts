// Shared types for the transport module, used by all three surfaces: the
// family admin app (app/page.tsx → TransportTab), the driver console
// (/drive/<token>) and the guest travel tab (/rsvp/<token>).
//
// These mirror supabase/migrations/20260907_transport_fleet.sql. Where the
// original spec put vehicleName/vehiclePlate on the driver, they live on
// FleetVehicle instead — that is the row that carries the hire cost and links
// to the transport vendor, the same way room_bookings links to its
// accommodation vendor.

import { haversineMeters, type LatLng } from "./geo";

export type LocationType = "AIRPORT" | "STATION" | "BUS_STAND" | "HOTEL" | "VENUE" | "OTHER";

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
  /** Null or empty until the vendor sends registration numbers — a duplicated
      car starts that way ("TBA"). Unique per wedding once filled in. */
  vehicle_plate: string | null;
  seats: number;
  hire_start: string | null;
  hire_end: string | null;
  total_cost: number | null;
  amount_paid: number;
  notes: string | null;
  // Rate contract and daily hours (migration 20261007). Optional because a
  // database without it doesn't return them.
  rate_type?: RateType;
  rate_amount?: number | null;
  rate_per?: RatePer;
  pkg_hours?: number | null;
  pkg_km?: number | null;
  extra_hour_rate?: number | null;
  extra_km_rate?: number | null;
  extra_charges?: ExtraCharge[];
  /** Daily hours, `HH:MM[:SS]` Kolkata time. Both null = all day; `to` before
      `from` runs overnight, like a driver shift. */
  avail_from?: string | null;
  avail_to?: string | null;
  // Who added the car (migration 20261010) — an editor may delete only their own.
  created_by?: string | null;
};

/** FIXED: one amount per day or for the whole hire. PACKAGE: a daily base that
    covers `pkg_hours`/`pkg_km`, with per-hour and per-km rates beyond it. */
export type RateType = "FIXED" | "PACKAGE";
export type RatePer = "DAY" | "HIRE";
export type ChargeBasis = "DAY" | "TRIP" | "ONCE" | "ACTUALS";
export type ExtraCharge = { label: string; amount: number; basis: ChargeBasis };

export const CHARGE_BASIS_LABELS: Record<ChargeBasis, string> = {
  DAY: "/day",
  TRIP: "/trip",
  ONCE: "once",
  ACTUALS: "actuals",
};

export const EXTRA_CHARGE_PRESETS: ExtraCharge[] = [
  { label: "Driver bata", amount: 300, basis: "DAY" },
  { label: "Night charge", amount: 250, basis: "DAY" },
  { label: "Toll", amount: 0, basis: "ACTUALS" },
  { label: "Parking", amount: 0, basis: "ACTUALS" },
  { label: "Permit", amount: 0, basis: "ONCE" },
];

export type RideKind = "PICKUP" | "DROP" | "TRANSFER";
export const RIDE_KINDS: RideKind[] = ["PICKUP", "DROP", "TRANSFER"];
export const RIDE_KIND_LABELS: Record<RideKind, string> = {
  PICKUP: "Pickup",
  DROP: "Drop",
  TRANSFER: "Transfer",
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
  /** The driver's own photograph — a downscaled `data:` URL taken in the
      console, or an https link. Null until they set one, and absent entirely
      on a project where 20260917 hasn't been applied. */
  photo_url?: string | null;
  created_at?: string;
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
  /** When the assigned driver agreed to this trip, and who they were when they
      did. Always read together: a reassignment that failed to clear the
      timestamp must read as unaccepted, never as accepted by the wrong person.
      Absent until 20260919 is applied. */
  accepted_at?: string | null;
  accepted_by_driver_id?: string | null;
  /** When the current driver was put on it — the clock an unanswered
      assignment is aged against. `created_at` is the wrong one: a ride
      re-dispatched twice was created hours ago and handed over a minute ago. */
  assigned_at?: string | null;
  /** When it was called off. Null on a live ride, and on cancellations made
      before 20260916 — which is why the driver's manifest window tolerates a
      null rather than treating it as ancient. */
  cancelled_at?: string | null;
  /** Who called it off. Absent until 20260918 is applied; null on rides
      cancelled before it, which have no honest answer and are not guessed at. */
  cancelled_by?: CancelledBy | null;
  cancelled_by_user_id?: string | null;
  cancelled_reason?: string | null;
  /** The guest asked for a car *now* rather than naming a time. Not the same
      claim as `scheduled_time ≈ created_at`: a dispatcher raising a ride for
      the next ten minutes has not made an ASAP booking. Absent until 20260925. */
  is_asap?: boolean;
  /** When dispatch last looked for a car and found none — i.e. when this ride
      went into the queue. Null once a driver is on it, and left in place on a
      cancelled ride so the record still shows how long it waited. */
  queued_at?: string | null;
  /** `queued_at` + 24 hours. `expire_stale_rides()` cancels the request then,
      as SYSTEM, with a reason. */
  queue_expires_at?: string | null;
  /** Minutes the trip is expected to take, door to door. Set by the family or
      estimated from the distance on insert. Absent until 20261007; null on
      older rides, which count as 90 minutes (`RIDE_DEFAULT_MINUTES`). */
  est_duration_minutes?: number | null;
  ride_kind?: RideKind | null;
  /** The family member who planned it. Null = the guest booked it. */
  planned_by?: string | null;
  /** AUTO: dispatch picks the driver. MANUAL: the family picked the car and
      the ride goes to whoever drives it; never queued or auto-dispatched.
      Absent until 20261025, which reads as AUTO. */
  dispatch_mode?: DispatchMode;
};

export type DispatchMode = "AUTO" | "MANUAL";

/** A ride the family booked a car for by hand. */
export function isManual(r: Pick<Ride, "dispatch_mode">): boolean {
  return r.dispatch_mode === "MANUAL";
}

/**
 * Who called a ride off.
 *
 * `SYSTEM` is what the database stamps for a cancellation with no signed-in
 * user behind it — an automated path, or a write that pre-dates the functions.
 * It is deliberately distinct from `FAMILY`: "we don't know who" and "one of us
 * did it" are different answers.
 */
export type CancelledBy = "GUEST" | "DRIVER" | "FAMILY" | "SYSTEM";

export const CANCELLED_BY_LABELS: Record<CancelledBy, string> = {
  GUEST: "Cancelled by the guest",
  DRIVER: "Cancelled by the driver",
  FAMILY: "Cancelled by us",
  SYSTEM: "Cancelled",
};

/**
 * One row of `ride_declines` — a driver turning a trip down, or handing it back
 * after accepting it. Not a cancellation: the ride goes back into the pool and
 * another car takes it, so a ride two drivers declined and a third drove is a
 * completed trip with a history.
 */
export type RideDecline = {
  id: number;
  ride_id: string;
  driver_id: string;
  /** Turned down before accepting (`DECLINE`) or handed back after (`DROP`). */
  kind: "DECLINE" | "DROP";
  declined_at: string;
  reason: string | null;
};

/**
 * One row of `driver_ride_history` — what a driver has already done.
 *
 * `status` is the ride's own status, so the shared label and colour maps still
 * work on it. `outcome` is the *driver-relative* meaning, which is not always
 * the same thing: a trip they declined and somebody else then completed has
 * `status: "COMPLETED"` and `outcome: "DECLINED"`.
 */
export type DriverHistoryRide = {
  ride_id: string;
  status: RideStatus;
  outcome: "COMPLETED" | "CANCELLED" | "DECLINED" | "DROPPED";
  occurred_at: string;
  scheduled_time: string;
  pickup_name: string | null;
  dropoff_name: string | null;
  party_size: number;
  guest_names: string | null;
  total_distance_km: number | null;
  total_duration_minutes: number | null;
  cancelled_by: CancelledBy | null;
  decline_reason: string | null;
};

export const HISTORY_OUTCOME_LABELS: Record<DriverHistoryRide["outcome"], string> = {
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  DECLINED: "You turned this down",
  DROPPED: "You handed this back",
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
  /** So the guest knows which of forty white sedans is theirs before they
      walk up to it. Optional — absent until 20260917 is applied. */
  driver_photo_url?: string | null;
  /** Whether the driver has actually said they are coming. "Ramesh is your
      driver" and "Ramesh has confirmed" are different promises, and the guest
      at arrivals is the one who can tell. Absent until 20260919. */
  driver_accepted?: boolean;
  /** They asked for a car now rather than naming a time. Absent until 20260925. */
  is_asap?: boolean;
  /** Waiting for a car that isn't free yet. Null means a driver is on it (or
      this is an older database, where a PENDING_DISPATCH ride is the same
      thing without the timestamp). */
  queued_at?: string | null;
  /** When we stop trying. The tab shows it, because a guest sitting at
      arrivals is owed the deadline rather than an indefinite "looking…". */
  queue_expires_at?: string | null;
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
  /** Has this driver agreed to the trip? Derived server-side from
      `accepted_at` *and* the driver it was given to, so a stale timestamp left
      by a reassignment reads as false — the safe direction. Absent until
      20260919 is applied, and the console treats absent as "already accepted"
      so an un-migrated project keeps working exactly as before. */
  accepted?: boolean;
  /** When this driver was put on the ride — the clock the family ages an
      unanswered assignment against. */
  assigned_at?: string | null;
  cancelled_by?: CancelledBy | null;
};

/**
 * What `rsvp_ride_request` answers with since 20260925. It used to return a
 * bare ride id, which could not express the thing the form most needs to say:
 * whether a car was found, or whether the request is waiting in the queue and
 * until when.
 */
export type RideRequestResult = {
  ride_id: string;
  status: RideStatus;
  queued: boolean;
  queue_expires_at: string | null;
};

/** Mirrors `ride_queue_ttl()`. A queued request that never finds a car is
    cancelled server-side this long after it was queued. */
export const RIDE_QUEUE_HOURS = 24;

/**
 * A ride with no driver yet. On a database without 20260925 there is no
 * `queued_at`, and `PENDING_DISPATCH` alone means the same thing — so the
 * status is the fallback rather than the timestamp being required.
 */
export function isQueued(r: Pick<GuestRide, "status" | "queued_at">): boolean {
  return r.status === "PENDING_DISPATCH" && r.queued_at !== null;
}

/** "23 hours", "40 minutes", "less than a minute" — how long is left before a
    queued request is given up on. Null once the deadline has passed, because
    "0 minutes left" is a sentence nobody should read. */
export function timeLeftUntil(iso: string | null | undefined, at: Date = new Date()): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - at.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "less than a minute";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"}`;
  const hours = Math.round(mins / 60);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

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
  BUS_STAND: "Bus stand",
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

/** One driver's hours on one day. `end_time` before `start_time` is an
    overnight shift finishing the following morning. */
export type DriverShift = {
  id: string;
  driver_id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
};

/** transport_booking_window — whether a guest may ask for a cab at all, and
    the days on which we could actually send one. */
export type BookingWindow = {
  /** `events.transport_booking_enabled` — the family's switch, and the only
      thing that decides whether the booking form exists. Absent on a database
      where 20260924 hasn't been applied, which reads as on: the tab worked
      before the switch existed and must keep working until it does. */
  booking_enabled?: boolean;
  /** The range the date picker allows: today in Kolkata, out to a year. These
      are no longer the event's transport window — that window now only lays
      out the family's roster grid and gates nothing a guest sees. */
  window_start: string | null;
  window_end: string | null;
  /** The days inside that range with a hired car and a rostered driver on
      them. Empty when booking is switched off — there is no form to fill in. */
  bookable_dates: string[];
  time_zone: string;
};

/** transport_nearby_drivers — deliberately an aggregate. No driver identity,
    no coordinates, distance in half-kilometre buckets. */
export type NearbyDrivers = {
  available_count: number;
  live_count: number;
  nearest_km: number | null;
  eta_minutes: number | null;
  max_seats: number | null;
  fleet_summary: string | null;
};

/** driver_link_check — what a driver's link resolves to before they sign in. */
export type DriverLinkInfo = {
  driver_name: string;
  vehicle_name: string | null;
  vehicle_plate: string | null;
  is_active: boolean;
  locked_until: string | null;
};

/** admin_transport_coverage — the window in force and the days it covers. */
export type TransportCoverage = {
  window_start: string | null;
  window_end: string | null;
  window_source: "override" | "ceremonies" | "wedding_date" | "fleet" | "unbounded";
  buffer_days: number;
  is_override: boolean;
  covered_dates: string[];
  cars_per_date: number[];
};

/** All timestamps in this app are Kolkata time. `Asia/Kolkata` is the
    canonical zone name; `Asia/Calcutta` is a deprecated alias that a trimmed
    tzdata build can be missing entirely. */
export const IST_TIME_ZONE = "Asia/Kolkata";

/** IST is UTC+05:30 all year — India has no daylight saving — so a fixed
    offset is exact rather than an approximation. */
const IST_OFFSET = "+05:30";

/**
 * A `datetime-local` input yields a bare wall-clock string with no zone, and
 * `new Date(...)` on it resolves against the *browser's* zone. For a guest
 * booking from London that turned "10 Dec, 2 pm" into 7:30 pm in Kolkata.
 * Pinning the offset is what makes the value mean what the label says.
 */
export function istLocalToIso(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
  if (!m) return null;
  const iso = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${IST_OFFSET}`);
  return Number.isNaN(iso.getTime()) ? null : iso.toISOString();
}

/** The reverse of `istLocalToIso`: an instant as a Kolkata `datetime-local`
    value (`YYYY-MM-DDTHH:MM`), for prefilling a picker. */
export function isoToIstLocal(at: Date | string): string {
  const d = typeof at === "string" ? new Date(at) : at;
  const { date, time } = istWallClock(d);
  return `${date}T${time}`;
}

/** The `YYYY-MM-DD` a `datetime-local` value falls on in Kolkata — which is
    simply its own date part, since the value is already Kolkata wall clock. */
export function istLocalDate(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value || "");
  return m ? m[1] : null;
}

/** Today in Kolkata as `YYYY-MM-DD`, wherever the browser happens to be. */
export function istToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: IST_TIME_ZONE });
}

/** "06:00 – 23:00", or "22:00 – 06:00 (next morning)" for an overnight shift. */
export function formatShift(start: string, end: string): string {
  const hm = (t: string) => (t || "").slice(0, 5);
  const overnight = hm(end) <= hm(start);
  return `${hm(start)} – ${hm(end)}${overnight ? " (next morning)" : ""}`;
}

/** "Fri 11 Dec" — the roster reads by day, not by full date. */
export function formatShiftDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00${IST_OFFSET}`).toLocaleDateString("en-IN", {
    timeZone: IST_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** Every date from `start` to `end` inclusive, as `YYYY-MM-DD`. */
export function datesBetween(start: string, end: string, cap = 400): string[] {
  const out: string[] = [];
  if (!start || !end) return out;
  const cur = new Date(`${start}T12:00:00Z`);
  const last = new Date(`${end}T12:00:00Z`);
  while (cur <= last && out.length < cap) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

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

// ---------------------------------------------------------------------------
// Who is actually driving right now
// ---------------------------------------------------------------------------
// These mirror `driver_on_duty()` in 20260914 and the ten-minute liveness
// window `transport_supply()` uses. Dispatch decides on the server; the family
// app has to be able to say the same thing without a round trip, otherwise the
// live board and the dispatcher disagree about who is on the road — which is
// exactly what "I can't see the driver on duty" looks like from the outside.

/** IST wall clock at `at` — the date and time the roster is written in. */
export function istWallClock(at: Date = new Date()): { date: string; time: string } {
  return {
    date: at.toLocaleDateString("en-CA", { timeZone: IST_TIME_ZONE }),
    // hourCycle h23 rather than hour12:false: the latter renders midnight as
    // "24:00" on some ICU builds, which would compare after every shift end.
    time: new Intl.DateTimeFormat("en-GB", {
      timeZone: IST_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at),
  };
}

/** `YYYY-MM-DD` a whole number of days either side of another. */
export function shiftDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const hm = (t: string) => (t || "").slice(0, 5);

/** Does this shift cover `date`/`time` (both IST)? An end before the start is
    an overnight shift, so it also covers the small hours of the next day. */
function shiftCovers(s: DriverShift, date: string, time: string): boolean {
  const start = hm(s.start_time);
  const end = hm(s.end_time);
  if (end > start) return s.work_date === date && time >= start && time < end;
  if (end < start) {
    return (
      (s.work_date === date && time >= start) ||
      (s.work_date === shiftDate(date, -1) && time < end)
    );
  }
  return false; // start === end is rejected by the table's own check constraint
}

/** The shift a driver is inside right now, or null. Null with an empty roster
    means "no hours set", not "off" — see `isOnDutyAt`. */
export function shiftCovering(shifts: DriverShift[], at: Date = new Date()): DriverShift | null {
  const { date, time } = istWallClock(at);
  return shifts.find((s) => shiftCovers(s, date, time)) || null;
}

/**
 * Mirror of the SQL `driver_on_duty()`. A driver with no rostered hours at all
 * is available around the clock — that is what let the roster be added without
 * standing down every driver already in the database, and dispatch still works
 * that way, so the board must too.
 */
export function isOnDutyAt(shifts: DriverShift[], at: Date = new Date()): boolean {
  if (shifts.length === 0) return true;
  return shiftCovering(shifts, at) !== null;
}

/** The next shift starting after `at`, for "back on at …". */
export function nextShiftAfter(shifts: DriverShift[], at: Date = new Date()): DriverShift | null {
  const { date, time } = istWallClock(at);
  return (
    shifts
      .filter((s) => s.work_date > date || (s.work_date === date && hm(s.start_time) > time))
      .sort((a, b) =>
        a.work_date === b.work_date
          ? hm(a.start_time).localeCompare(hm(b.start_time))
          : a.work_date.localeCompare(b.work_date)
      )[0] || null
  );
}

/**
 * `STOOD_DOWN` is the `is_active` flag — the family has taken this driver off
 * the fleet entirely. `OFF_SHIFT` is a driver who is on the fleet but outside
 * their rostered hours. Only `ON_DUTY` can be dispatched a ride.
 */
export type DutyState = "ON_DUTY" | "OFF_SHIFT" | "STOOD_DOWN";

export function dutyState(
  driver: Pick<Driver, "is_active">,
  shifts: DriverShift[],
  at: Date = new Date()
): DutyState {
  if (!driver.is_active) return "STOOD_DOWN";
  return isOnDutyAt(shifts, at) ? "ON_DUTY" : "OFF_SHIFT";
}

export const DUTY_LABELS: Record<DutyState, string> = {
  ON_DUTY: "On duty",
  OFF_SHIFT: "Off shift",
  STOOD_DOWN: "Stood down",
};

export function dutyColors(state: DutyState): { bg: string; fg: string } {
  switch (state) {
    case "ON_DUTY":
      return { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" };
    case "OFF_SHIFT":
      return { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" };
    default:
      return { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" };
  }
}

/** A fix older than this is history, not a position. Ten minutes is what
    `transport_supply()` counts as live, so the map agrees with dispatch. */
export const FIX_FRESH_MS = 10 * 60 * 1000;

export function isFixFresh(lastUpdated: string | null | undefined, at: Date = new Date()): boolean {
  if (!lastUpdated) return false;
  const t = new Date(lastUpdated).getTime();
  return Number.isFinite(t) && at.getTime() - t < FIX_FRESH_MS;
}

/** "just now", "6 min ago", "3 h ago", "2 days ago" — how stale a fix is
    matters more on this board than the clock time it arrived at. */
export function formatSince(iso: string | null | undefined, at: Date = new Date()): string {
  if (!iso) return "never";
  const ms = at.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "never";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

// ---------------------------------------------------------------------------
// Planning: how long a ride takes, when a car is free, what it costs
// ---------------------------------------------------------------------------

/** What a ride with no estimate is assumed to take — the old ±90 minute rule. */
export const RIDE_DEFAULT_MINUTES = 90;

/**
 * Twin of `public.estimate_ride_minutes` (20261007): straight-line × 1.4 for
 * roads at 30 km/h, plus 15 minutes for loading, rounded up to five and kept
 * between 20 and 600. Change both together.
 */
export function estimateRideMinutes(a: LatLng | null | undefined, b: LatLng | null | undefined): number | null {
  if (!a || !b) return null;
  const km = haversineMeters(a, b) / 1000;
  const raw = Math.ceil(((km * 1.4) / 30) * 60 + 15);
  const rounded = Math.ceil(raw / 5) * 5;
  return Math.min(600, Math.max(20, rounded));
}

/** The span a ride occupies its car for, in epoch ms. */
export function rideWindow(r: Pick<Ride, "scheduled_time" | "est_duration_minutes">): { start: number; end: number } {
  const start = new Date(r.scheduled_time).getTime();
  return { start, end: start + (r.est_duration_minutes || RIDE_DEFAULT_MINUTES) * 60000 };
}

/** Half-open overlap, matching transport_supply: touching ends don't clash. */
export function rideOverlaps(
  a: Pick<Ride, "scheduled_time" | "est_duration_minutes">,
  b: Pick<Ride, "scheduled_time" | "est_duration_minutes">
): boolean {
  const x = rideWindow(a);
  const y = rideWindow(b);
  return x.start < y.end && y.start < x.end;
}

/** Rides that hold a car — the same three statuses dispatch counts. */
export function holdsCar(r: Pick<Ride, "status">): boolean {
  return r.status === "SCHEDULED" || r.status === "EN_ROUTE" || r.status === "IN_PROGRESS";
}

/** Twin of `public.vehicle_available_at`: hire dates and daily hours. */
export function isVehicleAvailableAt(
  v: Pick<FleetVehicle, "hire_start" | "hire_end" | "avail_from" | "avail_to">,
  at: Date = new Date()
): boolean {
  const { date, time } = istWallClock(at);
  if (v.hire_start && v.hire_start > date) return false;
  if (v.hire_end && v.hire_end < date) return false;
  if (!v.avail_from || !v.avail_to) return true;
  const from = hm(v.avail_from);
  const to = hm(v.avail_to);
  if (to > from) return time >= from && time < to;
  if (to < from) return time >= from || time < to;
  return true;
}

/** Whether a car can be booked by hand for a ride, and if not, why. The same
    checks, in the same order, as `admin_assign_vehicle` (20261025): seats,
    hire dates and daily hours, then any other live ride holding the car. */
export type CarFit = "free" | "small" | "off" | "busy";

export function vehicleFit(
  v: Pick<FleetVehicle, "id" | "seats" | "hire_start" | "hire_end" | "avail_from" | "avail_to">,
  rides: Pick<Ride, "ride_id" | "vehicle_id" | "status" | "scheduled_time" | "est_duration_minutes">[],
  probe: Pick<Ride, "scheduled_time" | "est_duration_minutes"> & { ride_id?: string | null },
  party: number
): CarFit {
  if (v.seats < party) return "small";
  if (!isVehicleAvailableAt(v, new Date(probe.scheduled_time))) return "off";
  if (rides.some((r) => r.vehicle_id === v.id && r.ride_id !== probe.ride_id && holdsCar(r) && rideOverlaps(r, probe)))
    return "busy";
  return "free";
}

export const CAR_FIT_LABELS: Record<CarFit, string> = {
  free: "free",
  small: "too few seats",
  off: "not hired then",
  busy: "booked then",
};

/** The cars that could take a ride, A–Z, and how many could not, by reason.
    `rideId` is the ride itself when changing its car, so its own booking
    doesn't count against it. Without a time only the seats can be judged. */
export function availableCars<
  V extends Pick<FleetVehicle, "id" | "vehicle_name" | "seats" | "hire_start" | "hire_end" | "avail_from" | "avail_to">
>(
  vehicles: V[],
  rides: Pick<Ride, "ride_id" | "vehicle_id" | "status" | "scheduled_time" | "est_duration_minutes">[],
  whenIso: string | null,
  est: number | null,
  party: number,
  rideId?: string | null
): { free: V[]; hidden: Partial<Record<CarFit, number>> } {
  const free: V[] = [];
  const hidden: Partial<Record<CarFit, number>> = {};
  for (const v of vehicles) {
    const fit: CarFit = whenIso
      ? vehicleFit(v, rides, { ride_id: rideId ?? null, scheduled_time: whenIso, est_duration_minutes: est }, party)
      : v.seats < party
      ? "small"
      : "free";
    if (fit === "free") free.push(v);
    else hidden[fit] = (hidden[fit] || 0) + 1;
  }
  free.sort((a, b) => a.vehicle_name.localeCompare(b.vehicle_name) || a.seats - b.seats);
  return { free, hidden };
}

/** "4 free · 2 booked then, 1 not hired then": what a car list leaves out. */
export function availabilityNote(freeCount: number, hidden: Partial<Record<CarFit, number>>, timed: boolean): string {
  const parts = (["busy", "off", "small"] as CarFit[])
    .filter((k) => hidden[k])
    .map((k) => `${hidden[k]} ${CAR_FIT_LABELS[k]}`);
  const head =
    freeCount === 0
      ? `No car is free${timed ? " then" : ""}`
      : `${freeCount} free${timed ? "" : " — pick a time to check bookings"}`;
  return parts.length ? `${head} · ${parts.join(", ")}` : head;
}

/** Who takes a manual ride on this car: an active driver attached to it,
    on duty at that time first, then the longest-serving. Twin of
    `public.car_driver_for`. Null when nobody drives the car. */
export function carDriverFor(
  vehicleId: string | null | undefined,
  drivers: Pick<Driver, "driver_id" | "vehicle_id" | "is_active" | "created_at">[],
  shiftsByDriver: Record<string, DriverShift[]>,
  at: Date | null
): string | null {
  if (!vehicleId) return null;
  const onCar = drivers.filter((d) => d.vehicle_id === vehicleId && d.is_active);
  if (onCar.length === 0) return null;
  const onDuty = (d: (typeof onCar)[number]) => (at ? isOnDutyAt(shiftsByDriver[d.driver_id] || [], at) : false);
  const sorted = [...onCar].sort(
    (a, b) => Number(onDuty(b)) - Number(onDuty(a)) || (a.created_at || "").localeCompare(b.created_at || "")
  );
  return sorted[0].driver_id;
}

/** Who is on which ride (`ride_guests`, without the PIN). */
export type RideGuestLink = { ride_id: string; guest_id: string };

/** A ride a guest is committed to: from a queued request to a trip under way.
    Wider than `holdsCar`, because a guest waiting for a car is still busy. */
export function isLiveRide(r: Pick<Ride, "status">): boolean {
  return r.status === "PENDING_DISPATCH" || holdsCar(r);
}

/** "10:30–11:15", Kolkata time. */
export function formatRideWindow(r: Pick<Ride, "scheduled_time" | "est_duration_minutes">): string {
  const w = rideWindow(r);
  return `${istWallClock(new Date(w.start)).time}–${istWallClock(new Date(w.end)).time}`;
}

/** The first of these guests who is already on another live ride overlapping
    the probe, and that ride. Twin of `public.assert_guest_free` (20261026),
    which refuses the same thing in the database. */
export function guestClash(
  guestIds: string[],
  rides: Pick<Ride, "ride_id" | "status" | "scheduled_time" | "est_duration_minutes">[],
  links: RideGuestLink[],
  probe: Pick<Ride, "scheduled_time" | "est_duration_minutes"> & { ride_id?: string | null }
): { guestId: string; ride: (typeof rides)[number] } | null {
  if (guestIds.length === 0) return null;
  const wanted = new Set(guestIds);
  const byId = new Map(rides.map((r) => [r.ride_id, r]));
  const hits = links
    .filter((l) => wanted.has(l.guest_id) && l.ride_id !== probe.ride_id)
    .map((l) => ({ guestId: l.guest_id, ride: byId.get(l.ride_id) }))
    .filter((h): h is { guestId: string; ride: (typeof rides)[number] } => !!h.ride && isLiveRide(h.ride) && rideOverlaps(h.ride, probe))
    .sort((a, b) => a.ride.scheduled_time.localeCompare(b.ride.scheduled_time));
  return hits[0] || null;
}

/** The two refusals 20261026 raises, by the HINT it sends with them. */
export const RIDE_OVERLAP_HINTS = { car: "RIDE_CAR_OVERLAP", guest: "RIDE_GUEST_OVERLAP" } as const;

/**
 * Words for a refused ride write. The database's own sentences are written
 * for the family and are shown as they are; a guest gets their own wording
 * for the one refusal they can cause (booking a second cab for the same
 * time), with the window the database named.
 */
export function friendlyRideError(
  err: { message: string; hint?: string | null } | null | undefined,
  audience: "family" | "guest"
): string {
  if (!err) return "";
  if (audience === "guest") {
    if (err.hint === RIDE_OVERLAP_HINTS.guest) {
      const when = /ride (\d{2}:\d{2}–\d{2}:\d{2} on [^.(]+?)(?: \(|\.)/.exec(err.message)?.[1];
      return `You already have a cab booked${when ? ` for ${when}` : " around that time"}. Cancel that one first, or choose a time after it ends.`;
    }
    if (err.hint === RIDE_OVERLAP_HINTS.car) {
      return "That car has just been booked for someone else. Please try again — we'll find you another.";
    }
  }
  return err.message;
}

/** Hired on that day: inside the hire dates, or with none set. Daily hours
    are a matter of when, not whether — the timeline hatches them. */
export function isHiredOn(v: Pick<FleetVehicle, "hire_start" | "hire_end">, date: string): boolean {
  return (!v.hire_start || v.hire_start <= date) && (!v.hire_end || v.hire_end >= date);
}

/** What `admin_assign_vehicle` answers, in words for the family. */
export const ASSIGN_CAR_ERRORS: Record<string, string> = {
  NOT_FOUND: "That ride no longer exists.",
  UNDER_WAY: "That trip is already under way — a car can't be changed now.",
  CLOSED: "That ride is finished or cancelled.",
  VEHICLE_NOT_IN_EVENT: "That car is not on this wedding.",
  TOO_SMALL: "That car has too few seats for this party.",
  CAR_UNAVAILABLE: "That car isn't hired, or isn't available, at that time.",
  CAR_BUSY: "That car is already booked for an overlapping ride.",
};

/** "08–20", "22–06", or "24h". */
export function formatAvailability(v: Pick<FleetVehicle, "avail_from" | "avail_to">): string {
  if (!v.avail_from || !v.avail_to) return "24h";
  const short = (t: string) => (hm(t).endsWith(":00") ? hm(t).slice(0, 2) : hm(t));
  return `${short(v.avail_from)}–${short(v.avail_to)}`;
}

/** Hire length in days, inclusive; 1 when the dates aren't set. */
export function hireDays(v: Pick<FleetVehicle, "hire_start" | "hire_end">): number {
  if (!v.hire_start || !v.hire_end) return 1;
  return Math.max(1, datesBetween(v.hire_start, v.hire_end).length);
}

export type HireUsage = {
  days: number;
  /** Hours and km on the busiest-case basis: spread evenly over the days. */
  hours: number;
  km: number;
  trips: number;
};

export type HireCost = {
  base: number;
  extraHours: number;
  extraKm: number;
  extras: number;
  /** Charges billed at actuals — listed, never summed. */
  actuals: string[];
  total: number;
};

/**
 * An estimate of what the contract will bill for `usage`. PACKAGE overage is
 * worked out per day against the daily allowance, using the average day — the
 * vendor's slip will differ when one day runs long, which is why `total_cost`
 * stays the agreed figure and this is shown beside it.
 */
export function estimateHireCost(
  v: Pick<
    FleetVehicle,
    "rate_type" | "rate_amount" | "rate_per" | "pkg_hours" | "pkg_km" | "extra_hour_rate" | "extra_km_rate" | "extra_charges"
  >,
  usage: HireUsage
): HireCost {
  const days = Math.max(1, usage.days);
  const rate = Number(v.rate_amount) || 0;
  let base = 0;
  let extraHours = 0;
  let extraKm = 0;
  if ((v.rate_type || "FIXED") === "PACKAGE") {
    base = rate * days;
    const overH = Math.max(0, usage.hours - (Number(v.pkg_hours) || 0) * days);
    const overK = Math.max(0, usage.km - (Number(v.pkg_km) || 0) * days);
    extraHours = Math.ceil(overH) * (Number(v.extra_hour_rate) || 0);
    extraKm = Math.ceil(overK) * (Number(v.extra_km_rate) || 0);
  } else {
    base = (v.rate_per || "DAY") === "HIRE" ? rate : rate * days;
  }
  let extras = 0;
  const actuals: string[] = [];
  for (const c of v.extra_charges || []) {
    const amt = Number(c.amount) || 0;
    if (c.basis === "ACTUALS") actuals.push(c.label);
    else if (c.basis === "DAY") extras += amt * days;
    else if (c.basis === "TRIP") extras += amt * usage.trips;
    else extras += amt;
  }
  return { base, extraHours, extraKm, extras, actuals, total: base + extraHours + extraKm + extras };
}

/** "₹2,500/day", "₹40,000 hire", "8h·80km ₹3,000 +₹250/h +₹18/km", or null. */
export function formatRate(
  v: Pick<FleetVehicle, "rate_type" | "rate_amount" | "rate_per" | "pkg_hours" | "pkg_km" | "extra_hour_rate" | "extra_km_rate">
): string | null {
  if (v.rate_amount === null || v.rate_amount === undefined) return null;
  const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
  if ((v.rate_type || "FIXED") === "PACKAGE") {
    const pkg = [v.pkg_hours ? `${v.pkg_hours}h` : null, v.pkg_km ? `${v.pkg_km}km` : null].filter(Boolean).join("·");
    const extras = [
      v.extra_hour_rate ? `+${inr(v.extra_hour_rate)}/h` : null,
      v.extra_km_rate ? `+${inr(v.extra_km_rate)}/km` : null,
    ].filter(Boolean);
    return [pkg, inr(v.rate_amount), ...extras].filter(Boolean).join(" ");
  }
  return `${inr(v.rate_amount)}${(v.rate_per || "DAY") === "HIRE" ? " hire" : "/day"}`;
}
