// How the deck counts guests, beds, rooms and plates.
//
// Every number the Guests tab and the Overview show comes from here, and
// that is the point: the two used to answer the same question differently —
// Overview counted guest *rows* where the Guests tab counted people and
// rounded each party up to whole rooms — so a family of five read as "1" on
// one tab and "5 people / 2 rooms" on the other. One function now, called
// once per scope.
//
// Nothing here touches React or Supabase: given the rows, the answer is a
// pure function of them.

import { dateRangeISO } from "./dates";
import { normalizePlate, PLATE_OPTIONS } from "./format";
import {
  Assignment,
  DEFAULT_ROOM_CAPACITY,
  Guest,
  RoomBooking,
  RSVP_STATUSES,
} from "./types";

// A row written before this column had a vocabulary can still be null. The
// database backfilled those to draft; read them the same way here so a stale
// tab and a fresh one agree.
export const rsvpStatus = (g: { rsvp_status: string | null }): string => g.rsvp_status || "draft";

// Guest rows counted as what they are: one invitation, however many people it
// brings. The tiles above the guest list read "84 people across 31 invitations".
export const invitationsWord = (n: number): string => `${n} invitation${n === 1 ? "" : "s"}`;

// One person of an invitation, or the whole family it stands for.
export const seatsOf = (g: Guest): number => g.invited_count || 1;

// What one tile narrows a list to when it's clicked. The four RSVP ones are
// the invitation funnel; the room-* ones are the accommodation funnel that
// hangs off the confirmed guests.
export type GuestFocus =
  | "draft"
  | "pending"
  | "confirmed"
  | "declined"
  | "room-needed"
  | "room-placed"
  | "room-pending"
  | "room-unknown"
  | "room-forecast"
  | `meal-${string}`;

// What the line above the table says a focused list is showing.
export const GUEST_FOCUS_LABELS: Record<string, string> = {
  draft: "invitation not sent yet",
  pending: "waiting on their reply",
  confirmed: "confirmed",
  declined: "declined",
  "room-needed": "confirmed and asked for a room",
  "room-placed": "confirmed, asked for a room, and has one",
  "room-pending": "confirmed, asked for a room, still without one",
  "room-unknown": "confirmed, travelling in, stay not answered",
  "room-forecast": "asked for a room but hasn't replied yet",
};

// The meal buckets share one label shape, so they're described rather than
// listed — GUEST_FOCUS_LABELS stays the place to look for the rest.
export function guestFocusLabel(focus: GuestFocus): string {
  if (focus.startsWith("meal-")) {
    const bucket = focus.slice("meal-".length);
    return bucket === "not said" ? "confirmed, no meal preference recorded" : `confirmed, eating ${bucket}`;
  }
  return GUEST_FOCUS_LABELS[focus] || focus;
}

// The plate buckets counted, in the order they're shown. The four the RSVP
// page offers, plus the two a free-text field makes unavoidable: something
// nobody has a bucket for, and nobody having said at all.
export const PLATE_BUCKETS: readonly string[] = [...PLATE_OPTIONS, "other", "not said"];

// What a row's plate_preference counts as. Anything outside the four known
// answers is "other" so the caterer's total still adds up; the tile's tooltip
// lists what those actually said.
export function plateBucket(raw: string | null | undefined): string {
  const v = normalizePlate(raw);
  if (!v) return "not said";
  return (PLATE_OPTIONS as readonly string[]).includes(v) ? v : "other";
}

// ---- rooms ----------------------------------------------------------------

export function bookingCapacity(b: RoomBooking | undefined): number {
  return Math.max(1, b?.room_capacity || DEFAULT_ROOM_CAPACITY);
}

/**
 * The room size a demand estimate divides by.
 *
 * Bookings carry their own capacity, so the commonest one across them is a
 * better guess than the built-in default — which is what's used while there
 * are no bookings yet. This reads how big a room is, never how many are free:
 * what's already booked is the Rooms tab's question, not this one's.
 */
export function pickRoomCapacity(bookings: RoomBooking[]): number {
  const tally: Record<number, number> = {};
  bookings.forEach((b) => {
    const cap = Math.max(1, b.room_capacity || DEFAULT_ROOM_CAPACITY);
    tally[cap] = (tally[cap] || 0) + Math.max(1, b.rooms_booked || 1);
  });
  const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  return best ? Number(best[0]) : DEFAULT_ROOM_CAPACITY;
}

