"use client";

// One day of the fleet at a glance: a lane per car, its booked rides as bars
// as long as their estimated duration, and hatching wherever the car or its
// driver is off. Unassigned requests sit in a Queue lane on top. Two rides on
// one car that overlap are outlined in red. Tapping a bar opens that ride's
// details; tapping empty space on a lane plans a ride for that car then.
//
// Only cars hired on the day are shown, the freest first: hours the car and
// its driver are available, less the hours already booked. A car outside its
// hire dates that still has a ride that day stays, flagged, at the bottom —
// hiding it would hide the ride.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import { btn, btnGhost, card } from "../../../lib/ui";
import { SectionHeader } from "../ui";
import {
  formatShiftDate,
  holdsCar,
  isOnDutyAt,
  isVehicleAvailableAt,
  isHiredOn,
  istToday,
  istWallClock,
  rideOverlaps,
  rideStatusColors,
  rideWindow,
  RIDE_STATUS_LABELS,
  shiftDate,
  type AuthorizedLocation,
  type Driver,
  type DriverShift,
  type FleetVehicle,
  type Ride,
  type RideGuestLink,
} from "../../../lib/transport";
import { RIDE_KIND_ICON } from "./rideKind";
import type { PlannerPrefill } from "./PlannedRideDialog";
import RideDetailDialog from "./RideDetailDialog";

const MIN_PX_PER_HOUR = 44;
const LANE_H = 54;
const SLOT_MIN = 15;

type Seg = { from: number; to: number }; // minutes from 00:00 IST

const istMidnight = (date: string) => new Date(`${date}T00:00:00+05:30`).getTime();
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Minutes of the day when `isFree(t)` is false, merged into ranges. */
function offSegments(date: string, isFree: (at: Date) => boolean): Seg[] {
  const base = istMidnight(date);
  const out: Seg[] = [];
  for (let m = 0; m < 1440; m += SLOT_MIN) {
    if (isFree(new Date(base + m * 60000))) continue;
    const last = out[out.length - 1];
    if (last && last.to === m) last.to = m + SLOT_MIN;
    else out.push({ from: m, to: m + SLOT_MIN });
  }
  return out;
}

/** Greedy rows so overlapping bars sit one above the other, not on top. */
function stack(rs: Ride[]): { row: Record<string, number>; rows: number } {
  const ends: number[] = [];
  const row: Record<string, number> = {};
  for (const r of rs) {
    const w = rideWindow(r);
    let i = ends.findIndex((e) => e <= w.start);
    if (i < 0) i = ends.push(0) - 1;
    ends[i] = w.end;
    row[r.ride_id] = i;
  }
  return { row, rows: Math.max(1, ends.length) };
}

