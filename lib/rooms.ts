// Who is in which room, night by night — and where somebody new should go.
//
// A booking is a block of numbered rooms over a run of nights (start_date to
// end_date, both nights included). A room_assignments row puts one occupant —
// a party, a guest, or a hold for the bride or groom — in one of those rooms,
// either for every night of the booking (assignment_date null, "whole stay")
// or for one night. Several rows may share a room on the same night, as long
// as their beds fit the booking's room_capacity; the database enforces that
// too (migration 20261003).
//
// Everything is counted per night, because that is the question the family
// actually asks: a party housed at one hotel on the 10th still needs a bed on
// the 12th, and an empty bed on the 11th is not a full room on the 13th.
//
// Pure functions of the rows, like lib/guests.ts — no React, no Supabase.

import { dateRangeISO } from "./dates";
import { Assignment, DEFAULT_ROOM_CAPACITY, RoomBooking } from "./types";

export const RESERVED_FOR = ["bride", "groom"] as const;
export type ReservedFor = (typeof RESERVED_FOR)[number];
export const RESERVED_LABEL: Record<ReservedFor, string> = { bride: "Bride", groom: "Groom" };

/** Who a new row is for. */
export type OccupantRef =
  | { kind: "party"; id: string }
  | { kind: "guest"; id: string }
  | { kind: "reserved"; id: ReservedFor };

export function occupantKey(o: OccupantRef): string {
  return `${o.kind}:${o.id}`;
}

export function parseOccupantKey(key: string): OccupantRef | null {
  const i = key.indexOf(":");
  if (i < 0) return null;
  const kind = key.slice(0, i);
  const id = key.slice(i + 1);
  if (!id) return null;
  if (kind === "party" || kind === "guest") return { kind, id };
  if (kind === "reserved" && (RESERVED_FOR as readonly string[]).includes(id)) return { kind, id: id as ReservedFor };
  return null;
}

/** Which occupant a row stands for, or null for an orphan (a deleted guest). */
export function occupantOf(a: Assignment): OccupantRef | null {
  if (a.reserved_for && (RESERVED_FOR as readonly string[]).includes(a.reserved_for)) {
    return { kind: "reserved", id: a.reserved_for as ReservedFor };
  }
  if (a.party_id) return { kind: "party", id: a.party_id };
  if (a.guest_id) return { kind: "guest", id: a.guest_id };
  return null;
}

export function matchesOccupant(a: Assignment, o: OccupantRef): boolean {
  const mine = occupantOf(a);
  return !!mine && mine.kind === o.kind && mine.id === o.id;
}

export function capacityOf(b: RoomBooking | undefined): number {
  return Math.max(1, b?.room_capacity || DEFAULT_ROOM_CAPACITY);
}

export function nightsOf(b: RoomBooking): string[] {
  return dateRangeISO(b.start_date, b.end_date);
}

export function bookingCovers(b: RoomBooking, night: string): boolean {
  return b.start_date <= night && night <= b.end_date;
}

/** Whether a row holds its bed on this night. */
export function assignmentCovers(a: Assignment, b: RoomBooking | undefined, night: string): boolean {
  if (!b) return false;
  return a.assignment_date ? a.assignment_date === night : bookingCovers(b, night);
}

/** The nights a row holds, inside its booking. */
export function nightsHeld(a: Assignment, b: RoomBooking | undefined): string[] {
  if (!b) return [];
  if (a.assignment_date) return bookingCovers(b, a.assignment_date) ? [a.assignment_date] : [];
  return nightsOf(b);
}

/** A row in a numbered room — the only kind that fills a bed in the room map. */
export function inNumberedRoom(a: Assignment): boolean {
  return a.slot_number !== null && a.slot_number !== undefined;
}

/**
 * Beds a row takes. `fallback` answers rows with no headcount: written before
 * rooms had a capacity they held a whole party, and the per-guest path held a
 * guest's own invited count.
 */
export type HeadcountOf = (a: Assignment) => number;

/** One room's occupants per night: occupancy[bookingId][slot][night] = rows. */
export type Occupancy = Record<string, Record<number, Record<string, Assignment[]>>>;

export function buildOccupancy(bookings: RoomBooking[], assignments: Assignment[]): Occupancy {
  const byId: Record<string, RoomBooking> = {};
  bookings.forEach((b) => (byId[b.id] = b));
  const occ: Occupancy = {};
  assignments.forEach((a) => {
    if (!inNumberedRoom(a)) return;
    const b = byId[a.room_booking_id];
    if (!b) return;
    const room = ((occ[b.id] ||= {})[a.slot_number as number] ||= {});
    nightsHeld(a, b).forEach((n) => (room[n] ||= []).push(a));
  });
  return occ;
}

export function rowsIn(occ: Occupancy, bookingId: string, slot: number, night: string): Assignment[] {
  return occ[bookingId]?.[slot]?.[night] || [];
}

export function bedsTaken(occ: Occupancy, bookingId: string, slot: number, night: string, headcountOf: HeadcountOf): number {
  return rowsIn(occ, bookingId, slot, night).reduce((n, a) => n + Math.max(1, headcountOf(a)), 0);
}

