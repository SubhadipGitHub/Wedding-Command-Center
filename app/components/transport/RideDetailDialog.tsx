"use client";

// One booking from the timeline, opened: who, where, when, which car and
// driver, and what else that car does either side of it — so a coordinator
// can see the gap before the next trip, or the ride it overlaps, without
// leaving the timeline. Edit, duplicate and choose-a-car go through the same
// dialogs the Rides list uses.

import React from "react";
import { AlertTriangle, Car, Copy, Pencil, Phone, Zap } from "lucide-react";
import { btn, btnGhost } from "../../../lib/ui";
import { Modal } from "../ui";
import {
  formatRideTime,
  formatRideWindow,
  holdsCar,
  isManual,
  RIDE_DEFAULT_MINUTES,
  RIDE_KIND_LABELS,
  rideStatusColors,
  rideWindow,
  RIDE_STATUS_LABELS,
  type AuthorizedLocation,
  type Driver,
  type FleetVehicle,
  type Ride,
  type RideGuestLink,
} from "../../../lib/transport";
import { RIDE_KIND_ICON, RIDE_KIND_TONE } from "./rideKind";
import type { PlannerPrefill } from "./PlannedRideDialog";

const gapText = (min: number) =>
  min < 0 ? `overlaps by ${Math.round(-min)} min` : min < 60 ? `${Math.round(min)} min gap` : `${Math.round(min / 6) / 10} h gap`;

