import { describe, expect, it } from "vitest";
import {
  availabilityByNight,
  buildOccupancy,
  bedsTaken,
  freeTone,
  tightestNight,
  describeNights,
  nightsLeftAfterRemoving,
  parseOccupantKey,
  placedOnNight,
  planPlacement,
  roomNightTotals,
  capOn,
  roomsOn,
  roomBookedOn,
  supportOn,
  withRoomOverrides,
  hasVariations,
} from "./rooms";
import { makeRoomPlacement } from "./guests";
import type { Assignment, RoomBooking } from "./types";

function booking(id: string, over: Partial<RoomBooking> = {}): RoomBooking {
  return {
    id,
    hotel_id: "h1",
    vendor_id: null,
    start_date: "2026-12-10",
    end_date: "2026-12-12",
    rooms_booked: 3,
    booking_confirmation: null,
    payment_status: "pending",
    notes: null,
    total_cost: null,
    amount_paid: 0,
    room_capacity: 3,
    ...over,
  };
}

function row(id: string, over: Partial<Assignment> = {}): Assignment {
  return {
    id,
    room_booking_id: "b1",
    guest_id: null,
    party_id: null,
    slot_number: 1,
    assignment_date: null,
    room_label: null,
    notes: null,
    headcount: 1,
    reserved_for: null,
    ...over,
  };
}

const hc = (a: Assignment) => a.headcount ?? 1;

describe("occupancy", () => {
  it("spreads a whole-stay row over every night and a per-night row over one", () => {
    const b = booking("b1");
    const occ = buildOccupancy([b], [
      row("w", { party_id: "p", headcount: 2 }),
      row("n", { guest_id: "g", assignment_date: "2026-12-11" }),
    ]);
    expect(bedsTaken(occ, "b1", 1, "2026-12-10", hc)).toBe(2);
    expect(bedsTaken(occ, "b1", 1, "2026-12-11", hc)).toBe(3);
    expect(bedsTaken(occ, "b1", 1, "2026-12-12", hc)).toBe(2);
    expect(bedsTaken(occ, "b1", 2, "2026-12-11", hc)).toBe(0);
  });

  it("counts room-nights, not rows", () => {
    const b = booking("b1", { rooms_booked: 2 });
    const occ = buildOccupancy([b], [row("n", { party_id: "p", assignment_date: "2026-12-11", headcount: 2 })]);
    const t = roomNightTotals([b], occ, hc);
    expect(t.roomNights).toBe(6);
    expect(t.filled).toBe(1);
    expect(t.empty).toBe(5);
    expect(t.emptyRooms).toBe(1);
    expect(t.spareBeds).toBe(1);
    expect(roomNightTotals([b], occ, hc, "2026-12-11").filled).toBe(1);
    expect(roomNightTotals([b], occ, hc, "2026-12-14").roomNights).toBe(0);
  });
});

describe("placedOnNight", () => {
  it("reads a party housed elsewhere only on the nights it is there", () => {
    const a = booking("a", { start_date: "2026-12-10", end_date: "2026-12-10" });
    const b = booking("b1");
    const rows = [row("x", { room_booking_id: "a", party_id: "p", headcount: 3 })];
    const byId = { a, b1: b };
    expect(placedOnNight(rows, byId, { kind: "party", id: "p" }, "2026-12-10", hc)).toBe(3);
    expect(placedOnNight(rows, byId, { kind: "party", id: "p" }, "2026-12-11", hc)).toBe(0);
  });
});