/**
 * Rooms for a number of people, at a given capacity.
 *
 * Always call this per party and add the results up. Adding every bed
 * together and dividing once would say three single guests fit in one triple.
 */
export function roomsFor(people: number, capacity: number): number {
  return people > 0 ? Math.ceil(people / Math.max(1, capacity)) : 0;
}

export type RoomPlacement = {
  partyHeadcount(partyId: string | null | undefined): number;
  assignmentHeadcount(a: Assignment): number;
  partyPlaced(partyId: string, exceptId?: string): number;
  partyRoomsHeld(partyId: string): number;
  partyRoomDemand(partyId: string): number;
  roomPlacementOf(g: Guest): "placed" | "partial" | "none";
};

/**
 * Where people stand on beds, given the assignments and the party index.
 *
 * A closure rather than free functions because all five questions read the
 * same three maps, and the deck asks them from half a dozen places — the
 * Guests tiles, the room-assign dialog, the Overview, the insight rules. One
 * construction per render keeps them all reading the same assignments.
 */
export function makeRoomPlacement(ctx: {
  assignments: Assignment[];
  membersByParty: Record<string, Guest[]>;
  assignmentsByGuest: Record<string, Assignment[]>;
  /** With the bookings, a party is measured night by night (see partyPlaced). */
  bookingById?: Record<string, RoomBooking>;
}): RoomPlacement {
  const { assignments, membersByParty, assignmentsByGuest, bookingById } = ctx;

  // A party's size in people — the sum of its members' invited_count, since
  // one guest row can stand for a couple or a family.
  function partyHeadcount(partyId: string | null | undefined): number {
    if (!partyId) return 0;
    return (membersByParty[partyId] || []).reduce((n, g) => n + seatsOf(g), 0);
  }

  // How many of a party's people this one room holds. Rows written before
  // capacity existed carried the whole party, so null falls back to that.
  function assignmentHeadcount(a: Assignment): number {
    if (a.headcount !== null && a.headcount !== undefined) return a.headcount;
    return partyHeadcount(a.party_id);
  }

  // People of a party already placed in a room, anywhere. `exceptId` skips the
  // assignment about to be overwritten so a re-assign doesn't count itself.
  //
  // Rooms are held night by night, so with the bookings known this is the
  // busiest night's count — a party in room 1 on the 10th and room 4 on the
  // 11th is three people placed, not six. Without them (older callers) every
  // row is added up, which is the same answer when every row is whole-stay.
  function partyPlaced(partyId: string, exceptId?: string): number {
    return peakNight(partyRows(partyId, exceptId), assignmentHeadcount);
  }

  // Rooms a party holds, on the same busiest-night reading: one row is one room.
  function partyRoomsHeld(partyId: string): number {
    return peakNight(partyRows(partyId), () => 1);
  }

  function partyRows(partyId: string, exceptId?: string): Assignment[] {
    return assignments.filter(
      (a) => a.party_id === partyId && a.slot_number !== null && a.slot_number !== undefined && a.id !== exceptId
    );
  }

  function peakNight(rows: Assignment[], weight: (a: Assignment) => number): number {
    if (!bookingById) return rows.reduce((n, a) => n + weight(a), 0);
    const perNight: Record<string, number> = {};
    rows.forEach((a) => {
      const b = bookingById[a.room_booking_id];
      if (!b) return;
      const nights = a.assignment_date ? [a.assignment_date] : dateRangeISO(b.start_date, b.end_date);
      nights.forEach((d) => (perNight[d] = (perNight[d] || 0) + weight(a)));
    });
    return Object.values(perNight).reduce((m, n) => Math.max(m, n), 0);
  }

  // Beds a party still owes, counted only against members who have confirmed
  // and asked for a room. A declined member, or one who never wanted a bed,
  // must not make their party read as under-housed. Members placed on their
  // own are left out here and counted separately, so neither path is double
  // counted against the other.
  function partyRoomDemand(partyId: string): number {
    return (membersByParty[partyId] || [])
      .filter(
        (m) =>
          rsvpStatus(m) === "confirmed" &&
          m.accommodation_needed === true &&
          (assignmentsByGuest[m.id] || []).length === 0
      )
      .reduce((n, m) => n + seatsOf(m), 0);
  }

  // Where one guest stands on a bed. Their own assignment places them
  // outright; otherwise it is their party's position, and a party part-way
  // through being housed is neither sorted nor untouched.
  function roomPlacementOf(g: Guest): "placed" | "partial" | "none" {
    if ((assignmentsByGuest[g.id] || []).length > 0) return "placed";
    if (!g.party_id) return "none";
    const placed = partyPlaced(g.party_id);
    if (placed <= 0) return "none";
    return placed >= partyRoomDemand(g.party_id) ? "placed" : "partial";
  }

  return { partyHeadcount, assignmentHeadcount, partyPlaced, partyRoomsHeld, partyRoomDemand, roomPlacementOf };
}

