"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { supabase } from "../../lib/supabaseClient";
import { downloadCSV, type CsvCell } from "../../lib/csv";
import { selectWithMoney } from "../../lib/money";
import {
  derivePaymentStatus,
  filterRows,
  formatINR,
  paymentBg,
  paymentFg,
  siteOrigin,
  toWhatsAppDigits,
  whatsappUrl,
} from "../../lib/format";
import { btn, btnGhost, card, input, td, th } from "../../lib/ui";
import {
  DataTable,
  DropdownMenu,
  KpiGroup,
  LabeledField,
  Modal,
  RecordSheet,
  NoMatches,
  Pager,
  ResetColumnsButton,
  ColumnsMenu,
  SearchInput,
  SectionHeader,
  stickyColStyle,
  Tile,
  usePagedList,
  type MenuItem,
} from "./ui";
import { useColumnWidths, type ColumnSpec } from "../../lib/useColumnWidths";
import { LiveStatus } from "./StateViews";
import {
  datesBetween,
  DUTY_LABELS,
  dutyColors,
  dutyState,
  formatClock,
  formatRideTime,
  formatShift,
  formatShiftDate,
  formatSince,
  timeLeftUntil,
  CANCELLED_BY_LABELS,
  isFixFresh,
  istToday,
  istWallClock,
  RIDE_QUEUE_HOURS,
  LOCATION_TYPE_LABELS,
  navigationUrl,
  nextShiftAfter,
  rideStatusColors,
  RIDE_STATUS_LABELS,
  RIDE_KIND_LABELS,
  formatAvailability,
  formatRate,
  CHARGE_BASIS_LABELS,
  shiftCovering,
  ASSIGN_CAR_ERRORS,
  availabilityNote,
  availableCars,
  CAR_FIT_LABELS,
  carDriverFor,
  holdsCar,
  isManual,
  rideOverlaps,
  vehicleFit,
  type AuthorizedLocation,
  type Driver,
  type DriverLocation,
  type DriverShift,
  type DutyState,
  type FleetVehicle,
  type LocationType,
  type Ride,
  type RideDecline,
  type RideGuestLink,
  type TransportCoverage,
} from "../../lib/transport";
import { parseMapsLink, validLatLng, type LatLng } from "../../lib/geo";
import PlacePicker, { roundCoord } from "./transport/PlacePicker";
import type { MapMarker } from "./LiveMap";
import DriverPhoto from "./DriverPhoto";
import { oneOf, useStickyState } from "../../lib/sticky";
import VehicleTermsFields, { termsFromVehicle, termsToRow, withoutMoney, type VehicleTerms } from "./transport/VehicleTermsFields";
import DuplicateVehicleDialog from "./transport/DuplicateVehicleDialog";
import PlannedRideDialog, { type PlannerPrefill } from "./transport/PlannedRideDialog";
import FleetTimeline from "./transport/FleetTimeline";
import { RIDE_KIND_ICON, RIDE_KIND_TONE } from "./transport/rideKind";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarRange,
  Car,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  CircleCheckBig,
  Zap,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  Hourglass,
  Loader2,
  MapPin,
  MessageCircle,
  MoreVertical,
  Navigation,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Download,
  ChevronDown,
  Truck,
  UserCheck,
  UserPlus,
  Users2,
  WifiOff,
  X,
} from "lucide-react";

const LiveMap = dynamic(() => import("./LiveMap"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 420,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-surface-alt)",
        borderRadius: "var(--radius-md)",
        color: "var(--color-text-muted)",
      }}
    >
      <Loader2 size={20} className="spin" />
    </div>
  ),
});

type VendorLite = { id: string; name: string; category: string };
type GuestLite = { id: string; name: string; contact: string | null; invited_count?: number | null };

type Props = {
  /** The wedding currently open in the deck. Every row here is scoped to it. */
  eventId: string;
  /** Used only in the message sent to a driver, so it names their wedding. */
  eventName: string;
  /** Add and edit cars, drivers, shifts and places, and plan and dispatch
      rides (canWriteTransport: writers and the fleet coordinator). False for
      a viewer — the database refuses their writes either way, but the UI
      shouldn't offer buttons that are only going to be rejected. */
  canEdit: boolean;
  /** The guest booking window and deleting a place: full writers only
      (canWrite), not the fleet coordinator (20261027). */
  canEditEvent?: boolean;
  /** Whether guests can ask for a cab at all. The switch itself lives on the
      Events tab; this board only reports it, because a dispatcher wondering
      why no requests are coming in deserves the answer on the page they are
      already looking at. */
  bookingEnabled: boolean;
  vendors: VendorLite[];
  guests: GuestLite[];
  /** The signed-in account: whose hidden columns to use, and whether a car
      is theirs to delete. */
  currentUserId?: string | null;
  /** False for a coordinator: no rates, costs or payments anywhere here. */
  showMoney?: boolean;
  /** The owner or an admin deletes any car; an editor only one they added. */
  canDelete?: (row: { created_by?: string | null }) => boolean;
  /** The owner or an admin: may delete drivers and rides (20261025). */
  canAdmin?: boolean;
  /** Turns a database or network error into something the reader can act on
      (the deck's describeSaveError). Without it the raw message is shown —
      "new row violates row-level security policy for table rides". */
  describeError?: (err: any) => string;
};

const PAGE_SIZE = 25;

/** A plate, or "TBA" for a car whose registration isn't known yet. */
const plateOf = (v: Pick<FleetVehicle, "vehicle_plate">) => v.vehicle_plate?.trim() || "TBA";
const LOCATION_TYPES: LocationType[] = ["AIRPORT", "STATION", "BUS_STAND", "HOTEL", "VENUE", "OTHER"];

// The columns of the Transport tables, before anyone drags them wider or
// narrower (lib/useColumnWidths.ts). The Roster's are one per day and built
// inside the component.
const ACTIONS: ColumnSpec = { key: "actions", label: "Actions", width: 52, min: 52, resizable: false };
const RIDE_COLUMNS: ColumnSpec[] = [
  { key: "when", label: "When", width: 170, min: 110, hideable: false },
  { key: "guest", label: "Guest", width: 170 },
  { key: "route", label: "Route", width: 270, min: 120 },
  { key: "driver", label: "Driver / vehicle", width: 160 },
  { key: "status", label: "Status", width: 210, min: 110 },
  { key: "trip", label: "Trip", width: 90 },
  ACTIONS,
];
const DRIVER_COLUMNS: ColumnSpec[] = [
  { key: "name", label: "Name", width: 190, min: 120, hideable: false },
  { key: "phone", label: "Phone", width: 130 },
  { key: "vehicle", label: "Vehicle", width: 180 },
  { key: "hours", label: "Hours", width: 180 },
  { key: "lastSeen", label: "Last seen", width: 140 },
  { key: "km", label: "Total km", width: 90 },
  { key: "status", label: "Status", width: 140 },
  ACTIONS,
];
const FLEET_COLUMNS: ColumnSpec[] = [
  { key: "vehicle", label: "Vehicle", width: 180, min: 110, hideable: false },
  { key: "plate", label: "Plate", width: 120 },
  { key: "seats", label: "Seats", width: 70 },
  { key: "vendor", label: "Vendor", width: 170 },
  { key: "hired", label: "Hired", width: 200 },
  { key: "rate", label: "Rate", width: 150 },
  { key: "money", label: "Cost / paid / left", width: 260, min: 120 },
  { ...ACTIONS, width: 112, min: 112 },
];
const PLACE_COLUMNS: ColumnSpec[] = [
  { key: "name", label: "Name", width: 300, min: 140, hideable: false },
  { key: "type", label: "Type", width: 150 },
  { key: "coords", label: "Coordinates", width: 200 },
  { key: "geofence", label: "Geofence", width: 110 },
  { ...ACTIONS, width: 76, min: 76 },
];

