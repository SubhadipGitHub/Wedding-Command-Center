"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { supabase } from "../../../lib/supabaseClient";
import type { LatLng } from "../../../lib/geo";
import DriverPhoto from "../../components/DriverPhoto";
import {
  formatRideTime,
  formatShiftDate,
  friendlyRideError,
  isQueued,
  istLocalDate,
  istLocalToIso,
  istToday,
  navigationUrl,
  rideStatusColors,
  timeLeftUntil,
  LOCATION_TYPE_LABELS,
  RIDE_QUEUE_HOURS,
  RIDE_STATUS_LABELS,
  shiftDate,
  type AuthorizedLocation,
  type BookingWindow,
  type GuestRide,
  type LocationType,
  type NearbyDrivers,
  type RideRequestResult,
} from "../../../lib/transport";
import {
  AlertCircle,
  CalendarClock,
  Car,
  CheckCircle2,
  Clock,
  Hourglass,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Radio,
  X,
  Zap,
} from "lucide-react";
import { ArtImage } from "./InviteArt";

// Leaflet reaches for `window` on import, so the map can never be part of the
// server render.
const LiveMap = dynamic(() => import("../../components/LiveMap"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 260,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--color-text-muted)",
        background: "var(--color-surface-alt)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <Loader2 size={18} className="spin" />
    </div>
  ),
});