describe("planPlacement", () => {
  it("writes one whole-stay row when the party is unhoused every night", () => {
    const b = booking("b1");
    const plan = planPlacement({
      booking: b,
      slot: 1,
      nights: ["2026-12-10", "2026-12-11", "2026-12-12"],
      need: () => 3,
      occ: buildOccupancy([b], []),
      headcountOf: hc,
    });
    expect(plan.rows).toEqual([{ slot: 1, night: null, people: 3 }]);
    expect(plan.short).toEqual({});
  });

  it("only fills the nights a party still needs", () => {
    const b = booking("b1");
    const plan = planPlacement({
      booking: b,
      slot: 2,
      nights: ["2026-12-10", "2026-12-11", "2026-12-12"],
      need: (n) => (n === "2026-12-10" ? 0 : 3),
      occ: buildOccupancy([b], []),
      headcountOf: hc,
    });
    expect(plan.alreadyHoused).toEqual(["2026-12-10"]);
    expect(plan.rows).toEqual([
      { slot: 2, night: "2026-12-11", people: 3 },
      { slot: 2, night: "2026-12-12", people: 3 },
    ]);
  });

  it("shares a room with spare beds and spills only into empty rooms", () => {
    const b = booking("b1");
    // Room 1 has one bed taken; room 2 has one too; room 3 is empty.
    const occ = buildOccupancy([b], [
      row("r1", { guest_id: "g1", slot_number: 1 }),
      row("r2", { guest_id: "g2", slot_number: 2 }),
    ]);
    const plan = planPlacement({
      booking: b,
      slot: 1,
      nights: ["2026-12-11"],
      need: () => 4,
      occ,
      headcountOf: hc,
    });
    // two into room 1's spare beds, two into empty room 3 — never room 2
    expect(plan.rows).toEqual([
      { slot: 1, night: "2026-12-11", people: 2 },
      { slot: 3, night: "2026-12-11", people: 2 },
    ]);
  });

  it("reports who is left without a bed", () => {
    const b = booking("b1", { rooms_booked: 1 });
    const plan = planPlacement({
      booking: b,
      slot: 1,
      nights: ["2026-12-10"],
      need: () => 5,
      occ: buildOccupancy([b], []),
      headcountOf: hc,
    });
    expect(plan.rows).toEqual([{ slot: 1, night: "2026-12-10", people: 3 }]);
    expect(plan.short).toEqual({ "2026-12-10": 2 });
  });

  it("never spills a hold for the couple", () => {
    const b = booking("b1");
    const occ = buildOccupancy([b], [row("full", { party_id: "p", headcount: 3 })]);
    const plan = planPlacement({ booking: b, slot: 1, nights: ["2026-12-10"], need: () => 1, occ, headcountOf: hc, spill: false });
    expect(plan.rows).toEqual([]);
    expect(plan.short).toEqual({ "2026-12-10": 1 });
  });
});

describe("helpers", () => {
  it("splits a whole-stay row around the night taken out of it", () => {
    const b = booking("b1");
    expect(nightsLeftAfterRemoving(row("w"), b, "2026-12-11")).toEqual(["2026-12-10", "2026-12-12"]);
    expect(nightsLeftAfterRemoving(row("n", { assignment_date: "2026-12-11" }), b, "2026-12-11")).toEqual([]);
  });

  it("collapses nights into runs", () => {
    expect(describeNights(["2026-12-12", "2026-12-10", "2026-12-11"])).toBe("10–12 Dec");
    expect(describeNights(["2026-12-10", "2026-12-13"])).toBe("10 Dec, 13 Dec");
  });

  it("parses occupant keys and refuses junk", () => {
    expect(parseOccupantKey("party:abc")).toEqual({ kind: "party", id: "abc" });
    expect(parseOccupantKey("reserved:bride")).toEqual({ kind: "reserved", id: "bride" });
    expect(parseOccupantKey("reserved:aunt")).toBeNull();
    expect(parseOccupantKey("nope")).toBeNull();
  });
});

describe("makeRoomPlacement with bookings", () => {
  it("counts a party moved between rooms night by night once, not twice", () => {
    const b = booking("b1");
    const rows = [
      row("a", { party_id: "p", headcount: 3, slot_number: 1, assignment_date: "2026-12-10" }),
      row("c", { party_id: "p", headcount: 3, slot_number: 2, assignment_date: "2026-12-11" }),
    ];
    const placement = makeRoomPlacement({ assignments: rows, membersByParty: {}, assignmentsByGuest: {}, bookingById: { b1: b } });
    expect(placement.partyPlaced("p")).toBe(3);
    expect(placement.partyRoomsHeld("p")).toBe(1);
  });
});

