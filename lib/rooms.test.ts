import { describe, expect, it } from "vitest";
import {
  buildOccupancy,
  bedsTaken,
  describeNights,
  nightsLeftAfterRemoving,
  parseOccupantKey,
  placedOnNight,
  planPlacement,
  roomNightTotals,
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
