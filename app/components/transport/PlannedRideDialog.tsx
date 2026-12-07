"use client";

// The family plans a ride: an airport pickup, a drop to the station, a hop
// between hotel and venue — at a set time, for named guests, with an
// estimated duration so the timeline and dispatch know how long the car is
// tied up. Optionally a return leg in the same go.
//
// Goes through `admin_create_ride` (20261007), which writes the ride, gives
// every guest their PIN, and either pins the chosen driver or dispatches.
// "By hand" (20261025) books a car instead: the ride goes to whoever drives
// that car and auto-dispatch never touches it.

import React, { useMemo, useState } from "react";
import { ArrowUpDown, CalendarClock, Car, CheckCircle2, Copy, Loader2, Pencil, Plus, Repeat, Search, Timer, Users, X, Zap } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import { btn, btnGhost, input } from "../../../lib/ui";
import { LabeledField, Modal } from "../ui";
import {
  availabilityNote,
  availableCars,
  CAR_FIT_LABELS,
  carDriverFor,
  isoToIstLocal,
  estimateRideMinutes,
  formatRideWindow,
  guestClash,
  vehicleFit,
  holdsCar,
  isManual,
  isOnDutyAt,
  isVehicleAvailableAt,
  istLocalToIso,
  rideOverlaps,
  RIDE_KIND_LABELS,
  RIDE_KINDS,
  type AuthorizedLocation,
  type CarFit,
  type Driver,
  type DriverShift,
  type FleetVehicle,
  type Ride,
  type RideGuestLink,
  type RideKind,
} from "../../../lib/transport";
import { guessRideKind, RETURN_KIND, RIDE_KIND_ICON, RIDE_KIND_TONE } from "./rideKind";

export type PlannerGuest = { id: string; name: string; invited_count?: number | null };

/** How the planner opens. `ride` with `mode: "edit"` changes that ride
    (admin_update_ride, 20261028); with `mode: "copy"` it plans a new ride
    from it — same route, people and guests, a time still to choose. */
export type PlannerPrefill = {
  when?: string;
  driverId?: string;
  ride?: Ride;
  mode?: "edit" | "copy";
} | null;

type Fit = "free" | "busy" | "off" | "small" | "nocar";
const FIT_MARK: Record<Fit, string> = { free: "●", busy: "busy", off: "off", small: "small", nocar: "no car" };

function driverFit(
  d: Driver,
  vehicle: FleetVehicle | undefined,
  shifts: DriverShift[],
  rides: Ride[],
  whenIso: string | null,
  est: number,
  party: number
): Fit {
  if (!vehicle) return "nocar";
  if (!whenIso) return "free";
  const at = new Date(whenIso);
  if (!isOnDutyAt(shifts, at) || !isVehicleAvailableAt(vehicle, at)) return "off";
  const probe = { scheduled_time: whenIso, est_duration_minutes: est };
  // Busy if the driver is out on another ride then, or the car is: one car
  // does one trip at a time, whoever drives it (20261026).
  if (rides.some((r) => (r.driver_id === d.driver_id || r.vehicle_id === vehicle.id) && holdsCar(r) && rideOverlaps(r, probe)))
    return "busy";
  if (vehicle.seats < party) return "small";
  return "free";
}