export default function RideDetailDialog({
  ride,
  laneRides,
  clashWith,
  vehicles,
  drivers,
  locations,
  guestNameById,
  rideGuests,
  canEdit,
  onClose,
  onPlan,
  onChooseCar,
}: {
  ride: Ride;
  /** The other bookings in the same timeline lane, for "before" and "after".
      Empty for a ride still in the queue. */
  laneRides: Ride[];
  /** Rides on the same car that overlap this one. */
  clashWith: Ride[];
  vehicles: FleetVehicle[];
  drivers: Driver[];
  locations: AuthorizedLocation[];
  guestNameById: Record<string, string>;
  rideGuests: RideGuestLink[];
  canEdit: boolean;
  onClose: () => void;
  onPlan: (p: PlannerPrefill) => void;
  onChooseCar?: (r: Ride) => void;
}) {
  const r = ride;
  const kind = r.ride_kind || "TRANSFER";
  const KindIcon = RIDE_KIND_ICON[kind];
  const tone = rideStatusColors(r.status);
  const locName = (id: string | null) => locations.find((l) => l.id === id)?.name || "—";
  const driver = drivers.find((d) => d.driver_id === r.driver_id) || null;
  const vehicle = vehicles.find((v) => v.id === (r.vehicle_id || driver?.vehicle_id)) || null;
  const manual = isManual(r);
  const open = r.status === "PENDING_DISPATCH" || r.status === "SCHEDULED";

  const guestIds = (() => {
    const ids = rideGuests.filter((l) => l.ride_id === r.ride_id).map((l) => l.guest_id);
    return ids.length ? ids : r.requested_by_guest_id ? [r.requested_by_guest_id] : [];
  })();
  const who = (x: Ride) => {
    const n = guestNameById[x.requested_by_guest_id || ""] || "Guest";
    return `${n}${x.party_size > 1 ? ` +${x.party_size - 1}` : ""}`;
  };

  // The car's trips either side of this one, by time, so the gap to plan
  // around is one glance away.
  const w = rideWindow(r);
  const others = laneRides
    .filter((x) => x.ride_id !== r.ride_id && (holdsCar(x) || x.status === "COMPLETED"))
    .map((x) => ({ x, win: rideWindow(x) }));
  const before = others.filter((o) => o.win.start < w.start).sort((a, b) => b.win.start - a.win.start)[0];
  const after = others.filter((o) => o.win.start >= w.start).sort((a, b) => a.win.start - b.win.start)[0];

  const accepted = !!driver && !!r.accepted_at && r.accepted_by_driver_id === driver.driver_id;
  const tooSmall = !!vehicle && vehicle.seats < r.party_size;

  const row = (label: string, value: React.ReactNode) => (
    <>
      <dt style={{ color: "var(--color-text-muted)", fontSize: 12.5 }}>{label}</dt>
      <dd style={{ margin: 0, fontSize: 13.5, minWidth: 0, overflowWrap: "anywhere" }}>{value}</dd>
    </>
  );
  const sub = (s: React.ReactNode) => <span style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)" }}>{s}</span>;
  const neighbour = (o: { x: Ride; win: { start: number; end: number } }, gap: number) => (
    <>
      {formatRideWindow(o.x)} · {who(o.x)}
      {sub(
        <>
          {locName(o.x.pickup_location_id)} → {locName(o.x.dropoff_location_id)} ·{" "}
          <span style={{ color: gap < 0 ? "var(--color-danger-fg)" : gap < 30 ? "var(--color-warning-fg)" : undefined, fontWeight: gap < 30 ? 600 : undefined }}>
            {gapText(gap)}
          </span>
        </>
      )}
    </>
  );

  const go = (p: PlannerPrefill) => {
    onClose();
    onPlan(p);
  };

  return (
    <Modal open onClose={onClose} title="Ride details" icon={KindIcon} maxWidth={480}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
        <span className="ride-pill" style={{ background: RIDE_KIND_TONE[kind].bg, color: RIDE_KIND_TONE[kind].fg }}>
          {RIDE_KIND_LABELS[kind]}
        </span>
        <span className="ride-pill" style={{ background: tone.bg, color: tone.fg }}>
          {RIDE_STATUS_LABELS[r.status]}
        </span>
        <span className="ride-pill" style={{ background: "var(--color-surface-alt)", color: "var(--color-text-muted)" }}>
          {manual ? "Booked by hand" : "Auto-dispatch"}
        </span>
        {r.is_asap && (
          <span className="ride-pill" style={{ background: "var(--color-warning-bg)", color: "var(--color-warning-fg)" }}>
            ASAP
          </span>
        )}
      </div>

      {clashWith.length > 0 && (
        <div role="alert" style={{ display: "flex", gap: 8, fontSize: 13, color: "var(--color-danger-fg)", marginBottom: 12 }}>
          <AlertTriangle size={15} aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            Overlaps {clashWith.map((c) => `${who(c)} (${formatRideWindow(c)})`).join(", ")} on this car. Move one of them, or
            give one another car.
          </span>
        </div>
      )}

      <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "8px 14px", margin: 0, alignItems: "baseline" }}>
        {row(
          "When",
          <>
            {formatRideTime(r.scheduled_time)}
            {sub(
              `${formatRideWindow(r)} · ${
                r.est_duration_minutes ? `about ${r.est_duration_minutes} min` : `${RIDE_DEFAULT_MINUTES} min assumed`
              }`
            )}
          </>
        )}
        {row(
          "Route",
          <>
            {locName(r.pickup_location_id)}
            {sub(`→ ${locName(r.dropoff_location_id)}`)}
          </>
        )}
        {row(
          "Guests",
          <>
            {guestIds.length ? guestIds.map((id) => guestNameById[id] || "A guest").join(", ") : "—"}
            {sub(`${r.party_size} ${r.party_size === 1 ? "person" : "people"}`)}
          </>
        )}
        {r.flight_train_ref && row("Flight / train", r.flight_train_ref)}
        {row(
          "Car",
          vehicle ? (
            <>
              {vehicle.vehicle_name} · {vehicle.vehicle_plate?.trim() || "plate TBA"}
              {sub(
                <span style={tooSmall ? { color: "var(--color-warning-fg)", fontWeight: 600 } : undefined}>
                  {vehicle.seats} seats{tooSmall ? ` for ${r.party_size} people` : ""}
                </span>
              )}
            </>
          ) : (
            <span style={{ color: "var(--color-warning-fg)" }}>{manual ? "No car chosen yet" : "Waiting for dispatch"}</span>
          )
        )}
        {row(
          "Driver",
          driver ? (
            <>
              {driver.name}
              {sub(
                <>
                  {driver.phone && (
                    <a href={`tel:${driver.phone}`} style={{ color: "inherit", display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <Phone size={11} aria-hidden /> {driver.phone}
                    </a>
                  )}
                  {driver.phone && r.status === "SCHEDULED" ? " · " : ""}
                  {r.status === "SCHEDULED" && (
                    <span style={accepted ? undefined : { color: "var(--color-warning-fg)" }}>
                      {accepted ? "accepted" : "not accepted yet"}
                    </span>
                  )}
                </>
              )}
            </>
          ) : (
            <span style={{ color: "var(--color-text-muted)" }}>{vehicle ? "Nobody drives this car yet" : "—"}</span>
          )
        )}
        {before && row("Before", neighbour(before, (w.start - before.win.end) / 60000))}
        {after && row("After", neighbour(after, (after.win.start - w.end) / 60000))}
        {laneRides.length > 0 && !before && !after && row("This car", "No other trips that day")}
        {r.status === "COMPLETED" &&
          row("Trip", `${r.total_distance_km ?? 0} km · ${r.total_duration_minutes ?? 0} min`)}
        {r.notes && row("Notes", r.notes)}
        {row("Booked by", r.planned_by ? "Planned by us" : "The guest")}
      </dl>

      <div className="modal-actions-row">
        {canEdit && open && (
          <button type="button" className="btn-anim" style={btn} onClick={() => go({ ride: r, mode: "edit" })}>
            <Pencil size={14} aria-hidden /> Edit ride
          </button>
        )}
        {canEdit && (
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => go({ ride: r, mode: "copy" })}>
            <Copy size={14} aria-hidden /> Duplicate
          </button>
        )}
        {canEdit && open && manual && onChooseCar && (
          <button
            type="button"
            className="btn-anim"
            style={btnGhost}
            onClick={() => {
              onClose();
              onChooseCar(r);
            }}
          >
            <Car size={14} aria-hidden /> {r.vehicle_id ? "Change car" : "Choose a car"}
          </button>
        )}
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Close
        </button>
      </div>
      {!manual && open && canEdit && (
        <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--color-text-muted)", display: "flex", gap: 4, alignItems: "center" }}>
          <Zap size={12} aria-hidden /> To pick a driver or book a car by hand, use the ride&apos;s menu on Rides.
        </p>
      )}
    </Modal>
  );
}
