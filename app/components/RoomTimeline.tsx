"use client";

// Every booking as a bar across the nights, and how much of it is free.
//
// The Rooms tab draws it full size (Rooms → Timeline); Vendors → Accommodation
// bookings draws a compact copy above its table. One row per booking, grouped
// by hotel, so a hotel with an extra block booked later shows both. Each night
// of a bar is shaded by how full it is, and the row along the bottom adds up
// what is free across every hotel. Counted in rooms or in beds — lib/rooms.ts
// owns the arithmetic; this file only draws it.

import React, { useMemo } from "react";
import { Hotel as HotelIcon } from "lucide-react";
import {
  availabilityByNight,
  freeTone,
  weekdayNight,
  shortNight,
  type AvailabilityUnit,
  type HeadcountOf,
  type NightCount,
  type Occupancy,
} from "../../lib/rooms";
import type { Hotel, RoomBooking } from "../../lib/types";

type Props = {
  bookings: RoomBooking[];
  hotelById: Record<string, Hotel>;
  occ: Occupancy;
  headcountOf: HeadcountOf;
  unit: AvailabilityUnit;
  /** The night picked above (Rooms tab), highlighted down its column. */
  night?: string | null;
  /** Event names on a night, shown under its date. */
  eventsOn?: (night: string) => string[];
  /** Clicking a night of a bar. Left out, the bars are read-only. */
  onPick?: (night: string, hotelId: string) => void;
  /** Narrower columns, numbers only, no legend — for the Vendors tab. */
  compact?: boolean;
};

const noun = (unit: AvailabilityUnit, n: number) => (unit === "rooms" ? (n === 1 ? "room" : "rooms") : n === 1 ? "bed" : "beds");

export default function RoomTimeline({ bookings, hotelById, occ, headcountOf, unit, night = null, eventsOn, onPick, compact = false }: Props) {
  const avail = useMemo(() => availabilityByNight(bookings, occ, headcountOf, unit), [bookings, occ, headcountOf, unit]);

  // Hotels in name order; within one, bookings in date order.
  const groups = useMemo(() => {
    const byHotel = new Map<string, RoomBooking[]>();
    bookings.forEach((b) => {
      const list = byHotel.get(b.hotel_id) || [];
      list.push(b);
      byHotel.set(b.hotel_id, list);
    });
    return Array.from(byHotel.entries())
      .map(([hotelId, list]) => ({
        hotelId,
        name: hotelById[hotelId]?.name || "Hotel",
        list: list.slice().sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id.localeCompare(b.id)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bookings, hotelById]);

  const { nights } = avail;
  if (nights.length === 0) return null;

  const cols = `minmax(${compact ? 120 : 150}px, ${compact ? 170 : 200}px) repeat(${nights.length}, var(--rt-col))`;

  return (
    <div className={"room-timeline" + (compact ? " room-timeline--compact" : "")}>
      <div className="scroll-x rt-scroll">
        <div className="rt-grid" style={{ gridTemplateColumns: cols }} role="table" aria-label={`Free ${unit}, night by night`}>
          <div className="rt-row" role="row">
            <div className="rt-label rt-head" role="columnheader">
              Hotel
            </div>
            {nights.map((n) => {
              const evs = eventsOn?.(n) || [];
              return (
                <div key={n} className={"rt-head" + (n === night ? " is-sel" : "")} role="columnheader">
                  {compact ? shortNight(n) : weekdayNight(n)}
                  {!compact && <small>{evs.join(", ")}</small>}
                </div>
              );
            })}
          </div>

          {groups.map((g) => {
            const rooms = g.list.map((b) => b.rooms_booked).join(" + ");
            return g.list.map((b, i) => (
              <div className="rt-row" role="row" key={b.id}>
                <div className={"rt-label" + (i > 0 ? " rt-label--more" : "")} role="rowheader" title={hotelById[g.hotelId]?.location || undefined}>
                  {i === 0 ? (
                    <>
                      <span className="rt-hotel">
                        <HotelIcon size={13} aria-hidden />
                        <span className="cell-clip">{g.name}</span>
                      </span>
                      {!compact && <span className="rt-meta">{rooms} rooms</span>}
                    </>
                  ) : (
                    <span className="rt-meta">another block</span>
                  )}
                </div>
                {nights.map((n, k) => {
                  const c = avail.perBooking[b.id]?.[n];
                  const sel = n === night ? " is-sel" : "";
                  if (!c) return <div key={n} className={"rt-cell" + sel} role="cell" />;
                  const prev = !!avail.perBooking[b.id]?.[nights[k - 1]];
                  const next = !!avail.perBooking[b.id]?.[nights[k + 1]];
                  return (
                    <div key={n} className={"rt-cell" + sel} role="cell">
                      <Segment
                        c={c}
                        compact={compact}
                        start={!prev}
                        end={!next}
                        label={`${g.name}, ${weekdayNight(n)}: ${c.used} of ${c.booked} ${noun(unit, c.booked)} in use, ${c.free} free`}
                        onClick={onPick ? () => onPick(n, g.hotelId) : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            ));
          })}

          <div className="rt-row rt-total" role="row">
            <div className="rt-label" role="rowheader">
              Free {unit}, all hotels
            </div>
            {nights.map((n) => {
              const t = avail.total[n];
              return (
                <div key={n} className={"rt-cell" + (n === night ? " is-sel" : "")} role="cell">
                  <span className="rt-free" data-tone={freeTone(t)} title={t ? `${t.free} of ${t.booked} ${noun(unit, t.booked)} free` : undefined}>
                    {t?.free ?? 0}
                    {!compact && t && <small>/ {t.booked}</small>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {!compact && (
        <div className="rt-legend" aria-hidden>
          <span>
            <i className="rt-swatch rt-swatch--used" /> In use
          </span>
          <span>
            <i className="rt-swatch" /> Free
          </span>
          <span className="rt-free" data-tone="plenty">
            plenty free
          </span>
          <span className="rt-free" data-tone="few">
            a few left
          </span>
          <span className="rt-free" data-tone="full">
            full
          </span>
        </div>
      )}
    </div>
  );
}

function Segment({
  c,
  compact,
  start,
  end,
  label,
  onClick,
}: {
  c: NightCount;
  compact: boolean;
  start: boolean;
  end: boolean;
  label: string;
  onClick?: () => void;
}) {
  const pct = c.booked > 0 ? Math.min(100, (c.used / c.booked) * 100) : 0;
  const cls = "rt-seg" + (start ? " is-start" : "") + (end ? " is-end" : "") + (c.free === 0 ? " is-full" : "");
  const body = (
    <>
      <span className="rt-fill" style={{ width: `${pct}%` }} aria-hidden />
      <span className="rt-num">{compact ? c.free : `${c.free} free`}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} aria-label={label} title={label}>
      {body}
    </button>
  ) : (
    <span className={cls} title={label} aria-label={label} role="img">
      {body}
    </span>
  );
}