function DriverSelect({
  value,
  onChange,
  drivers,
  vehicleById,
  shiftsByDriver,
  rides,
  whenIso,
  est,
  party,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  drivers: Driver[];
  vehicleById: Record<string, FleetVehicle>;
  shiftsByDriver: Record<string, DriverShift[]>;
  rides: Ride[];
  whenIso: string | null;
  est: number;
  party: number;
  label: string;
}) {
  const order: Record<Fit, number> = { free: 0, small: 1, busy: 2, off: 3, nocar: 4 };
  const rows = drivers
    .filter((d) => d.is_active)
    .map((d) => {
      const v = vehicleById[d.vehicle_id || ""];
      return { d, v, fit: driverFit(d, v, shiftsByDriver[d.driver_id] || [], rides, whenIso, est, party) };
    })
    .sort((a, b) => order[a.fit] - order[b.fit] || a.d.name.localeCompare(b.d.name));
  const chosen = rows.find((r) => r.d.driver_id === value);
  return (
    <LabeledField label={label}>
      <select style={input} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Auto-dispatch</option>
        {rows.map(({ d, v, fit }) => (
          <option key={d.driver_id} value={d.driver_id} disabled={fit === "nocar" || fit === "busy"}>
            {FIT_MARK[fit]} {d.name}
            {v ? ` · ${v.vehicle_name} ${v.seats}s` : ""}
          </option>
        ))}
      </select>
      {chosen && chosen.fit !== "free" && (
        <span style={{ fontSize: 11.5, color: "var(--color-warning-fg)" }} role="status">
          {chosen.fit === "busy" && "Overlaps another ride"}
          {chosen.fit === "off" && "Outside driver or car hours"}
          {chosen.fit === "small" && `Seats ${chosen.v?.seats} for ${party}`}
        </span>
      )}
    </LabeledField>
  );
}

/** Book a particular car. Only free cars are listed — enough seats, hired
    then, and not on another trip in that window: the database makes the same
    checks (admin_assign_vehicle) and would refuse the rest. How many were
    left out, and why, is said under the box. */
function CarSelect({
  value,
  onChange,
  vehicles,
  drivers,
  shiftsByDriver,
  rides,
  whenIso,
  est,
  party,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  vehicles: FleetVehicle[];
  drivers: Driver[];
  shiftsByDriver: Record<string, DriverShift[]>;
  rides: Ride[];
  whenIso: string | null;
  est: number;
  party: number;
  label: string;
}) {
  const { free, hidden } = availableCars(vehicles, rides, whenIso, est, party);
  const chosen = vehicles.find((v) => v.id === value);
  // Picked while free, then the time moved: still shown, so the box never
  // goes blank under the user, but said plainly.
  const chosenFit = chosen && whenIso ? vehicleFit(chosen, rides, { scheduled_time: whenIso, est_duration_minutes: est }, party) : "free";
  const driverId = carDriverFor(value, drivers, shiftsByDriver, whenIso ? new Date(whenIso) : null);
  const driver = drivers.find((d) => d.driver_id === driverId);
  return (
    <LabeledField label={label}>
      <select style={input} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose the car later</option>
        {chosen && chosenFit !== "free" && (
          <option value={chosen.id}>
            {CAR_FIT_LABELS[chosenFit]} {carLabel(chosen)}
          </option>
        )}
        {free.map((v) => (
          <option key={v.id} value={v.id}>
            {carLabel(v)}
          </option>
        ))}
      </select>
      {chosen && chosenFit !== "free" ? (
        <span style={{ fontSize: 11.5, color: "var(--color-warning-fg)" }} role="status">
          {chosen.vehicle_name} is {CAR_FIT_LABELS[chosenFit]} — choose another car
        </span>
      ) : chosen ? (
        <span
          style={{ fontSize: 11.5, color: driver ? "var(--color-text-muted)" : "var(--color-warning-fg)" }}
          role="status"
        >
          {driver ? `${driver.name} drives it` : "Nobody drives this car in the app yet"}
        </span>
      ) : (
        <span style={{ fontSize: 11.5, color: free.length ? "var(--color-text-muted)" : "var(--color-warning-fg)" }} role="status">
          {availabilityNote(free.length, hidden, !!whenIso)}
        </span>
      )}
    </LabeledField>
  );
}

const carLabel = (v: FleetVehicle) =>
  `${v.vehicle_name}${v.vehicle_plate?.trim() ? ` · ${v.vehicle_plate.trim()}` : " · TBA"} · ${v.seats}s`;