// ---- the one pass over the guest list -------------------------------------

export type StatusTally = { guests: number; seats: number };

export type GuestTotals = {
  count: number;
  totalInvited: number;
  byStatus: Record<string, StatusTally>;
  confirmedAttending: number;
  confirmedSeats: number;
  room: {
    capacity: number;
    guestsNeeded: number;
    seatsNeeded: number;
    roomsNeeded: number;
    guestsPlaced: number;
    seatsPlaced: number;
    roomsPlaced: number;
    guestsPending: number;
    seatsPending: number;
    roomsPending: number;
    guestsUnknown: number;
    seatsUnknown: number;
    roomsUnknown: number;
    guestsForecast: number;
    seatsForecast: number;
    roomsForecast: number;
  };
  meals: Record<string, StatusTally>;
  mealOtherAnswers: string[];
};

/**
 * Everything the tiles count, in one pass.
 *
 * Two things make this more than a row count. A guest row stands for as many
 * people as its invited_count — rooms and plate counts are sized from that
 * number — so every tile counts people and keeps the row count underneath.
 * And the accommodation question only means something once someone has said
 * yes: a bed held for a guest who hasn't replied is a guess, so the room
 * funnel hangs off the confirmed people rather than off the whole list.
 *
 * Pass whichever slice of the list the caller is about — the Guests tab hands
 * it the guests invited to the ceremonies being counted, the Overview hands
 * it the whole wedding.
 */
