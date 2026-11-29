import { describe, expect, it } from "vitest";
import {
  computeGuestTotals,
  makeRoomPlacement,
  matchesGuestFocus,
  pickRoomCapacity,
  plateBucket,
  roomsFor,
  eventSeats,
  hasCustomEventCounts,
  kidsOf,
  scopedSeats,
} from "./guests";
import { ceremonyMatrix } from "./insights";
import type { Assignment, Guest, RoomBooking } from "./types";

function guest(id: string, over: Partial<Guest> = {}): Guest {
  return {
    id,
    name: id,
    contact: null,
    invited_count: 1,
    side: null,
    category: null,
    out_of_station: false,
    events_invited: null,
    rsvp_status: "pending",
    accommodation_needed: null,
    plate_preference: null,
    party_id: null,
    rsvp_token: null,
    rsvp_attending_count: null,
    arrival_date: null,
    departure_date: null,
    rsvp_message: null,
    rsvp_submitted_at: null,
    ...over,
  };
}

function slot(id: string, over: Partial<Assignment> = {}): Assignment {
  return {
    id,
    room_booking_id: "b1",
    guest_id: null,
    party_id: null,
    slot_number: 1,
    assignment_date: null,
    room_label: null,
    notes: null,
    headcount: null,
    ...over,
  };
}

/** Build the same indexes page.tsx builds, then count. */
function totals(guests: Guest[], assignments: Assignment[] = [], capacity = 3) {
  const membersByParty: Record<string, Guest[]> = {};
  guests.forEach((g) => {
    if (g.party_id) (membersByParty[g.party_id] ||= []).push(g);
  });
  const assignmentsByGuest: Record<string, Assignment[]> = {};
  assignments.forEach((a) => {
    if (a.guest_id) (assignmentsByGuest[a.guest_id] ||= []).push(a);
  });
  const placement = makeRoomPlacement({ assignments, membersByParty, assignmentsByGuest });
  return { t: computeGuestTotals(guests, { capacity, assignments, assignmentsByGuest, placement }), placement };
}

describe("roomsFor", () => {
  it("rounds each group up on its own", () => {
    // Three people travelling alone are three rooms, not ceil(3 / 3).
    const perGuest = [1, 1, 1].reduce((n, p) => n + roomsFor(p, 3), 0);
    expect(perGuest).toBe(3);
    expect(roomsFor(5, 3)).toBe(2);
    expect(roomsFor(0, 3)).toBe(0);
    expect(roomsFor(4, 0)).toBe(4); // a zero capacity is treated as one
  });
});

describe("pickRoomCapacity", () => {
  it("falls back to the default with no bookings", () => {
    expect(pickRoomCapacity([])).toBe(3);
  });

  it("takes the commonest capacity, weighted by rooms booked", () => {
    const b = (cap: number | null, rooms: number) => ({ room_capacity: cap, rooms_booked: rooms }) as RoomBooking;
    expect(pickRoomCapacity([b(2, 1), b(4, 5), b(2, 2)])).toBe(4);
    expect(pickRoomCapacity([b(null, 2), b(2, 1)])).toBe(3); // null reads as the default
  });
});

describe("plateBucket", () => {
  it("folds free text onto the four options, and keeps the rest visible", () => {
    expect(plateBucket("Vegetarian")).toBe("veg");
    expect(plateBucket("Non Veg")).toBe("non-veg");
    expect(plateBucket("  jain ")).toBe("jain");
    expect(plateBucket("anything")).toBe("no preference");
    expect(plateBucket("gluten free")).toBe("other");
    expect(plateBucket("")).toBe("not said");
    expect(plateBucket(null)).toBe("not said");
  });
});

describe("computeGuestTotals — invitations", () => {
  it("counts people, not rows", () => {
    const { t } = totals([
      guest("a", { invited_count: 5, rsvp_status: "confirmed" }),
      guest("b", { invited_count: 2 }),
      guest("c", { invited_count: null }), // a blank count is one person
    ]);
    expect(t.count).toBe(3);
    expect(t.totalInvited).toBe(8);
    expect(t.byStatus.confirmed).toEqual({ guests: 1, seats: 5, kids: 0 });
    expect(t.byStatus.pending).toEqual({ guests: 2, seats: 3, kids: 0 });
  });

  it("reads a null status as draft", () => {
    const { t } = totals([guest("a", { rsvp_status: null }), guest("b", { rsvp_status: "draft" })]);
    expect(t.byStatus.draft).toEqual({ guests: 2, seats: 2, kids: 0 });
  });

  it("uses the headcount a confirmed guest replied with", () => {
    const { t } = totals([
      guest("a", { invited_count: 12, rsvp_status: "confirmed", rsvp_attending_count: 10 }),
      guest("b", { invited_count: 2, rsvp_status: "confirmed" }), // replied by the family: full count
    ]);
    expect(t.confirmedSeats).toBe(14);
    expect(t.confirmedAttending).toBe(12);
  });
});