export default function TransportTab({
  eventId,
  eventName,
  canEdit,
  canEditEvent = false,
  bookingEnabled,
  vendors,
  guests,
  currentUserId = null,
  showMoney = true,
  canDelete = () => false,
  canAdmin = false,
  describeError = (err: any) => err?.message || String(err),
}: Props) {
  // Remembered per event (lib/sticky.ts): someone working the roster all
  // morning should not be dropped back on the map by every reload.
  const [sub, setSub] = useStickyState<"live" | "rides" | "timeline" | "drivers" | "fleet" | "shifts" | "places">(
    `wcd.transport.sub.${eventId}`,
    "live",
    oneOf("live", "rides", "timeline", "drivers", "fleet", "shifts", "places")
  );
  const [timelineDate, setTimelineDate] = useStickyState<string>(
    `wcd.transport.timeline.${eventId}`,
    istToday(),
    (v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
  );

  const [locations, setLocations] = useState<AuthorizedLocation[]>([]);
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [positions, setPositions] = useState<Record<string, DriverLocation>>({});
  const [rides, setRides] = useState<Ride[]>([]);
  const [shifts, setShifts] = useState<DriverShift[]>([]);
  const [coverage, setCoverage] = useState<TransportCoverage | null>(null);
  // Set once, if 20260914 hasn't been applied yet, so the tab explains itself
  // instead of showing an empty roster that looks like lost data.
  const [shiftsUnavailable, setShiftsUnavailable] = useState(false);
  // Every time a driver turned a trip down or handed it back. Powers both the
  // "Driver dropped out" filter and the badge on the row.
  const [declines, setDeclines] = useState<RideDecline[]>([]);
  // The ride sheet: everything about one ride, including what only fit in the
  // row's tooltips (the whole status story, who turned it down), and its
  // actions. Opened by tapping the ride's time.
  const [rideDetailId, setRideDetailId] = useState<string | null>(null);
  // Who is on which ride — never the PIN — so the planner can stop a guest
  // being booked into two cars at once before the database has to.
  const [rideGuests, setRideGuests] = useState<RideGuestLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Whether marker positions are still arriving over the websocket. Starts
  // "reconnecting" rather than "live": until the channel says SUBSCRIBED we
  // genuinely do not know, and claiming live updates we may not have is the
  // one thing this is here to stop.
  const [liveState, setLiveState] = useState<"live" | "reconnecting" | "off">("reconnecting");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [rideQuery, setRideQuery] = useState("");
  const [driverQuery, setDriverQuery] = useState("");
  const [vehicleQuery, setVehicleQuery] = useState("");

  // ---- forms ----
  const [vehicleModal, setVehicleModal] = useState<string | null>(null); // "__new__" | id
  const [veName, setVeName] = useState("");
  const [vePlate, setVePlate] = useState("");
  const [veSeats, setVeSeats] = useState("4");
  const [veVendor, setVeVendor] = useState("");
  const [veStart, setVeStart] = useState("");
  const [veEnd, setVeEnd] = useState("");
  const [veCost, setVeCost] = useState("");
  const [vePaid, setVePaid] = useState("");
  const [veNotes, setVeNotes] = useState("");
  const [veTerms, setVeTerms] = useState<VehicleTerms>(() => termsFromVehicle());
  const [dupVehicle, setDupVehicle] = useState<FleetVehicle | null>(null);
  // `planKey` remounts the planner each time it opens, so it starts clean.
  const [planner, setPlanner] = useState<PlannerPrefill | false>(false);
  const [planKey, setPlanKey] = useState(0);

  const [driverModal, setDriverModal] = useState<string | null>(null);
  const [drName, setDrName] = useState("");
  const [drPhone, setDrPhone] = useState("");
  const [drVehicle, setDrVehicle] = useState("");
  const [drPin, setDrPin] = useState("");

  const [placeModal, setPlaceModal] = useState<string | null>(null);
  const [plName, setPlName] = useState("");
  const [plLat, setPlLat] = useState("");
  const [plLng, setPlLng] = useState("");
  const [plRadius, setPlRadius] = useState("250");
  const [plType, setPlType] = useState<LocationType>("HOTEL");
  // Where the dialog's map centres. Moved when coordinates are typed or pasted,
  // never by a click on the map — that would yank the view out from under it.
  const [plFocus, setPlFocus] = useState<LatLng | null>(null);

  // roster form
  const [shDriver, setShDriver] = useState("");
  const [shFrom, setShFrom] = useState("");
  const [shTo, setShTo] = useState("");
  const [shStart, setShStart] = useState("06:00");
  const [shEnd, setShEnd] = useState("23:00");
  const [shNotes, setShNotes] = useState("");

  // booking-window override
  const [winStart, setWinStart] = useState("");
  const [winEnd, setWinEnd] = useState("");
  const [winBuffer, setWinBuffer] = useState("2");

  const [reassignRide, setReassignRide] = useState<Ride | null>(null);
  // Booking a car by hand (20261025): the ride, and the car picked for it.
  const [carRide, setCarRide] = useState<Ride | null>(null);
  const [carChoice, setCarChoice] = useState("");
  const [reassignDriver, setReassignDriver] = useState("");

  // Duty is a function of the clock, not of anything we fetch, so the board
  // has to re-evaluate on its own — otherwise a driver whose shift starts at
  // six is still shown off at ten past.
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Which driver the map is following. An id rather than a point, so the map
  // keeps up as their fixes arrive — the old `focus` was a one-shot LatLng, so
  // "Locate" put a moving car in the middle of the screen once and then let it
  // drive off the edge. Remembered per event, like the sub-tab.
  const [followDriverId, setFollowDriverId] = useStickyState<string | null>(
    `wcd.transport.follow.${eventId}`,
    null,
    (v): v is string | null => v === null || typeof v === "string"
  );

  // ---- loading ------------------------------------------------------------
  const loadAll = useCallback(async () => {
    const [l, v, d, p, r, sh, cov, dec, rg] = await Promise.all([
      supabase.from("authorized_locations").select("*").eq("event_id", eventId).order("name"),
      // Rates and costs come from their own view (migration 20261015).
      selectWithMoney<FleetVehicle>("fleet_vehicles", eventId, "vehicle_name"),
      supabase.from("drivers").select("*").eq("event_id", eventId).order("name"),
      supabase.from("driver_locations").select("*").eq("event_id", eventId),
      supabase.from("rides").select("*").eq("event_id", eventId).order("scheduled_time"),
      supabase.from("driver_shifts").select("*").eq("event_id", eventId).order("work_date"),
      supabase.rpc("admin_transport_coverage", { p_event: eventId }),
      // Absent until 20260918. Tolerated the same way shifts and coverage are,
      // so the tab keeps working on a project that hasn't been migrated.
      supabase.from("ride_declines").select("*").eq("event_id", eventId).order("declined_at", { ascending: false }),
      supabase.from("ride_guests").select("ride_id,guest_id").eq("event_id", eventId),
    ]);
    setRideGuests(rg.error ? [] : ((rg.data as RideGuestLink[]) || []));
    // Rosters and coverage arrive with 20260914. Until it is applied the rest
    // of the tab has to keep working, so their errors are recorded rather than
    // raised — the Shifts tab says what to run.
    setShiftsUnavailable(!!sh.error || !!cov.error);
    setDeclines(dec.error ? [] : ((dec.data as RideDecline[]) || []));
    setShifts(sh.error ? [] : ((sh.data as DriverShift[]) || []));
    setCoverage(
      cov.error ? null : ((Array.isArray(cov.data) ? cov.data[0] : cov.data) as TransportCoverage | null)
    );
    const firstError = l.error || v.error || d.error || p.error || r.error;
    if (firstError) {
      setError(describeError(firstError));
      return;
    }
    setError(null);
    setLocations((l.data as AuthorizedLocation[]) || []);
    setVehicles((v.data as FleetVehicle[]) || []);
    setDrivers((d.data as Driver[]) || []);
    setRides((r.data as Ride[]) || []);
    const map: Record<string, DriverLocation> = {};
    ((p.data as DriverLocation[]) || []).forEach((row) => (map[row.driver_id] = row));
    setPositions((prev) => ({ ...prev, ...map }));
  }, [eventId]);

  // Every 20s while the tab is on screen; nothing while it is hidden (a phone
  // in a pocket was polling all day), and at once when it comes back.
  useEffect(() => {
    loadAll();
    const t = setInterval(() => {
      if (!document.hidden) loadAll();
    }, 20000);
    const onBack = () => {
      if (!document.hidden) loadAll();
    };
    document.addEventListener("visibilitychange", onBack);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [loadAll]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Seed the window form from whatever is actually in force. Only an explicit
  // override goes into the date boxes — a derived window leaves them blank, so
  // saving without touching them doesn't silently pin it.
  useEffect(() => {
    if (!coverage) return;
    setWinStart(coverage.is_override ? coverage.window_start || "" : "");
    setWinEnd(coverage.is_override ? coverage.window_end || "" : "");
    setWinBuffer(String(coverage.buffer_days ?? 2));
  }, [coverage]);

  // Broadcast gives near-real-time marker movement; the 20s poll above is the
  // fallback if a project has Realtime broadcast turned off.
  //
  // Private, so it is RLS-checked: only an account that can read this event may
  // join, and only the database (via `driver_ping`) can send on it. The public
  // channel of the same name that drivers once sent to was readable and
  // writable by anyone holding the anon key and the event id (20260928).
  useEffect(() => {
    let cancelled = false;
    const channel = supabase.channel(`drivers-live:${eventId}`, {
      config: { private: true },
    });
    channel.on("broadcast", { event: "pos" }, ({ payload }) => {
      if (!payload?.driver_id) return;
      setPositions((prev) => ({
        ...prev,
        [payload.driver_id]: {
          driver_id: payload.driver_id,
          lat: payload.lat,
          lng: payload.lng,
          heading: payload.heading ?? null,
          speed: payload.speed ?? null,
          last_updated: payload.at || new Date().toISOString(),
        },
      }));
    });
    // A websocket that drops does it silently: the markers simply stop moving,
    // and a family watching a cab cannot tell a driver who has parked from a
    // socket that died ten minutes ago. Those need different reactions, so the
    // channel's state is surfaced rather than swallowed. The 20s poll above
    // keeps the map roughly right meanwhile, which is why this is a quiet chip
    // and not an alarm.
    // A private join is authorised by the socket's JWT, so hand it the signed-in
    // session's token before joining rather than racing the client's own sync.
    supabase.realtime
      .setAuth()
      .catch(() => {})
      .then(() => {
        if (cancelled) return;
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED") setLiveState("live");
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setLiveState("reconnecting");
          else if (status === "CLOSED") setLiveState("off");
        });
      });
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  // Auto-dispatch keeps working while this tab is open: anything nobody was
  // free for, and anything now inside its 90-minute window, gets another pass.
  useEffect(() => {
    if (!canEdit) return; // a viewer can't dispatch, and the RPC would refuse
    // Skipped while hidden: the server's own sweep (pg_cron, every minute since
    // 20261029) retries queued requests regardless. A failure here is only
    // logged — it repeats every minute, and the manual Re-run says so aloud.
    async function run() {
      if (document.hidden) return;
      const { error: e } = await supabase.rpc("redispatch_due_rides", { p_event: eventId });
      if (e) console.warn("redispatch_due_rides failed:", e.message);
      loadAll();
    }
    run();
    const t = setInterval(run, 60000);
    return () => clearInterval(t);
  }, [loadAll, canEdit, eventId]);

  // A ride's ⋮ menu and its sheet (tap the time) offer the same list.
  function rideMenuItems(r: Ride): MenuItem[] {
    const open = r.status === "PENDING_DISPATCH" || r.status === "SCHEDULED";
    const underWay = r.status === "EN_ROUTE" || r.status === "IN_PROGRESS";
    const items: MenuItem[] = [];
    // The trip itself: change it while it hasn't
    // started; copy any ride, done or cancelled too.
    if (canEdit && open)
      items.push({ label: "Edit ride", icon: Pencil, onClick: () => openPlanner({ ride: r, mode: "edit" }) });
    if (canEdit)
      items.push({ label: "Duplicate ride", icon: Copy, onClick: () => openPlanner({ ride: r, mode: "copy" }) });
    const tripItems = items.length;
    if (canEdit && open && isManual(r)) {
      items.push({ label: r.vehicle_id ? "Change car" : "Choose a car", icon: Car, onClick: () => openCarPicker(r) });
      if (r.status === "SCHEDULED" && !r.driver_id)
        items.push({ label: "Mark done", icon: CircleCheckBig, onClick: () => completeRide(r) });
      items.push({ label: "Back to auto-dispatch", icon: Zap, onClick: () => backToAuto(r) });
    } else if (canEdit && open) {
      items.push(
        {
          label: "Assign by hand",
          icon: UserPlus,
          onClick: () => {
            setReassignRide(r);
            setReassignDriver(r.driver_id || "");
          },
        },
        { label: "Book a car by hand", icon: Car, onClick: () => openCarPicker(r) },
        {
          label: "Re-run auto-dispatch",
          icon: RefreshCw,
          onClick: async () => {
            const { error: e } = await supabase.rpc("dispatch_ride_for_event", {
              p_event: eventId,
              p_ride_id: r.ride_id,
            });
            // Used to fail without a word.
            if (e) setError(describeError(e));
            loadAll();
          },
        }
      );
    }
    // A line between "the trip" and "who drives it".
    if (tripItems > 0 && items.length > tripItems) items[tripItems] = { ...items[tripItems], separator: true };
    if (canEdit && (open || underWay))
      items.push({ label: "Cancel ride", icon: X, danger: true, onClick: () => cancelRide(r) });
    if (canAdmin && !underWay)
      items.push({
        label: "Delete ride",
        icon: Trash2,
        danger: true,
        separator: items.length > 0,
        onClick: () => deleteRide(r),
      });
    return items;
  }

  // ---- lookups ------------------------------------------------------------
  const driverById = useMemo(() => {
    const m: Record<string, Driver> = {};
    drivers.forEach((d) => (m[d.driver_id] = d));
    return m;
  }, [drivers]);

  const vehicleById = useMemo(() => {
    const m: Record<string, FleetVehicle> = {};
    vehicles.forEach((v) => (m[v.id] = v));
    return m;
  }, [vehicles]);

  const locationById = useMemo(() => {
    const m: Record<string, AuthorizedLocation> = {};
    locations.forEach((l) => (m[l.id] = l));
    return m;
  }, [locations]);

  const shiftsByDriver = useMemo(() => {
    const m: Record<string, DriverShift[]> = {};
    shifts.forEach((sh) => {
      (m[sh.driver_id] ||= []).push(sh);
    });
    return m;
  }, [shifts]);

  const shiftByDriverDate = useMemo(() => {
    const m: Record<string, DriverShift> = {};
    shifts.forEach((sh) => (m[`${sh.driver_id}|${sh.work_date}`] = sh));
    return m;
  }, [shifts]);

  // The columns of the roster grid: the days the booking window covers, so
  // the family rosters exactly the span guests can book within.
  const rosterDates = useMemo(() => {
    if (coverage?.window_start && coverage?.window_end) {
      return datesBetween(coverage.window_start, coverage.window_end, 45);
    }
    const hires = vehicles.filter((v) => v.hire_start && v.hire_end);
    if (hires.length > 0) {
      const from = hires.map((v) => v.hire_start!).sort()[0];
      const to = hires.map((v) => v.hire_end!).sort().slice(-1)[0];
      return datesBetween(from, to, 45);
    }
    return [];
  }, [coverage, vehicles]);

  const carsByDate = useMemo(() => {
    const m: Record<string, number> = {};
    (coverage?.covered_dates || []).forEach((d, i) => {
      m[d] = coverage?.cars_per_date?.[i] ?? 0;
    });
    return m;
  }, [coverage]);

  const guestById = useMemo(() => {
    const m: Record<string, GuestLite> = {};
    guests.forEach((g) => (m[g.id] = g));
    return m;
  }, [guests]);
  const guestNameById = useMemo(() => Object.fromEntries(guests.map((g) => [g.id, g.name])), [guests]);

  const transportVendors = useMemo(
    () => vendors.filter((v) => v.category === "transport"),
    [vendors]
  );

  const activeRideByDriver = useMemo(() => {
    const m: Record<string, Ride> = {};
    rides.forEach((r) => {
      if (!r.driver_id) return;
      if (r.status === "EN_ROUTE" || r.status === "IN_PROGRESS") m[r.driver_id] = r;
    });
    return m;
  }, [rides]);

  // ---- who is actually driving right now ----------------------------------
  // One row per driver, carrying everything both the map and the board below
  // it need. Duty comes from the roster the same way dispatch reads it, so a
  // driver the dispatcher would send is a driver the family can see.
  const board: DriverBoardRow[] = useMemo(() => {
    const at = new Date(nowMs);
    const rank: Record<DutyState, number> = { ON_DUTY: 0, OFF_SHIFT: 1, STOOD_DOWN: 2 };
    return drivers
      .map((d) => {
        const mine = shiftsByDriver[d.driver_id] || [];
        const pos = positions[d.driver_id];
        return {
          driver: d,
          vehicle: vehicleById[d.vehicle_id || ""],
          duty: dutyState(d, mine, at),
          shift: shiftCovering(mine, at),
          next: nextShiftAfter(mine, at),
          rostered: mine.length > 0,
          pos,
          live: isFixFresh(pos?.last_updated, at),
          ride: activeRideByDriver[d.driver_id],
        };
      })
      .sort(
        (a, b) =>
          rank[a.duty] - rank[b.duty] ||
          Number(!!b.ride) - Number(!!a.ride) ||
          Number(b.live) - Number(a.live) ||
          a.driver.name.localeCompare(b.driver.name)
      );
  }, [drivers, shiftsByDriver, positions, vehicleById, activeRideByDriver, nowMs]);

  const boardByDriver = useMemo(() => {
    const m: Record<string, DriverBoardRow> = {};
    board.forEach((r) => (m[r.driver.driver_id] = r));
    return m;
  }, [board]);

  const onDuty = useMemo(() => board.filter((r) => r.duty === "ON_DUTY"), [board]);
  // On duty but never heard from: the driver hasn't opened their link, or has
  // and refused the location prompt. They can still be dispatched, which is
  // why they belong on the board even though they cannot be on the map.
  const untracked = useMemo(() => onDuty.filter((r) => !r.pos), [onDuty]);

  /**
   * Everything waiting on a person.
   *
   * The third clause is new: a ride somebody was given and has not confirmed.
   * Two triggers, whichever fires first — five minutes since it was handed
   * over, or an hour before the pickup. Elapsed time alone is wrong at both
   * ends, because a trip tomorrow that nobody has accepted is not urgent and a
   * trip in forty minutes that nobody has accepted very much is. `assigned_at`
   * is null on assignments predating 20260919, so those lean on proximity
   * alone rather than all looking overdue the moment it lands.
   */
  const needsAttention = useMemo(() => {
    const now = nowMs;
    return rides.filter((r) => {
      if (r.status === "PENDING_DISPATCH" || r.override_status === "PENDING") return true;
      if (r.status !== "SCHEDULED" || !r.driver_id || r.accepted_at) return false;
      const assigned = r.assigned_at ? new Date(r.assigned_at).getTime() : NaN;
      const pickup = new Date(r.scheduled_time).getTime();
      const heldTooLong = Number.isFinite(assigned) && now - assigned > 5 * 60 * 1000;
      const soon = Number.isFinite(pickup) && pickup > now && pickup - now < 60 * 60 * 1000;
      return heldTooLong || soon;
    });
  }, [rides, nowMs]);

  const upcoming = useMemo(
    () => rides.filter((r) => r.status === "SCHEDULED" || r.status === "EN_ROUTE" || r.status === "IN_PROGRESS"),
    [rides]
  );

  // ---- map markers --------------------------------------------------------
  const markers: MapMarker[] = useMemo(() => {
    const out: MapMarker[] = [];

    locations.forEach((l) =>
      out.push({
        id: `loc:${l.id}`,
        lat: l.lat,
        lng: l.lng,
        label: l.name,
        sublabel: `${LOCATION_TYPE_LABELS[l.type]} · ${l.radius_meters} m geofence`,
        color: "#b8902e",
        radiusMeters: l.radius_meters,
        kind: "place",
      })
    );

    // A stood-down driver is off the fleet, so off the map. Everyone else who
    // has ever reported a position gets a pin, stale fix included — the last
    // place a driver was seen is information, and dropping the pin for it left
    // the family looking at an empty map with drivers on duty.
    board.forEach((row) => {
      const { driver: d, pos } = row;
      if (!pos || row.duty === "STOOD_DOWN") return;
      out.push({
        id: `drv:${d.driver_id}`,
        lat: pos.lat,
        lng: pos.lng,
        label: row.live ? d.name : `${d.name} (last seen)`,
        sublabel: `${row.vehicle ? plateOf(row.vehicle) : "no vehicle"} · ${
          row.ride ? "on a trip" : DUTY_LABELS[row.duty].toLowerCase()
        } · ${row.live ? `live, ${formatClock(pos.last_updated)}` : formatSince(pos.last_updated, new Date(nowMs))}`,
        color: markerColor(row),
        // A heading off a fix that stopped updating is a direction the car was
        // travelling in some time ago, which reads as live movement. Drop it.
        heading: row.live ? pos.heading : null,
        kind: "driver",
      });
    });

    return out;
  }, [locations, board, nowMs]);

  // ---- following one car --------------------------------------------------
  // Everyone who can actually be drawn, in the order the board shows them —
  // this is the list the prev/next arrows step through.
  const mappable = useMemo(
    () => board.filter((row) => row.pos && row.duty !== "STOOD_DOWN"),
    [board]
  );

  // Drop the follow when that driver stops being drawable (stood down, or the
  // event was switched) rather than leaving the map pinned to a ghost.
  //
  // The empty check is load-order, not tidiness: on a reload the remembered id
  // is restored an effect before the board has fetched anything, so without it
  // this fires against an empty list and throws away the choice it was meant to
  // protect. An empty board means "we don't know yet", never "not there".
  useEffect(() => {
    if (!followDriverId || mappable.length === 0) return;
    if (!mappable.some((row) => row.driver.driver_id === followDriverId)) setFollowDriverId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappable, followDriverId]);

  // Recomputed on every fix, which is what makes the map follow rather than
  // jump once: LiveMap re-centres whenever this object changes identity.
  const focus: LatLng | null = useMemo(() => {
    const row = mappable.find((r) => r.driver.driver_id === followDriverId);
    return row?.pos ? { lat: row.pos.lat, lng: row.pos.lng } : null;
  }, [mappable, followDriverId]);

  const followIndex = mappable.findIndex((r) => r.driver.driver_id === followDriverId);

  /** Step to the next or previous car, wrapping, and starting from the first. */
  function stepFollow(delta: number) {
    if (mappable.length === 0) return;
    const next = followIndex < 0 ? 0 : (followIndex + delta + mappable.length) % mappable.length;
    setFollowDriverId(mappable[next].driver.driver_id);
  }

  // ---- filtered + paged lists --------------------------------------------
  /** Declines grouped by ride, for the filter and the row badge. */
  const declinesByRide = useMemo(() => {
    const m: Record<string, RideDecline[]> = {};
    declines.forEach((d) => (m[d.ride_id] = [...(m[d.ride_id] || []), d]));
    return m;
  }, [declines]);

  /**
   * "Show me…" over the rides list.
   *
   * `Driver dropped out` is deliberately *orthogonal* to the rest: it spans
   * every status, because a drop re-dispatches rather than cancelling. Offering
   * only "Cancelled — driver" would be a bucket that is always empty, which
   * teaches the family that drivers never drop out — the opposite of the truth.
   *
   * Rides cancelled before 20260918 have no attribution and no honest answer,
   * so they land in "other" rather than being guessed at.
   */
  const RIDE_FILTERS = [
    ["all", "All"],
    ["live", "Live"],
    ["awaiting", "Awaiting acceptance"],
    ["completed", "Completed"],
    ["cx-guest", "Cancelled — guest"],
    ["cx-us", "Cancelled — us"],
    ["cx-other", "Cancelled — other"],
    ["dropped", "Driver dropped out"],
  ] as const;
  type RideFilter = (typeof RIDE_FILTERS)[number][0];

  const [rideFilter, setRideFilter] = useStickyState<RideFilter>(
    `wcd.transport.rideFilter.${eventId}`,
    "all",
    oneOf("all", "live", "awaiting", "completed", "cx-guest", "cx-us", "cx-other", "dropped")
  );

  const matchesFilter = useCallback(
    (r: Ride, f: RideFilter) => {
      switch (f) {
        case "live":
          return ["PENDING_DISPATCH", "SCHEDULED", "EN_ROUTE", "IN_PROGRESS"].includes(r.status);
        case "awaiting":
          return r.status === "SCHEDULED" && !!r.driver_id && !r.accepted_at;
        case "completed":
          return r.status === "COMPLETED";
        case "cx-guest":
          return r.status === "CANCELLED" && r.cancelled_by === "GUEST";
        case "cx-us":
          return r.status === "CANCELLED" && r.cancelled_by === "FAMILY";
        case "cx-other":
          return r.status === "CANCELLED" && r.cancelled_by !== "GUEST" && r.cancelled_by !== "FAMILY";
        case "dropped":
          return (declinesByRide[r.ride_id]?.length ?? 0) > 0;
        default:
          return true;
      }
    },
    [declinesByRide]
  );

  const rideFilterCounts = useMemo(() => {
    const out: Record<string, number> = {};
    RIDE_FILTERS.forEach(([key]) => {
      out[key] = rides.filter((r) => matchesFilter(r, key)).length;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rides, matchesFilter]);

  const filteredRides = useMemo(
    () =>
      filterRows(rides.filter((r) => matchesFilter(r, rideFilter)), rideQuery, (r) => [
        driverById[r.driver_id || ""]?.name,
        vehicleById[r.vehicle_id || ""]?.vehicle_plate,
        guestById[r.requested_by_guest_id || ""]?.name,
        locationById[r.pickup_location_id || ""]?.name,
        locationById[r.dropoff_location_id || ""]?.name,
        r.status,
        r.flight_train_ref,
      ]),
    [rides, rideQuery, rideFilter, matchesFilter, driverById, vehicleById, guestById, locationById]
  );

  const filteredDrivers = useMemo(
    () =>
      filterRows(drivers, driverQuery, (d) => [
        d.name,
        d.phone,
        vehicleById[d.vehicle_id || ""]?.vehicle_name,
        vehicleById[d.vehicle_id || ""]?.vehicle_plate,
      ]),
    [drivers, driverQuery, vehicleById]
  );

  const filteredVehicles = useMemo(
    () =>
      filterRows(vehicles, vehicleQuery, (v) => [
        v.vehicle_name,
        v.vehicle_plate,
        vendors.find((x) => x.id === v.vendor_id)?.name,
        v.notes,
      ]),
    [vehicles, vehicleQuery, vendors]
  );

  const pagedRides = usePagedList(filteredRides, PAGE_SIZE);
  const pagedDrivers = usePagedList(filteredDrivers, PAGE_SIZE);
  const pagedVehicles = usePagedList(filteredVehicles, PAGE_SIZE);
  const colOpts = { userId: currentUserId };
  const rideCols = useColumnWidths("transport.rides", RIDE_COLUMNS, colOpts);
  const driverCols = useColumnWidths("transport.drivers", DRIVER_COLUMNS, colOpts);
  const fleetCols = useColumnWidths("transport.fleet", FLEET_COLUMNS, {
    userId: currentUserId,
    forced: showMoney ? undefined : ["rate", "money"],
  });
  const placeCols = useColumnWidths("transport.places", PLACE_COLUMNS, colOpts);
  // One column per day of the roster, each its own width, so a day someone
  // widens stays wide. A stored width for a day no longer in the window is
  // simply never asked for.
  const rosterColumns = useMemo<ColumnSpec[]>(
    () => [
      { key: "driver", label: "Driver", width: 170, min: 120 },
      ...rosterDates.map((d) => ({ key: d, label: formatShiftDate(d), width: 104, min: 72 })),
    ],
    [rosterDates]
  );
  const rosterCols = useColumnWidths("transport.roster", rosterColumns);

  // ---- actions ------------------------------------------------------------
  async function runDispatch() {
    setBusy(true);
    const { error: e } = await supabase.rpc("redispatch_due_rides", { p_event: eventId });
    setBusy(false);
    if (e) setError(describeError(e));
    else setNotice("Dispatch re-run.");
    loadAll();
  }

  async function resolveOverride(rideId: string, approve: boolean) {
    const { error: e } = await supabase
      .from("rides")
      .update({ override_status: approve ? "APPROVED" : "DENIED" })
      .eq("ride_id", rideId);
    if (e) setError(describeError(e));
    else setNotice(approve ? "Override approved — the driver can proceed." : "Override denied.");
    loadAll();
  }

  /**
   * Call a ride off, and say who did and why.
   *
   * This used to be a raw update of `status` and nothing else — which left
   * `cancelled_at` null, and `driver_manifest`'s two-hour "you don't need to
   * go" window keys on exactly that. So a ride the family cancelled reached no
   * driver at all: they simply found the job gone off their runsheet. 20260918
   * fixes that for any writer with a trigger; going through the function as
   * well is what records the reason, which the trigger cannot invent.
   */
  async function cancelRide(ride: Ride) {
    const underWay = ride.status === "IN_PROGRESS";
    const reason = window.prompt(
      underWay
        ? "This trip is under way — the guest is in the car. Cancel it anyway? Tell the driver why:"
        : "Cancel this ride? A short reason (the driver sees the cancellation either way):",
      ""
    );
    if (reason === null) return; // they backed out of the prompt

    const { data, error: e } = await supabase.rpc("admin_cancel_ride", {
      p_ride_id: ride.ride_id,
      p_reason: reason,
    });
    if (e) {
      setError(describeError(e));
    } else if (data === false) {
      setError("That ride had already finished or been cancelled.");
    }
    loadAll();
  }

  async function saveReassign() {
    if (!reassignRide) return;
    // Through the function rather than a raw update: the vehicle now comes off
    // the driver's own row server-side, so a tab left open since the fleet was
    // last edited can no longer pin a car to a driver who has since changed it.
    const { data, error: e } = await supabase.rpc("admin_assign_ride", {
      p_ride_id: reassignRide.ride_id,
      p_driver: reassignDriver || null,
    });
    if (e) {
      setError(describeError(e));
    } else if (data === "DRIVER_NOT_IN_EVENT") {
      setError("That driver isn't on this wedding's fleet any more — reload and try again.");
    } else if (data === "NOT_FOUND") {
      setError("That ride no longer exists.");
    }
    setReassignRide(null);
    setReassignDriver("");
    loadAll();
  }

  function openCarPicker(r: Ride) {
    setCarRide(r);
    setCarChoice(r.vehicle_id && isManual(r) ? r.vehicle_id : "");
  }

  /** Book a car for a ride by hand. The ride leaves auto-dispatch for good
      (until handed back) and goes to whoever drives that car. */
  async function saveCar() {
    if (!carRide) return;
    setBusy(true);
    const { data, error: e } = await supabase.rpc("admin_assign_vehicle", {
      p_ride_id: carRide.ride_id,
      p_vehicle: carChoice || null,
    });
    setBusy(false);
    if (e) {
      setError(describeError(e));
      return;
    }
    if (data !== "OK") {
      setError(ASSIGN_CAR_ERRORS[data as string] || `That car could not be booked (${data}).`);
      return;
    }
    const car = vehicleById[carChoice];
    const driver = driverById[carDriverFor(carChoice, drivers, shiftsByDriver, new Date(carRide.scheduled_time)) || ""];
    setNotice(
      car
        ? `${car.vehicle_name} (${plateOf(car)}) booked${driver ? ` — ${driver.name} drives it` : " — no driver on that car yet"}.`
        : "Car taken off — the ride waits for you to choose one."
    );
    setCarRide(null);
    loadAll();
  }

  async function backToAuto(r: Ride) {
    const { error: e } = await supabase.rpc("admin_assign_ride", { p_ride_id: r.ride_id, p_driver: null });
    if (e) setError(describeError(e));
    else setNotice("Handed back to auto-dispatch.");
    loadAll();
  }

  /** A car nobody drives in the app can't be ended from the console. */
  async function completeRide(r: Ride) {
    if (!window.confirm("Mark this ride as done? Use it once the car has dropped the guests off.")) return;
    const { data, error: e } = await supabase.rpc("admin_complete_ride", { p_ride_id: r.ride_id });
    if (e) setError(describeError(e));
    else if (data === false) setError("Only a car booked by hand with no driver in the app can be marked done here.");
    else setNotice("Ride marked done.");
    loadAll();
  }

  async function deleteRide(r: Ride) {
    const guestName = guestById[r.requested_by_guest_id || ""]?.name || "this guest";
    const upcoming = (r.status === "PENDING_DISPATCH" || r.status === "SCHEDULED") && new Date(r.scheduled_time).getTime() > Date.now();
    const tail = upcoming
      ? ` It hasn't happened yet, so ${guestName}${r.driver_id ? " and the driver" : ""} will be told it's cancelled.`
      : " Its record, PINs and route go with it.";
    if (!window.confirm(`Delete the ride for ${guestName} at ${formatRideTime(r.scheduled_time)}?${tail}\n\nThis can't be undone.`)) return;
    const { data, error: e } = await supabase.from("rides").delete().eq("ride_id", r.ride_id).select("ride_id");
    if (e) {
      setError(describeError(e));
      return;
    }
    setNotice(
      data && data.length > 0 ? "Ride deleted." : "That ride is under way or already gone — cancel a trip under way before deleting it."
    );
    loadAll();
  }

  async function deleteDriver(d: Driver) {
    const theirs = rides.filter((r) => r.driver_id === d.driver_id);
    const upcoming = theirs.filter((r) => r.status === "SCHEDULED").length;
    const live = theirs.filter((r) => r.status === "EN_ROUTE" || r.status === "IN_PROGRESS").length;
    const past = theirs.filter((r) => r.status === "COMPLETED").length;
    const lines = [
      upcoming > 0
        ? `${upcoming} upcoming trip${upcoming === 1 ? "" : "s"} go${upcoming === 1 ? "es" : ""} back to dispatch (or to the next driver of a car booked by hand).`
        : null,
      live > 0 ? `${live} trip${live === 1 ? " is" : "s are"} under way right now and will be left with no driver.` : null,
      past > 0 ? `${past} past ride${past === 1 ? "" : "s"} will no longer show who drove.` : null,
      "Their link and PIN stop working.",
    ].filter(Boolean);
    if (!window.confirm(`Delete ${d.name}?\n\n${lines.join("\n")}\n\nThis can't be undone.`)) return;
    const { data, error: e } = await supabase.from("drivers").delete().eq("driver_id", d.driver_id).select("driver_id");
    if (e) {
      setError(describeError(e));
      return;
    }
    setNotice(data && data.length > 0 ? `${d.name} deleted.` : "Only the owner or an admin can delete a driver.");
    loadAll();
  }

  function openVehicle(v?: FleetVehicle) {
    setVehicleModal(v ? v.id : "__new__");
    setVeName(v?.vehicle_name || "");
    setVePlate(v?.vehicle_plate || "");
    setVeSeats(String(v?.seats ?? 4));
    setVeVendor(v?.vendor_id || "");
    setVeStart(v?.hire_start || "");
    setVeEnd(v?.hire_end || "");
    setVeCost(v?.total_cost === null || v?.total_cost === undefined ? "" : String(v.total_cost));
    setVePaid(String(v?.amount_paid ?? 0));
    setVeNotes(v?.notes || "");
    setVeTerms(termsFromVehicle(v));
  }

  function openPlanner(p: PlannerPrefill = null) {
    setPlanKey((k) => k + 1);
    setPlanner(p);
  }

  async function saveVehicle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const full = {
      vehicle_name: veName,
      // Empty is "TBA", stored as null so the plate index ignores it.
      vehicle_plate: vePlate.trim() || null,
      seats: Number(veSeats) || 4,
      vendor_id: veVendor || null,
      hire_start: veStart || null,
      hire_end: veEnd || null,
      total_cost: veCost === "" ? null : Number(veCost),
      amount_paid: vePaid === "" ? 0 : Number(vePaid),
      notes: veNotes || null,
      ...termsToRow(veTerms),
    };
    // Someone who can't see costs never loaded them, so sending the blanks
    // would wipe the real ones. The database keeps them either way (20261027).
    const payload = showMoney ? full : withoutMoney(full);
    const res =
      vehicleModal === "__new__"
        ? await supabase.from("fleet_vehicles").insert({ ...payload, event_id: eventId })
        : await supabase.from("fleet_vehicles").update(payload).eq("id", vehicleModal);
    setBusy(false);
    if (res.error) {
      setError(describeError(res.error));
      return;
    }
    setVehicleModal(null);
    loadAll();
  }


  /** The fleet as a spreadsheet: the rows the search is showing, every
      contract term flattened to text. Rates and money only for someone who
      may see them. */
  function exportFleetCSV() {
    const vendorName = (id: string | null) => (id ? vendors.find((x) => x.id === id)?.name || "" : "");
    const header: CsvCell[] = [
      "vehicle", "plate", "seats", "vendor", "hire_start", "hire_end", "available_daily",
      ...(showMoney ? ["rate", "extra_charges", "total_cost", "amount_paid", "remaining"] : []),
      "notes",
    ];
    const rows: CsvCell[][] = filteredVehicles.map((v) => {
      const extras = (v.extra_charges || [])
        .map((c) => `${c.label} ${c.amount}${c.basis === "ONCE" ? " once" : c.basis === "ACTUALS" ? " at actuals" : CHARGE_BASIS_LABELS[c.basis] || ""}`)
        .join("; ");
      return [
        v.vehicle_name,
        plateOf(v),
        v.seats,
        vendorName(v.vendor_id),
        v.hire_start || "",
        v.hire_end || "",
        formatAvailability(v),
        ...(showMoney
          ? [formatRate(v) || "", extras, v.total_cost ?? "", v.amount_paid || 0, v.total_cost ? Math.max((v.total_cost || 0) - (v.amount_paid || 0), 0) : ""]
          : []),
        v.notes || "",
      ];
    });
    downloadCSV("fleet.csv", [header, ...rows]);
  }

  // Exports what the Rides list shows — the status filter and the search
  // applied, every page, not just the one on screen. Date and time are split
  // and in IST so the sheet sorts and filters by day.
  function exportRidesCSV() {
    const header: CsvCell[] = [
      "date", "time", "est_minutes", "kind", "booked_by", "guests", "guest_phones", "party_size", "flight_train",
      "pickup", "dropoff", "dispatch", "car", "plate", "driver", "driver_phone",
      "status", "cancelled_by", "cancelled_reason", "distance_km", "duration_min", "notes",
    ];
    const rows: CsvCell[][] = filteredRides.map((r) => {
      const at = istWallClock(new Date(r.scheduled_time));
      const d = driverById[r.driver_id || ""];
      const v = vehicleById[r.vehicle_id || ""] || vehicleById[d?.vehicle_id || ""];
      const linked = rideGuests.filter((l) => l.ride_id === r.ride_id).map((l) => l.guest_id);
      const riders = linked.length ? linked : r.requested_by_guest_id ? [r.requested_by_guest_id] : [];
      return [
        at.date,
        at.time,
        r.est_duration_minutes ?? "",
        r.ride_kind ? RIDE_KIND_LABELS[r.ride_kind] : "",
        r.planned_by ? "Us" : "Guest",
        riders.map((id) => guestById[id]?.name || "Guest").join("; "),
        // Same order as `guests`, a dash for a missing number, so the nth
        // phone is always the nth guest's.
        riders.map((id) => guestById[id]?.contact?.trim() || "—").join("; "),
        r.party_size,
        r.flight_train_ref || "",
        locationById[r.pickup_location_id || ""]?.name || "",
        locationById[r.dropoff_location_id || ""]?.name || "",
        isManual(r) ? "By hand" : "Auto",
        v?.vehicle_name || "",
        v ? plateOf(v) : "",
        d?.name || "",
        d?.phone || "",
        RIDE_STATUS_LABELS[r.status],
        r.status === "CANCELLED" && r.cancelled_by ? CANCELLED_BY_LABELS[r.cancelled_by] : "",
        r.status === "CANCELLED" ? r.cancelled_reason || "" : "",
        r.status === "COMPLETED" ? r.total_distance_km ?? "" : "",
        r.status === "COMPLETED" ? r.total_duration_minutes ?? "" : "",
        r.notes || "",
      ];
    });
    downloadCSV(`rides${rideFilter === "all" ? "" : `-${rideFilter}`}.csv`, [header, ...rows]);
  }

  function exportPlacesCSV() {
    const header: CsvCell[] = ["name", "type", "latitude", "longitude", "radius_m", "map_link", "notes"];
    const rows: CsvCell[][] = locations.map((l) => [
      l.name,
      LOCATION_TYPE_LABELS[l.type],
      l.lat,
      l.lng,
      l.radius_meters,
      navigationUrl(l.lat, l.lng),
      l.notes || "",
    ]);
    downloadCSV("places.csv", [header, ...rows]);
  }

  async function deleteVehicle(v: FleetVehicle) {
    const drivingIt = drivers.filter((d) => d.vehicle_id === v.id).length;
    const booked = rides.filter((r) => r.vehicle_id === v.id && isManual(r) && r.status === "SCHEDULED").length;
    const tail =
      (drivingIt > 0 ? ` ${drivingIt} driver${drivingIt === 1 ? " is" : "s are"} assigned to it and will be left without a car.` : "") +
      (booked > 0 ? ` ${booked} ride${booked === 1 ? " was" : "s were"} booked on it by hand and will need a car again.` : "");
    if (!window.confirm(`Delete ${v.vehicle_name} (${plateOf(v)})?${tail} Past rides keep their history. This can't be undone.`)) return;
    const { data, error: err } = await supabase.from("fleet_vehicles").delete().eq("id", v.id).select("id");
    if (err) {
      setError(describeError(err));
      return;
    }
    setNotice(data && data.length > 0 ? `${v.vehicle_name} deleted.` : "That car was added by someone else, so only the owner or an admin can delete it.");
    loadAll();
  }

  async function saveDriver(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (driverModal === "__new__") {
      const { error: e1 } = await supabase.rpc("admin_create_driver", {
        p_event: eventId,
        p_name: drName,
        p_phone: drPhone || null,
        p_vehicle_id: drVehicle || null,
        p_pin: drPin,
      });
      if (e1) {
        setBusy(false);
        setError(describeError(e1));
        return;
      }
    } else {
      const { error: e1 } = await supabase
        .from("drivers")
        .update({ name: drName, phone: drPhone || null, vehicle_id: drVehicle || null })
        .eq("driver_id", driverModal);
      if (e1) {
        setBusy(false);
        setError(describeError(e1));
        return;
      }
      if (drPin) {
        const { error: e2 } = await supabase.rpc("admin_set_driver_pin", {
          p_driver_id: driverModal,
          p_pin: drPin,
        });
        if (e2) {
          setBusy(false);
          setError(describeError(e2));
          return;
        }
      }
    }
    setBusy(false);
    setDriverModal(null);
    setDrPin("");
    loadAll();
  }

  async function toggleDriver(d: Driver) {
    await supabase.from("drivers").update({ is_active: !d.is_active }).eq("driver_id", d.driver_id);
    loadAll();
  }

  async function rotateToken(d: Driver) {
    if (!window.confirm(`Issue ${d.name} a new link? Their old one stops working immediately.`)) return;
    await supabase
      .from("drivers")
      .update({ driver_token: crypto.randomUUID() })
      .eq("driver_id", d.driver_id);
    setNotice("New link issued — send it to the driver.");
    loadAll();
  }

  // ---- roster ---------------------------------------------------------------
  async function applyShifts(e: React.FormEvent) {
    e.preventDefault();
    if (!shFrom || !shTo) {
      setError("Give the first and last day these hours apply to.");
      return;
    }
    setBusy(true);
    setError(null);
    // "All drivers" is the common case at this scale — one set of hours, the
    // whole fleet — so it is one loop rather than a separate RPC.
    const targets = shDriver ? [shDriver] : drivers.filter((d) => d.is_active).map((d) => d.driver_id);
    if (targets.length === 0) {
      setBusy(false);
      setError("There are no active drivers to roster.");
      return;
    }
    for (const id of targets) {
      const { error: e2 } = await supabase.rpc("admin_set_driver_shifts", {
        p_driver: id,
        p_from: shFrom,
        p_to: shTo,
        p_start: shStart,
        p_end: shEnd,
        p_notes: shNotes || null,
      });
      if (e2) {
        setBusy(false);
        setError(describeError(e2));
        return;
      }
    }
    setBusy(false);
    setShNotes("");
    setNotice(
      `Hours set for ${targets.length === 1 ? driverById[targets[0]]?.name || "1 driver" : `${targets.length} drivers`}.`
    );
    loadAll();
  }

  async function clearShifts(driverId: string, from: string, to: string) {
    const { error: e } = await supabase.rpc("admin_clear_driver_shifts", {
      p_driver: driverId,
      p_from: from,
      p_to: to,
    });
    if (e) setError(describeError(e));
    loadAll();
  }

  async function saveWindow(e: React.FormEvent) {
    e.preventDefault();
    // Both blank means "go back to deriving it from the ceremony dates", which
    // is the state most events should be in.
    if ((winStart && !winEnd) || (winEnd && !winStart)) {
      setError("Set both ends of the window, or clear both to go back to the ceremony dates.");
      return;
    }
    setBusy(true);
    const { error: e2 } = await supabase.rpc("admin_set_transport_window", {
      p_event: eventId,
      p_start: winStart || null,
      p_end: winEnd || null,
      p_buffer: Number(winBuffer) || 0,
    });
    setBusy(false);
    if (e2) {
      setError(describeError(e2));
      return;
    }
    setNotice(winStart ? "Booking window pinned." : "Booking window back to the ceremony dates.");
    loadAll();
  }

  async function savePlace(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const payload = {
      name: plName,
      lat: Number(plLat),
      lng: Number(plLng),
      radius_meters: Number(plRadius) || 250,
      type: plType,
    };
    const res =
      placeModal === "__new__"
        ? await supabase.from("authorized_locations").insert({ ...payload, event_id: eventId })
        : await supabase.from("authorized_locations").update(payload).eq("id", placeModal);
    setBusy(false);
    if (res.error) {
      setError(describeError(res.error));
      return;
    }
    setPlaceModal(null);
    loadAll();
  }

  function openPlace(l: AuthorizedLocation | null) {
    setPlaceModal(l ? l.id : "__new__");
    setPlName(l?.name ?? "");
    setPlLat(l ? String(l.lat) : "");
    setPlLng(l ? String(l.lng) : "");
    setPlRadius(l ? String(l.radius_meters) : "250");
    setPlType(l?.type ?? "HOTEL");
    setPlFocus(l ? { lat: l.lat, lng: l.lng } : null);
  }

  /** Centre the map on whatever is in the boxes, once both make a point. */
  function focusTypedCoords(lat = plLat, lng = plLng) {
    if (!lat.trim() || !lng.trim()) return;
    const p = validLatLng(Number(lat), Number(lng));
    if (p) setPlFocus(p);
  }

  /** "22.57, 88.36" or a Google Maps link pasted into either box fills both. */
  function pasteCoords(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!/[,\s@=!]/.test(text.trim())) return; // a single number — let it paste as usual
    const p = parseMapsLink(text);
    if (!p) return;
    e.preventDefault();
    setPlLat(roundCoord(p.lat));
    setPlLng(roundCoord(p.lng));
    setPlFocus(p);
  }

  async function deletePlace(l: AuthorizedLocation) {
    // Every ride to or from the place goes with it (20261022 cascades both
    // keys), history and trips under way included — so the confirm counts
    // them, and calls out the live ones separately.
    const used = rides.filter((r) => r.pickup_location_id === l.id || r.dropoff_location_id === l.id);
    const live = used.filter((r) => r.status !== "COMPLETED" && r.status !== "CANCELLED").length;
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const tail =
      used.length === 0
        ? ""
        : `\n\n${plural(used.length, "ride starts or ends", "rides start or end")} there and will be deleted too, with ${
            used.length === 1 ? "its" : "their"
          } guests and route history.` +
          (live > 0
            ? ` ${plural(live, "of them is", "of them are")} still booked or on the road — that driver and guest lose the trip.`
            : "");
    if (!window.confirm(`Delete ${l.name}? Guests and drivers will no longer be able to pick it.${tail}\n\nThis can't be undone.`)) return;
    const { data, error: err } = await supabase.from("authorized_locations").delete().eq("id", l.id).select("id");
    if (err) {
      // 23503: 20261022 hasn't been applied, so rides still hold the place.
      setError(err.code === "23503" ? `${l.name} is still used by a ride. Migration 20261022 lets a place be deleted with its rides — apply it, then try again.` : describeError(err));
      return;
    }
    setNotice(
      data && data.length > 0
        ? used.length > 0
          ? `${l.name} deleted, with ${plural(used.length, "ride", "rides")}.`
          : `${l.name} deleted.`
        : "You don't have permission to delete places on this wedding."
    );
    loadAll();
  }

  async function seedLocations() {
    setBusy(true);
    const { error: e } = await supabase.rpc("seed_transport_locations", { p_event: eventId });
    setBusy(false);
    if (e) setError(describeError(e));
    else setNotice("Airport and station pickup points added.");
    loadAll();
  }

  // A driver with no token has no page to open. That only happens if the
  // transport migration hasn't finished, but saying so beats a link to
  // /drive/undefined, which is what the row used to build.
  function driveLink(d: Driver): string | null {
    if (!d.driver_token) return null;
    return `${siteOrigin()}/drive/${d.driver_token}`;
  }

  function driverMessage(d: Driver): string {
    const link = driveLink(d);
    return [
      `Namaste ${d.name}, this is your driver page for the ${eventName}.`,
      "",
      "Open it on your phone and keep it open while you drive — your trips, the guest's name and turn-by-turn directions all appear here.",
      "",
      link,
      "",
      "Your 4-digit PIN comes in a separate message.",
    ].join("\n");
  }

  function openDriverPage(d: Driver) {
    const link = driveLink(d);
    if (!link) {
      setError(`${d.name} has no driver link yet — apply the transport migration, then reload.`);
      return;
    }
    window.open(link, "_blank", "noreferrer");
  }

  async function copyDriveLink(d: Driver) {
    const link = driveLink(d);
    if (!link) {
      setError(`${d.name} has no driver link yet — apply the transport migration, then reload.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setNotice(`Driver link for ${d.name} copied.`);
    } catch {
      // clipboard is blocked outside a secure context, and on a plain-http
      // preview build that is every time. Fall back to the share sheet, and
      // failing that show the link so it can be selected by hand.
      const shared = await shareDriverLink(d);
      if (!shared) setError(`Couldn't copy. The link is: ${link}`);
    }
  }

  // The OS share sheet reaches WhatsApp, SMS and everything else the phone has,
  // and unlike wa.me it doesn't need a phone number we may never have recorded.
  async function shareDriverLink(d: Driver): Promise<boolean> {
    const link = driveLink(d);
    if (!link || typeof navigator === "undefined" || !navigator.share) return false;
    try {
      await navigator.share({ title: `Driver page for ${d.name}`, text: driverMessage(d) });
      return true;
    } catch {
      return false; // the driver dismissed the sheet, or it isn't available
    }
  }

  function sendDriverLinkOnWhatsApp(d: Driver) {
    const link = driveLink(d);
    if (!link) {
      setError(`${d.name} has no driver link yet — apply the transport migration, then reload.`);
      return;
    }
    // toWhatsAppDigits returns null for a missing or unusable number. Passing
    // that straight through opens WhatsApp on its contact picker instead of
    // hiding the action, which is what used to happen and read as a bug.
    const digits = toWhatsAppDigits(d.phone);
    if (!digits) {
      setNotice(`No usable number for ${d.name} — pick them in WhatsApp, or add their phone here first.`);
    }
    window.open(whatsappUrl(digits, driverMessage(d)), "_blank", "noreferrer");
  }

  // Sent on its own, deliberately: a link and the PIN that unlocks it should
  // never travel in the same message.
  function sendDriverPinOnWhatsApp(d: Driver) {
    const digits = toWhatsAppDigits(d.phone);
    window.open(
      whatsappUrl(
        digits,
        `${d.name}, your 4-digit PIN for the driver page is: `
      ),
      "_blank",
      "noreferrer"
    );
  }

  // ---- render -------------------------------------------------------------
  const banner = (error || notice) && (
    <div
      style={{
        ...card,
        marginBottom: 16,
        background: error ? "var(--color-danger-bg)" : "var(--color-success-bg)",
        color: error ? "var(--color-danger-fg)" : "var(--color-success-fg)",
        display: "flex",
        gap: 8,
        alignItems: "center",
        cursor: "pointer",
        fontSize: 13.5,
      }}
      onClick={() => {
        setError(null);
        setNotice(null);
      }}
    >
      {error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
      {error || notice}
    </div>
  );

  // Not an error and not dismissible: it is the current state of the wedding,
  // and it is the first thing to check when the dispatch queue stays empty.
  // One line: what is off and where to turn it on. That rides already booked
  // still run, and that new ones can be raised by hand, is in About Transport.
  const bookingOffNote = !bookingEnabled && (
    <div
      role="status"
      style={{
        border: "1px solid transparent",
        borderRadius: "var(--radius-md)",
        padding: "8px 12px",
        marginBottom: 12,
        background: "var(--color-warning-bg)",
        color: "var(--color-warning-fg)",
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        fontSize: 13,
        lineHeight: 1.45,
      }}
    >
      <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} aria-hidden="true" />
      <span>
        Guests can&apos;t book a cab — their Travel &amp; cab tab is off. Turn it on under{" "}
        <strong>Events → What guests can do</strong>.
      </span>
    </div>
  );

  return (
    <div key="transport" className="fade-slide-up">
      {banner}
      {bookingOffNote}

      <div className="subtab-row">
        {(
          [
            ["live", "Live"],
            ["rides", "Rides"],
            ["timeline", "Timeline"],
            ["drivers", "Drivers"],
            ["fleet", "Fleet"],
            ["shifts", "Shifts"],
            ["places", "Places"],
          ] as const
        ).map(([key, lbl]) => (
          <button
            key={key}
            type="button"
            className={`subtab-btn${sub === key ? " active" : ""}`}
            onClick={() => setSub(key)}
          >
            {lbl}
            {key === "rides" && needsAttention.length > 0 && (
              <span className="count-badge count-badge--alert" aria-label={`${needsAttention.length} need attention`}>
                {needsAttention.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ---------------- LIVE ---------------- */}
      {sub === "live" && (
        <>
          {/* On duty is the roster's answer, not the is_active flag: a driver
              on the fleet but outside their hours cannot be sent a ride, so
              counting them here was over-promising by exactly the drivers
              the map then failed to show. */}
          <KpiGroup icon={Activity} title="Right now">
            <Tile icon={UserCheck} label="Drivers on duty" value={onDuty.length} tone="success" />
            <Tile icon={Navigation} label="Trips under way" value={Object.keys(activeRideByDriver).length} />
            <Tile icon={Clock} label="Upcoming trips" value={upcoming.length} tone="muted" onClick={() => setSub("rides")} title="Open the rides list" />
            <Tile
              icon={AlertTriangle}
              label="Needs attention"
              value={needsAttention.length}
              tone={needsAttention.length > 0 ? "danger" : "muted"}
              onClick={() => setSub("rides")}
              title="Rides nobody was free for, and drivers asking to start or finish outside a geofence. Opens the rides list."
            />
          </KpiGroup>

          <div style={{ ...card, marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <SectionHeader
                icon={MapIconSafe}
                title="Where everyone is"
                help="Gold rings are the geofences a trip can start or end inside. Green pins are drivers on a trip, red free and reporting, amber on the road outside their hours, grey a position that has gone quiet. A driver only appears once their phone has reported in — the board below lists everyone on duty either way."
              />
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {/* Step through the cars. On a wedding with eight drivers,
                    hunting for the right pin among the hotels is the slow way
                    to answer "where is Ravi?" — this walks the board in the
                    order it is already sorted, and the map keeps up with
                    whoever is chosen. */}
                {mappable.length > 0 && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      className="btn-anim"
                      style={{ ...btnGhost, padding: "6px 9px" }}
                      onClick={() => stepFollow(-1)}
                      aria-label="Follow the previous driver"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span style={{ fontSize: 12.5, color: "var(--color-text-muted)", minWidth: 96, textAlign: "center" }}>
                      {followIndex >= 0
                        ? `${mappable[followIndex].driver.name} · ${followIndex + 1}/${mappable.length}`
                        : `${mappable.length} on the map`}
                    </span>
                    <button
                      type="button"
                      className="btn-anim"
                      style={{ ...btnGhost, padding: "6px 9px" }}
                      onClick={() => stepFollow(1)}
                      aria-label="Follow the next driver"
                    >
                      <ChevronRight size={15} />
                    </button>
                    {followIndex >= 0 && (
                      <button
                        type="button"
                        className="btn-anim"
                        style={{ ...btnGhost, padding: "6px 9px" }}
                        onClick={() => setFollowDriverId(null)}
                        title="Stop following"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                )}
                {canEdit && (
                  <button className="btn-anim" style={btnGhost} onClick={runDispatch} disabled={busy}>
                    {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Re-run dispatch
                  </button>
                )}
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <LiveMap
                markers={markers}
                height={440}
                focus={focus}
                selectedId={followDriverId ? `drv:${followDriverId}` : null}
              />
            </div>
          </div>

          <div style={{ ...card, marginBottom: 20 }}>
            <SectionHeader
              icon={Users2}
              title="On duty now"
              help="Everyone the dispatcher can send a ride to at this moment, whether or not their phone is reporting a position. A driver with no hours set is on duty around the clock — that is how dispatch reads an empty roster too."
            />
            {onDuty.length === 0 ? (
              <div style={{ marginTop: 12, fontSize: 13.5, color: "var(--color-text-muted)" }}>
                {drivers.length === 0
                  ? "No drivers yet — add one under Drivers, give them a vehicle, and send them their link."
                  : board.every((r) => r.duty === "STOOD_DOWN")
                  ? "Every driver is stood down. Put one back on the fleet from the Drivers tab."
                  : "Nobody is inside their rostered hours right now. Check the Shifts tab — guests cannot book a cab for a time no driver is working."}
              </div>
            ) : (
              <>
                {untracked.length > 0 && (
                  <div
                    style={{
                      marginTop: 12,
                      display: "flex",
                      gap: 9,
                      alignItems: "flex-start",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--color-warning-bg)",
                      color: "var(--color-warning-fg)",
                      fontSize: 13,
                    }}
                  >
                    <WifiOff size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                    <span>
                      {untracked.length === 1
                        ? `${untracked[0].driver.name} is on duty but has never reported a position`
                        : `${untracked.length} drivers are on duty but have never reported a position`}
                      {" — they can still be sent a ride, they just can't be drawn on the map. "}
                      Send them their driver link and ask them to allow location.
                    </span>
                  </div>
                )}
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  {onDuty.map((row) => (
                    <DriverBoardCard
                      key={row.driver.driver_id}
                      row={row}
                      now={nowMs}
                      onLocate={row.pos ? () => setFollowDriverId(row.driver.driver_id) : undefined}
                      following={row.driver.driver_id === followDriverId}
                      onSendLink={() => sendDriverLinkOnWhatsApp(row.driver)}
                    />
                  ))}
                </div>
              </>
            )}

            {board.some((r) => r.duty !== "ON_DUTY") && (
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: "pointer", fontSize: 13, color: "var(--color-text-muted)" }}>
                  {board.filter((r) => r.duty !== "ON_DUTY").length} driver
                  {board.filter((r) => r.duty !== "ON_DUTY").length === 1 ? "" : "s"} not on duty
                </summary>
                <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  {board
                    .filter((r) => r.duty !== "ON_DUTY")
                    .map((row) => (
                      <DriverBoardCard
                        key={row.driver.driver_id}
                        row={row}
                        now={nowMs}
                        onLocate={
                          row.pos && row.duty !== "STOOD_DOWN"
                            ? () => setFollowDriverId(row.driver.driver_id)
                            : undefined
                        }
                        following={row.driver.driver_id === followDriverId}
                        onSendLink={() => sendDriverLinkOnWhatsApp(row.driver)}
                      />
                    ))}
                </div>
              </details>
            )}
          </div>

          {needsAttention.length > 0 && (
            <div style={{ ...card, marginBottom: 20, borderColor: "var(--color-danger-fg)" }}>
              <SectionHeader
                icon={ShieldAlert}
                title="Dispatch queue"
                help="Rides nobody was free for, and drivers asking to start or finish outside a geofence."
              />
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                {needsAttention.map((r) => (
                  <div
                    key={r.ride_id}
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-sm)",
                      padding: "12px 14px",
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <div style={{ fontSize: 13.5, minWidth: 0 }}>
                      <strong>{guestById[r.requested_by_guest_id || ""]?.name || "Guest"}</strong>{" "}
                      · {r.is_asap ? "asked for a car now" : formatRideTime(r.scheduled_time)}
                      <div style={{ color: "var(--color-text-muted)", marginTop: 3 }}>
                        {locationById[r.pickup_location_id || ""]?.name || "—"} →{" "}
                        {locationById[r.dropoff_location_id || ""]?.name || "—"}
                      </div>
                      {r.override_status === "PENDING" && (
                        <div style={{ color: "var(--color-warning-fg)", marginTop: 4 }}>
                          {driverById[r.driver_id || ""]?.name} asks to override the geofence:{" "}
                          “{r.override_reason || "no reason given"}”
                        </div>
                      )}
                      {r.status === "PENDING_DISPATCH" && isManual(r) && (
                        <div style={{ color: "var(--color-warning-fg)", marginTop: 4 }}>
                          Booked by hand — choose a car for it. Auto-dispatch leaves it alone.
                        </div>
                      )}
                      {r.status === "PENDING_DISPATCH" && !isManual(r) && (
                        <div style={{ color: "var(--color-danger-fg)", marginTop: 4 }}>
                          No driver was free — add a vehicle, free someone up, or assign by hand.
                          {/* The deadline, because the guest has been given it
                              and this is the only screen that can beat it. A
                              request nobody acts on is cancelled server-side
                              after 24 hours and the guest is told so. */}
                          {r.queued_at && (
                            <div
                              style={{
                                color: "var(--color-text-muted)",
                                marginTop: 3,
                                display: "flex",
                                gap: 5,
                                alignItems: "flex-start",
                              }}
                            >
                              <Hourglass size={12} style={{ marginTop: 2, flexShrink: 0 }} />
                              <span>
                              Waiting {formatSince(r.queued_at, new Date(nowMs))}
                              {timeLeftUntil(r.queue_expires_at, new Date(nowMs))
                                ? ` — cancelled automatically in ${timeLeftUntil(
                                    r.queue_expires_at,
                                    new Date(nowMs)
                                  )} unless it gets a car.`
                                : ` — past its ${RIDE_QUEUE_HOURS}-hour limit; the next sweep cancels it.`}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                      {/* Given to somebody who hasn't confirmed. Their console
                          is chiming at them; this is so the family can decide
                          to ring them or hand it to someone else. */}
                      {r.status === "SCHEDULED" && r.driver_id && !r.accepted_at && (
                        <div style={{ color: "var(--color-warning-fg)", marginTop: 4 }}>
                          {driverById[r.driver_id]?.name || "The driver"} hasn&apos;t accepted this
                          trip yet
                          {r.assigned_at ? ` — given to them ${formatSince(r.assigned_at, new Date(nowMs))}` : ""}.
                        </div>
                      )}
                    </div>
                    <div style={{ display: canEdit ? "flex" : "none", gap: 8, flexWrap: "wrap" }}>
                      {r.override_status === "PENDING" ? (
                        <>
                          <button className="btn-anim" style={btn} onClick={() => resolveOverride(r.ride_id, true)}>
                            <ShieldCheck size={14} /> Approve
                          </button>
                          <button className="btn-anim" style={btnGhost} onClick={() => resolveOverride(r.ride_id, false)}>
                            Deny
                          </button>
                        </>
                      ) : isManual(r) ? (
                        <button className="btn-anim" style={btnGhost} onClick={() => openCarPicker(r)}>
                          <Car size={14} /> Choose a car
                        </button>
                      ) : (
                        <button
                          className="btn-anim"
                          style={btnGhost}
                          onClick={() => {
                            setReassignRide(r);
                            setReassignDriver(r.driver_id || "");
                          }}
                        >
                          <UserPlus size={14} /> Assign by hand
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- RIDES ---------------- */}
      {sub === "rides" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Car}
              title="Rides"
              help="Every ride — booked by a guest, or planned by us with Plan ride. Drivers are assigned automatically (the nearest one who's free for the ride's estimated time) unless one is picked, and re-checked as each trip comes within 90 minutes."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SearchInput value={rideQuery} onChange={setRideQuery} placeholder="Search guest, driver, place…" width={250} />
              {canEdit && (
                <button type="button" className="btn-anim" style={btn} onClick={() => openPlanner()}>
                  <Plus size={14} /> Plan ride
                </button>
              )}
              <ColumnsMenu cols={rideCols} />
              <DropdownMenu
                align="right"
                trigger={(open, toggle) => (
                  <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                    Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                  </button>
                )}
                items={[{ label: "Export rides (CSV)", icon: Download, onClick: exportRidesCSV }]}
              />
            </div>
          </div>

          {/* Same segmented pattern as the sub-tabs above, counts included — a
              filter that says how many it would show is one you can trust when
              it shows none. */}
          <div className="subtab-row" style={{ marginTop: 12, marginBottom: 0 }}>
            {RIDE_FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`subtab-btn${rideFilter === key ? " active" : ""}`}
                style={{ fontSize: 12.5, padding: "7px 10px" }}
                onClick={() => setRideFilter(key)}
                title={
                  key === "dropped"
                    ? "A driver turned this trip down or handed it back. The trip was re-dispatched — it is not cancelled."
                    : key === "cx-other"
                    ? "Cancelled before we started recording who did it, or by the system."
                    : undefined
                }
              >
                {label}
                {rideFilterCounts[key] > 0 && (
                  <span className="count-badge">{rideFilterCounts[key]}</span>
                )}
              </button>
            ))}
          </div>

          <DataTable label="Rides" columns={RIDE_COLUMNS} cols={rideCols} pinned={{ when: 0 }}>
            {pagedRides.pageItems.length === 0 ? (
              // Previously this only rendered when a text query was set,
              // so filtering to an empty bucket produced a blank tbody
              // with no explanation at all.
              rideQuery ? (
                <NoMatches colSpan={rideCols.visibleCount} query={rideQuery} />
              ) : (
                <tr>
                  <td className="cell-detail" colSpan={rideCols.visibleCount} style={{ textAlign: "center", color: "var(--color-text-muted)", padding: "26px 8px" }}>
                    {rideFilter === "all"
                      ? "No cabs booked yet."
                      : `No rides under “${RIDE_FILTERS.find(([k]) => k === rideFilter)?.[1]}”.`}
                  </td>
                </tr>
              )
            ) : (
              pagedRides.pageItems.map((r) => {
                const colors = rideStatusColors(r.status);
                const d = driverById[r.driver_id || ""];
                const v = vehicleById[r.vehicle_id || ""];
                const guestName = guestById[r.requested_by_guest_id || ""]?.name || "—";
                const pickup = locationById[r.pickup_location_id || ""]?.name || "—";
                const dropoff = locationById[r.dropoff_location_id || ""]?.name || "—";
                // A row is two lines at most. Whatever else the status has to
                // say — who called it off and why, drivers who turned it down,
                // an override waiting — is one line under the pill, the most
                // telling first, and all of it in the tooltip.
                const declines = declinesByRide[r.ride_id] || [];
                const statusNotes = [
                  // Who called it off. A ride cancelled before 20260918 has
                  // no honest answer, so it says nothing rather than guessing.
                  r.status === "CANCELLED" && r.cancelled_by
                    ? `${CANCELLED_BY_LABELS[r.cancelled_by]}${r.cancelled_reason ? ` · ${r.cancelled_reason}` : ""}`
                    : null,
                  r.override_status === "PENDING" ? "override requested" : null,
                  // A ride declined twice and then completed is a successful
                  // trip with a story, and the story is worth keeping.
                  declines.length > 0
                    ? declines
                        .map((x) => `${driverById[x.driver_id]?.name || "A driver"} ${x.kind === "DROP" ? "handed it back" : "turned it down"}`)
                        .join(" · ")
                    : null,
                ].filter(Boolean) as string[];
                const noteWarns = r.override_status === "PENDING" || (declines.length > 0 && r.status !== "CANCELLED");
                return (
                  <tr key={r.ride_id} className="table-row">
                    <td
                      className="sticky-col"
                      style={stickyColStyle(0)}
                      title={[
                        formatRideTime(r.scheduled_time),
                        r.is_asap ? "ASAP — the guest asked for a car straight away" : null,
                        r.est_duration_minutes ? `about ${r.est_duration_minutes} min` : null,
                        r.ride_kind ? `${RIDE_KIND_LABELS[r.ride_kind]}${r.planned_by ? " · planned by us" : ""}` : null,
                      ]
                        .filter(Boolean)
                        .join("\n")}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                        {r.ride_kind &&
                          (() => {
                            const KindIcon = RIDE_KIND_ICON[r.ride_kind];
                            return (
                              <span
                                style={{
                                  display: "inline-flex",
                                  padding: 3,
                                  borderRadius: 6,
                                  flexShrink: 0,
                                  background: RIDE_KIND_TONE[r.ride_kind].bg,
                                  color: RIDE_KIND_TONE[r.ride_kind].fg,
                                }}
                              >
                                <KindIcon size={12} aria-label={RIDE_KIND_LABELS[r.ride_kind]} />
                              </span>
                            );
                          })()}
                        <button
                          type="button"
                          className="guest-name-btn"
                          onClick={() => setRideDetailId(r.ride_id)}
                          aria-label={`Ride at ${formatRideTime(r.scheduled_time)}: details and actions`}
                        >
                          <span className="cell-clip">{formatRideTime(r.scheduled_time)}</span>
                        </button>
                      </span>
                      {(r.is_asap || r.est_duration_minutes) && (
                        <span className="cell-sub">
                          {r.is_asap && (
                            <span style={{ fontWeight: 600, letterSpacing: 0.3, color: "var(--color-primary)", marginRight: 6 }}>ASAP</span>
                          )}
                          {r.est_duration_minutes ? `~${r.est_duration_minutes} min` : ""}
                        </span>
                      )}
                    </td>
                    {rideCols.show("guest") && (
                    <td title={`${guestName} · ${r.party_size} ${r.party_size === 1 ? "person" : "people"}${r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}`}>
                      <span className="cell-clip">{guestName}</span>
                      <span className="cell-sub">
                        {r.party_size} {r.party_size === 1 ? "person" : "people"}
                        {r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}
                      </span>
                    </td>
                    )}
                    {rideCols.show("route") && (
                    <td title={`${pickup} → ${dropoff}`}>
                      <span className="cell-clip">{pickup}</span>
                      <span className="cell-sub">→ {dropoff}</span>
                    </td>
                    )}
                    {rideCols.show("driver") && (
                    <td
                      title={
                        isManual(r)
                          ? `Car booked by hand${v ? ` · ${v.vehicle_name} · ${plateOf(v)}` : " · no car yet"}${d ? ` · ${d.name} drives it` : v ? " · no driver on it yet" : ""}`
                          : d
                            ? `${d.name}${v ? ` · ${plateOf(v)}` : ""}`
                            : undefined
                      }
                    >
                      {isManual(r) ? (
                        <>
                          <span className="cell-clip">
                            {v ? (
                              <>
                                {v.vehicle_name} · {plateOf(v)}
                              </>
                            ) : (
                              <span style={{ color: "var(--color-warning-fg)" }}>needs a car</span>
                            )}
                          </span>
                          <span className="cell-sub">
                            <span style={{ fontWeight: 600, letterSpacing: 0.3, color: "var(--color-primary)", marginRight: 6 }}>BY HAND</span>
                            {d ? d.name : v ? "no driver yet" : ""}
                          </span>
                        </>
                      ) : d ? (
                        <>
                          <span className="cell-clip">{d.name}</span>
                          <span className="cell-sub">{v ? plateOf(v) : "—"}</span>
                        </>
                      ) : (
                        <span style={{ color: "var(--color-text-faint)" }}>unassigned</span>
                      )}
                    </td>
                    )}
                    {rideCols.show("status") && (
                    <td title={statusNotes.length > 0 ? `${RIDE_STATUS_LABELS[r.status]}\n${statusNotes.join("\n")}` : undefined}>
                      <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                        {RIDE_STATUS_LABELS[r.status]}
                      </span>
                      {statusNotes.length > 0 && (
                        <span className="cell-sub" style={noteWarns ? { color: "var(--color-warning-fg)" } : undefined}>
                          {statusNotes[0]}
                          {statusNotes.length > 1 ? ` · +${statusNotes.length - 1}` : ""}
                        </span>
                      )}
                    </td>
                    )}
                    {rideCols.show("trip") && (
                    <td>
                      {r.status === "COMPLETED" ? (
                        <>
                          {r.total_distance_km ?? 0} km
                          <span className="cell-sub">{r.total_duration_minutes ?? 0} min</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    )}
                    <td style={{ overflow: "visible" }}>
                      {(canEdit || canAdmin) && (
                      <DropdownMenu
                        align="right"
                        trigger={(open, toggle) => (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btnGhost, border: "none", padding: 6 }}
                            onClick={toggle}
                            aria-label="Ride actions"
                          >
                            <MoreVertical size={15} />
                          </button>
                        )}
                        items={rideMenuItems(r)}
                      />
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </DataTable>
          <Pager
            page={pagedRides.page}
            totalPages={pagedRides.totalPages}
            totalItems={pagedRides.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedRides.setPage}
          />
        </div>
      )}

      {/* ---------------- DRIVERS ---------------- */}
      {sub === "drivers" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Users2}
              title="Drivers"
              help="Each driver gets a personal link and a 4-digit PIN. Send them the link on WhatsApp and tell them the PIN separately — never put the PIN in the same message."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SearchInput value={driverQuery} onChange={setDriverQuery} placeholder="Search drivers…" width={200} />
              {canEdit && (
                <button
                  className="btn-anim"
                  style={btn}
                  onClick={() => {
                    setDriverModal("__new__");
                    setDrName("");
                    setDrPhone("");
                    setDrVehicle("");
                    setDrPin("");
                  }}
                >
                  <Plus size={14} /> Add driver
                </button>
              )}
              <ColumnsMenu cols={driverCols} />
            </div>
          </div>

          <DataTable label="Drivers" columns={DRIVER_COLUMNS} cols={driverCols} pinned={{ name: 0 }}>
            {pagedDrivers.pageItems.length === 0 && driverQuery ? (
              <NoMatches colSpan={driverCols.visibleCount} query={driverQuery} />
            ) : (
              pagedDrivers.pageItems.map((d) => {
                const pos = positions[d.driver_id];
                const v = vehicleById[d.vehicle_id || ""];
                const digits = toWhatsAppDigits(d.phone);
                const today = shiftByDriverDate[`${d.driver_id}|${istToday()}`];
                const rosterDays = (shiftsByDriver[d.driver_id] || []).length;
                const row = boardByDriver[d.driver_id];
                const dutyNow: DutyState = row?.duty ?? (d.is_active ? "ON_DUTY" : "STOOD_DOWN");
                const dutyPill = dutyColors(dutyNow);
                return (
                  <tr key={d.driver_id} className="table-row">
                    <td className="sticky-col" style={stickyColStyle(0)} title={d.name}>
                      {/* The driver sets this themselves in their console;
                          it is the same picture the guest is shown. */}
                      <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <DriverPhoto name={d.name} photoUrl={d.photo_url} size={24} />
                        <span className="cell-clip" style={{ fontWeight: 600 }}>{d.name}</span>
                      </span>
                    </td>
                    {driverCols.show("phone") && (
                    <td>{d.phone || "—"}</td>
                    )}
                    {driverCols.show("vehicle") && (
                    <td title={v ? `${v.vehicle_name} · ${plateOf(v)}` : "No vehicle, so this driver can't be dispatched"}>
                      {v ? (
                        <>
                          <span className="cell-clip">{v.vehicle_name}</span>
                          <span className="cell-sub">{plateOf(v)}</span>
                        </>
                      ) : (
                        <span style={{ color: "var(--color-danger-fg)" }}>none — can&apos;t be dispatched</span>
                      )}
                    </td>
                    )}
                    {driverCols.show("hours") && (
                    <td>
                      {today ? (
                        <>
                          {formatShift(today.start_time, today.end_time)}
                          <span className="cell-sub">today</span>
                        </>
                      ) : rosterDays > 0 ? (
                        <span style={{ color: "var(--color-text-muted)" }}>
                          off today · {rosterDays} day{rosterDays === 1 ? "" : "s"} set
                        </span>
                      ) : (
                        <span style={{ color: "var(--color-text-muted)" }}>any time</span>
                      )}
                    </td>
                    )}
                    {driverCols.show("lastSeen") && (
                    <td>
                      {pos ? (
                        <>
                          {formatClock(pos.last_updated)}
                          <span className="cell-sub" style={row?.live ? { color: "var(--color-success-fg)" } : undefined}>
                            {row?.live ? "live" : formatSince(pos.last_updated, new Date(nowMs))}
                          </span>
                        </>
                      ) : (
                        <span style={{ color: "var(--color-text-muted)" }}>never</span>
                      )}
                    </td>
                    )}
                    {driverCols.show("km") && (
                    <td>{Number(d.total_kms_completed || 0).toFixed(1)}</td>
                    )}
                    {driverCols.show("status") && (
                    <td>
                      {/* Three states, not two. "Active" used to cover both
                          a driver working now and one rostered off until
                          Friday, which is the difference between a ride
                          being dispatchable and not. */}
                      <span className="ride-pill" style={{ background: dutyPill.bg, color: dutyPill.fg }}>
                        {DUTY_LABELS[dutyNow]}
                      </span>
                    </td>
                    )}
                    <td style={{ overflow: "visible" }}>
                      <DropdownMenu
                        align="right"
                        trigger={(open, toggle) => (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btnGhost, border: "none", padding: 5 }}
                            onClick={toggle}
                            aria-label={`Actions for ${d.name}`}
                          >
                            <MoreVertical size={15} />
                          </button>
                        )}
                        // Opening and sharing a driver's own link is a
                        // read, so a viewer gets it — the same rule the
                        // guest list already applies to RSVP links.
                        items={[
                          // First, because "let me just look at it myself"
                          // is the thing anyone tries before sending a
                          // link to a driver — and there was no way to.
                          { label: "Open driver page", icon: ExternalLink, onClick: () => openDriverPage(d) },
                          {
                            label: digits ? "Send link on WhatsApp" : "Send link on WhatsApp (pick contact)",
                            icon: MessageCircle,
                            onClick: () => sendDriverLinkOnWhatsApp(d),
                          },
                          {
                            label: "Send PIN separately",
                            icon: ShieldCheck,
                            onClick: () => sendDriverPinOnWhatsApp(d),
                          },
                          { label: "Copy driver link", icon: Copy, onClick: () => copyDriveLink(d) },
                          ...(canEdit
                            ? [
                                {
                                  label: "Set working hours",
                                  icon: Clock,
                                  onClick: () => {
                                    setSub("shifts");
                                    setShDriver(d.driver_id);
                                  },
                                },
                                {
                                  label: "Edit / reset PIN",
                                  icon: Pencil,
                                  onClick: () => {
                                    setDriverModal(d.driver_id);
                                    setDrName(d.name);
                                    setDrPhone(d.phone || "");
                                    setDrVehicle(d.vehicle_id || "");
                                    setDrPin("");
                                  },
                                },
                                {
                                  // "Off duty" now means outside rostered
                                  // hours; this flag is the bigger hammer
                                  // of taking the driver off the fleet.
                                  label: d.is_active ? "Stand down" : "Put back on the fleet",
                                  icon: d.is_active ? X : CheckCircle2,
                                  onClick: () => toggleDriver(d),
                                },
                                {
                                  label: "Issue a new link",
                                  icon: RefreshCw,
                                  danger: true,
                                  onClick: () => rotateToken(d),
                                },
                              ]
                            : []),
                          ...(canAdmin
                            ? [{ label: "Delete driver", icon: Trash2, danger: true, separator: true, onClick: () => deleteDriver(d) }]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </DataTable>
          <Pager
            page={pagedDrivers.page}
            totalPages={pagedDrivers.totalPages}
            totalItems={pagedDrivers.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedDrivers.setPage}
          />
        </div>
      )}

      {/* ---------------- TIMELINE ---------------- */}
      {sub === "timeline" && (
        <FleetTimeline
          date={timelineDate}
          onDateChange={setTimelineDate}
          vehicles={vehicles}
          drivers={drivers}
          shifts={shifts}
          rides={rides}
          locations={locations}
          guestNameById={guestNameById}
          rideGuests={rideGuests}
          canEdit={canEdit}
          nowMs={nowMs}
          onPlan={openPlanner}
          onChooseCar={openCarPicker}
        />
      )}

      {/* ---------------- FLEET ---------------- */}
      {sub === "fleet" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Truck}
              title="Fleet"
              help="Every hired vehicle and what it costs. Link each one to a Transport vendor — the vendor's own total is what the Overview payments table counts, exactly as accommodation works, so nothing is double-counted."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SearchInput value={vehicleQuery} onChange={setVehicleQuery} placeholder="Search vehicles…" width={200} />
              {canEdit && (
                <button className="btn-anim" style={btn} onClick={() => openVehicle()}>
                  <Plus size={14} /> Add vehicle
                </button>
              )}
              <ColumnsMenu cols={fleetCols} />
              <DropdownMenu
                align="right"
                trigger={(open, toggle) => (
                  <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                    Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                  </button>
                )}
                items={[{ label: "Export fleet (CSV)", icon: Download, onClick: exportFleetCSV }]}
              />
            </div>
          </div>

          {transportVendors.length === 0 && (
            <p
              style={{
                marginTop: 12,
                marginBottom: 0,
                fontSize: 13,
                color: "var(--color-text-muted)",
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
              }}
            >
              <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
              No Transport vendors yet. Add one on the Vendors tab first — that's where the cost is tracked and
              rolled up.
            </p>
          )}

          <DataTable label="Fleet" columns={FLEET_COLUMNS} cols={fleetCols} pinned={{ vehicle: 0 }}>
            {pagedVehicles.pageItems.length === 0 && vehicleQuery ? (
              <NoMatches colSpan={fleetCols.visibleCount} query={vehicleQuery} />
            ) : (
              pagedVehicles.pageItems.map((v) => {
                const remaining = (v.total_cost || 0) - (v.amount_paid || 0);
                const status = derivePaymentStatus(v.total_cost, v.amount_paid || 0);
                const vendor = vendors.find((x) => x.id === v.vendor_id);
                return (
                  <tr key={v.id} className="table-row">
                    <td className="sticky-col" style={{ ...stickyColStyle(0), fontWeight: 600 }} title={v.vehicle_name}>
                      {v.vehicle_name}
                    </td>
                    {fleetCols.show("plate") && (
                    <td>
                      {v.vehicle_plate?.trim() ? (
                        v.vehicle_plate
                      ) : (
                        <span
                          className="status-pill"
                          style={{ background: "var(--color-warning-bg)", color: "var(--color-warning-fg)" }}
                          title="Registration number not known yet"
                        >
                          TBA
                        </span>
                      )}
                    </td>
                    )}
                    {fleetCols.show("seats") && (
                    <td>{v.seats}</td>
                    )}
                    {fleetCols.show("vendor") && (
                    <td title={vendor ? vendor.name : "Not linked to a vendor, so its cost won't roll up"}>
                      {vendor ? (
                        vendor.name
                      ) : (
                        <span style={{ color: "var(--color-warning-fg)" }}>not linked — cost won&apos;t roll up</span>
                      )}
                    </td>
                    )}
                    {fleetCols.show("hired") && (
                    <td
                      title={`${v.hire_start && v.hire_end ? `${v.hire_start} → ${v.hire_end}` : "No hire dates"}\nDaily availability (IST): ${formatAvailability(v)}`}
                    >
                      {v.hire_start && v.hire_end ? `${v.hire_start} → ${v.hire_end}` : "—"}
                      <span className="cell-sub">
                        <Clock size={11} aria-hidden style={{ verticalAlign: "-1px", marginRight: 3 }} />
                        {formatAvailability(v)}
                      </span>
                    </td>
                    )}
                    {fleetCols.show("rate") && (
                    <td
                      title={
                        (v.extra_charges || []).length > 0
                          ? (v.extra_charges || [])
                              .map((c) => `${c.label}: ${c.basis === "ACTUALS" ? "actuals" : `₹${c.amount} ${CHARGE_BASIS_LABELS[c.basis]}`}`)
                              .join("\n")
                          : undefined
                      }
                    >
                      {formatRate(v) ? (
                        <>
                          <span className="ride-pill" style={{ background: v.rate_type === "PACKAGE" ? "var(--color-info-bg)" : "var(--color-chip)", color: v.rate_type === "PACKAGE" ? "var(--color-info-fg)" : "var(--color-text)" }}>
                            {formatRate(v)}
                          </span>
                          {(v.extra_charges || []).length > 0 && (
                            <span className="cell-sub">
                              +{(v.extra_charges || []).length} extra{(v.extra_charges || []).length > 1 ? "s" : ""}
                            </span>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    )}
                    {fleetCols.show("money") && (
                    <td
                      title={
                        v.total_cost
                          ? `${formatINR(v.total_cost)} total · ${formatINR(v.amount_paid || 0)} paid · ${formatINR(Math.max(remaining, 0))} left`
                          : undefined
                      }
                    >
                      {v.total_cost ? (
                        <>
                          <span
                            className="ride-pill"
                            style={{ background: paymentBg(status), color: paymentFg(status) }}
                          >
                            {status}
                          </span>
                          <span className="cell-note">
                            {formatINR(v.amount_paid || 0)} of {formatINR(v.total_cost)} · {formatINR(Math.max(remaining, 0))} left
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    )}
                    <td>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-anim"
                          style={{ ...btnGhost, border: "none", padding: 5 }}
                          onClick={() => openVehicle(v)}
                          aria-label="Edit vehicle"
                          title="Edit"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn-anim"
                          style={{ ...btnGhost, border: "none", padding: 5 }}
                          onClick={() => setDupVehicle(v)}
                          aria-label="Duplicate vehicle"
                          title="Duplicate"
                        >
                          <Copy size={15} />
                        </button>
                      )}
                      {canDelete(v) && (
                        <button
                          type="button"
                          className="btn-anim"
                          style={{ ...btnGhost, border: "none", padding: 5, color: "var(--color-danger-fg)" }}
                          onClick={() => deleteVehicle(v)}
                          aria-label={`Delete ${v.vehicle_name}`}
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </DataTable>
          <Pager
            page={pagedVehicles.page}
            totalPages={pagedVehicles.totalPages}
            totalItems={pagedVehicles.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedVehicles.setPage}
          />
        </div>
      )}

      {/* ---------------- SHIFTS ---------------- */}
      {sub === "shifts" && (
        <>
          {/* Two short forms side by side where there is room for both, so
              the roster starts on the first screen of a laptop. */}
          <div className="card-pair">
          <div style={card}>
            <SectionHeader
              icon={CalendarRange}
              title="The days we plan for"
              help="The span the roster below lays out, and the one the coverage figures are counted over. It no longer decides what a guest may ask for — that is the single switch on the Events tab — but a day with no car and no rostered driver is still refused at the booking form, whatever this window says."
            />

            {shiftsUnavailable ? (
              <p style={{ marginTop: 12, marginBottom: 0, fontSize: 13.5, color: "var(--color-warning-fg)", display: "flex", gap: 8 }}>
                <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                Working hours and the roster window need{" "}
                <code>supabase/migrations/20260914_driver_shifts_booking_window.sql</code>. Until it&apos;s applied,
                drivers are treated as available around the clock.
              </p>
            ) : (
              <>
                <div style={{ display: "flex", gap: 22, flexWrap: "wrap", marginTop: 14, fontSize: 13.5 }}>
                  <div>
                    <div style={{ color: "var(--color-text-muted)", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.3 }}>
                      Window
                    </div>
                    <div style={{ fontSize: 15, marginTop: 3 }}>
                      {coverage?.window_start && coverage?.window_end
                        ? `${formatShiftDate(coverage.window_start)} → ${formatShiftDate(coverage.window_end)}`
                        : "Not set — nothing to lay a roster over"}
                    </div>
                    <div style={{ color: "var(--color-text-faint)", fontSize: 12, marginTop: 3 }}>
                      {coverage?.window_source === "override"
                        ? "pinned by hand"
                        : coverage?.window_source === "ceremonies"
                        ? `from your ceremony dates, ± ${coverage.buffer_days} days`
                        : coverage?.window_source === "wedding_date"
                        ? `from the wedding date, ± ${coverage.buffer_days} days`
                        : coverage?.window_source === "fleet"
                        ? "from the vehicle hire dates"
                        : "no ceremony dates and no hire dates to work from"}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "var(--color-text-muted)", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.3 }}>
                      Days with a car on the road
                    </div>
                    <div style={{ fontSize: 15, marginTop: 3 }}>
                      {(coverage?.covered_dates?.length || 0) > 0
                        ? `${coverage!.covered_dates.length} of ${rosterDates.length || coverage!.covered_dates.length}`
                        : "none"}
                    </div>
                    <div style={{ color: "var(--color-text-faint)", fontSize: 12, marginTop: 3 }}>
                      {(coverage?.covered_dates?.length || 0) === 0
                        ? "no car on hire with a rostered driver"
                        : `${Math.max(...(coverage!.cars_per_date || [0]))} cars at the busiest`}
                    </div>
                  </div>
                </div>

                {(coverage?.covered_dates?.length || 0) === 0 && (
                  <p style={{ marginTop: 14, marginBottom: 0, fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 8 }}>
                    <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                    Not one day in this window has a car on the road, so every booking inside it is refused. Check
                    that a vehicle&apos;s hire dates cover these days, that a driver is assigned to it, and that they
                    are rostered.
                  </p>
                )}

                {canEditEvent && (
                  <form onSubmit={saveWindow} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 18 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>
                        Pin from
                      </label>
                      <input type="date" style={{ ...input, width: 165 }} value={winStart} onChange={(e) => setWinStart(e.target.value)} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>
                        to
                      </label>
                      <input type="date" style={{ ...input, width: 165 }} value={winEnd} onChange={(e) => setWinEnd(e.target.value)} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>
                        Or days either side
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        style={{ ...input, width: 110 }}
                        value={winBuffer}
                        onChange={(e) => setWinBuffer(e.target.value)}
                      />
                    </div>
                    <button className="btn-anim" style={btn} disabled={busy} type="submit">
                      {busy ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />} Save window
                    </button>
                    {coverage?.is_override && (
                      <button
                        type="button"
                        className="btn-anim"
                        style={btnGhost}
                        onClick={() => {
                          setWinStart("");
                          setWinEnd("");
                        }}
                      >
                        Clear the pin
                      </button>
                    )}
                  </form>
                )}
              </>
            )}
          </div>

          {canEdit && !shiftsUnavailable && (
            <div style={{ ...card, marginTop: 16 }}>
              <SectionHeader
                icon={CalendarClock}
                title="Set working hours"
                help="One set of hours across a run of days. A driver with no hours at all is treated as available around the clock — set hours for one and only those hours count. An end time before the start is an overnight shift."
              />
              <form onSubmit={applyShifts} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 14 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>Driver</label>
                  <select style={{ ...input, width: 190 }} value={shDriver} onChange={(e) => setShDriver(e.target.value)}>
                    <option value="">All active drivers</option>
                    {drivers.map((d) => (
                      <option key={d.driver_id} value={d.driver_id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>From</label>
                  <input type="date" required style={{ ...input, width: 165 }} value={shFrom} onChange={(e) => setShFrom(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>To</label>
                  <input type="date" required style={{ ...input, width: 165 }} value={shTo} onChange={(e) => setShTo(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>Starts</label>
                  <input type="time" required style={{ ...input, width: 125 }} value={shStart} onChange={(e) => setShStart(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>Ends</label>
                  <input type="time" required style={{ ...input, width: 125 }} value={shEnd} onChange={(e) => setShEnd(e.target.value)} />
                </div>
                <input
                  style={{ ...input, width: 190 }}
                  maxLength={200}
                  placeholder="note (optional)"
                  value={shNotes}
                  onChange={(e) => setShNotes(e.target.value)}
                />
                <button className="btn-anim" style={btn} disabled={busy} type="submit">
                  {busy ? <Loader2 size={14} className="spin" /> : <Clock size={14} />} Apply hours
                </button>
              </form>
              {shStart >= shEnd && shStart !== shEnd && (
                <p style={{ marginTop: 10, marginBottom: 0, fontSize: 12.5, color: "var(--color-text-muted)" }}>
                  {shStart} – {shEnd} runs overnight and finishes the following morning.
                </p>
              )}
            </div>
          )}
          </div>

          <div style={{ ...card, marginTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <SectionHeader
                icon={Clock}
                title="Roster"
                help="Blank means no hours set, which the dispatcher reads as available all day. A day with no car on hire is greyed out — no guest can book it whatever the roster says."
              />
              {drivers.length > 0 && rosterDates.length > 0 && <ResetColumnsButton onReset={rosterCols.reset} />}
            </div>
            {drivers.length === 0 ? (
              <p style={{ marginTop: 12, marginBottom: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
                No drivers yet — add one on the Drivers tab.
              </p>
            ) : rosterDates.length === 0 ? (
              <p style={{ marginTop: 12, marginBottom: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
                Nothing to roster until this wedding has ceremony dates or a vehicle with hire dates.
              </p>
            ) : (
              <DataTable
                label="Roster"
                columns={rosterColumns}
                cols={rosterCols}
                pinned={{ driver: 0 }}
                heads={Object.fromEntries(
                  rosterDates.map((d) => [
                    d,
                    <span key={d} style={{ display: "block", opacity: carsByDate[d] ? 1 : 0.45 }}>
                      {formatShiftDate(d)}
                      <span className="cell-sub" style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>
                        {carsByDate[d] ? `${carsByDate[d]} car${carsByDate[d] === 1 ? "" : "s"}` : "no car"}
                      </span>
                    </span>,
                  ])
                )}
              >
                {drivers.map((d) => {
                  const rostered = (shiftsByDriver[d.driver_id] || []).length > 0;
                  return (
                    <tr key={d.driver_id} className="table-row">
                      <td className="sticky-col" style={stickyColStyle(0)} title={d.name}>
                        <span className="cell-clip" style={{ fontWeight: 600 }}>{d.name}</span>
                        <span className="cell-sub" style={rostered ? undefined : { color: "var(--color-warning-fg)" }}>
                          {rostered ? `${shiftsByDriver[d.driver_id].length} days set` : "no hours — treated as 24h"}
                        </span>
                      </td>
                      {rosterDates.map((date) => {
                        const sh = shiftByDriverDate[`${d.driver_id}|${date}`];
                        return (
                          <td
                            key={date}
                            style={{
                              textAlign: "center",
                              opacity: carsByDate[date] ? 1 : 0.45,
                              cursor: canEdit && sh ? "pointer" : "default",
                            }}
                            title={
                              sh
                                ? canEdit
                                  ? `${formatShift(sh.start_time, sh.end_time)}${sh.notes ? ` · ${sh.notes}` : ""} — click to clear`
                                  : formatShift(sh.start_time, sh.end_time)
                                : "no hours set"
                            }
                            onClick={() => canEdit && sh && clearShifts(d.driver_id, date, date)}
                          >
                            {sh ? (
                              <span
                                className="ride-pill"
                                style={{ background: "var(--color-success-bg)", color: "var(--color-success-fg)" }}
                              >
                                {sh.start_time.slice(0, 5)}–{sh.end_time.slice(0, 5)}
                              </span>
                            ) : (
                              <span style={{ color: "var(--color-text-faint)" }}>—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </DataTable>
            )}
          </div>
        </>
      )}

      {/* ---------------- PLACES ---------------- */}
      {sub === "places" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={MapPin}
              title="Pickup &amp; drop-off points"
              help="A trip can only start or end inside one of these circles, unless you approve an override. Airports and stations are seeded; add your hotels and venues with their coordinates."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {canEdit && (
                <>
                <button className="btn-anim" style={btnGhost} onClick={seedLocations} disabled={busy}>
                  {busy ? <Loader2 size={14} className="spin" /> : <MapPin size={14} />} Add airport
                  &amp; stations
                </button>
                <button
                  className="btn-anim"
                  style={btn}
                  onClick={() => openPlace(null)}
                >
                  <Plus size={14} /> Add place
                </button>
                </>
              )}
              <ColumnsMenu cols={placeCols} />
              <DropdownMenu
                align="right"
                trigger={(open, toggle) => (
                  <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                    Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                  </button>
                )}
                items={[{ label: "Export places (CSV)", icon: Download, onClick: exportPlacesCSV }]}
              />
            </div>
          </div>

          <DataTable label="Pickup and drop-off points" columns={PLACE_COLUMNS} cols={placeCols} pinned={{ name: 0 }}>
            {locations.length === 0 && (
              <tr>
                <td className="cell-detail" style={{ color: "var(--color-text-muted)" }} colSpan={placeCols.visibleCount}>
                  No pickup points yet. A guest cannot book a cab until there is somewhere to be
                  collected from{canEdit ? " — start with the airport and stations above." : "."}
                </td>
              </tr>
            )}
            {locations.map((l) => (
              <tr key={l.id} className="table-row">
                <td className="sticky-col" style={stickyColStyle(0)} title={l.name}>
                  {l.name}
                </td>
                {placeCols.show("type") && (
                <td>{LOCATION_TYPE_LABELS[l.type]}</td>
                )}
                {placeCols.show("coords") && (
                <td>
                  <a
                    href={navigationUrl(l.lat, l.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <Navigation size={12} />
                    {l.lat.toFixed(5)}, {l.lng.toFixed(5)}
                  </a>
                </td>
                )}
                {placeCols.show("geofence") && (
                <td>{l.radius_meters} m</td>
                )}
                <td>
                  {canEdit && (
                  <>
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, border: "none", padding: 5 }}
                    onClick={() => openPlace(l)}
                    aria-label={`Edit ${l.name}`}
                    title="Edit"
                  >
                    <Pencil size={15} />
                  </button>
                  {canEditEvent && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, border: "none", padding: 5, color: "var(--color-danger-fg)" }}
                    onClick={() => deletePlace(l)}
                    aria-label={`Delete ${l.name}`}
                    title="Delete"
                  >
                    <Trash2 size={15} />
                  </button>
                  )}
                  </>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        </div>
      )}

      {/* ---------------- modals ---------------- */}
      <DuplicateVehicleDialog
        vehicle={dupVehicle}
        eventId={eventId}
        onClose={() => setDupVehicle(null)}
        onDone={(n, err) => {
          if (err) {
            setError(err);
            return;
          }
          setDupVehicle(null);
          setNotice(`${n} ${n === 1 ? "copy" : "copies"} added — plates TBA.`);
          loadAll();
        }}
      />
      {planner !== false && (
        <PlannedRideDialog
          key={planKey}
          open
          prefill={planner}
          eventId={eventId}
          locations={locations}
          guests={guests}
          drivers={drivers}
          vehicles={vehicles}
          shifts={shifts}
          rides={rides}
          rideGuests={rideGuests}
          onClose={() => setPlanner(false)}
          onDone={(n, err) => {
            const mode = planner ? planner.mode : undefined;
            setPlanner(false);
            if (err) setError(err);
            else
              setNotice(
                mode === "edit"
                  ? "Ride updated."
                  : n === 2
                  ? "Ride and return planned."
                  : mode === "copy"
                  ? "Ride duplicated."
                  : "Ride planned."
              );
            loadAll();
          }}
        />
      )}
      <Modal
        open={!!vehicleModal}
        onClose={() => setVehicleModal(null)}
        title={vehicleModal === "__new__" ? "Add vehicle" : "Edit vehicle"}
        icon={Truck}
      >
        <form id="vehicle-form" onSubmit={saveVehicle} className="form-grid" style={{ alignItems: "start" }}>
          <LabeledField label="Vehicle" required>
            <input style={input} required placeholder="e.g. Toyota Innova Crysta" value={veName} onChange={(e) => setVeName(e.target.value)} />
          </LabeledField>
          <LabeledField label="Plate">
            <input style={input} placeholder="WB01AB1234 · blank = TBA" value={vePlate} onChange={(e) => setVePlate(e.target.value)} />
          </LabeledField>
          <LabeledField label="Seats">
            <input style={input} type="number" min={1} placeholder="e.g. 6" value={veSeats} onChange={(e) => setVeSeats(e.target.value)} />
          </LabeledField>
          <LabeledField label="Transport vendor">
            <select style={input} value={veVendor} onChange={(e) => setVeVendor(e.target.value)}>
              <option value="">— link a Transport vendor —</option>
              {transportVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Hire from">
            <input style={input} type="date" value={veStart} onChange={(e) => setVeStart(e.target.value)} />
          </LabeledField>
          <LabeledField label="Hire until">
            <input style={input} type="date" value={veEnd} onChange={(e) => setVeEnd(e.target.value)} />
          </LabeledField>
          <VehicleTermsFields value={veTerms} onChange={setVeTerms} hireStart={veStart} hireEnd={veEnd} showMoney={showMoney} />
          {showMoney && (
            <>
              <LabeledField label="Agreed total ₹">
                <input style={input} type="number" min={0} placeholder="e.g. 18000" value={veCost} onChange={(e) => setVeCost(e.target.value)} />
              </LabeledField>
              <LabeledField label="Amount paid ₹">
                <input style={input} type="number" min={0} placeholder="e.g. 9000" value={vePaid} onChange={(e) => setVePaid(e.target.value)} />
              </LabeledField>
            </>
          )}
          <LabeledField label="Notes" full>
            <input style={input} placeholder="anything worth remembering about this vehicle" value={veNotes} onChange={(e) => setVeNotes(e.target.value)} />
          </LabeledField>
        </form>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="vehicle-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {vehicleModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setVehicleModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!driverModal}
        onClose={() => setDriverModal(null)}
        title={driverModal === "__new__" ? "Add driver" : "Edit driver"}
        icon={UserPlus}
      >
        <form id="driver-form" onSubmit={saveDriver} className="form-grid" style={{ alignItems: "start" }}>
          <LabeledField label="Driver name" required>
            <input style={input} required placeholder="e.g. Ratan Das" value={drName} onChange={(e) => setDrName(e.target.value)} />
          </LabeledField>
          <LabeledField label="Phone (for WhatsApp)">
            <input
              style={input}
              type="tel"
              inputMode="tel"
              // Someone else's number, typed by an admin — the browser offering
              // *their own* saved phone number here would be wrong every time.
              autoComplete="off"
              placeholder="+91…"
              value={drPhone}
              onChange={(e) => setDrPhone(e.target.value)}
            />
          </LabeledField>
          <LabeledField label="Vehicle">
            <select style={input} value={drVehicle} onChange={(e) => setDrVehicle(e.target.value)}>
              <option value="">— assign a vehicle —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.vehicle_name} · {plateOf(v)}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label={driverModal === "__new__" ? "4-digit PIN" : "New 4-digit PIN"} required={driverModal === "__new__"}>
            <input
              style={input}
              required={driverModal === "__new__"}
              placeholder={driverModal === "__new__" ? "e.g. 4821" : "leave blank to keep the current one"}
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              // Keeps password managers from treating a shared 4-digit code as a
              // credential worth saving against the admin's own account.
              autoComplete="off"
              value={drPin}
              onChange={(e) => setDrPin(e.target.value.replace(/\D/g, ""))}
            />
          </LabeledField>
        </form>
        <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "12px 0 0" }}>
          A driver without a vehicle can&apos;t be auto-dispatched — the vehicle is what carries the seat count and
          the hire dates. Tell them the PIN by phone, not in the same message as their link.
        </p>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="driver-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {driverModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setDriverModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!placeModal}
        onClose={() => setPlaceModal(null)}
        title={placeModal === "__new__" ? "Add place" : "Edit place"}
        icon={MapPin}
      >
        <form id="place-form" onSubmit={savePlace} className="form-grid" style={{ alignItems: "start" }}>
          <LabeledField label="Name" required>
            <input style={input} required placeholder="e.g. Lakeside Banquet" value={plName} onChange={(e) => setPlName(e.target.value)} />
          </LabeledField>
          <LabeledField label="Type">
            <select style={input} value={plType} onChange={(e) => setPlType(e.target.value as LocationType)}>
              {LOCATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LOCATION_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </LabeledField>
          <div style={{ gridColumn: "1 / -1" }}>
            <PlacePicker
              lat={plLat}
              lng={plLng}
              radius={plRadius}
              name={plName}
              editingId={placeModal === "__new__" ? null : placeModal}
              places={locations}
              focus={plFocus}
              onPick={(p) => {
                setPlLat(String(p.lat));
                setPlLng(String(p.lng));
              }}
            />
          </div>
          <LabeledField label="Latitude" required>
            <input
              style={input}
              required
              type="number"
              step="any"
              min={-90}
              max={90}
              placeholder="e.g. 22.5726"
              value={plLat}
              onChange={(e) => setPlLat(e.target.value)}
              onBlur={() => focusTypedCoords()}
              onPaste={pasteCoords}
            />
          </LabeledField>
          <LabeledField label="Longitude" required>
            <input
              style={input}
              required
              type="number"
              step="any"
              min={-180}
              max={180}
              placeholder="e.g. 88.3639"
              value={plLng}
              onChange={(e) => setPlLng(e.target.value)}
              onBlur={() => focusTypedCoords()}
              onPaste={pasteCoords}
            />
          </LabeledField>
          <LabeledField label="Geofence radius (metres)">
            <input style={input} type="number" min={50} max={5000} placeholder="e.g. 200" value={plRadius} onChange={(e) => setPlRadius(e.target.value)} />
          </LabeledField>
        </form>
        <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "12px 0 0" }}>
          From Google Maps: long-press the spot and copy the two numbers it shows — pasting &ldquo;22.57, 88.36&rdquo; or a
          Google Maps link into either box fills both.
        </p>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="place-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {placeModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setPlaceModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!reassignRide}
        onClose={() => setReassignRide(null)}
        title="Assign a driver by hand"
        icon={UserPlus}
        maxWidth={480}
      >
        <p style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 0 }}>
          Auto-dispatch normally handles this. Use it when you know something the system doesn&apos;t — a driver
          who&apos;s already nearby, or one you want kept free.
        </p>
        <select style={{ ...input, width: "100%" }} value={reassignDriver} onChange={(e) => setReassignDriver(e.target.value)}>
          <option value="">— leave for auto-dispatch —</option>
          {drivers
            .filter((d) => d.is_active && d.vehicle_id)
            .map((d) => {
              // One car, one trip at a time (20261026): a driver whose car or
              // self is out on an overlapping ride can't take this one.
              const busy =
                !!reassignRide &&
                rides.some(
                  (x) =>
                    x.ride_id !== reassignRide.ride_id &&
                    (x.driver_id === d.driver_id || x.vehicle_id === d.vehicle_id) &&
                    holdsCar(x) &&
                    rideOverlaps(x, reassignRide)
                );
              return (
                <option key={d.driver_id} value={d.driver_id} disabled={busy && d.driver_id !== reassignRide?.driver_id}>
                  {d.name}
                  {vehicleById[d.vehicle_id || ""] ? ` · ${plateOf(vehicleById[d.vehicle_id || ""])}` : ""}
                  {busy ? " — booked then" : ""}
                </option>
              );
            })}
        </select>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} onClick={saveReassign}>
            <CheckCircle2 size={14} /> Save
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setReassignRide(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      {(() => {
        const r = rideDetailId ? rides.find((x) => x.ride_id === rideDetailId) : undefined;
        if (!r) return null;
        const d = driverById[r.driver_id || ""];
        const v = vehicleById[r.vehicle_id || ""];
        const guestName = guestById[r.requested_by_guest_id || ""]?.name || "—";
        const pickup = locationById[r.pickup_location_id || ""]?.name || "—";
        const dropoff = locationById[r.dropoff_location_id || ""]?.name || "—";
        const colors = rideStatusColors(r.status);
        const turnedDown = declinesByRide[r.ride_id] || [];
        return (
          <RecordSheet
            open
            onClose={() => setRideDetailId(null)}
            title={`${guestName !== "—" ? guestName : "Ride"} · ${formatRideTime(r.scheduled_time)}`}
            icon={Car}
            rows={[
              {
                label: "When",
                value: (
                  <>
                    {formatRideTime(r.scheduled_time)}
                    {r.is_asap ? " · ASAP" : ""}
                    {r.est_duration_minutes ? ` · about ${r.est_duration_minutes} min` : ""}
                    {r.ride_kind && (
                      <div className="cell-sub">
                        {RIDE_KIND_LABELS[r.ride_kind]}
                        {r.planned_by ? " · planned by us" : ""}
                      </div>
                    )}
                  </>
                ),
              },
              {
                label: "Guest",
                value: `${guestName} · ${r.party_size} ${r.party_size === 1 ? "person" : "people"}${r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}`,
              },
              { label: "Route", value: `${pickup} → ${dropoff}` },
              {
                label: isManual(r) ? "Car (by hand)" : "Driver",
                value: isManual(r)
                  ? `${v ? `${v.vehicle_name} · ${plateOf(v)}` : "No car yet"}${d ? ` · ${d.name} drives it` : v ? " · no driver yet" : ""}`
                  : d
                    ? `${d.name}${v ? ` · ${v.vehicle_name} · ${plateOf(v)}` : ""}`
                    : "Unassigned",
              },
              {
                label: "Status",
                value: (
                  <>
                    <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                      {RIDE_STATUS_LABELS[r.status]}
                    </span>
                    {r.status === "CANCELLED" && r.cancelled_by && (
                      <div className="cell-sub">
                        {CANCELLED_BY_LABELS[r.cancelled_by]}
                        {r.cancelled_reason ? ` · ${r.cancelled_reason}` : ""}
                      </div>
                    )}
                    {r.override_status === "PENDING" && <div className="cell-sub">Override requested</div>}
                  </>
                ),
              },
              ...(turnedDown.length
                ? [
                    {
                      label: "Turned down",
                      value: turnedDown.map((x, i) => (
                        <div key={i}>
                          {driverById[x.driver_id]?.name || "A driver"} {x.kind === "DROP" ? "handed it back" : "turned it down"}
                        </div>
                      )),
                    },
                  ]
                : []),
              ...(r.status === "COMPLETED"
                ? [{ label: "Trip", value: `${r.total_distance_km ?? 0} km · ${r.total_duration_minutes ?? 0} min` }]
                : []),
            ]}
            actions={rideMenuItems(r)}
          />
        );
      })()}

      <Modal open={!!carRide} onClose={() => setCarRide(null)} title="Book a car by hand" icon={Car} maxWidth={500}>
        {carRide &&
          (() => {
            const probe = {
              ride_id: carRide.ride_id,
              scheduled_time: carRide.scheduled_time,
              est_duration_minutes: carRide.est_duration_minutes ?? null,
            };
            const at = new Date(carRide.scheduled_time);
            // Only cars free for this ride are offered; the one already on
            // it stays in the list so the box shows what is booked now.
            const { free, hidden } = availableCars(
              vehicles,
              rides,
              carRide.scheduled_time,
              carRide.est_duration_minutes ?? null,
              carRide.party_size,
              carRide.ride_id
            );
            const current = carRide.vehicle_id ? vehicleById[carRide.vehicle_id] : undefined;
            const options = current && !free.some((v) => v.id === current.id)
              ? [{ v: current, fit: vehicleFit(current, rides, probe, carRide.party_size) }, ...free.map((v) => ({ v, fit: "free" as const }))]
              : free.map((v) => ({ v, fit: "free" as const }));
            const chosen = vehicleById[carChoice];
            const follows = driverById[carDriverFor(carChoice, drivers, shiftsByDriver, at) || ""];
            const otherLive = rides.filter(
              (x) => x.ride_id !== carRide.ride_id && x.vehicle_id === carChoice && holdsCar(x)
            ).length;
            return (
              <>
                <p style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 0 }}>
                  {formatRideTime(carRide.scheduled_time)} · {carRide.party_size}{" "}
                  {carRide.party_size === 1 ? "person" : "people"}. The ride goes to whoever drives the car you pick, and
                  auto-dispatch leaves it alone. If nobody drives that car in the app yet, it waits on the car and you mark
                  it done afterwards.
                </p>
                <LabeledField label="Car">
                  <select style={{ ...input, width: "100%" }} value={carChoice} onChange={(e) => setCarChoice(e.target.value)}>
                    <option value="">— no car yet —</option>
                    {options.map(({ v, fit }) => (
                      <option key={v.id} value={v.id}>
                        {v.vehicle_name} · {plateOf(v)} · {v.seats} seats{fit === "free" ? "" : ` — ${CAR_FIT_LABELS[fit]}`}
                      </option>
                    ))}
                  </select>
                  {!chosen && vehicles.length > 0 && (
                    <span
                      style={{ fontSize: 12, color: free.length ? "var(--color-text-muted)" : "var(--color-warning-fg)" }}
                      role="status"
                    >
                      {availabilityNote(free.length, hidden, true)}
                    </span>
                  )}
                </LabeledField>
                {chosen && (
                  <p style={{ fontSize: 13, margin: "8px 0 0", color: follows ? "var(--color-text-muted)" : "var(--color-warning-fg)" }}>
                    {follows
                      ? `${follows.name} drives this car — they get the trip and accept it in their console.`
                      : "Nobody drives this car in the app yet. Add a driver to it later and the trip moves to them."}
                    {otherLive > 0 ? ` It has ${otherLive} other trip${otherLive === 1 ? "" : "s"} booked at other times.` : ""}
                  </p>
                )}
                {vehicles.length === 0 && (
                  <p style={{ fontSize: 13, color: "var(--color-warning-fg)" }}>No cars in the fleet yet — add one under Fleet.</p>
                )}
                <div className="modal-actions-row">
                  <button className="btn-anim" style={btn} onClick={saveCar} disabled={busy}>
                    <CheckCircle2 size={14} /> {carChoice ? "Book this car" : "Save without a car"}
                  </button>
                  <button type="button" className="btn-anim" style={btnGhost} onClick={() => setCarRide(null)}>
                    Cancel
                  </button>
                </div>
              </>
            );
          })()}
      </Modal>
    </div>
  );
}

/** One driver as the live board sees them: the roster, the last fix and the
    trip, resolved together so the map and the list below it never disagree. */
type DriverBoardRow = {
  driver: Driver;
  vehicle: FleetVehicle | undefined;
  duty: DutyState;
  /** The shift covering right now, if the driver has hours set. */
  shift: DriverShift | null;
  /** The next shift starting, for "back on at …". */
  next: DriverShift | null;
  /** False when nobody has given this driver hours — dispatch reads that as
      available around the clock, and so does this board. */
  rostered: boolean;
  pos: DriverLocation | undefined;
  live: boolean;
  ride: Ride | undefined;
};

/**
 * One driver on the live board. Deliberately not a table row: the thing the
 * family needs at a glance is whether this driver can take a ride and whether
 * the map is telling the truth about where they are, and those are two
 * different facts that a "last seen" column alone ran together.
 */
function DriverBoardCard({
  row,
  now,
  onLocate,
  onSendLink,
  following = false,
}: {
  row: DriverBoardRow;
  now: number;
  onLocate?: () => void;
  onSendLink: () => void;
  /** This is the car the map is following — the button becomes a state, not an action. */
  following?: boolean;
}) {
  const at = new Date(now);
  const duty = dutyColors(row.duty);
  const signal = row.ride
    ? { icon: Navigation, text: RIDE_STATUS_LABELS[row.ride.status], color: "var(--color-success-fg)" }
    : row.live
    ? { icon: Radio, text: `Reporting live · ${formatClock(row.pos!.last_updated)}`, color: "var(--color-success-fg)" }
    : row.pos
    ? { icon: Clock, text: `Last seen ${formatSince(row.pos.last_updated, at)}`, color: "var(--color-text-muted)" }
    : row.duty === "STOOD_DOWN"
    ? // Off the fleet, so a missing position is expected rather than a problem.
      { icon: WifiOff, text: "Not tracking", color: "var(--color-text-muted)" }
    : { icon: WifiOff, text: "Never reported a position", color: "var(--color-warning-fg)" };
  const SignalIcon = signal.icon;

  return (
    <div
      style={{
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-sm)",
        padding: "11px 13px",
        display: "flex",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        alignItems: "center",
        opacity: row.duty === "STOOD_DOWN" ? 0.65 : 1,
        borderColor: following ? "var(--color-accent)" : "var(--color-border)",
        background: following ? "var(--color-surface-alt)" : undefined,
      }}
    >
      <div style={{ fontSize: 13.5, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong>{row.driver.name}</strong>
          <span className="ride-pill" style={{ background: duty.bg, color: duty.fg }}>
            {DUTY_LABELS[row.duty]}
          </span>
          {row.vehicle ? (
            <span style={{ color: "var(--color-text-muted)" }}>{plateOf(row.vehicle)}</span>
          ) : (
            <span style={{ color: "var(--color-danger-fg)" }}>no vehicle — can&apos;t be dispatched</span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, color: signal.color }}>
          <SignalIcon size={13} style={{ flexShrink: 0 }} />
          <span>{signal.text}</span>
        </div>
        <div style={{ color: "var(--color-text-muted)", marginTop: 3, fontSize: 12.5 }}>
          {row.shift ? (
            <>Working {formatShift(row.shift.start_time, row.shift.end_time)} today</>
          ) : !row.rostered ? (
            <>No hours set — treated as available around the clock</>
          ) : row.next ? (
            <>
              Back on {formatShiftDate(row.next.work_date)} at {row.next.start_time.slice(0, 5)}
            </>
          ) : (
            <>No further hours rostered</>
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {onLocate && (
          <button
            type="button"
            className="btn-anim"
            style={
              following
                ? { ...btn, background: "var(--color-accent)", color: "#26201d" }
                : btnGhost
            }
            onClick={onLocate}
            aria-pressed={following}
          >
            <Crosshair size={14} /> {following ? "Following" : "Locate"}
          </button>
        )}
        {!row.pos && row.duty !== "STOOD_DOWN" && (
          <button type="button" className="btn-anim" style={btnGhost} onClick={onSendLink}>
            <MessageCircle size={14} /> Send link
          </button>
        )}
      </div>
    </div>
  );
}

/** Green on a trip, deep red free and live, muted for a fix that has gone
    quiet, amber for a driver on the road outside their hours. */
function markerColor(row: DriverBoardRow): string {
  if (row.ride) return "#1e6b1e";
  if (row.duty === "OFF_SHIFT") return "#c2721f";
  return row.live ? "#8c1c1c" : "#8a7f78";
}

// lucide exports Map as a reserved-ish name; alias it once here.
function MapIconSafe({ size }: { size?: number }) {
  return <MapPin size={size} />;
}