export function computeGuestTotals(
  guests: Guest[],
  ctx: {
    capacity: number;
    assignments: Assignment[];
    assignmentsByGuest: Record<string, Assignment[]>;
    placement: RoomPlacement;
  }
): GuestTotals {
  const { capacity, assignments, assignmentsByGuest, placement } = ctx;
  // Parties never share a room with another party, so rooms are counted
  // group by group and rounded up each time.
  const rooms = (people: number) => roomsFor(people, capacity);

  const byStatus: Record<string, StatusTally> = Object.fromEntries(
    RSVP_STATUSES.map((s) => [s, { guests: 0, seats: 0 }])
  );
  let totalInvited = 0;
  // What the confirmed guests actually replied with. rsvp_submit clamps this
  // to invited_count, so it is only ever the same or fewer — the gap is
  // seats we're holding that nobody is coming to sit in.
  let confirmedAttending = 0;
  guests.forEach((g) => {
    const st = rsvpStatus(g);
    byStatus[st] = byStatus[st] || { guests: 0, seats: 0 };
    byStatus[st].guests += 1;
    byStatus[st].seats += seatsOf(g);
    totalInvited += seatsOf(g);
    if (st === "confirmed") confirmedAttending += g.rsvp_attending_count ?? seatsOf(g);
  });

  // ---- the room funnel, out of the confirmed people ----
  const confirmed = guests.filter((g) => rsvpStatus(g) === "confirmed");
  const wantRoom = confirmed.filter((g) => g.accommodation_needed === true);
  const seatsNeeded = wantRoom.reduce((n, g) => n + seatsOf(g), 0);

  // Beds and rooms already found. Guests placed on their own count for their
  // whole row; everyone else is counted once per party rather than once per
  // member, since a party's rooms are booked for the party as a whole.
  let seatsPlaced = 0;
  let guestsPlaced = 0;
  let roomsNeeded = 0;
  let roomsPlaced = 0;
  let roomsPending = 0;
  const wantRoomByParty: Record<string, Guest[]> = {};
  wantRoom.forEach((g) => {
    if (placement.roomPlacementOf(g) === "placed") guestsPlaced += 1;
    if ((assignmentsByGuest[g.id] || []).length > 0) {
      seatsPlaced += seatsOf(g);
      roomsNeeded += rooms(seatsOf(g));
      roomsPlaced += rooms(seatsOf(g));
      return;
    }
    if (!g.party_id) {
      roomsNeeded += rooms(seatsOf(g));
      roomsPending += rooms(seatsOf(g));
      return;
    }
    wantRoomByParty[g.party_id] = wantRoomByParty[g.party_id] || [];
    wantRoomByParty[g.party_id].push(g);
  });
  Object.entries(wantRoomByParty).forEach(([partyId, members]) => {
    const want = members.reduce((n, g) => n + seatsOf(g), 0);
    const placed = Math.min(placement.partyPlaced(partyId), want);
    seatsPlaced += placed;
    roomsNeeded += rooms(want);
    // The rooms this party actually holds are countable rather than
    // estimated: on its busiest night, each slot assignment is one room.
    roomsPlaced += placement.partyRoomsHeld(partyId);
    roomsPending += rooms(want - placed);
  });

  // Confirmed, travelling in, and still hasn't said whether they want a
  // room — the question the RSVP page puts only to out-of-station guests.
  // Neither demand nor not: an answer we're still waiting on.
  const stayUnknown = confirmed.filter(
    (g) => g.out_of_station && (g.accommodation_needed === null || g.accommodation_needed === undefined)
  );
  // Rooms asked for by people who haven't replied yet — the demand that
  // lands on us if every outstanding invitation comes back a yes.
  const forecast = guests.filter(
    (g) => g.accommodation_needed === true && (rsvpStatus(g) === "pending" || rsvpStatus(g) === "draft")
  );

  // ---- plates, out of the confirmed people ----
  // The caterer counts heads, so this counts seats too. "other" keeps its
  // raw answers so the tile can show what they actually were.
  const meals: Record<string, StatusTally> = Object.fromEntries(
    PLATE_BUCKETS.map((b) => [b, { guests: 0, seats: 0 }])
  );
  const otherAnswers = new Set<string>();
  confirmed.forEach((g) => {
    const bucket = plateBucket(g.plate_preference);
    meals[bucket] = meals[bucket] || { guests: 0, seats: 0 };
    meals[bucket].guests += 1;
    meals[bucket].seats += seatsOf(g);
    if (bucket === "other") otherAnswers.add((g.plate_preference || "").trim());
  });

  const seatsUnknown = stayUnknown.reduce((n, g) => n + seatsOf(g), 0);
  const seatsForecast = forecast.reduce((n, g) => n + seatsOf(g), 0);

  return {
    count: guests.length,
    totalInvited,
    byStatus,
    confirmedAttending,
    confirmedSeats: byStatus.confirmed.seats,
    room: {
      capacity,
      guestsNeeded: wantRoom.length,
      seatsNeeded,
      roomsNeeded,
      guestsPlaced,
      seatsPlaced,
      roomsPlaced,
      guestsPending: wantRoom.length - guestsPlaced,
      seatsPending: Math.max(seatsNeeded - seatsPlaced, 0),
      roomsPending,
      guestsUnknown: stayUnknown.length,
      seatsUnknown,
      roomsUnknown: rooms(seatsUnknown),
      guestsForecast: forecast.length,
      seatsForecast,
      roomsForecast: rooms(seatsForecast),
    },
    meals,
    mealOtherAnswers: Array.from(otherAnswers).filter(Boolean).sort(),
  };
}

/**
 * Does this guest belong in a focused list?
 *
 * The room-* cases read the same placement closure the tiles counted with, so
 * a tile that says seven people are still without a bed hands back exactly
 * seven rows.
 */
export function matchesGuestFocus(g: Guest, focus: GuestFocus, placement: RoomPlacement): boolean {
  const st = rsvpStatus(g);
  switch (focus) {
    case "draft":
    case "pending":
    case "confirmed":
    case "declined":
      return st === focus;
    case "room-needed":
      return st === "confirmed" && g.accommodation_needed === true;
    case "room-placed":
      return st === "confirmed" && g.accommodation_needed === true && placement.roomPlacementOf(g) === "placed";
    case "room-pending":
      return st === "confirmed" && g.accommodation_needed === true && placement.roomPlacementOf(g) !== "placed";
    case "room-unknown":
      return st === "confirmed" && !!g.out_of_station && (g.accommodation_needed === null || g.accommodation_needed === undefined);
    case "room-forecast":
      return g.accommodation_needed === true && (st === "pending" || st === "draft");
    default:
      // meal-<bucket>, counted out of the confirmed guests like the tile is.
      return st === "confirmed" && `meal-${plateBucket(g.plate_preference)}` === focus;
  }
}
