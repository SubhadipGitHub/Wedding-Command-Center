import { describe, expect, it } from "vitest";
import {
  cateringCost,
  costOf,
  countColumns,
  estimatePlates,
  guaranteedOf,
  mealTitle,
  menuByCourse,
  plateVariance,
  suggestGuarantee,
  totalOf,
  varianceTone,
  type CateringMeal,
  type CateringRates,
  type MenuItem,
  type PlateCounts,
} from "./catering";
import type { Guest } from "./types";

function guest(id: string, over: Partial<Guest> = {}): Guest {
  return {
    id,
    name: id,
    contact: null,
    invited_count: 1,
    side: null,
    category: null,
    out_of_station: false,
    events_invited: ["wedding"],
    rsvp_status: "confirmed",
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

function meal(over: Partial<CateringMeal> = {}): CateringMeal {
  return {
    id: "m1",
    event_id: "e1",
    ceremony: "wedding",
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

function rates(over: Partial<CateringRates> = {}): CateringRates {
  return {
    meal_id: "m1",
    event_id: "e1",
    pricing: "per_type",
    rate_veg: null,
    rate_nonveg: null,
    rate_jain: null,
    rate_kids: null,
    rate_staff: null,
    rate_plate: null,
    package_amount: null,
    package_plates: null,
    extra_plate_rate: null,
    bill_on: "higher",
    ...over,
  };
}

const counts = (over: Partial<PlateCounts>): PlateCounts => ({
  veg: null,
  "non-veg": null,
  jain: null,
  kids: null,
  staff: null,
  ...over,
});

describe("estimatePlates", () => {
  it("counts confirmed people at the ceremony by meal preference", () => {
    const est = estimatePlates(
      [
        guest("a", { invited_count: 4, plate_preference: "Veg" }),
        guest("b", { invited_count: 2, plate_preference: "non veg" }),
        guest("c", { invited_count: 1, plate_preference: "jain" }),
        guest("d", { invited_count: 3, plate_preference: "no preference" }),
        guest("e", { invited_count: 2, plate_preference: "gluten free" }),
        guest("f", { invited_count: 1 }),
      ],
      "wedding"
    );
    expect(est).toMatchObject({ veg: 4, "non-veg": 2, jain: 1, undecided: 6, confirmed: 13, invitations: 6 });
  });

  it("leaves out other ceremonies and declines, and keeps the unanswered apart", () => {
    const est = estimatePlates(
      [
        guest("a", { invited_count: 2, plate_preference: "veg" }),
        guest("b", { invited_count: 5, events_invited: ["haldi"], plate_preference: "veg" }),
        guest("c", { invited_count: 3, rsvp_status: "declined", plate_preference: "veg" }),
        guest("d", { invited_count: 2, rsvp_status: "pending" }),
        guest("e", { invited_count: 1, rsvp_status: "draft" }),
      ],
      "wedding"
    );
    expect(est.veg).toBe(2);
    expect(est.confirmed).toBe(2);
    expect(est.unanswered).toBe(3);
  });

  it("uses a ceremony's own head count, and never makes a plate of an under-2", () => {
    const est = estimatePlates(
      [
        guest("a", {
          invited_count: 4,
          invited_kids: 1,
          plate_preference: "veg",
          events_invited: ["wedding", "haldi"],
          event_counts: { haldi: { adults: 2, kids: 0 } },
        }),
      ],
      "haldi"
    );
    expect(est.veg).toBe(2);
    expect(est.under2).toBe(0);
    expect(estimatePlates([guest("b", { invited_count: 2, invited_kids: 1, plate_preference: "veg" })], "wedding")).toMatchObject({
      veg: 2,
      under2: 1,
    });
  });
});

describe("suggestGuarantee", () => {
  const est = { veg: 10, "non-veg": 7, jain: 0, undecided: 3, confirmed: 20, invitations: 8, under2: 0, unanswered: 0 };

  it("counts the undecided as veg and keeps the organiser's kids and staff", () => {
    expect(suggestGuarantee(est, 0, { kids: 4, staff: 12 })).toEqual({ veg: 13, "non-veg": 7, jain: 0, kids: 4, staff: 12 });
  });

  it("rounds a buffer up line by line, and never rounds an exact figure past itself", () => {
    expect(suggestGuarantee(est, 10)).toEqual({ veg: 15, "non-veg": 8, jain: 0, kids: null, staff: null });
    expect(suggestGuarantee({ ...est, veg: 100, undecided: 0 }, 10).veg).toBe(110);
  });

  it("clamps a silly buffer", () => {
    expect(suggestGuarantee(est, 500).veg).toBe(20); // 13 × 1.5, rounded up
    expect(suggestGuarantee(est, -5).veg).toBe(13);
  });
});

describe("counts and columns", () => {
  it("reads and writes the stored columns", () => {
    const m = meal({ guaranteed_veg: 100, guaranteed_nonveg: 50, guaranteed_staff: 20 });
    expect(guaranteedOf(m)).toEqual({ veg: 100, "non-veg": 50, jain: null, kids: null, staff: 20 });
    expect(countColumns("actual", { veg: 98.6, "non-veg": -3, jain: null })).toEqual({
      actual_veg: 99,
      actual_nonveg: 0,
      actual_jain: null,
    });
  });

  it("totals only what was entered", () => {
    expect(totalOf(counts({}))).toBeNull();
    expect(totalOf(counts({ veg: 0 }))).toBe(0);
    expect(totalOf(counts({ veg: 10, staff: 5 }))).toBe(15);
  });
});

describe("plateVariance", () => {
  it("compares served with guaranteed, line by line and in total", () => {
    const v = plateVariance(meal({ guaranteed_veg: 100, guaranteed_nonveg: 50, actual_veg: 110, actual_nonveg: 45 }));
    expect(v.lines.veg).toMatchObject({ diff: 10, share: 0.1 });
    expect(v.lines["non-veg"]).toMatchObject({ diff: -5, share: -0.1 });
    expect(v.total).toMatchObject({ guaranteed: 150, actual: 155, diff: 5 });
  });

  it("says nothing when a side is missing or nothing was guaranteed", () => {
    const v = plateVariance(meal({ guaranteed_veg: 100, actual_jain: 5, guaranteed_kids: 0, actual_kids: 3 }));
    expect(v.lines.veg.diff).toBeNull();
    expect(v.lines.jain.diff).toBeNull();
    expect(v.lines.kids).toMatchObject({ diff: 3, share: null });
  });

  it("reads within 5% as on target", () => {
    expect(varianceTone(0.05)).toBe("success");
    expect(varianceTone(-0.06)).toBe("warning");
    expect(varianceTone(null)).toBe("muted");
  });
});

describe("costOf", () => {
  const plates = counts({ veg: 100, "non-veg": 50, kids: 10, staff: 20 });

  it("is nothing when the meal isn't priced or has no plates", () => {
    expect(costOf(plates, null)).toBeNull();
    expect(costOf(plates, rates({ pricing: "none", rate_veg: 500 }))).toBeNull();
    expect(costOf(counts({}), rates({ rate_veg: 500 }))).toBeNull();
  });

  it("prices each meal type at its own rate, and names a line with no rate", () => {
    expect(costOf(plates, rates({ rate_veg: 1000, rate_nonveg: 1200, rate_kids: 500 }))).toEqual({
      amount: 100 * 1000 + 50 * 1200 + 10 * 500,
      unpriced: ["staff"],
    });
  });

  it("prices every plate at one rate, kids and staff at their own when given", () => {
    expect(costOf(plates, rates({ pricing: "per_plate", rate_plate: 1000, rate_staff: 400 }))).toEqual({
      amount: 160 * 1000 + 20 * 400,
      unpriced: [],
    });
  });

  it("charges a package its amount, plus every plate past it", () => {
    const pkg = rates({ pricing: "package", package_amount: 150000, package_plates: 150, extra_plate_rate: 900 });
    expect(costOf(plates, pkg)).toEqual({ amount: 150000 + 30 * 900, unpriced: [] });
    expect(costOf(counts({ veg: 120 }), pkg)).toEqual({ amount: 150000, unpriced: [] });
  });
});

describe("cateringCost", () => {
  const m = meal({ guaranteed_veg: 100, actual_veg: 110 });
  const r = rates({ rate_veg: 1000 });

  it("bills the higher of guaranteed and served by default", () => {
    expect(cateringCost(m, r)).toMatchObject({ billedOn: "actual", billed: { amount: 110000 } });
    expect(cateringCost(meal({ guaranteed_veg: 100, actual_veg: 90 }), r)).toMatchObject({
      billedOn: "guaranteed",
      billed: { amount: 100000 },
    });
  });

  it("follows a fixed rule, and falls back to what's known", () => {
    expect(cateringCost(m, { ...r, bill_on: "guaranteed" }).billed?.amount).toBe(100000);
    expect(cateringCost(m, { ...r, bill_on: "actual" }).billed?.amount).toBe(110000);
    expect(cateringCost(meal({ guaranteed_veg: 100 }), r)).toMatchObject({ billedOn: "guaranteed", actual: null });
    expect(cateringCost(meal({ guaranteed_veg: 100 }), { ...r, bill_on: "actual" })).toMatchObject({ billedOn: null, billed: null });
  });
});

describe("naming and menus", () => {
  it("names a meal by its ceremony, and its label when it has one", () => {
    expect(mealTitle(meal(), "Wedding")).toBe("Wedding");
    expect(mealTitle(meal({ meal_label: " dinner " }), "Wedding")).toBe("Wedding · dinner");
  });

  it("groups dishes by course in serving order, unknown courses under other", () => {
    const item = (id: string, course: string, sort_order = 0): MenuItem => ({
      id,
      event_id: "e1",
      meal_id: "m1",
      course,
      name: id,
      diet: "veg",
      notes: null,
      sort_order,
    });
    const groups = menuByCourse([item("gulab jamun", "desserts"), item("paneer", "mains", 2), item("dal", "mains", 1), item("paan", "paan bar")]);
    expect(groups.map((g) => g.course)).toEqual(["mains", "desserts", "other"]);
    expect(groups[0].items.map((i) => i.name)).toEqual(["dal", "paneer"]);
  });
});
