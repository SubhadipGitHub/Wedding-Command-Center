"use client";

import React from "react";
import { BedDouble, CalendarRange, Plus, Trash2 } from "lucide-react";
import { btnGhost, input } from "../../lib/ui";
import { dateRangeISO } from "../../lib/dates";
import { weekdayNight } from "../../lib/rooms";
import type { RoomCap } from "../../lib/types";

// The part of the booking form that lets one booking differ night by night
// and room by room (migration 20261013):
//
//   * rooms per night: "3 rooms on the 9th, 5 from the 10th". Rooms 1..N
//     are the ones booked that night; the booking's Rooms booked is the most
//     on any night.
//   * a room's own capacity: "room 2 sleeps 2 adults and a kid", for the
//     whole stay or a single night.
//
// Blank means "same as the booking". Only differences are stored, so a
// booking nobody customises writes nothing extra.

export type BookingVariation = {
  /** night → rooms available that night, only where it differs. */
  nightRooms: Record<string, number>;
  caps: RoomCap[];
};

export const NO_VARIATION: BookingVariation = { nightRooms: {}, caps: [] };

export function BookingVariations({
  start,
  end,
  rooms,
  adults,
  kids,
  value,
  onChange,
}: {
  start: string;
  end: string;
  /** Rooms booked: the most on any night. */
  rooms: number;
  /** Beds per room, the default for every room. */
  adults: number;
  /** Kids per room by default; null = no limit. */
  kids: number | null;
  value: BookingVariation;
  onChange: (v: BookingVariation) => void;
}) {
  const nights = start && end && end >= start ? dateRangeISO(start, end) : [];
  const customised = Object.keys(value.nightRooms).length > 0 || value.caps.length > 0;

  if (nights.length === 0 || rooms <= 0) {
    return (
      <p style={{ fontSize: 12.5, color: "var(--color-text-faint)", margin: 0 }}>
        Set the dates and rooms above to vary this booking by night or by room.
      </p>
    );
  }

  const setNight = (night: string, raw: string) => {
    const next = { ...value.nightRooms };
    const n = raw === "" ? NaN : Math.floor(Number(raw));
    if (Number.isNaN(n) || n === rooms) delete next[night];
    else next[night] = Math.max(0, Math.min(rooms, n));
    onChange({ ...value, nightRooms: next });
  };

  const setCap = (i: number, patch: Partial<RoomCap>) => {
    const caps = value.caps.map((c, j) => (j === i ? { ...c, ...patch } : c));
    onChange({ ...value, caps });
  };

  const addCap = () => {
    const used = new Set(value.caps.filter((c) => !c.night).map((c) => c.slot_number));
    let slot = 1;
    while (used.has(slot) && slot < rooms) slot++;
    onChange({ ...value, caps: [...value.caps, { slot_number: slot, night: null, max_adults: adults, max_kids: kids }] });
  };

  const removeCap = (i: number) => onChange({ ...value, caps: value.caps.filter((_, j) => j !== i) });

  // Two entries for the same room and night: the later one would be refused
  // by the database's unique index, so say so before saving.
  const dupes = new Set<number>();
  value.caps.forEach((c, i) => {
    if (value.caps.some((d, j) => j < i && d.slot_number === c.slot_number && (d.night || "") === (c.night || ""))) dupes.add(i);
  });

  return (
    <details className="booking-vary" open={customised || undefined}>
      <summary>
        Vary by night and room
        {customised && (
          <span className="booking-vary-count">
            {Object.keys(value.nightRooms).length > 0 && `${Object.keys(value.nightRooms).length} night${Object.keys(value.nightRooms).length === 1 ? "" : "s"}`}
            {Object.keys(value.nightRooms).length > 0 && value.caps.length > 0 && " · "}
            {value.caps.length > 0 && `${value.caps.length} room setting${value.caps.length === 1 ? "" : "s"}`}
          </span>
        )}
      </summary>

      <div className="booking-vary-block">
        <div className="booking-vary-title">
          <CalendarRange size={13} aria-hidden /> Rooms each night
        </div>
        <p className="booking-vary-help">
          Fewer rooms on some nights? Set them here. Rooms 1 to that number are the ones booked that night. Blank means all {rooms}.
        </p>
        <div className="booking-vary-nights">
          {nights.map((n) => (
            <label key={n} className="booking-vary-night">
              <span>{weekdayNight(n)}</span>
              <input
                style={{ ...input, width: 64 }}
                type="number"
                min={0}
                max={rooms}
                placeholder={String(rooms)}
                value={value.nightRooms[n] ?? ""}
                onChange={(e) => setNight(n, e.target.value)}
                aria-label={`Rooms on ${weekdayNight(n)}`}
              />
            </label>
          ))}
        </div>
      </div>

      <div className="booking-vary-block">
        <div className="booking-vary-title">
          <BedDouble size={13} aria-hidden /> Rooms with their own size
        </div>
        <p className="booking-vary-help">
          Every room takes {adults} adult{adults === 1 ? "" : "s"}
          {kids === null ? " and any number of kids" : ` and ${kids} kid${kids === 1 ? "" : "s"}`} unless set here. A night setting beats a whole-stay
          one. Adults are beds, and the database won&apos;t overfill them. Kids (2 and under) are checked and shown as supported or not.
        </p>
        {value.caps.length > 0 && (
          <div className="booking-vary-caps">
            <span>Room</span>
            <span>When</span>
            <span>Adults</span>
            <span>Kids</span>
            <span />
            {value.caps.map((c, i) => (
              <React.Fragment key={i}>
                <select
                  style={{ ...input, width: "100%" }}
                  value={c.slot_number}
                  onChange={(e) => setCap(i, { slot_number: Number(e.target.value) })}
                  aria-label="Room number"
                >
                  {Array.from({ length: rooms }, (_, k) => k + 1).map((r) => (
                    <option key={r} value={r}>
                      Room {r}
                    </option>
                  ))}
                </select>
                <select
                  style={{ ...input, width: "100%" }}
                  value={c.night || ""}
                  onChange={(e) => setCap(i, { night: e.target.value || null })}
                  aria-label="Which nights"
                >
                  <option value="">Whole stay</option>
                  {nights.map((n) => (
                    <option key={n} value={n}>
                      {weekdayNight(n)}
                    </option>
                  ))}
                </select>
                <input
                  style={{ ...input, width: "100%" }}
                  type="number"
                  min={1}
                  value={c.max_adults}
                  onChange={(e) => setCap(i, { max_adults: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                  aria-label="Most adults"
                />
                <input
                  style={{ ...input, width: "100%" }}
                  type="number"
                  min={0}
                  placeholder="any"
                  value={c.max_kids ?? ""}
                  onChange={(e) => setCap(i, { max_kids: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  aria-label="Most kids"
                />
                <button
                  type="button"
                  className="btn-anim"
                  style={{ ...btnGhost, padding: 5, color: "var(--color-danger-fg)" }}
                  onClick={() => removeCap(i)}
                  aria-label={`Remove the setting for room ${c.slot_number}`}
                >
                  <Trash2 size={13} />
                </button>
                {dupes.has(i) && (
                  <span className="booking-vary-dupe">Room {c.slot_number} already has a setting for {c.night ? weekdayNight(c.night) : "the whole stay"}.</span>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
        <button type="button" className="btn-anim" style={{ ...btnGhost, marginTop: 8 }} onClick={addCap}>
          <Plus size={13} /> Give a room its own size
        </button>
      </div>
    </details>
  );
}

/** Whether the variation has two settings for the same room and night. */
export function variationHasDupes(v: BookingVariation): boolean {
  const seen = new Set<string>();
  for (const c of v.caps) {
    const k = `${c.slot_number}|${c.night || ""}`;
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
}