export default function FleetTimeline({
  date,
  onDateChange,
  vehicles,
  drivers,
  shifts,
  rides,
  locations,
  guestNameById,
  rideGuests,
  canEdit,
  nowMs,
  onPlan,
  onChooseCar,
}: {
  date: string;
  onDateChange: (d: string) => void;
  vehicles: FleetVehicle[];
  drivers: Driver[];
  shifts: DriverShift[];
  rides: Ride[];
  locations: AuthorizedLocation[];
  guestNameById: Record<string, string>;
  rideGuests: RideGuestLink[];
  canEdit: boolean;
  nowMs: number;
  onPlan: (p: PlannerPrefill) => void;
  onChooseCar?: (r: Ride) => void;
}) {
  // Held by id, and the ride read fresh from `rides` each render, so the
  // details follow a reload and close themselves if the ride goes away.
  const [openId, setOpenId] = useState<string | null>(null);
  const locName = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l.name])), [locations]);
  const dayStart = istMidnight(date);
  const dayEnd = dayStart + 86400000;

  const dayRides = useMemo(
    () =>
      rides.filter((r) => {
        if (r.status === "CANCELLED") return false;
        const w = rideWindow(r);
        return w.start < dayEnd && w.end > dayStart;
      }),
    [rides, dayStart, dayEnd]
  );

  // Days worth offering as chips: any day with a ride or a hired car, near the
  // one being looked at.
  const dayChips = useMemo(() => {
    const set = new Set<string>([istToday(), date]);
    for (const r of rides) if (r.status !== "CANCELLED") set.add(istWallClock(new Date(r.scheduled_time)).date);
    for (const v of vehicles) {
      if (v.hire_start) set.add(v.hire_start);
      if (v.hire_end) set.add(v.hire_end);
    }
    return Array.from(set).sort().slice(0, 30);
  }, [rides, vehicles, date]);

  // Axis: 06:00–24:00 unless something happens outside it.
  const [axisFrom, axisTo] = useMemo(() => {
    let lo = 6 * 60;
    let hi = 24 * 60;
    for (const r of dayRides) {
      const w = rideWindow(r);
      lo = Math.min(lo, Math.max(0, Math.floor((w.start - dayStart) / 3600000) * 60));
      hi = Math.max(hi, Math.min(1440, Math.ceil((w.end - dayStart) / 3600000) * 60));
    }
    return [lo, hi];
  }, [dayRides, dayStart]);
  // Fill the card's width when it can; scroll sideways (phone) when it can't.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setBoxW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const LABEL_W = boxW && boxW < 520 ? 92 : 132;
  const PX_PER_HOUR = Math.max(MIN_PX_PER_HOUR, (boxW - LABEL_W - 2) / ((axisTo - axisFrom) / 60) || 0);
  const width = ((axisTo - axisFrom) / 60) * PX_PER_HOUR;
  const x = (min: number) => ((Math.min(Math.max(min, axisFrom), axisTo) - axisFrom) / 60) * PX_PER_HOUR;

  const shiftsByDriver = useMemo(() => {
    const m: Record<string, DriverShift[]> = {};
    for (const s of shifts) (m[s.driver_id] ||= []).push(s);
    return m;
  }, [shifts]);

  const allLanes = useMemo(
    () =>
      vehicles.map((v) => {
        const ds = drivers.filter((d) => d.vehicle_id === v.id && d.is_active);
        const ids = new Set(ds.map((d) => d.driver_id));
        const laneRides = dayRides
          .filter((r) => (r.driver_id && ids.has(r.driver_id)) || (!r.driver_id && r.vehicle_id === v.id))
          .sort((a, b) => a.scheduled_time.localeCompare(b.scheduled_time));
        const off = offSegments(
          date,
          (at) => isVehicleAvailableAt(v, at) && (ds.length === 0 || ds.some((d) => isOnDutyAt(shiftsByDriver[d.driver_id] || [], at)))
        );
        const clash = new Set<string>();
        for (let i = 0; i < laneRides.length; i++)
          for (let j = i + 1; j < laneRides.length; j++)
            if (holdsCar(laneRides[i]) && holdsCar(laneRides[j]) && rideOverlaps(laneRides[i], laneRides[j])) {
              clash.add(laneRides[i].ride_id);
              clash.add(laneRides[j].ride_id);
            }
        const bookedMin = laneRides.reduce((n, r) => {
          if (!holdsCar(r) && r.status !== "COMPLETED") return n;
          const w = rideWindow(r);
          return n + (Math.min(w.end, dayEnd) - Math.max(w.start, dayStart)) / 60000;
        }, 0);
        const hired = isHiredOn(v, date);
        const availMin = hired ? 1440 - off.reduce((n, sg) => n + (sg.to - sg.from), 0) : 0;
        const freeMin = Math.max(0, availMin - bookedMin);
        return { v, driver: ds[0] || null, rides: laneRides, off, clash, bookedMin, hired, freeMin, ...stack(laneRides) };
      }),
    [vehicles, drivers, dayRides, date, shiftsByDriver, dayStart, dayEnd]
  );
  // Hired that day, freest first; a car outside its hire dates only when a
  // ride still sits on it, last.
  const lanes = useMemo(
    () =>
      allLanes
        .filter((l) => l.hired || l.rides.length > 0)
        .sort(
          (a, b) =>
            Number(b.hired) - Number(a.hired) ||
            b.freeMin - a.freeMin ||
            a.v.vehicle_name.localeCompare(b.v.vehicle_name)
        ),
    [allLanes]
  );
  const notHired = allLanes.length - lanes.length;

  // The queue is what no car lane shows. A ride booked by hand onto a car with
  // no driver yet has no driver_id either, but it already sits on that car's
  // lane and holds it — listing it here too would count it as unassigned.
  const placed = new Set(lanes.flatMap((l) => l.rides.map((r) => r.ride_id)));
  const queue = dayRides.filter((r) => !r.driver_id && !placed.has(r.ride_id));
  const clashes = lanes.reduce((n, l) => n + l.clash.size, 0);
  const nowMin = date === istToday() ? (nowMs - dayStart) / 60000 : null;

  const hours: number[] = [];
  for (let m = axisFrom; m <= axisTo; m += 60) hours.push(m);

  function bar(r: Ride, clash: boolean, row = 0, rows = 1) {
    const w = rideWindow(r);
    const s = (w.start - dayStart) / 60000;
    const e = (w.end - dayStart) / 60000;
    const tone = rideStatusColors(r.status);
    const Icon = RIDE_KIND_ICON[r.ride_kind || "TRANSFER"];
    const who = guestNameById[r.requested_by_guest_id || ""] || "Guest";
    const title = `${hhmm(Math.max(0, Math.round(s)))}–${hhmm(Math.round(e))} · ${locName[r.pickup_location_id || ""] || "—"} → ${
      locName[r.dropoff_location_id || ""] || "—"
    } · ${who}${r.party_size > 1 ? ` +${r.party_size - 1}` : ""} · ${RIDE_STATUS_LABELS[r.status]}${clash ? " · overlaps" : ""}`;
    return (
      <button
        type="button"
        key={r.ride_id}
        title={`${title} — open details`}
        aria-label={`${title}. Open details`}
        aria-haspopup="dialog"
        className="timeline-bar"
        // The lane under it plans a new ride on click; this one opens itself.
        onClick={(ev) => {
          ev.stopPropagation();
          setOpenId(r.ride_id);
        }}
        style={{
          position: "absolute",
          top: 4 + row * ((LANE_H - 8) / rows),
          height: (LANE_H - 8) / rows - (rows > 1 ? 2 : 0),
          left: x(s),
          width: Math.max(18, x(e) - x(s) - 2),
          background: tone.bg,
          color: tone.fg,
          borderRadius: 6,
          border: clash ? "2px solid var(--color-danger-fg)" : `1px solid ${tone.fg}`,
          display: "flex",
          alignItems: "center",
          gap: 4,
          padding: "0 5px",
          fontFamily: "inherit",
          fontSize: rows > 1 ? 10.5 : 11.5,
          fontWeight: 600,
          textAlign: "left",
          overflow: "hidden",
          whiteSpace: "nowrap",
          cursor: "pointer",
          boxSizing: "border-box",
          margin: 0,
        }}
      >
        <Icon size={rows > 1 ? 10 : 12} aria-hidden style={{ flexShrink: 0 }} />
        {/* The axis already says when; the bar says who. */}
        {x(e) - x(s) > 40 && (
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
            {who.split(" ")[0]}
            {r.party_size > 1 ? ` +${r.party_size - 1}` : ""}
          </span>
        )}
      </button>
    );
  }

  function lane(key: string, label: React.ReactNode, children: React.ReactNode, off: Seg[], planDriver: string | null, alt = false) {
    return (
      <div key={key} style={{ display: "flex", borderBottom: "1px solid var(--color-surface-alt)" }}>
        <div
          style={{
            position: "sticky",
            left: 0,
            zIndex: 2,
            width: LABEL_W,
            minWidth: LABEL_W,
            padding: "4px 8px",
            background: alt ? "var(--color-surface-alt)" : "var(--color-surface)",
            borderRight: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            fontSize: 12,
            lineHeight: 1.25,
            minHeight: LANE_H,
            boxSizing: "border-box",
          }}
        >
          {label}
        </div>
        <div
          style={{
            position: "relative",
            width,
            minWidth: width,
            height: LANE_H,
            cursor: canEdit ? "copy" : "default",
          }}
          onClick={(ev) => {
            if (!canEdit) return;
            const rect = (ev.currentTarget as HTMLDivElement).getBoundingClientRect();
            const min = axisFrom + Math.floor(((ev.clientX - rect.left) / PX_PER_HOUR) * 60 / SLOT_MIN) * SLOT_MIN;
            onPlan({ when: `${date}T${hhmm(Math.min(min, 1439))}`, driverId: planDriver || undefined });
          }}
        >
          {hours.map((m) => (
            <div
              key={m}
              aria-hidden
              style={{ position: "absolute", top: 0, bottom: 0, left: x(m), borderLeft: "1px dashed var(--color-surface-alt)" }}
            />
          ))}
          {off.map((sg) =>
            sg.to <= axisFrom || sg.from >= axisTo ? null : (
              <div
                key={sg.from}
                aria-hidden
                className="timeline-off"
                style={{ position: "absolute", top: 0, bottom: 0, left: x(sg.from), width: x(sg.to) - x(sg.from) }}
              />
            )
          )}
          {children}
        </div>
      </div>
    );
  }

  const step = (n: number) => onDateChange(shiftDate(date, n));

  const openRide = openId ? rides.find((r) => r.ride_id === openId && r.status !== "CANCELLED") || null : null;
  const openLane = openRide ? allLanes.find((l) => l.rides.some((r) => r.ride_id === openRide.ride_id)) : undefined;

  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <SectionHeader
          icon={CalendarClock}
          title="Timeline"
          help="Each car hired that day, the freest first. Bars are booked rides, as long as their estimated time. Hatched is outside the car's hours or its driver's shift. A red outline is two rides on one car at once. Tap a bar to see the ride and the car's trips either side of it; tap an empty spot to plan a ride there."
        />
        {canEdit && (
          <button type="button" className="btn-anim" style={btn} onClick={() => onPlan({ when: `${date}T10:00` })}>
            <Plus size={14} /> Ride
          </button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0", flexWrap: "wrap" }}>
        <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 6 }} aria-label="Previous day" onClick={() => step(-1)}>
          <ChevronLeft size={15} />
        </button>
        <div className="subtab-row scroll-x" style={{ margin: 0, flex: "1 1 200px", flexWrap: "nowrap" }}>
          {dayChips.map((d) => (
            <button
              key={d}
              type="button"
              className={`subtab-btn${d === date ? " active" : ""}`}
              onClick={() => onDateChange(d)}
              style={{ whiteSpace: "nowrap" }}
            >
              {d === istToday() ? "Today" : formatShiftDate(d)}
            </button>
          ))}
        </div>
        <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 6 }} aria-label="Next day" onClick={() => step(1)}>
          <ChevronRight size={15} />
        </button>
      </div>

      {/* legend */}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: "var(--color-text-muted)", marginBottom: 8 }} aria-hidden>
        {(["PENDING_DISPATCH", "SCHEDULED", "IN_PROGRESS", "COMPLETED"] as const).map((s) => (
          <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: rideStatusColors(s).bg, border: `1px solid ${rideStatusColors(s).fg}` }} />
            {s === "PENDING_DISPATCH" ? "Queue" : s === "SCHEDULED" ? "Booked" : s === "IN_PROGRESS" ? "Moving" : "Done"}
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span className="timeline-off" style={{ position: "static", width: 14, height: 10, borderRadius: 3, display: "inline-block" }} />
          Off
        </span>
        {notHired > 0 && (
          <span>
            {notHired} {notHired === 1 ? "car isn't" : "cars aren't"} hired this day — hidden
          </span>
        )}
        {clashes > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--color-danger-fg)", fontWeight: 600 }}>
            <AlertTriangle size={12} /> {clashes} overlapping
          </span>
        )}
      </div>

      {vehicles.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--color-text-muted)" }}>No cars yet — add one on Fleet.</p>
      ) : lanes.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
          No car is hired on {formatShiftDate(date)}. Pick another day, or change a car&apos;s hire dates on Fleet.
        </p>
      ) : (
        <div ref={boxRef} className="scroll-x" style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" }}>
          <div style={{ minWidth: LABEL_W + width, position: "relative" }}>
            {/* hour axis */}
            <div style={{ display: "flex", borderBottom: "1px solid var(--color-border)" }}>
              <div style={{ position: "sticky", left: 0, zIndex: 2, width: LABEL_W, minWidth: LABEL_W, background: "var(--color-surface)", borderRight: "1px solid var(--color-border)" }} />
              <div style={{ position: "relative", width, minWidth: width, height: 22 }}>
                {hours.map((m) => (
                  <span
                    key={m}
                    style={{ position: "absolute", left: x(m) + 3, top: 4, fontSize: 10.5, color: "var(--color-text-muted)" }}
                  >
                    {m === 1440 ? "24" : hhmm(m).slice(0, 2)}
                  </span>
                ))}
              </div>
            </div>

            {queue.length > 0 &&
              lane(
                "__queue",
                <>
                  <strong style={{ color: "var(--color-danger-fg)" }}>Queue</strong>
                  <span style={{ color: "var(--color-text-muted)" }}>{queue.length} unassigned</span>
                </>,
                (() => {
                  const st = stack(queue);
                  return queue.map((r) => bar(r, false, st.row[r.ride_id], st.rows));
                })(),
                [],
                null,
                true
              )}

            {lanes.map((l) =>
              lane(
                l.v.id,
                <div
                  title={`${l.v.vehicle_name} · ${l.v.vehicle_plate?.trim() || "plate TBA"} · ${l.v.seats} seats${
                    l.driver ? ` · ${l.driver.name}` : " · no driver"
                  } · ${Math.round(l.bookedMin / 6) / 10}h booked${
                    l.hired ? ` · ${Math.round(l.freeMin / 6) / 10}h free` : " · not hired this day"
                  }`}
                  style={{ display: "flex", flexDirection: "column", minWidth: 0 }}
                >
                  <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {l.driver ? l.driver.name.split(" ")[0] : l.v.vehicle_name}
                  </strong>
                  <span style={{ color: "var(--color-text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {l.v.vehicle_plate?.trim() || <span style={{ color: "var(--color-warning-fg)", fontWeight: 600 }}>TBA</span>} · {l.v.seats}
                    <Users size={10} aria-hidden style={{ marginLeft: 2, verticalAlign: -1 }} />
                  </span>
                  <span
                    style={{
                      color: l.hired ? (l.freeMin > 0 ? "var(--color-success-fg)" : "var(--color-text-muted)") : "var(--color-danger-fg)",
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {l.hired ? (l.freeMin > 0 ? `${Math.round(l.freeMin / 6) / 10}h free` : "fully booked") : "not hired"}
                  </span>
                </div>,
                l.rides.map((r) => bar(r, l.clash.has(r.ride_id), l.row[r.ride_id], l.rows)),
                l.off,
                l.driver?.driver_id || null
              )
            )}

            {nowMin !== null && nowMin >= axisFrom && nowMin <= axisTo && (
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: LABEL_W + x(nowMin),
                  borderLeft: "2px solid var(--color-danger-fg)",
                  zIndex: 1,
                  pointerEvents: "none",
                }}
              />
            )}
          </div>
        </div>
      )}

      {openRide && (
        <RideDetailDialog
          ride={openRide}
          laneRides={openLane?.rides || []}
          clashWith={
            openLane && openLane.clash.has(openRide.ride_id)
              ? openLane.rides.filter(
                  (x) => x.ride_id !== openRide.ride_id && holdsCar(x) && rideOverlaps(x, openRide)
                )
              : []
          }
          vehicles={vehicles}
          drivers={drivers}
          locations={locations}
          guestNameById={guestNameById}
          rideGuests={rideGuests}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onPlan={onPlan}
          onChooseCar={onChooseCar}
        />
      )}
    </div>
  );
}