const label: React.CSSProperties = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  letterSpacing: 0.3,
  textTransform: "uppercase",
  color: "var(--color-text-muted)",
  marginBottom: 6,
};
const input: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  // 16px, not less: iOS Safari zooms in on any field under 16px and stays zoomed.
  fontSize: 16,
  fontFamily: "var(--font-body)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
};
const field: React.CSSProperties = { marginBottom: 18 };
const btnPrimary: React.CSSProperties = {
  width: "100%",
  padding: "12px 16px",
  border: "none",
  borderRadius: "var(--radius-sm)",
  background: "var(--gradient-primary)",
  color: "var(--color-on-primary)",
  fontSize: 15,
  fontWeight: 600,
  fontFamily: "var(--font-body)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};
// Where a guest arrives, and everywhere else we are allowed to drive. The
// split is the whole shape of this page: an out-of-station guest is almost
// always coming from one of the first three and going to one of the rest —
// and going home is the same journey backwards.
const ARRIVAL_TYPES: LocationType[] = ["AIRPORT", "STATION", "BUS_STAND"];
const PLACE_ORDER: LocationType[] = [...ARRIVAL_TYPES, "HOTEL", "VENUE", "OTHER"];

const rideCard: React.CSSProperties = {
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  padding: "16px 16px 14px",
  marginBottom: 14,
  background: "var(--color-surface)",
};

// maxParty is only the ceiling on the picker. The real limit is the guest's
// invited_count, which rsvp_ride_request clamps to server-side - the RSVP page
// deliberately never tells a guest how many seats were set aside for them.
//
// The rides themselves are owned by RsvpForm, not by this tab: alerts about a
// cab have to keep arriving while the guest is reading the other pane, and this
// component is unmounted then. What stays here is everything only the booking
// form needs — pickup points, the bookable window, what's free nearby — plus
// the live map.
export default function TravelTab({
  token,
  maxParty,
  bookingOpen,
  bookingWindow,
  rides,
  ridesLoading,
  ridesError,
  reloadRides,
  onSelfCancel,
}: {
  token: string;
  maxParty: number;
  /** The family's switch, resolved by the page above. False means this tab is
      only here because the guest already has a car coming: show them that,
      and no way to ask for another. */
  bookingOpen: boolean;
  /** What we can serve, from `transport_booking_window`. Owned by the page
      above for the same reason the rides are — the tab's own existence
      depends on it, and a component only mounted once you open it cannot
      decide whether it should be openable. */
  bookingWindow: BookingWindow | null;
  rides: GuestRide[];
  ridesLoading: boolean;
  ridesError: string | null;
  reloadRides: () => void;
  /** Tells the page a cancellation was the guest's own, so it doesn't announce
      it back to them as though the family had done it. */
  onSelfCancel: (rideId: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [locations, setLocations] = useState<AuthorizedLocation[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [nearby, setNearby] = useState<NearbyDrivers | null>(null);
  const [checkingNearby, setCheckingNearby] = useState(false);

  // request form
  const [showForm, setShowForm] = useState(false);
  // "now" is a car as soon as one comes free, and the server's own clock
  // decides what now means — a phone at the end of a fourteen-hour flight has
  // its own opinion about the time and sometimes about the time zone.
  const [mode, setMode] = useState<"now" | "later">("later");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [when, setWhen] = useState("");
  const [party, setParty] = useState(1);
  const [ref, setRef] = useState("");
  const [saving, setSaving] = useState(false);
  // What the booking itself answered. A queued request looks identical to a
  // served one until the next poll comes back, and the difference is the whole
  // thing the guest wants to know. Keyed by ride, because the clearing rule
  // below has to tell "the poll hasn't returned yet" from "a car was found".
  const [justQueued, setJustQueued] =
    useState<{ rideId: string; expiresAt: string | null } | null>(null);

  // live tracking
  const [driverPos, setDriverPos] = useState<Record<string, LatLng>>({});

  const load = useCallback(async () => {
    const locRes = await supabase.rpc("transport_locations", { p_token: token });
    setLocations((locRes.data as AuthorizedLocation[]) || []);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    load();
    // Pickup points change when the family edits them, which is rare — the
    // rides and the booking window are both polled by the page above.
    const t = setInterval(load, 120000);
    return () => clearInterval(t);
  }, [load]);

  const trackable = useMemo(() => rides.filter((r) => r.can_track), [rides]);

  // The "you're in the queue" banner answers the button they just pressed, so
  // it goes the moment that answer stops being the news: a car was found, or
  // they have opened the form to ask for another.
  //
  // The ride being *missing* from the list is deliberately not a reason to
  // clear it. `reloadRides()` is asynchronous, so for the second or so after
  // the booking the list is still the one from before it — and a rule that
  // cleared on absence would take the banner down before it was ever seen.
  useEffect(() => {
    if (!justQueued) return;
    if (showForm) {
      setJustQueued(null);
      return;
    }
    const mine = rides.find((r) => r.ride_id === justQueued.rideId);
    if (mine && !isQueued(mine)) setJustQueued(null);
  }, [showForm, rides, justQueued]);

  // The bounds the date picker enforces. The database enforces them again on
  // submit — this is only so a guest isn't offered a date that will be refused.
  // No longer the wedding's own transport window: that gated guests on dates
  // the family had never deliberately set, and is now a planning aid on the
  // family's roster instead. What is left is a floor of today and a ceiling a
  // year out, which is the picker refusing to be silly rather than a rule.
  const minDate = bookingWindow?.window_start || istToday();
  const maxDate = bookingWindow?.window_end || shiftDate(istToday(), 365);

  const bookableDates = useMemo(
    () => new Set(bookingWindow?.bookable_dates || []),
    [bookingWindow]
  );

  const arrivalPoints = useMemo(
    () => locations.filter((l) => ARRIVAL_TYPES.includes(l.type)),
    [locations]
  );
  const otherPoints = useMemo(
    () => locations.filter((l) => !ARRIVAL_TYPES.includes(l.type)),
    [locations]
  );

  // A date inside the window that still has no car on it — hire dates ran out,
  // or nobody is rostered. Worth saying, because from the guest's side the two
  // look identical and only one of them is their mistake.
  //
  // Since 20260925 this warns rather than blocks: a request we cannot serve
  // today goes into the queue, the family see it on their dispatch board, and
  // it is theirs to fix by hiring another car or ringing the guest. Being told
  // "no" by a web page at one in the morning is not better than being told
  // "we're looking".
  const chosenDate = mode === "now" ? null : istLocalDate(when);
  const dateUnserved =
    !!chosenDate && bookableDates.size > 0 && !bookableDates.has(chosenDate);

  // Booking is open, but there is no day in the next year we could send a car
  // on: no vehicle on hire, or nobody rostered. Before the switch this was
  // indistinguishable from an older database with no window RPC at all, so it
  // had to be ignored; now the server says plainly which it is, and a guest
  // who would otherwise fill in the whole form to be refused at the end can be
  // told at the top of it.
  const noServableDays =
    !!bookingWindow && bookingOpen && (bookingWindow.bookable_dates || []).length === 0;

  // The right day, but no driver on duty with a big enough car at that hour.
  // A null `nearby` is "we couldn't ask", never "nothing free".
  //
  // This used to disable the Book button, because `rsvp_ride_request` would
  // refuse the submit anyway. It no longer refuses — so this is now the honest
  // warning that the request will wait rather than a reason not to make it.
  const noneFree = !checkingNearby && !!nearby && nearby.available_count === 0;
  /** Booking this will join the queue rather than get a car straight away. */
  const willQueue = dateUnserved || noneFree || noServableDays;

  // Named in full up to eight days, then as a range — a wedding week reads as
  // a list, a fortnight-long hire would otherwise be a wall of dates.
  const servedDatesLabel = useMemo(() => {
    const days = bookingWindow?.bookable_dates || [];
    if (days.length === 0) return "";
    if (days.length <= 8) return days.map((d) => formatShiftDate(d)).join(", ");
    return `${formatShiftDate(days[0])} to ${formatShiftDate(days[days.length - 1])}`;
  }, [bookingWindow]);

  // Nearby cars, refreshed when the pickup point or the time changes. Debounced
  // because `when` fires on every keystroke inside the datetime input.
  useEffect(() => {
    // In "now" mode there is no picker to read, so ask about this moment. The
    // value is only ever used to decide what the card says — the booking sends
    // `p_asap` and lets the server pick the instant.
    const whenIso = mode === "now" ? new Date().toISOString() : istLocalToIso(when);
    if (!showForm || !bookingOpen || !pickup || !whenIso) {
      setNearby(null);
      return;
    }
    let cancelled = false;
    setCheckingNearby(true);
    const t = setTimeout(async () => {
      const { data, error: rpcError } = await supabase.rpc("transport_nearby_drivers", {
        p_token: token,
        p_pickup: pickup,
        p_when: whenIso,
        p_party: party,
      });
      if (cancelled) return;
      setCheckingNearby(false);
      // Absent on an older database — the card simply doesn't appear.
      setNearby(rpcError ? null : ((Array.isArray(data) ? data[0] : data) as NearbyDrivers | null));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setCheckingNearby(false);
    };
  }, [showForm, bookingOpen, mode, pickup, when, party, token]);

  // Poll the driver's position for any ride that is actually under way. The
  // RPC itself refuses outside that window, so there is nothing to leak here.
  useEffect(() => {
    if (trackable.length === 0) {
      setDriverPos({});
      return;
    }
    let cancelled = false;

    async function tick() {
      const next: Record<string, LatLng> = {};
      await Promise.all(
        trackable.map(async (r) => {
          const { data } = await supabase.rpc("ride_driver_position", {
            p_token: token,
            p_ride_id: r.ride_id,
          });
          const row = Array.isArray(data) ? data[0] : data;
          if (row) next[r.ride_id] = { lat: row.lat, lng: row.lng };
        })
      );
      if (!cancelled) setDriverPos(next);
    }

    tick();
    const t = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [trackable, token]);

  async function requestCab(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const asap = mode === "now";
    const { data, error: rpcError } = await supabase.rpc("rsvp_ride_request", {
      p_token: token,
      p_pickup: pickup,
      p_dropoff: dropoff,
      // The datetime-local value is wall-clock Kolkata time — what the label
      // says and what the whole app runs on. `new Date(value)` would resolve
      // it against the guest's own device zone instead, so a guest booking
      // from London used to send a time five and a half hours out.
      //
      // Ignored entirely when `p_asap` is set: "now" is the server's now, not
      // the handset's.
      p_when: asap ? null : istLocalToIso(when),
      p_party: party,
      p_ref: ref || null,
      p_asap: asap,
    });
    setSaving(false);

    if (rpcError) {
      // A second cab for a time they already have one comes back from the
      // database in the family's words (20261026); say it to the guest.
      setError(friendlyRideError(rpcError, "guest"));
      return;
    }
    // One row since 20260925, a bare uuid before it. Both mean the booking
    // was taken; only the row can say whether a car was actually found.
    const result = (Array.isArray(data) ? data[0] : data) as RideRequestResult | string | null;
    if (!result) {
      setError("We couldn't book that — please check the details and try again.");
      return;
    }
    setJustQueued(
      typeof result === "string" || !result.queued
        ? null
        : { rideId: result.ride_id, expiresAt: result.queue_expires_at }
    );
    setShowForm(false);
    setPickup("");
    setDropoff("");
    setWhen("");
    setRef("");
    setParty(1);
    reloadRides();
  }

  /** PENDING_DISPATCH and SCHEDULED are cancellable without anyone having
      moved. EN_ROUTE means the driver has already set off for you, so the
      confirmation says so — and the server tells them, rather than the trip
      just disappearing off their runsheet. IN_PROGRESS is not offered at all:
      you are in the car by then, and that is a conversation, not a button. */
  async function cancelRide(r: GuestRide) {
    const onTheWay = r.status === "EN_ROUTE";
    const ok = window.confirm(
      onTheWay
        ? `${r.driver_name || "Your driver"} is already on the way. Cancel anyway? We'll let them know.`
        : isQueued(r)
        ? "Take this request out of the queue?"
        : "Cancel this cab?"
    );
    if (!ok) return;

    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rsvp_ride_cancel", {
      p_token: token,
      p_ride_id: r.ride_id,
    });
    // The RPC returns false when the ride has moved on underneath us — most
    // likely the driver started the trip while the confirm box was open. It
    // used to be ignored, so the button did nothing and said nothing.
    if (rpcError) setError(rpcError.message);
    else if (data === false)
      setError("That cab couldn't be cancelled — your driver may have already started the trip.");
    else onSelfCancel(r.ride_id);
    // Cancelling takes the ride out of the list entirely, which the effect
    // above deliberately does not read as an answer — so say so here.
    if (justQueued?.rideId === r.ride_id) setJustQueued(null);
    reloadRides();
  }

  if (loading || ridesLoading) {
    return (
      <div style={{ textAlign: "center", padding: "40px 0", color: "var(--color-text-muted)" }}>
        <Loader2 size={20} className="spin" />
      </div>
    );
  }

  return (
    <div>
      {(error || ridesError) && (
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            background: "var(--color-danger-bg)",
            color: "var(--color-danger-fg)",
            padding: "10px 12px",
            borderRadius: "var(--radius-sm)",
            fontSize: 14,
            marginBottom: 16,
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} /> {error || ridesError}
        </div>
      )}

      {/* Kolkata, arriving: a yellow taxi over Howrah Bridge. Painted, so it is
          only here once the family has the picture (see InviteArt). */}
      <ArtImage name="scene-kolkata-travel" className="travel-banner" sizes="(max-width: 760px) 100vw, 720px" />

      {/* What this page is for, and who it is for. It stays whether or not the
          guest already has a car coming: a link shared with somebody who has
          been given access ought to explain itself, and the one moment nobody
          reads an introduction is the moment they are standing at arrivals
          with a suitcase. The three bullets describe the booking form, so
          they go when the form does — a page that explains at length how to
          do something it will not let you do is worse than one that says
          nothing. */}
      <div
        style={{
          padding: "16px 18px",
          background: "var(--color-surface-alt)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          marginBottom: 18,
        }}
      >
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
          <Car size={20} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
          <h2 style={{ fontFamily: "var(--font-heading)", fontSize: 18, margin: 0 }}>
            Your travel to and from the wedding
          </h2>
        </div>
        <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: "0 0 10px", lineHeight: 1.55 }}>
          This page is for guests travelling in from out of town. One of the wedding cars will
          collect you from the <strong>airport, the railway station or the bus stand</strong> and
          take you to your hotel or the venue — and the same for the journey home, or between any
          two of the approved places. There is nothing to pay: the family has arranged the cars.
          {!bookingOpen &&
            " Booking is closed just now, so the car below was arranged for you — ring the family if anything changes."}
        </p>

        {/* The approved places, named. "Approved places" on its own is a rule
            the guest cannot check; this is the same rule they can read. */}
        {locations.length > 0 && (
          <details style={{ marginBottom: 10 }}>
            <summary
              style={{
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 600,
                color: "var(--color-primary)",
              }}
            >
              Where we can take you ({locations.length} place{locations.length === 1 ? "" : "s"})
            </summary>
            <div style={{ marginTop: 8, fontSize: 13, color: "var(--color-text-muted)" }}>
              {PLACE_ORDER
                .map((t) => [t, locations.filter((l) => l.type === t)] as const)
                .filter(([, ls]) => ls.length > 0)
                .map(([t, ls]) => (
                  <div key={t} style={{ marginBottom: 5 }}>
                    <span style={{ fontWeight: 600 }}>{LOCATION_TYPE_LABELS[t]}:</span>{" "}
                    {ls.map((l) => l.name).join(", ")}
                  </div>
                ))}
              <div style={{ color: "var(--color-text-faint)", marginTop: 7 }}>
                Somewhere else you need to get to? Ask the family — they can send a car anywhere;
                this page only covers the places set up in advance.
              </div>
            </div>
          </details>
        )}
        {bookingOpen && (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 7,
            fontSize: 13.5,
            color: "var(--color-text-muted)",
          }}
        >
          <li style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <Zap size={14} style={{ marginTop: 2, flexShrink: 0, color: "var(--color-primary)" }} />
            <span>
              <strong>Now or later.</strong> Ask for a car straight away, or book one for the time
              your flight or train gets in.
            </span>
          </li>
          <li style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <Hourglass size={14} style={{ marginTop: 2, flexShrink: 0, color: "var(--color-primary)" }} />
            <span>
              <strong>Nothing free? You join the queue.</strong> We keep looking and tell you the
              moment a car is yours. If none comes free within {RIDE_QUEUE_HOURS} hours the request
              is cancelled on its own and we&apos;ll let you know, so you are never left waiting on
              a car that isn&apos;t coming.
            </span>
          </li>
          <li style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <CheckCircle2 size={14} style={{ marginTop: 2, flexShrink: 0, color: "var(--color-primary)" }} />
            <span>
              <strong>You&apos;ll know your driver.</strong> Their name, photo, car and number appear
              here, along with a 4-digit PIN you read out to them — and you can follow the car on a
              map once it sets off.
            </span>
          </li>
        </ul>
        )}
      </div>

      {/* Just booked, and nobody was free. Said here rather than left to the
          ride card alone, because this is the answer to the button they have
          only this second pressed. */}
      {justQueued !== null && (
        <div
          style={{
            display: "flex",
            gap: 9,
            alignItems: "flex-start",
            background: "var(--color-warning-bg)",
            color: "var(--color-warning-fg)",
            padding: "12px 14px",
            borderRadius: "var(--radius-sm)",
            fontSize: 13.5,
            marginBottom: 16,
          }}
        >
          <Hourglass size={15} style={{ marginTop: 1, flexShrink: 0 }} />
          <span>
            <strong>You&apos;re in the queue.</strong> No car was free just then, so we&apos;ve kept
            your request and we&apos;re still looking. You&apos;ll be told as soon as one is yours.
            {timeLeftUntil(justQueued.expiresAt) &&
              ` If nothing comes free in the next ${timeLeftUntil(
                justQueued.expiresAt
              )}, we'll cancel it and tell you.`}
          </span>
        </div>
      )}

      {rides.map((r) => {
        const colors = rideStatusColors(r.status);
        const pos = driverPos[r.ride_id];
        const waiting = isQueued(r);
        const waitLeft = timeLeftUntil(r.queue_expires_at);
        return (
          <div key={r.ride_id} style={rideCard}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
              <div style={{ fontFamily: "var(--font-heading)", fontSize: 17 }}>
                {r.is_asap && (
                  <Zap
                    size={14}
                    style={{ verticalAlign: "-1px", marginRight: 5, color: "var(--color-primary)" }}
                  />
                )}
                {r.is_asap ? "As soon as possible" : formatRideTime(r.scheduled_time)}
              </div>
              <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                {r.can_track && <Radio size={11} />}
                {/* "Ramesh is your driver" and "Ramesh has said he is coming"
                    are different promises, and the guest at arrivals is the one
                    who can tell them apart. */}
                {r.status === "SCHEDULED" && r.driver_accepted
                  ? "Driver confirmed"
                  : RIDE_STATUS_LABELS[r.status]}
              </span>
            </div>

            <div style={{ fontSize: 14, color: "var(--color-text-muted)", marginBottom: 12 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <MapPin size={13} /> {r.pickup_name || "—"}
              </span>
              {" → "}
              {r.dropoff_name || "—"}
              {r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}
            </div>

            {/* A car the family booked by hand can be theirs before anyone
                is named to drive it (20261025): the car and the PIN are
                already real, so they are shown, and the driver follows. */}
            {r.driver_name || r.vehicle_name ? (
              <div
                style={{
                  background: "var(--color-surface-alt)",
                  borderRadius: "var(--radius-sm)",
                  padding: "12px 14px",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                  {/* The face to look for. Set by the driver in their own
                      console; falls back to their initials on the brand
                      gradient when they haven't taken one. */}
                  {r.driver_name ? (
                    <DriverPhoto
                      name={r.driver_name}
                      photoUrl={r.driver_photo_url}
                      size={54}
                      ring={r.can_track}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: "50%",
                        flexShrink: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "var(--color-chip)",
                        color: "var(--color-primary)",
                      }}
                    >
                      <Car size={24} />
                    </span>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                      {r.driver_name ? "Your driver" : "Your car"}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{r.driver_name || r.vehicle_name}</div>
                    <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 2 }}>
                      {r.driver_name ? (
                        <>
                          {r.vehicle_name}
                          {r.vehicle_plate ? ` · ${r.vehicle_plate}` : ""}
                        </>
                      ) : (
                        <>
                          {r.vehicle_plate ? `${r.vehicle_plate} · ` : ""}Driver to be confirmed — we&apos;ll tell you who.
                        </>
                      )}
                    </div>
                    {r.driver_phone && (
                      <a
                        href={`tel:${r.driver_phone}`}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          marginTop: 8,
                          color: "var(--color-primary)",
                          textDecoration: "none",
                          fontWeight: 600,
                          fontSize: 14,
                        }}
                      >
                        <Phone size={13} /> Call driver
                      </a>
                    )}
                  </div>

                  {/* The handshake code. The driver cannot start the trip
                      without it, which is what stops anyone else getting in. */}
                  <div style={{ textAlign: "center", flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 3 }}>
                      YOUR PIN
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-heading)",
                        fontSize: 27,
                        letterSpacing: 4,
                        color: "var(--color-primary)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {r.my_pin}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 10 }}>
                  Read this PIN to your driver when you get in — it&apos;s how we know you&apos;re in the right car.
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "flex-start",
                  background: "var(--color-warning-bg)",
                  color: "var(--color-warning-fg)",
                  borderRadius: "var(--radius-sm)",
                  padding: "10px 12px",
                  fontSize: 13.5,
                  marginBottom: 12,
                }}
              >
                <Hourglass size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                {/* Two genuinely different situations wore the same sentence
                    before. "Check back shortly" is fine while dispatch is
                    picking a car; a guest who has been waiting since midnight
                    for a car that may never come is owed the deadline. */}
                <span>
                  {waiting ? (
                    <>
                      <strong>Waiting for a car.</strong> None is free yet — we&apos;re still
                      looking and you&apos;ll be told the moment one is yours.
                      {waitLeft
                        ? ` If nothing comes free in the next ${waitLeft}, we'll cancel this and tell you.`
                        : " We're about to give up on this one and let you know."}
                    </>
                  ) : (
                    <>We&apos;re finding a driver for you — check back shortly.</>
                  )}
                </span>
              </div>
            )}

            {r.can_track && (
              <div style={{ marginBottom: 12 }}>
                {pos ? (
                  <>
                    <LiveMap
                      height={240}
                      zoom={14}
                      focus={pos}
                      markers={[
                        {
                          id: r.ride_id,
                          lat: pos.lat,
                          lng: pos.lng,
                          label: r.driver_name || "Your cab",
                          color: "#8c1c1c",
                          kind: "driver",
                        },
                      ]}
                    />
                    {/* Walking out to meet the car at a kerbside pickup is the
                        common case, and the in-page map can't hand you turn
                        directions. This opens wherever the car is right now. */}
                    <a
                      href={navigationUrl(pos.lat, pos.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        marginTop: 8,
                        color: "var(--color-primary)",
                        textDecoration: "none",
                        fontWeight: 600,
                        fontSize: 14,
                      }}
                    >
                      <Navigation size={13} /> Directions to your cab
                    </a>
                  </>
                ) : (
                  /* A spinner here read as "loading", so it looked broken
                     after the first minute. The honest answer is that the
                     driver's phone has not reported a position — which is
                     about their phone, not about this page. */
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      alignItems: "flex-start",
                      padding: "12px 14px",
                      background: "var(--color-surface-alt)",
                      borderRadius: "var(--radius-md)",
                      color: "var(--color-text-muted)",
                      fontSize: 13.5,
                    }}
                  >
                    <MapPin size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                    <span>
                      {r.driver_name || "Your driver"} hasn&apos;t shared a live location yet — their
                      phone may not have location switched on. The map appears here the moment it does.
                      {r.driver_phone && " You can call them in the meantime."}
                    </span>
                  </div>
                )}
              </div>
            )}

            {(r.status === "PENDING_DISPATCH" ||
              r.status === "SCHEDULED" ||
              r.status === "EN_ROUTE") && (
              <button
                type="button"
                className="btn-anim"
                onClick={() => cancelRide(r)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-text-muted)",
                  cursor: "pointer",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: 0,
                }}
              >
                <X size={13} />{" "}
                {r.status === "EN_ROUTE"
                  ? "Cancel — my driver is on the way"
                  : waiting
                  ? "Cancel this request"
                  : "Cancel this cab"}
              </button>
            )}
          </div>
        );
      })}

      {!bookingOpen ? null : showForm ? (
        <form
          onSubmit={requestCab}
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "18px 16px",
            background: "var(--color-surface-alt)",
          }}
        >
          <h3 style={{ fontFamily: "var(--font-heading)", fontSize: 18, margin: "0 0 16px" }}>
            Book a cab
          </h3>

          {/* When do you want it. Two buttons rather than a "leave blank for
              now" convention, because the two are genuinely different requests
              and the guest should be able to see which one they are making. */}
          <div style={field}>
            <span style={label}>When do you need the car?</span>
            {/* `.subtab-row` paints itself on --color-surface-alt, which is
                also this form's own background — so it needs the lighter one
                here or the toggle disappears into the panel. */}
            <div
              className="subtab-row"
              style={{ marginTop: 0, marginBottom: 0, background: "var(--color-surface)" }}
            >
              <button
                type="button"
                className={`subtab-btn${mode === "now" ? " active" : ""}`}
                onClick={() => setMode("now")}
              >
                <Zap size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                Right now
              </button>
              <button
                type="button"
                className={`subtab-btn${mode === "later" ? " active" : ""}`}
                onClick={() => setMode("later")}
              >
                <CalendarClock size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                Book for later
              </button>
            </div>
          </div>

          {noServableDays && (
            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
                padding: "12px 14px",
                marginBottom: 16,
                borderRadius: "var(--radius-sm)",
                fontSize: 13.5,
                background: "var(--color-warning-bg)",
                color: "var(--color-warning-fg)",
              }}
            >
              <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
              <span>
                We haven&apos;t any cars on the road yet. You can still ask — the request waits in
                the queue and the family can see it — but nothing will be assigned until a car and
                a driver are set up, and it is cancelled on its own after {RIDE_QUEUE_HOURS} hours.
                Telling the family your arrival time directly is the faster route today.
              </span>
            </div>
          )}

          <div style={field}>
            <label style={label} htmlFor="pickup">
              Picking you up from
            </label>
            <select
              id="pickup"
              style={input}
              required
              value={pickup}
              onChange={(e) => setPickup(e.target.value)}
            >
              <option value="">— select —</option>
              {arrivalPoints.length > 0 && (
                <optgroup label="Arriving at">
                  {arrivalPoints.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherPoints.length > 0 && (
                <optgroup label="Hotels and venues">
                  {otherPoints.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div style={field}>
            <label style={label} htmlFor="dropoff">
              Taking you to
            </label>
            <select
              id="dropoff"
              style={input}
              required
              value={dropoff}
              onChange={(e) => setDropoff(e.target.value)}
            >
              <option value="">— select —</option>
              {otherPoints.filter((l) => l.id !== pickup).length > 0 && (
                <optgroup label="Hotels and venues">
                  {otherPoints
                    .filter((l) => l.id !== pickup)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {/* A drop-off at the airport or station is a departure, which is
                  every bit as much of this page's job as the arrival. */}
              {arrivalPoints.filter((l) => l.id !== pickup).length > 0 && (
                <optgroup label="Going home">
                  {arrivalPoints
                    .filter((l) => l.id !== pickup)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>

          {mode === "later" ? (
            <div style={field}>
              <label style={label} htmlFor="when">
                When do you land / arrive?
              </label>
              <input
                id="when"
                type="datetime-local"
                style={input}
                required
                min={`${minDate}T00:00`}
                max={`${maxDate}T23:59`}
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
              <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 5 }}>
                All times are Kolkata time.
                {servedDatesLabel && ` We have cars on the road on ${servedDatesLabel}.`}
              </div>
              {dateUnserved && (
                <div
                  style={{
                    display: "flex",
                    gap: 7,
                    alignItems: "flex-start",
                    marginTop: 8,
                    fontSize: 12.5,
                    color: "var(--color-warning-fg)",
                  }}
                >
                  <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>
                    We have no car on the road on {formatShiftDate(chosenDate!)} — cars run on{" "}
                    {servedDatesLabel}. You can still ask, and your request will wait in the queue,
                    but a day we are already driving is far more likely to get you a car.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                gap: 9,
                alignItems: "flex-start",
                padding: "12px 14px",
                marginBottom: 18,
                borderRadius: "var(--radius-sm)",
                fontSize: 13.5,
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                color: "var(--color-text-muted)",
              }}
            >
              <Zap size={15} style={{ marginTop: 1, flexShrink: 0, color: "var(--color-primary)" }} />
              <span>
                We&apos;ll send the nearest car that&apos;s free, right away. If they&apos;re all out
                just now your request waits in the queue and we&apos;ll tell you the moment one is
                yours — you don&apos;t need to keep asking.
              </span>
            </div>
          )}

          {maxParty > 1 && (
            <div style={field}>
              <label style={label} htmlFor="party">
                How many of you?
              </label>
              <select id="party" style={input} value={party} onChange={(e) => setParty(Number(e.target.value))}>
                {Array.from({ length: maxParty }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "person" : "people"}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={field}>
            <label style={label} htmlFor="ref">
              Flight or train number (optional)
            </label>
            <input
              id="ref"
              style={input}
              maxLength={40}
              placeholder="e.g. 6E 455, or 12313 Sealdah Rajdhani"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
            />
            <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 5 }}>
              Helps your driver find you if you&apos;re delayed.
            </div>
          </div>

          {/* What is actually free near the pickup point. Aggregate only — the
              server returns no driver name, phone or position, and rounds the
              distance to the nearest half-kilometre. */}
          {pickup && (mode === "now" || when) && (nearby || checkingNearby) && (
            <div
              style={{
                display: "flex",
                gap: 9,
                alignItems: "flex-start",
                padding: "12px 14px",
                marginBottom: 16,
                borderRadius: "var(--radius-sm)",
                fontSize: 13.5,
                background:
                  !nearby || checkingNearby
                    ? "var(--color-surface)"
                    : nearby.available_count > 0
                    ? "var(--color-success-bg)"
                    : "var(--color-warning-bg)",
                color:
                  !nearby || checkingNearby
                    ? "var(--color-text-muted)"
                    : nearby.available_count > 0
                    ? "var(--color-success-fg)"
                    : "var(--color-warning-fg)",
                border: "1px solid var(--color-border)",
              }}
            >
              {checkingNearby ? (
                <>
                  <Loader2 size={15} className="spin" style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>Checking what&apos;s free…</span>
                </>
              ) : nearby && nearby.available_count > 0 ? (
                <>
                  <Car size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>
                    <strong>
                      {nearby.available_count} car{nearby.available_count === 1 ? "" : "s"} free
                    </strong>
                    {" at that time"}
                    {nearby.nearest_km !== null && (
                      <>
                        {" "}
                        — nearest about {nearby.nearest_km} km away
                        {nearby.eta_minutes !== null && `, roughly ${nearby.eta_minutes} min`}
                      </>
                    )}
                    .
                    {nearby.fleet_summary && (
                      <div style={{ opacity: 0.85, marginTop: 3 }}>{nearby.fleet_summary}</div>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <Clock size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>
                    <strong>
                      No car is free {mode === "now" ? "right now" : "at that time"}
                    </strong>
                    . You can still book — the request joins the queue, we keep looking, and you&apos;ll
                    be told as soon as a car is yours.
                    {mode === "later" &&
                      " Or try an hour or two either side, or a smaller party: anything we can send straight away shows up here as soon as you change the time."}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Never disabled on availability any more. The button used to go
              grey when nothing was free, because the server would have refused
              the submit anyway; now the server queues it, and a guest at four
              in the morning is better served by a request that waits than by a
              button that will not press. What the label does is tell them
              which of the two they are about to do. */}
          <button type="submit" className="btn-anim" style={btnPrimary} disabled={saving}>
            {saving ? (
              <Loader2 size={16} className="spin" />
            ) : willQueue ? (
              <Hourglass size={16} />
            ) : (
              <CheckCircle2 size={16} />
            )}
            {saving
              ? "Booking…"
              : willQueue
              ? "Join the queue"
              : mode === "now"
              ? "Send a car now"
              : "Book my cab"}
          </button>
          <button
            type="button"
            className="btn-anim"
            style={{
              ...btnPrimary,
              background: "transparent",
              color: "var(--color-text-muted)",
              marginTop: 8,
            }}
            onClick={() => setShowForm(false)}
          >
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="btn-anim" style={btnPrimary} onClick={() => setShowForm(true)}>
          <Plus size={16} /> Book a cab
        </button>
      )}

      <p
        style={{
          fontSize: 12.5,
          color: "var(--color-text-faint)",
          textAlign: "center",
          marginTop: 18,
          marginBottom: 0,
        }}
      >
        {bookingOpen
          ? `A driver is assigned automatically. You'll see their name, car and your PIN here as soon as they are — and if none is free, your request waits in the queue for up to ${RIDE_QUEUE_HOURS} hours.`
          : "The family has closed cab booking for now. Anything already booked still stands — ring them if something changes."}
      </p>
    </div>
  );
}
