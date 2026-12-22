import { describe, expect, it } from "vitest";
import { buildRecap, recapCsvRows, weddingIsOver, type RecapInput } from "./recap";
import { computeGuestTotals, makeRoomPlacement } from "./guests";
import { ceremonyMatrix } from "./insights";
import { paymentTotals } from "./vendorMoney";
import type { CateringMeal, CateringRates } from "./catering";
import type { Guest, TimelineEvent } from "./types";

function guest(id: string, over: Partial<Guest> = {}): Guest {
  return {
    id,
    name: id,
    contact: null,
    invited_count: 1,
    side: null,
    category: null,
    out_of_station: false,
    events_invited: ["haldi", "wedding"],
    rsvp_status: "confirmed",
    accommodation_needed: null,
    plate_preference: "veg",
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

function ceremony(event_id: string, name: string, event_date: string): TimelineEvent {
  return {
    event_id,
    name,
    event_date,
    notes: null,
    parent_event_id: null,
    venue_name: null,
    venue_address: null,
    venue_map_url: null,
    start_time: null,
    end_time: null,
    dress_code: null,
    guest_note: null,
    sort_order: null,
    hero_image_url: null,
  };
}

function meal(id: string, ceremonySlug: string, over: Partial<CateringMeal> = {}): CateringMeal {
  return {
    id,
    event_id: "e1",
    ceremony: ceremonySlug,
    meal_label: "",
    vendor_id: null,
    sort_order: 0,
    buffer_pct: 0,
    guaranteed_veg: null,
    guaranteed_nonveg: null,
    guaranteed_jain: null,
    guaranteed_kids: null,
    guaranteed_staff: null,
    actual_veg: null,
    actual_nonveg: null,
    actual_jain: null,
    actual_kids: null,
    actual_staff: null,
    guaranteed_at: null,
    actual_recorded_at: null,
    notes: null,
    ...over,
  };
}

const guests = [
  guest("a", { invited_count: 4, out_of_station: true }),
  guest("b", { invited_count: 2, plate_preference: "non-veg" }),
  guest("c", { invited_count: 3, rsvp_status: "declined" }),
  guest("d", { invited_count: 2, rsvp_status: "pending" }),
  guest("e", { invited_count: 1, rsvp_status: "draft" }),
];
const leaves = [ceremony("haldi", "Haldi", "2026-12-01"), ceremony("wedding", "Wedding", "2026-12-02")];

function input(over: Partial<RecapInput> = {}): RecapInput {
  const placement = makeRoomPlacement({ assignments: [], membersByParty: {}, assignmentsByGuest: {} });
  return {
    wedding: { name: "A & B", date: "2026-12-02" },
    guests,
    totals: computeGuestTotals(guests, { capacity: 3, assignments: [], assignmentsByGuest: {}, placement }),
    ceremonies: ceremonyMatrix(guests, leaves, 3),
    meals: [
      meal("lunch", "wedding", { meal_label: "lunch", sort_order: 0, guaranteed_veg: 5, guaranteed_nonveg: 2, actual_veg: 6, actual_nonveg: 2 }),
      meal("dinner", "wedding", { meal_label: "dinner", sort_order: 1, guaranteed_veg: 4 }),
    ],
    stay: { hotels: 1, bookings: 2, roomsBooked: 6, roomNights: 12 },
    rides: [
      { status: "COMPLETED", party_size: 3 },
      { status: "COMPLETED", party_size: 2 },
      { status: "CANCELLED", party_size: 4 },
      { status: "SCHEDULED", party_size: 1 },
    ],
    tasks: [{ status: "done" }, { status: "done" }, { status: "skipped" }, { status: "todo" }],
    ...over,
  };
}

describe("buildRecap", () => {
  it("counts the guest list's replies", () => {
    const { stats } = buildRecap(input());
    expect(stats.version).toBe(1);
    expect(stats.guests.invited).toEqual({ invitations: 5, people: 12 });
    expect(stats.guests.confirmed).toEqual({ invitations: 2, people: 6 });
    expect(stats.guests.declined.people).toBe(3);
    expect(stats.guests.travelledIn).toBe(4);
    // 4 links sent (pending, 2 confirmed, declined), 3 answered.
    expect(stats.guests.replyRate).toBeCloseTo(3 / 4);
  });

  it("puts each ceremony's meals under it, in their own order", () => {
    const { stats } = buildRecap(input());
    const wedding = stats.ceremonies.find((c) => c.slug === "wedding")!;
    expect(wedding.meals.map((m) => m.title)).toEqual(["Wedding · lunch", "Wedding · dinner"]);
    expect(wedding.meals[0]).toMatchObject({ guaranteedTotal: 7, actualTotal: 8, diff: 1 });
    expect(wedding.meals[0].estimated).toMatchObject({ veg: 4, "non-veg": 2, confirmed: 6 });
    expect(wedding.unanswered).toBe(3);
    expect(stats.ceremonies.find((c) => c.slug === "haldi")!.meals).toEqual([]);
  });

  it("adds up served against guaranteed only where both were recorded", () => {
    const { stats } = buildRecap(input());
    expect(stats.plates).toMatchObject({ meals: 2, recorded: 1, estimated: 12, guaranteed: 11, actual: 8, diff: 1 });
    expect(stats.plates.share).toBeCloseTo(1 / 7);
  });

  it("counts the cars and the work", () => {
    const { stats } = buildRecap(input());
    expect(stats.transport).toEqual({ completed: 2, cancelled: 1, other: 1, peopleMoved: 5 });
    expect(stats.tasks).toEqual({ done: 2, skipped: 1, open: 1, total: 4 });
    expect(buildRecap(input({ rides: null })).stats.transport).toBeNull();
    expect(buildRecap(input({ rides: [] })).stats.transport).toBeNull();
  });

  it("leaves money out unless it's asked for", () => {
    expect(buildRecap(input()).money).toBeNull();
  });

  it("adds the money and the catering bill for a member who sees money", () => {
    const rate = (meal_id: string, over: Partial<CateringRates>): CateringRates => ({
      meal_id,
      event_id: "e1",
      pricing: "per_plate",
      rate_veg: null,
      rate_nonveg: null,
      rate_jain: null,
      rate_kids: null,
      rate_staff: null,
      rate_plate: 1000,
      package_amount: null,
      package_plates: null,
      extra_plate_rate: null,
      bill_on: "higher",
      ...over,
    });
    const totals = paymentTotals(
      [
        { category: "food", total_cost: 20000, amount_paid: 10000 },
        { category: "venue", total_cost: 50000, amount_paid: 50000 },
      ],
      [{ vendor_id: null, amount: 1000, amount_paid: 1000 }]
    );
    const { money } = buildRecap(
      input({ money: { totals, perHead: 71000 / 6, rates: { lunch: rate("lunch", {}), dinner: rate("dinner", { pricing: "none" }) } } })
    );
    expect(money).toMatchObject({ totalCost: 71000, totalPaid: 61000, remaining: 10000 });
    expect(money!.byCategory.misc).toEqual({ cost: 1000, paid: 1000 });
    expect(money!.catering.meals.map((m) => m.id)).toEqual(["lunch"]);
    // Lunch: 7 guaranteed, 8 served, billed on the higher.
    expect(money!.catering).toMatchObject({ billed: 8000, guaranteed: 7000, perPlate: 1000 });
  });
});

describe("recapCsvRows", () => {
  it("writes one row per meal, and the bill only with money", () => {
    const { stats } = buildRecap(input());
    const rows = recapCsvRows(stats, null);
    expect(rows[0]).toContain("Plates served");
    expect(rows[0]).not.toContain("Catering billed (INR)");
    // Haldi (no meals) + two wedding meals.
    expect(rows).toHaveLength(4);
    expect(rows[2].slice(6)).toEqual(["Wedding · lunch", 6, 7, 8, 1]);
  });
});

describe("weddingIsOver", () => {
  it("is over the day after the last ceremony", () => {
    expect(weddingIsOver(["2026-12-01", "2026-12-03"], "2026-12-02", "2026-12-03")).toBe(false);
    expect(weddingIsOver(["2026-12-01", "2026-12-03"], "2026-12-02", "2026-12-04")).toBe(true);
  });

  it("falls back to the wedding date, and to never", () => {
    expect(weddingIsOver([null], "2026-12-02", "2026-12-03")).toBe(true);
    expect(weddingIsOver([], null, "2030-01-01")).toBe(false);
  });
});