describe("computeGuestTotals — accommodation", () => {
  it("only counts confirmed guests as demand", () => {
    const { t } = totals([
      guest("yes", { rsvp_status: "confirmed", accommodation_needed: true, invited_count: 2 }),
      guest("waiting", { rsvp_status: "pending", accommodation_needed: true, invited_count: 4 }),
      guest("unsent", { rsvp_status: "draft", accommodation_needed: true, invited_count: 1 }),
      guest("no", { rsvp_status: "declined", accommodation_needed: true, invited_count: 3 }),
    ]);
    expect(t.room.seatsNeeded).toBe(2);
    // …and the not-yet-replied ones are the forecast, not demand.
    expect(t.room.guestsForecast).toBe(2);
    expect(t.room.seatsForecast).toBe(5);
    expect(t.room.roomsForecast).toBe(2);
  });

  it("counts 'stay not answered' only for out-of-station confirmed guests", () => {
    const { t } = totals([
      guest("travelling", { rsvp_status: "confirmed", out_of_station: true, accommodation_needed: null }),
      guest("local", { rsvp_status: "confirmed", out_of_station: false, accommodation_needed: null }),
      guest("answered", { rsvp_status: "confirmed", out_of_station: true, accommodation_needed: false }),
    ]);
    expect(t.room.guestsUnknown).toBe(1);
  });

  it("places a guest assigned on their own outright", () => {
    const g = guest("solo", { rsvp_status: "confirmed", accommodation_needed: true, invited_count: 2 });
    const { t, placement } = totals([g], [slot("s1", { guest_id: "solo", slot_number: null })]);
    expect(placement.roomPlacementOf(g)).toBe("placed");
    expect(t.room.guestsPlaced).toBe(1);
    expect(t.room.seatsPending).toBe(0);
  });

  it("leaves a party that is a bed short as partial, for every member", () => {
    // A party of five in rooms of three: one room holding three of them.
    const a = guest("a", { party_id: "p", invited_count: 3, rsvp_status: "confirmed", accommodation_needed: true });
    const b = guest("b", { party_id: "p", invited_count: 2, rsvp_status: "confirmed", accommodation_needed: true });
    const { t, placement } = totals([a, b], [slot("s1", { party_id: "p", headcount: 3 })]);
    expect(placement.roomPlacementOf(a)).toBe("partial");
    expect(placement.roomPlacementOf(b)).toBe("partial");
    expect(t.room.seatsNeeded).toBe(5);
    expect(t.room.seatsPlaced).toBe(3);
    expect(t.room.seatsPending).toBe(2);
    expect(t.room.roomsNeeded).toBe(2);
    expect(t.room.roomsPlaced).toBe(1);
    expect(t.room.roomsPending).toBe(1);
    expect(t.room.guestsPlaced).toBe(0);
  });

  it("does not hold a declined member against their party", () => {
    const a = guest("a", { party_id: "p", invited_count: 2, rsvp_status: "confirmed", accommodation_needed: true });
    const b = guest("b", { party_id: "p", invited_count: 2, rsvp_status: "declined", accommodation_needed: true });
    const { placement } = totals([a, b], [slot("s1", { party_id: "p", headcount: 2 })]);
    expect(placement.partyRoomDemand("p")).toBe(2);
    expect(placement.roomPlacementOf(a)).toBe("placed");
  });

  it("reads a pre-capacity slot (null headcount) as holding the whole party", () => {
    const a = guest("a", { party_id: "p", invited_count: 4, rsvp_status: "confirmed", accommodation_needed: true });
    const { placement } = totals([a], [slot("s1", { party_id: "p", headcount: null })]);
    expect(placement.partyPlaced("p")).toBe(4);
    expect(placement.roomPlacementOf(a)).toBe("placed");
  });
});

describe("computeGuestTotals — plates", () => {
  it("counts confirmed seats per bucket and lists the 'other' answers", () => {
    const { t } = totals([
      guest("a", { rsvp_status: "confirmed", plate_preference: "Veg", invited_count: 3 }),
      guest("b", { rsvp_status: "confirmed", plate_preference: "gluten free" }),
      guest("c", { rsvp_status: "confirmed", plate_preference: null, invited_count: 2 }),
      guest("d", { rsvp_status: "pending", plate_preference: "veg", invited_count: 9 }), // not counted
    ]);
    expect(t.meals.veg).toEqual({ guests: 1, seats: 3 });
    expect(t.meals.other).toEqual({ guests: 1, seats: 1 });
    expect(t.meals["not said"]).toEqual({ guests: 1, seats: 2 });
    expect(t.mealOtherAnswers).toEqual(["gluten free"]);
  });
});

