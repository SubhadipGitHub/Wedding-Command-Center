// Who is in which room, night by night — and where somebody new should go.
//
// A booking is a block of numbered rooms over a run of nights (start_date to
// end_date, both nights included). A room_assignments row puts one occupant —
// a party, a guest, or a hold for the bride or groom — in one of those rooms,
// either for every night of the booking (assignment_date null, "whole stay")
// or for one night. Several rows may share a room on the same night, as long
// as their beds fit the room's capacity; the database enforces that too
// (migrations 20261003 and 20261013).
//
// A booking need not be the same every night or in every room (20261013):
// it may have fewer rooms on some nights (`night_rooms`: rooms 1..N are the
// ones booked that night), and any room may hold a different number of
// adults or kids, for the whole stay or one night (`room_caps`). roomsOn()
// and capOn() are the only two readers of those, and everything below goes
// through them. Kids (2 and under) take no bed; a room's kids limit is shown
// as supported or not, never refused.
//
// Everything is counted per night, because that is the question the family
// actually asks: a party housed at one hotel on the 10th still needs a bed on
// the 12th, and an empty bed on the 11th is not a full room on the 13th.
//
// Pure functions of the rows, like lib/guests.ts — no React, no Supabase.

import { dateRangeISO } from "./dates";
import { Assignment, DEFAULT_ROOM_CAPACITY, RoomBooking, RoomCapRow, RoomNightRow } from "./types";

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

/** How many rooms a booking has on one night: rooms 1..N of it. */
export function roomsOn(b: RoomBooking | undefined, night: string): number {
  if (!b) return 0;
  const all = Math.max(0, b.rooms_booked || 0);
  const own = b.night_rooms?.[night];
  return own === undefined || own === null ? all : Math.max(0, Math.min(all, Math.floor(own)));
}

/** The most rooms on any night: the room numbers the booking can ever use. */
export function roomsEver(b: RoomBooking): number {
  return Math.max(0, b.rooms_booked || 0);
}

/** Whether a room of a booking exists on a night. */
export function roomBookedOn(b: RoomBooking | undefined, slot: number, night: string): boolean {
  return !!b && bookingCovers(b, night) && slot >= 1 && slot <= roomsOn(b, night);
}

export type RoomCapacity = { adults: number; kids: number | null };

/** What one room takes on one night: adults (beds) and kids (null = no limit). */
export function capOn(b: RoomBooking | undefined, slot: number, night: string | null): RoomCapacity {
  const base: RoomCapacity = { adults: capacityOf(b), kids: b?.max_kids ?? null };
  const caps = b?.room_caps;
  if (!caps || caps.length === 0) return base;
  const exact = night ? caps.find((c) => c.slot_number === slot && c.night === night) : undefined;
  const whole = caps.find((c) => c.slot_number === slot && !c.night);
  const hit = exact || whole;
  if (!hit) return base;
  return { adults: Math.max(1, Math.floor(hit.max_adults || 1)), kids: hit.max_kids ?? null };
}

/**
 * Fold the per-night and per-room rows (migration 20261013) onto their
 * bookings, so every reader goes through roomsOn / capOn. Rows for a night
 * outside the booking, or a room past rooms_booked, are dropped: the
 * database removes those when a booking shrinks, and until it has, they
 * mean nothing.
 */
export function withRoomOverrides(bookings: RoomBooking[], nights: RoomNightRow[], caps: RoomCapRow[]): RoomBooking[] {
  const n: Record<string, Record<string, number>> = {};
  nights.forEach((r) => ((n[r.booking_id] ||= {})[r.night] = r.rooms_available));
  const c: Record<string, RoomCapRow[]> = {};
  caps.forEach((r) => (c[r.booking_id] ||= []).push(r));
  return bookings.map((b) => {
    const nightRooms = Object.fromEntries(Object.entries(n[b.id] || {}).filter(([d]) => bookingCovers(b, d)));
    const roomCaps = (c[b.id] || [])
      .filter((r) => r.slot_number >= 1 && r.slot_number <= roomsEver(b) && (!r.night || bookingCovers(b, r.night)))
      .map(({ booking_id: _drop, ...rest }) => rest);
    return { ...b, night_rooms: nightRooms, room_caps: roomCaps };
  });
}

/** Whether a booking varies by night or by room at all. */
export function hasVariations(b: RoomBooking): boolean {
  return Object.keys(b.night_rooms || {}).length > 0 || (b.room_caps || []).length > 0;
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

/** Kids (2 and under) in one room on one night. They take no bed. */
export function kidsIn(occ: Occupancy, bookingId: string, slot: number, night: string): number {
  return rowsIn(occ, bookingId, slot, night).reduce((n, a) => n + Math.max(0, a.kids || 0), 0);
}

export type Support = {
  adults: number;
  kids: number;
  cap: RoomCapacity;
  /** Adults more than the room's beds (only old rows can do this). */
  adultsOver: number;
  /** Kids more than the room allows. Shown, never refused. */
  kidsOver: number;
  /** Nobody over either limit. */
  ok: boolean;
};

/** Whether a room supports who is in it on one night. */
export function supportOn(b: RoomBooking, occ: Occupancy, slot: number, night: string, headcountOf: HeadcountOf): Support {
  const cap = capOn(b, slot, night);
  const adults = bedsTaken(occ, b.id, slot, night, headcountOf);
  const kids = kidsIn(occ, b.id, slot, night);
  const adultsOver = Math.max(0, adults - cap.adults);
  const kidsOver = cap.kids === null ? 0 : Math.max(0, kids - cap.kids);
  return { adults, kids, cap, adultsOver, kidsOver, ok: adultsOver === 0 && kidsOver === 0 };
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
    for (let slot = 1; slot <= roomsEver(b); slot++) {
      let anyone = false;
      let booked = false;
      nights.forEach((n) => {
        // A room not booked that night is no room-night at all.
        if (slot > roomsOn(b, n)) return;
        booked = true;
        t.roomNights++;
        const taken = bedsTaken(occ, b.id, slot, n, headcountOf);
        if (taken > 0) {
          anyone = true;
          t.filled++;
          t.spareBeds += Math.max(capOn(b, slot, n).adults - taken, 0);
        } else t.empty++;
      });
      if (booked && !anyone) t.emptyRooms++;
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
  const rooms = roomsOn(b, night);
  let used = 0;
  let beds = 0;
  for (let slot = 1; slot <= rooms; slot++) {
    const cap = capOn(b, slot, night).adults;
    beds += cap;
    const taken = bedsTaken(occ, b.id, slot, night, headcountOf);
    // A room can hold more people than its capacity on paper (rows written
    // before rooms had one); it still has no free bed, never a negative one.
    used += unit === "rooms" ? (taken > 0 ? 1 : 0) : Math.min(taken, cap);
  }
  const booked = unit === "rooms" ? rooms : beds;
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
    // Rooms not booked that night take nobody, the chosen one included.
    const rooms = roomsOn(booking, night);
    const free = (s: number) => (s > rooms ? 0 : capOn(booking, s, night).adults - bedsTaken(occ, booking.id, s, night, headcountOf));
    const take = Math.min(Math.max(free(slot), 0), remaining);
    if (take > 0) {
      (perRoom[slot] ||= {})[night] = take;
      remaining -= take;
    }
    if (spill) {
      for (let s = 1; s <= rooms && remaining > 0; s++) {
        if (s === slot || bedsTaken(occ, booking.id, s, night, headcountOf) > 0) continue;
        const t = Math.min(capOn(booking, s, night).adults, remaining);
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