describe("availabilityByNight", () => {
  const b1 = booking("b1"); // h1, 10–12 Dec, 3 rooms x 3 beds
  const b2 = booking("b2", { start_date: "2026-12-11", end_date: "2026-12-13", rooms_booked: 2, room_capacity: 2 });
  const b3 = booking("b3", { hotel_id: "h2", start_date: "2026-12-12", end_date: "2026-12-12", rooms_booked: 4 });
  const rows = [
    row("w", { party_id: "p", headcount: 2 }), // b1 room 1, every night
    row("n", { guest_id: "g", slot_number: 2, assignment_date: "2026-12-11" }), // b1 room 2, 11th only
    row("s", { guest_id: "g2", slot_number: 1, assignment_date: "2026-12-11" }), // shares b1 room 1 on the 11th
    row("x", { room_booking_id: "b2", party_id: "q", headcount: 3, slot_number: 1, assignment_date: "2026-12-12" }), // over capacity
  ];
  const occ = buildOccupancy([b1, b2, b3], rows);

  it("counts rooms with anybody in them as used, per booking and per night", () => {
    const a = availabilityByNight([b1, b2, b3], occ, hc, "rooms");
    expect(a.nights).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(a.perBooking.b1["2026-12-10"]).toEqual({ booked: 3, used: 1, free: 2 });
    expect(a.perBooking.b1["2026-12-11"]).toEqual({ booked: 3, used: 2, free: 1 });
    expect(a.perBooking.b2["2026-12-10"]).toBeUndefined();
    expect(a.perBooking.b2["2026-12-12"]).toEqual({ booked: 2, used: 1, free: 1 });
  });

  it("adds two bookings at one hotel together, and every hotel into the total", () => {
    const a = availabilityByNight([b1, b2, b3], occ, hc, "rooms");
    expect(a.perHotel.h1["2026-12-12"]).toEqual({ booked: 5, used: 2, free: 3 });
    expect(a.perHotel.h1["2026-12-13"]).toEqual({ booked: 2, used: 0, free: 2 });
    expect(a.perHotel.h2["2026-12-11"]).toBeUndefined();
    expect(a.total["2026-12-12"]).toEqual({ booked: 9, used: 2, free: 7 });
  });

  it("counts beds, shared rooms included, and never a negative free bed", () => {
    const a = availabilityByNight([b1, b2, b3], occ, hc, "beds");
    expect(a.perBooking.b1["2026-12-11"]).toEqual({ booked: 9, used: 4, free: 5 });
    // three people in a two-bed room: full, not minus one
    expect(a.perBooking.b2["2026-12-12"]).toEqual({ booked: 4, used: 2, free: 2 });
  });

  it("colours by how much is left, and finds the tightest night", () => {
    expect(freeTone(undefined)).toBe("none");
    expect(freeTone({ booked: 0, used: 0, free: 0 })).toBe("none");
    expect(freeTone({ booked: 4, used: 4, free: 0 })).toBe("full");
    expect(freeTone({ booked: 8, used: 6, free: 2 })).toBe("few");
    expect(freeTone({ booked: 3, used: 2, free: 1 })).toBe("few");
    expect(freeTone({ booked: 8, used: 3, free: 5 })).toBe("plenty");
    const a = availabilityByNight([b1, b2, b3], occ, hc, "rooms");
    expect(tightestNight(a.perHotel.h1)).toEqual({ booked: 5, used: 2, free: 3 });
    expect(tightestNight(undefined)).toBeNull();
  });
});