/** Every distinct row in one room, across its nights, in first-night order. */
export function rowsInRoom(occ: Occupancy, bookingId: string, slot: number): Assignment[] {
  const seen = new Map<string, Assignment>();
  const nights = Object.keys(occ[bookingId]?.[slot] || {}).sort();
  nights.forEach((n) => (occ[bookingId][slot][n] || []).forEach((a) => seen.set(a.id, a)));
  return Array.from(seen.values());
}

/**
 * People of one occupant already in a numbered room on a night, anywhere —
 * any hotel, any booking. `exceptIds` leaves rows out (one being replaced).
 */
export function placedOnNight(
  assignments: Assignment[],
  bookingById: Record<string, RoomBooking>,
  who: OccupantRef,
  night: string,
  headcountOf: HeadcountOf,
  exceptIds: ReadonlySet<string> = new Set()
): number {
  return assignments
    .filter(
      (a) =>
        !exceptIds.has(a.id) &&
        matchesOccupant(a, who) &&
        (inNumberedRoom(a) || who.kind === "guest") &&
        assignmentCovers(a, bookingById[a.room_booking_id], night)
    )
    .reduce((n, a) => n + Math.max(1, headcountOf(a)), 0);
}

/** Room-night counts for the tiles above the room map. */
export type RoomNightTotals = {
  roomNights: number;
  filled: number;
  empty: number;
  /** Rooms with nobody in them on any night of their booking. */
  emptyRooms: number;
  /** Beds free across every room-night that has somebody in it. */
  spareBeds: number;
};

export function roomNightTotals(
  bookings: RoomBooking[],
  occ: Occupancy,
  headcountOf: HeadcountOf,
  night: string | null = null
): RoomNightTotals {
  const t: RoomNightTotals = { roomNights: 0, filled: 0, empty: 0, emptyRooms: 0, spareBeds: 0 };
  bookings.forEach((b) => {
    const nights = night ? (bookingCovers(b, night) ? [night] : []) : nightsOf(b);
    if (nights.length === 0) return;
    const cap = capacityOf(b);
    for (let slot = 1; slot <= (b.rooms_booked || 0); slot++) {
      let anyone = false;
      nights.forEach((n) => {
        t.roomNights++;
        const taken = bedsTaken(occ, b.id, slot, n, headcountOf);
        if (taken > 0) {
          anyone = true;
          t.filled++;
          t.spareBeds += Math.max(cap - taken, 0);
        } else t.empty++;
      });
      if (!anyone) t.emptyRooms++;
    }
  });
  return t;
}

// ---- availability, night by night ----------------------------------------
//
// The timeline and the hotel map ask one question of every night: how much
// room is left? Counted in rooms (a room with anybody in it is in use — the
// deck never fills a stranger into a part-full room by itself) or in beds
// (every free bed, shared rooms included).

export type AvailabilityUnit = "rooms" | "beds";

export type NightCount = { booked: number; used: number; free: number };

export type Availability = {
  /** Every night any booking covers, sorted. */
  nights: string[];
  perBooking: Record<string, Record<string, NightCount>>;
  perHotel: Record<string, Record<string, NightCount>>;
  total: Record<string, NightCount>;
};

function addCount(into: Record<string, NightCount>, night: string, c: NightCount) {
  const t = (into[night] ||= { booked: 0, used: 0, free: 0 });
  t.booked += c.booked;
  t.used += c.used;
  t.free += c.free;
}

/** One booking on one night, or null when the booking doesn't cover it. */
export function bookingNightCount(
  b: RoomBooking,
  occ: Occupancy,
  headcountOf: HeadcountOf,
  night: string,
  unit: AvailabilityUnit
): NightCount | null {
  if (!bookingCovers(b, night)) return null;
  const rooms = Math.max(0, b.rooms_booked || 0);
  const cap = capacityOf(b);
  let used = 0;
  for (let slot = 1; slot <= rooms; slot++) {
    const taken = bedsTaken(occ, b.id, slot, night, headcountOf);
    // A room can hold more people than its capacity on paper (rows written
    // before rooms had one); it still has no free bed, never a negative one.
    used += unit === "rooms" ? (taken > 0 ? 1 : 0) : Math.min(taken, cap);
  }
  const booked = unit === "rooms" ? rooms : rooms * cap;
  return { booked, used, free: Math.max(booked - used, 0) };
}

export function availabilityByNight(
  bookings: RoomBooking[],
  occ: Occupancy,
  headcountOf: HeadcountOf,
  unit: AvailabilityUnit
): Availability {
  const nights = Array.from(new Set(bookings.flatMap(nightsOf))).sort();
  const out: Availability = { nights, perBooking: {}, perHotel: {}, total: {} };
  bookings.forEach((b) => {
    const mine: Record<string, NightCount> = (out.perBooking[b.id] = {});
    const hotel = (out.perHotel[b.hotel_id] ||= {});
    nightsOf(b).forEach((n) => {
      const c = bookingNightCount(b, occ, headcountOf, n, unit);
      if (!c) return;
      mine[n] = c;
      addCount(hotel, n, c);
      addCount(out.total, n, c);
    });
  });
  return out;
}