export default function PlannedRideDialog({
  open,
  prefill,
  eventId,
  locations,
  guests,
  drivers,
  vehicles,
  shifts,
  rides,
  rideGuests = [],
  onClose,
  onDone,
}: {
  open: boolean;
  prefill: PlannerPrefill;
  eventId: string;
  locations: AuthorizedLocation[];
  guests: PlannerGuest[];
  drivers: Driver[];
  vehicles: FleetVehicle[];
  shifts: DriverShift[];
  rides: Ride[];
  /** Who is on which ride, so a guest already travelling then is caught here
      rather than by the database. */
  rideGuests?: RideGuestLink[];
  onClose: () => void;
  onDone: (created: number, error: string | null) => void;
}) {
  // Remounted by the parent's `key` each time it opens, so initial state is
  // the prefill and nothing leaks from the last ride planned.
  const src = prefill?.ride;
  const editing = !!src && prefill?.mode === "edit";
  const copying = !!src && !editing;
  const srcGuests = (() => {
    if (!src) return [];
    const ids = rideGuests.filter((l) => l.ride_id === src.ride_id).map((l) => l.guest_id);
    return ids.length ? ids : src.requested_by_guest_id ? [src.requested_by_guest_id] : [];
  })();
  const [kind, setKind] = useState<RideKind | null>(src?.ride_kind ?? null); // null = follow the guess
  const [from, setFrom] = useState(src?.pickup_location_id || "");
  const [to, setTo] = useState(src?.dropoff_location_id || "");
  // A copy keeps everything but the time: the same people at the same
  // moment would only clash with the ride it was copied from.
  const [when, setWhen] = useState(editing ? isoToIstLocal(src!.scheduled_time) : prefill?.when || "");
  const [picked, setPicked] = useState<string[]>(srcGuests);
  const [query, setQuery] = useState("");
  const [partyEdit, setPartyEdit] = useState<string | null>(src ? String(src.party_size) : null);
  const [estEdit, setEstEdit] = useState<string | null>(src?.est_duration_minutes ? String(src.est_duration_minutes) : null);
  const [driver, setDriver] = useState(prefill?.driverId || "");
  const [ref, setRef] = useState(src?.flight_train_ref || "");
  const [withReturn, setWithReturn] = useState(false);
  const [retWhen, setRetWhen] = useState("");
  const [retEstEdit, setRetEstEdit] = useState<string | null>(null);
  const [retDriver, setRetDriver] = useState("");
  // A copy is dispatched the way the original was; its car is chosen again,
  // since the original's is booked at the original's time.
  const [manual, setManual] = useState(copying ? isManual(src!) : false);
  const [car, setCar] = useState("");
  const [retCar, setRetCar] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const locById = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l])), [locations]);
  const guestById = useMemo(() => Object.fromEntries(guests.map((g) => [g.id, g])), [guests]);
  const vehicleById = useMemo(() => Object.fromEntries(vehicles.map((v) => [v.id, v])), [vehicles]);
  const shiftsByDriver = useMemo(() => {
    const m: Record<string, DriverShift[]> = {};
    for (const s of shifts) (m[s.driver_id] ||= []).push(s);
    return m;
  }, [shifts]);

  const effKind = kind ?? guessRideKind(locById[from], locById[to]);
  const autoParty = picked.reduce((n, id) => n + Math.max(1, guestById[id]?.invited_count || 1), 0) || 1;
  const party = partyEdit !== null ? Math.max(1, Number(partyEdit) || 1) : autoParty;
  const autoEst = estimateRideMinutes(locById[from], locById[to]) ?? 60;
  const est = estEdit !== null ? Math.max(5, Number(estEdit) || 5) : autoEst;
  const retEst = retEstEdit !== null ? Math.max(5, Number(retEstEdit) || 5) : autoEst;
  const whenIso = istLocalToIso(when);
  const retIso = istLocalToIso(retWhen);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return guests.filter((g) => !picked.includes(g.id) && g.name.toLowerCase().includes(q)).slice(0, 8);
  }, [query, guests, picked]);

  // Nobody can be in two cars at once (20261026): not on another ride then,
  // and not on their own return before the outbound has arrived.
  const nameOf = (id: string) => guestById[id]?.name || "A guest";
  const clashText = (probeIso: string | null, minutes: number, leg: string) => {
    if (!probeIso) return null;
    // An edited ride doesn't clash with itself.
    const hit = guestClash(picked, rides, rideGuests, {
      ride_id: editing ? src!.ride_id : null,
      scheduled_time: probeIso,
      est_duration_minutes: minutes,
    });
    return hit
      ? `${nameOf(hit.guestId)} already has a ride ${formatRideWindow(hit.ride)}${leg} — change the time, or cancel that ride first.`
      : null;
  };
  const outClash = clashText(whenIso, est, "");
  const retClash =
    withReturn && whenIso && retIso
      ? rideOverlaps({ scheduled_time: whenIso, est_duration_minutes: est }, { scheduled_time: retIso, est_duration_minutes: retEst })
        ? `The return starts before the outbound ride ends (${formatRideWindow({ scheduled_time: whenIso, est_duration_minutes: est })}) — make it later.`
        : clashText(retIso, retEst, " at the return time")
      : null;

  // Editing a ride booked by hand keeps its car, so the car has to suit the
  // new time and party — the same refusal admin_update_ride makes, said here
  // first. An auto ride needs no such check: dispatch looks again.
  const keptCar = editing && isManual(src!) && src!.vehicle_id ? vehicleById[src!.vehicle_id] : undefined;
  const keptCarFit: CarFit =
    keptCar && whenIso
      ? vehicleFit(keptCar, rides, { ride_id: src!.ride_id, scheduled_time: whenIso, est_duration_minutes: est }, party)
      : "free";
  const carProblem =
    keptCar && keptCarFit !== "free"
      ? `${keptCar.vehicle_name}, the car booked for this ride, is ${CAR_FIT_LABELS[keptCarFit]}. Change the car first (Change car in the ride's menu), or keep a time it suits.`
      : null;

  const valid =
    !!from &&
    !!to &&
    from !== to &&
    !!whenIso &&
    picked.length > 0 &&
    (!withReturn || !!retIso) &&
    !outClash &&
    !retClash &&
    !carProblem;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setErr(null);
    if (editing) {
      const { error } = await supabase.rpc("admin_update_ride", {
        p_ride_id: src!.ride_id,
        p_pickup: from,
        p_dropoff: to,
        p_when: whenIso!,
        p_party: party,
        p_guests: picked,
        p_kind: effKind,
        p_est_minutes: est,
        p_ref: ref || null,
      });
      setBusy(false);
      if (error) {
        setErr(error.message);
        return;
      }
      onDone(1, null);
      return;
    }
    const call = (pickup: string, dropoff: string, at: string, k: RideKind, minutes: number, drv: string, vehicle: string) =>
      supabase.rpc("admin_create_ride", {
        p_event: eventId,
        p_pickup: pickup,
        p_dropoff: dropoff,
        p_when: at,
        p_party: party,
        p_guests: picked,
        p_kind: k,
        p_est_minutes: minutes,
        p_driver: manual ? null : drv || null,
        p_ref: ref || null,
        p_notes: null,
        // Only sent when booking by hand, so an auto ride still plans on a
        // database without 20261025.
        ...(manual ? { p_manual: true, p_vehicle: vehicle || null } : {}),
      });
    const first = await call(from, to, whenIso!, effKind, est, driver, car);
    if (first.error) {
      setBusy(false);
      setErr(first.error.message);
      return;
    }
    let created = 1;
    if (withReturn && retIso) {
      const back = await call(to, from, retIso, RETURN_KIND[effKind], retEst, retDriver, retCar);
      if (back.error) {
        setBusy(false);
        onDone(created, `Outbound saved; return failed: ${back.error.message}`);
        return;
      }
      created = 2;
    }
    setBusy(false);
    onDone(created, null);
  }

  const kindBtn = (k: RideKind) => {
    const Icon = RIDE_KIND_ICON[k];
    const on = effKind === k;
    return (
      <button
        key={k}
        type="button"
        role="radio"
        aria-checked={on}
        className={`subtab-btn${on ? " active" : ""}`}
        onClick={() => setKind(k)}
        style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <Icon size={14} aria-hidden style={{ color: on ? undefined : RIDE_KIND_TONE[k].fg }} />
        {RIDE_KIND_LABELS[k]}
      </button>
    );
  };

  const mini: React.CSSProperties = { ...input, width: "100%" };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? "Edit ride" : copying ? "Duplicate ride" : "Plan a ride"}
      icon={editing ? Pencil : copying ? Copy : CalendarClock}
      maxWidth={620}
    >
      <form id="planned-ride-form" onSubmit={submit} className="form-grid" style={{ alignItems: "start" }}>
        <div className="subtab-row" role="radiogroup" aria-label="Ride type" style={{ gridColumn: "1 / -1", margin: 0 }}>
          {RIDE_KINDS.map(kindBtn)}
        </div>

        <LabeledField label="From" required>
          <select style={input} required value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">—</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </LabeledField>
        <LabeledField label="To" required>
          <div style={{ display: "flex", gap: 6 }}>
            <select style={{ ...input, flex: 1, minWidth: 0 }} required value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">—</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id} disabled={l.id === from}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: 8 }}
              aria-label="Swap from and to"
              onClick={() => {
                setFrom(to);
                setTo(from);
              }}
            >
              <ArrowUpDown size={15} />
            </button>
          </div>
        </LabeledField>

        <LabeledField label="When (IST)" required>
          <input style={input} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
        </LabeledField>
        <LabeledField label="Est. minutes">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Timer size={15} aria-hidden style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
            <input
              style={mini}
              type="number"
              min={5}
              max={1440}
              step={5}
              value={estEdit ?? String(autoEst)}
              onChange={(e) => setEstEdit(e.target.value)}
            />
          </div>
        </LabeledField>

        {/* guests */}
        <LabeledField label="Guests" required full>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: picked.length ? 6 : 0 }}>
            {picked.map((id) => (
              <span
                key={id}
                className="status-pill"
                style={{ background: "var(--color-chip)", color: "var(--color-text)", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                {guestById[id]?.name || id}
                {(guestById[id]?.invited_count || 1) > 1 ? ` ×${guestById[id]?.invited_count}` : ""}
                <button
                  type="button"
                  aria-label={`Remove ${guestById[id]?.name}`}
                  onClick={() => setPicked((p) => p.filter((x) => x !== id))}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "inherit", display: "inline-flex" }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <div style={{ position: "relative" }}>
            <Search size={14} aria-hidden style={{ position: "absolute", left: 10, top: 11, color: "var(--color-text-muted)" }} />
            <input
              style={{ ...mini, paddingLeft: 30 }}
              placeholder="Add guest…"
              aria-label="Find a guest"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) {
                  e.preventDefault();
                  setPicked((p) => [...p, matches[0].id]);
                  setQuery("");
                }
              }}
            />
          </div>
          {matches.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {matches.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="btn-anim"
                  style={{ ...btnGhost, padding: "4px 10px", fontSize: 12.5 }}
                  onClick={() => {
                    setPicked((p) => [...p, g.id]);
                    setQuery("");
                  }}
                >
                  <Plus size={12} aria-hidden /> {g.name}
                </button>
              ))}
            </div>
          )}
        </LabeledField>

        <LabeledField label="People">
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Users size={15} aria-hidden style={{ color: "var(--color-text-muted)", flexShrink: 0 }} />
            <input
              style={mini}
              type="number"
              min={1}
              max={60}
              value={partyEdit ?? String(autoParty)}
              onChange={(e) => setPartyEdit(e.target.value)}
            />
          </div>
        </LabeledField>
        <LabeledField label="Flight / train">
          <input style={input} placeholder="AI 763" maxLength={40} value={ref} onChange={(e) => setRef(e.target.value)} />
        </LabeledField>

        {editing ? (
          <p style={{ gridColumn: "1 / -1", margin: 0, fontSize: 12.5, color: "var(--color-text-muted)" }}>
            {isManual(src!)
              ? keptCar
                ? `Booked by hand on ${keptCar.vehicle_name}. The car stays; whoever drives it at the new time takes the trip.`
                : "Booked by hand, no car yet. Choose one from the ride's menu."
              : src!.driver_id
              ? "Auto-dispatched. The driver keeps it if they still can at the new time; otherwise dispatch finds another car."
              : "Auto-dispatched, waiting for a car. Dispatch looks again at the new time."}{" "}
            {"Changing the time or a place tells the guests, and the driver confirms it again."}
          </p>
        ) : (
        <>
        <div className="subtab-row" role="radiogroup" aria-label="Dispatch" style={{ gridColumn: "1 / -1", margin: 0 }}>
          <button
            type="button"
            role="radio"
            aria-checked={!manual}
            className={`subtab-btn${!manual ? " active" : ""}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={() => setManual(false)}
          >
            <Zap size={14} aria-hidden /> Auto-dispatch
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={manual}
            className={`subtab-btn${manual ? " active" : ""}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
            onClick={() => setManual(true)}
          >
            <Car size={14} aria-hidden /> Book a car by hand
          </button>
        </div>

        {manual ? (
          <CarSelect
            label="Car"
            value={car}
            onChange={setCar}
            vehicles={vehicles}
            drivers={drivers}
            shiftsByDriver={shiftsByDriver}
            rides={rides}
            whenIso={whenIso}
            est={est}
            party={party}
          />
        ) : (
          <DriverSelect
            label="Driver"
            value={driver}
            onChange={setDriver}
            drivers={drivers}
            vehicleById={vehicleById}
            shiftsByDriver={shiftsByDriver}
            rides={rides}
            whenIso={whenIso}
            est={est}
            party={party}
          />
        )}

        <div style={{ display: "flex", alignItems: "flex-end", minHeight: 58 }}>
          <button
            type="button"
            role="switch"
            aria-checked={withReturn}
            className={`subtab-btn${withReturn ? " active" : ""}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            onClick={() => setWithReturn((v) => !v)}
          >
            <Repeat size={14} aria-hidden /> Return
          </button>
        </div>

        {withReturn && (
          <>
            <LabeledField label="Return at (IST)" required>
              <input
                style={input}
                type="datetime-local"
                required
                min={when || undefined}
                value={retWhen}
                onChange={(e) => setRetWhen(e.target.value)}
              />
            </LabeledField>
            <LabeledField label="Return est. minutes">
              <input
                style={input}
                type="number"
                min={5}
                max={1440}
                step={5}
                value={retEstEdit ?? String(autoEst)}
                onChange={(e) => setRetEstEdit(e.target.value)}
              />
            </LabeledField>
            {manual ? (
              <CarSelect
                label="Return car"
                value={retCar}
                onChange={setRetCar}
                vehicles={vehicles}
                drivers={drivers}
                shiftsByDriver={shiftsByDriver}
                rides={rides}
                whenIso={retIso}
                est={retEst}
                party={party}
              />
            ) : (
              <DriverSelect
                label="Return driver"
                value={retDriver}
                onChange={setRetDriver}
                drivers={drivers}
                vehicleById={vehicleById}
                shiftsByDriver={shiftsByDriver}
                rides={rides}
                whenIso={retIso}
                est={retEst}
                party={party}
              />
            )}
          </>
        )}
        </>
        )}

        {(outClash || retClash || carProblem) && (
          <div role="alert" style={{ gridColumn: "1 / -1", fontSize: 13, color: "var(--color-warning-fg)" }}>
            {outClash && <div>{outClash}</div>}
            {retClash && <div>{retClash}</div>}
            {carProblem && <div>{carProblem}</div>}
          </div>
        )}
        {err && (
          <div role="alert" style={{ gridColumn: "1 / -1", fontSize: 13, color: "var(--color-danger-fg)" }}>
            {err}
          </div>
        )}
      </form>
      <div className="modal-actions-row">
        <button className="btn-anim" style={btn} type="submit" form="planned-ride-form" disabled={busy || !valid}>
          {busy ? <Loader2 size={14} className="spin" /> : editing ? <CheckCircle2 size={14} /> : <Plus size={14} />}
          {editing ? "Save changes" : withReturn ? "Plan 2 rides" : "Plan ride"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