describe("a booking that varies by night and by room", () => {
  // 10–12 Dec, 5 rooms of 3 beds; only 3 rooms on the 10th; room 2 is a
  // twin for the whole stay that takes one kid, and on the 12th sleeps one.
  const [b] = withRoomOverrides(
    [booking("b1", { rooms_booked: 5, max_kids: 2 })],
    [
      { booking_id: "b1", night: "2026-12-10", rooms_available: 3 },
      { booking_id: "b1", night: "2026-12-20", rooms_available: 1 }, // outside: dropped
    ],
    [
      { booking_id: "b1", slot_number: 2, night: null, max_adults: 2, max_kids: 1 },
      { booking_id: "b1", slot_number: 2, night: "2026-12-12", max_adults: 1, max_kids: 0 },
      { booking_id: "b1", slot_number: 9, night: null, max_adults: 4, max_kids: null }, // no such room: dropped
    ]
  );

  it("folds the overrides onto the booking, dropping ones outside it", () => {
    expect(b.night_rooms).toEqual({ "2026-12-10": 3 });
    expect(b.room_caps).toHaveLength(2);
    expect(hasVariations(b)).toBe(true);
    expect(hasVariations(booking("plain"))).toBe(false);
  });

  it("has fewer rooms on the night that says so", () => {
    expect(roomsOn(b, "2026-12-10")).toBe(3);
    expect(roomsOn(b, "2026-12-11")).toBe(5);
    expect(roomBookedOn(b, 4, "2026-12-10")).toBe(false);
    expect(roomBookedOn(b, 4, "2026-12-11")).toBe(true);
    expect(roomBookedOn(b, 1, "2026-12-13")).toBe(false); // after the booking
  });

  it("gives a room its own size: a night beats the whole stay, which beats the booking", () => {
    expect(capOn(b, 1, "2026-12-11")).toEqual({ adults: 3, kids: 2 });
    expect(capOn(b, 2, "2026-12-11")).toEqual({ adults: 2, kids: 1 });
    expect(capOn(b, 2, "2026-12-12")).toEqual({ adults: 1, kids: 0 });
  });

  it("counts only booked room-nights, at each room's own size", () => {
    const a = availabilityByNight([b], buildOccupancy([b], []), hc, "rooms");
    expect(a.perBooking.b1["2026-12-10"]).toEqual({ booked: 3, used: 0, free: 3 });
    expect(a.perBooking.b1["2026-12-11"]).toEqual({ booked: 5, used: 0, free: 5 });
    const beds = availabilityByNight([b], buildOccupancy([b], []), hc, "beds");
    expect(beds.perBooking.b1["2026-12-10"].booked).toBe(3 + 2 + 3); // rooms 1–3, room 2 a twin
    expect(beds.perBooking.b1["2026-12-12"].booked).toBe(3 + 1 + 3 + 3 + 3);
    expect(roomNightTotals([b], buildOccupancy([b], []), hc).roomNights).toBe(3 + 5 + 5);
  });

  it("never plans anyone into a room that isn't booked that night", () => {
    const occ = buildOccupancy([b], []);
    const plan = planPlacement({ booking: b, slot: 4, nights: ["2026-12-10", "2026-12-11"], need: () => 2, occ, headcountOf: hc });
    // the 10th has no room 4, so the two spill into room 1; the 11th uses room 4
    expect(plan.rows).toEqual([
      { slot: 1, night: "2026-12-10", people: 2 },
      { slot: 4, night: "2026-12-11", people: 2 },
    ]);
  });

  it("fills a room only to its own beds", () => {
    const occ = buildOccupancy([b], []);
    const plan = planPlacement({ booking: b, slot: 2, nights: ["2026-12-11"], need: () => 3, occ, headcountOf: hc, spill: false });
    expect(plan.rows).toEqual([{ slot: 2, night: "2026-12-11", people: 2 }]);
    expect(plan.short).toEqual({ "2026-12-11": 1 });
  });

  it("says whether a room supports its kids, without refusing them", () => {
    const occ = buildOccupancy([b], [row("k", { slot_number: 2, headcount: 2, kids: 2, party_id: "p" })]);
    const sup = supportOn(b, occ, 2, "2026-12-11", hc);
    expect(sup).toMatchObject({ adults: 2, kids: 2, adultsOver: 0, kidsOver: 1, ok: false });
    expect(supportOn(b, occ, 1, "2026-12-11", hc).ok).toBe(true);
    const unlimited = booking("u");
    const occU = buildOccupancy([unlimited], [row("k2", { room_booking_id: "u", kids: 5 })]);
    expect(supportOn(unlimited, occU, 1, "2026-12-10", hc).kidsOver).toBe(0);
  });
});