export type FreeTone = "plenty" | "few" | "full" | "none";

/** One colour rule for the timeline, the strip and the map pins. */
export function freeTone(c: NightCount | null | undefined): FreeTone {
  if (!c || c.booked <= 0) return "none";
  if (c.free <= 0) return "full";
  if (c.free <= 1 || c.free / c.booked <= 0.25) return "few";
  return "plenty";
}

/**
 * A hotel's tightest night — the one a single pin on the map should be
 * coloured by when no particular night is picked.
 */
export function tightestNight(perNight: Record<string, NightCount> | undefined): NightCount | null {
  if (!perNight) return null;
  let best: NightCount | null = null;
  Object.values(perNight).forEach((c) => {
    if (c.booked <= 0) return;
    if (!best || c.free / c.booked < best.free / best.booked) best = c;
  });
  return best;
}

// ---- placing somebody ------------------------------------------------------

/** One row to insert. night null = every night of the booking. */
export type PlannedRow = { slot: number; night: string | null; people: number };

export type PlanResult = {
  rows: PlannedRow[];
  /** People still without a bed, per night, after this plan. */
  short: Record<string, number>;
  /** Nights skipped because they were already fully housed. */
  alreadyHoused: string[];
};

/**
 * Where an occupant goes, for the nights asked.
 *
 * For each night: how many still need a bed (`need`), into the chosen room
 * first as far as its free beds go, then into rooms that are *empty* that
 * night, lowest number first. Spilling only ever into empty rooms keeps the
 * deck from quietly putting strangers together — sharing a room happens when
 * somebody picks a room that already has someone in it, never by overflow.
 *
 * A room that ends up holding the same number of people on every night of
 * the booking becomes one whole-stay row instead of one per night, so the
 * common case still writes one row per room.
 */
export function planPlacement(input: {
  booking: RoomBooking;
  slot: number;
  nights: string[];
  need: (night: string) => number;
  occ: Occupancy;
  headcountOf: HeadcountOf;
  /** Holds for the couple never spill: they are one bed, in the room chosen. */
  spill?: boolean;
}): PlanResult {
  const { booking, slot, occ, headcountOf } = input;
  const spill = input.spill !== false;
  const cap = capacityOf(booking);
  const all = nightsOf(booking);
  const asked = all.filter((n) => input.nights.includes(n));
  const perRoom: Record<number, Record<string, number>> = {};
  const short: Record<string, number> = {};
  const alreadyHoused: string[] = [];

  asked.forEach((night) => {
    let remaining = input.need(night);
    if (remaining <= 0) {
      alreadyHoused.push(night);
      return;
    }
    const free = (s: number) => cap - bedsTaken(occ, booking.id, s, night, headcountOf);
    const take = Math.min(Math.max(free(slot), 0), remaining);
    if (take > 0) {
      (perRoom[slot] ||= {})[night] = take;
      remaining -= take;
    }
    if (spill) {
      for (let s = 1; s <= booking.rooms_booked && remaining > 0; s++) {
        if (s === slot || bedsTaken(occ, booking.id, s, night, headcountOf) > 0) continue;
        const t = Math.min(cap, remaining);
        (perRoom[s] ||= {})[night] = t;
        remaining -= t;
      }
    }
    if (remaining > 0) short[night] = remaining;
  });

  const rows: PlannedRow[] = [];
  Object.keys(perRoom)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach((s) => {
      const nights = perRoom[s];
      const counts = Object.values(nights);
      const everyNight = all.every((n) => nights[n] !== undefined) && counts.every((c) => c === counts[0]);
      if (everyNight) rows.push({ slot: s, night: null, people: counts[0] });
      else
        Object.keys(nights)
          .sort()
          .forEach((n) => rows.push({ slot: s, night: n, people: nights[n] }));
    });

  return { rows, short, alreadyHoused };
}

/**
 * Taking one night out of a row. A per-night row just goes; a whole-stay row
 * becomes one row per remaining night, so the other nights keep their bed.
 */
export function nightsLeftAfterRemoving(a: Assignment, b: RoomBooking | undefined, night: string): string[] {
  if (a.assignment_date) return [];
  return nightsHeld(a, b).filter((n) => n !== night);
}

/** "10 Dec", or "10–12 Dec" for a run. Nights are YYYY-MM-DD. */
export function shortNight(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function weekdayNight(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** A list of nights, collapsed into runs: "10–11 Dec, 13 Dec". */
export function describeNights(nights: string[]): string {
  const sorted = Array.from(new Set(nights)).sort();
  if (sorted.length === 0) return "";
  const runs: string[][] = [];
  sorted.forEach((n) => {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    if (prev && dateRangeISO(prev, n).length === 2) run.push(n);
    else runs.push([n]);
  });
  return runs
    .map((r) => {
      if (r.length === 1) return shortNight(r[0]);
      const [a, z] = [r[0], r[r.length - 1]];
      return a.slice(0, 7) === z.slice(0, 7)
        ? `${Number(a.slice(8))}–${shortNight(z)}`
        : `${shortNight(a)} – ${shortNight(z)}`;
    })
    .join(", ");
}