describe("matchesGuestFocus", () => {
  it("hands back exactly the rows a tile counted", () => {
    const guests = [
      guest("placed", { rsvp_status: "confirmed", accommodation_needed: true }),
      guest("waiting1", { rsvp_status: "confirmed", accommodation_needed: true }),
      guest("waiting2", { rsvp_status: "confirmed", accommodation_needed: true, party_id: "p" }),
      guest("noroom", { rsvp_status: "confirmed", accommodation_needed: false }),
      guest("pending", { rsvp_status: "pending", accommodation_needed: true }),
    ];
    const { t, placement } = totals(guests, [slot("s1", { guest_id: "placed", slot_number: null })]);
    const pendingRows = guests.filter((g) => matchesGuestFocus(g, "room-pending", placement));
    expect(pendingRows.map((g) => g.id)).toEqual(["waiting1", "waiting2"]);
    expect(pendingRows.length).toBe(t.room.guestsPending);
    expect(guests.filter((g) => matchesGuestFocus(g, "room-forecast", placement)).length).toBe(t.room.guestsForecast);
    expect(guests.filter((g) => matchesGuestFocus(g, "meal-not said", placement)).length).toBe(t.meals["not said"].guests);
  });
});

describe("kids and per-ceremony counts", () => {
  it("records kids but never counts them", () => {
    const { t } = totals([
      guest("a", { invited_count: 2, invited_kids: 1, rsvp_status: "confirmed", plate_preference: "veg" }),
      guest("b", { invited_count: 3 }),
    ]);
    expect(t.totalInvited).toBe(5);
    expect(t.totalKids).toBe(1);
    expect(t.byStatus.confirmed.seats).toBe(2);
    expect(t.byStatus.confirmed.kids).toBe(1);
    expect(t.meals.veg.seats).toBe(2);
    expect(kidsOf(guest("x", { invited_kids: null }))).toBe(0);
  });

  it("falls back to the invitation for a ceremony without its own count", () => {
    const g = guest("a", { invited_count: 4, invited_kids: 1, events_invited: ["haldi", "wedding"], event_counts: { haldi: { adults: 2, kids: 0 } } });
    expect(eventSeats(g, "haldi")).toEqual({ adults: 2, kids: 0 });
    expect(eventSeats(g, "wedding")).toEqual({ adults: 4, kids: 1 });
    expect(hasCustomEventCounts(g)).toBe(true);
    expect(hasCustomEventCounts(guest("b", { events_invited: ["haldi"] }))).toBe(false);
  });

  it("never lets one ceremony count more adults than the invitation", () => {
    const g = guest("a", { invited_count: 3, event_counts: { haldi: { adults: 9, kids: 0 } } });
    expect(eventSeats(g, "haldi").adults).toBe(3);
  });

  it("counts a person once across several ceremonies: the most at any one", () => {
    const g = guest("a", { invited_count: 4, events_invited: ["haldi", "wedding"], event_counts: { haldi: { adults: 2, kids: 0 } } });
    expect(scopedSeats(g, ["haldi"])).toBe(2);
    expect(scopedSeats(g, ["haldi", "wedding"])).toBe(4);
    expect(scopedSeats(g, ["sangeet"])).toBe(0); // not invited to it
    expect(scopedSeats(g, [])).toBe(4);
  });

  it("scopes the invitation tiles to the ceremonies picked", () => {
    const guests = [
      guest("a", { invited_count: 4, events_invited: ["haldi", "wedding"], event_counts: { haldi: { adults: 1, kids: 0 } } }),
      guest("b", { invited_count: 2, events_invited: ["haldi"] }),
    ];
    const membersByParty = {};
    const placement = makeRoomPlacement({ assignments: [], membersByParty, assignmentsByGuest: {} });
    const t = computeGuestTotals(guests, { capacity: 3, assignments: [], assignmentsByGuest: {}, placement, ceremonies: ["haldi"] });
    expect(t.totalInvited).toBe(3);
  });

  it("gives each ceremony row its own people", () => {
    const guests = [
      guest("a", { invited_count: 4, invited_kids: 2, rsvp_status: "confirmed", events_invited: ["haldi", "wedding"], event_counts: { haldi: { adults: 1, kids: 0 } } }),
    ];
    const ev = (event_id: string) => ({ event_id, name: event_id, event_date: null } as any);
    const [haldi, wedding] = ceremonyMatrix(guests, [ev("haldi"), ev("wedding")], 3);
    expect(haldi.confirmed).toBe(1);
    expect(haldi.kids).toBe(0);
    expect(wedding.confirmed).toBe(4);
    expect(wedding.kids).toBe(2);
  });
});
