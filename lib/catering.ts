// Catering: what each ceremony's meal serves, how many plates were given to the
// caterer, how many were served, and what that costs.
//
// Three numbers per plate line, and only two are stored (migration 20261031):
//   estimated   worked out here from the guest list every time: confirmed
//               people at the ceremony, by meal preference. Never stored, so
//               it can't go stale.
//   guaranteed  what was given to the caterer (catering_meals.guaranteed_*).
//               Caterers bill on this, or on what was served if that's higher.
//   actual      what the caterer says was served (catering_meals.actual_*),
//               typed in after the meal.
//
// Kids aged 2 and under are never a plate anywhere in the deck (lib/guests),
// and an older child is already one of the adults, so the kids and staff lines
// can't be estimated: they're the organiser's own numbers.

import type { Guest } from "./types";
import { eventSeats, plateBucket, rsvpStatus } from "./guests";

// ---- the rows -----------------------------------------------------------------

export const PLATE_LINES = ["veg", "non-veg", "jain", "kids", "staff"] as const;
export type PlateLine = (typeof PLATE_LINES)[number];
export type PlateCounts = Record<PlateLine, number | null>;

export const PLATE_LINE_LABELS: Record<PlateLine, string> = {
  veg: "Veg",
  "non-veg": "Non-veg",
  jain: "Jain",
  kids: "Kids' plates",
  staff: "Staff & vendor meals",
};

/** The column suffix each line is stored under: `guaranteed_<suffix>`. */
const COLUMN: Record<PlateLine, string> = {
  veg: "veg",
  "non-veg": "nonveg",
  jain: "jain",
  kids: "kids",
  staff: "staff",
};

export type CateringMeal = {
  id: string;
  event_id: string;
  ceremony: string;
  meal_label: string;
  vendor_id: string | null;
  sort_order: number;
  buffer_pct: number;
  guaranteed_veg: number | null;
  guaranteed_nonveg: number | null;
  guaranteed_jain: number | null;
  guaranteed_kids: number | null;
  guaranteed_staff: number | null;
  actual_veg: number | null;
  actual_nonveg: number | null;
  actual_jain: number | null;
  actual_kids: number | null;
  actual_staff: number | null;
  guaranteed_at: string | null;
  actual_recorded_at: string | null;
  notes: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

export const MENU_DIETS = ["veg", "non-veg", "jain"] as const;
export type MenuDiet = (typeof MENU_DIETS)[number];

export type MenuItem = {
  id: string;
  event_id: string;
  meal_id: string;
  course: string;
  name: string;
  diet: MenuDiet;
  notes: string | null;
  sort_order: number;
  created_by?: string | null;
};

/** The courses a menu is grouped by, in serving order. Free text in the
    database, like a vendor's category; anything else sorts under "other". */
export const COURSES = [
  "welcome drinks",
  "starters",
  "live counters",
  "mains",
  "breads & rice",
  "desserts",
  "beverages",
  "other",
] as const;

export const PRICING_MODES = ["per_type", "per_plate", "package", "none"] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

export const PRICING_LABELS: Record<PricingMode, string> = {
  per_type: "A rate for each meal type",
  per_plate: "One rate a plate",
  package: "A package for a number of plates",
  none: "Not priced here",
};

export const BILL_ON = ["higher", "actual", "guaranteed"] as const;
export type BillOn = (typeof BILL_ON)[number];

export const BILL_ON_LABELS: Record<BillOn, string> = {
  higher: "Guaranteed or served, whichever is more",
  actual: "Plates served",
  guaranteed: "Plates guaranteed",
};

export type CateringRates = {
  meal_id: string;
  event_id: string;
  pricing: PricingMode;
  rate_veg: number | null;
  rate_nonveg: number | null;
  rate_jain: number | null;
  rate_kids: number | null;
  rate_staff: number | null;
  rate_plate: number | null;
  package_amount: number | null;
  package_plates: number | null;
  extra_plate_rate: number | null;
  bill_on: BillOn;
};

// ---- reading and writing the counts ---------------------------------------------

function countsOf(meal: CateringMeal, prefix: "guaranteed" | "actual"): PlateCounts {
  const row = meal as unknown as Record<string, number | null | undefined>;
  const out = {} as PlateCounts;
  PLATE_LINES.forEach((l) => {
    const v = row[`${prefix}_${COLUMN[l]}`];
    out[l] = v === null || v === undefined ? null : Number(v);
  });
  return out;
}

export const guaranteedOf = (meal: CateringMeal): PlateCounts => countsOf(meal, "guaranteed");
export const actualOf = (meal: CateringMeal): PlateCounts => countsOf(meal, "actual");

/** The columns to write for a set of counts: `{ guaranteed_veg: 120, … }`. */
export function countColumns(prefix: "guaranteed" | "actual", counts: Partial<PlateCounts>): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  PLATE_LINES.forEach((l) => {
    if (!(l in counts)) return;
    const v = counts[l];
    out[`${prefix}_${COLUMN[l]}`] = v === null || v === undefined || !Number.isFinite(v) ? null : Math.max(0, Math.round(v));
  });
  return out;
}

/** All lines added up, or null when nothing has been entered at all. */
export function totalOf(counts: Partial<PlateCounts>): number | null {
  let any = false;
  let n = 0;
  PLATE_LINES.forEach((l) => {
    const v = counts[l];
    if (v === null || v === undefined) return;
    any = true;
    n += v;
  });
  return any ? n : null;
}

export const emptyCounts = (): PlateCounts => ({ veg: null, "non-veg": null, jain: null, kids: null, staff: null });

// ---- the estimate ---------------------------------------------------------------

export type PlateEstimate = {
  veg: number;
  "non-veg": number;
  jain: number;
  /** Confirmed people who said "no preference", something else, or nothing. */
  undecided: number;
  /** Confirmed people at this ceremony, adults (every plate above). */
  confirmed: number;
  /** Invitations confirmed for this ceremony. */
  invitations: number;
  /** Kids aged 2 and under with them: shown, never a plate. */
  under2: number;
  /** People invited who haven't replied yet (a link not sent counts too): the
      most the confirmed count could still grow by. */
  unanswered: number;
};

/**
 * What the guest list says a ceremony will eat. Counts the same way as the
 * Guests tab's plate tiles: confirmed invitations, each one's people at this
 * ceremony (eventSeats), bucketed by its meal preference (plateBucket).
 */
export function estimatePlates(guests: Guest[], ceremony: string): PlateEstimate {
  const est: PlateEstimate = { veg: 0, "non-veg": 0, jain: 0, undecided: 0, confirmed: 0, invitations: 0, under2: 0, unanswered: 0 };
  guests.forEach((g) => {
    if (!(g.events_invited || []).includes(ceremony)) return;
    const seats = eventSeats(g, ceremony);
    const st = rsvpStatus(g);
    if (st === "pending" || st === "draft") {
      est.unanswered += seats.adults;
      return;
    }
    if (st !== "confirmed") return;
    est.invitations += 1;
    est.confirmed += seats.adults;
    est.under2 += seats.kids;
    const bucket = plateBucket(g.plate_preference);
    if (bucket === "veg" || bucket === "non-veg" || bucket === "jain") est[bucket] += seats.adults;
    else est.undecided += seats.adults;
  });
  return est;
}

/** The estimate as plate lines, the undecided shown on their own. */
export function estimateCounts(est: PlateEstimate): PlateCounts {
  return { veg: est.veg, "non-veg": est["non-veg"], jain: est.jain, kids: null, staff: null };
}

/**
 * A guarantee to start from: the estimate, with everyone undecided counted as
 * veg (the plate every guest can eat), plus a buffer rounded up line by line.
 * Kids and staff aren't in the guest list, so the organiser's own figures for
 * those are kept.
 */
export function suggestGuarantee(
  est: PlateEstimate,
  bufferPct: number,
  keep: { kids?: number | null; staff?: number | null } = {}
): PlateCounts {
  const pct = Math.min(Math.max(Number(bufferPct) || 0, 0), 50);
  const up = (n: number) => (n > 0 ? Math.ceil(n * (1 + pct / 100) - 1e-9) : 0);
  return {
    veg: up(est.veg + est.undecided),
    "non-veg": up(est["non-veg"]),
    jain: up(est.jain),
    kids: keep.kids ?? null,
    staff: keep.staff ?? null,
  };
}

// ---- guaranteed vs served -------------------------------------------------------

export type LineVariance = {
  guaranteed: number | null;
  actual: number | null;
  /** actual − guaranteed; null unless both are known. */
  diff: number | null;
  /** diff as a share of guaranteed (0.1 = 10% more served); null when that
      can't be said (either missing, or nothing guaranteed). */
  share: number | null;
};

function lineVariance(g: number | null, a: number | null): LineVariance {
  if (g === null || a === null) return { guaranteed: g, actual: a, diff: null, share: null };
  const diff = a - g;
  return { guaranteed: g, actual: a, diff, share: g > 0 ? diff / g : null };
}

export function plateVariance(meal: CateringMeal): { lines: Record<PlateLine, LineVariance>; total: LineVariance } {
  const g = guaranteedOf(meal);
  const a = actualOf(meal);
  const lines = {} as Record<PlateLine, LineVariance>;
  PLATE_LINES.forEach((l) => (lines[l] = lineVariance(g[l], a[l])));
  return { lines, total: lineVariance(totalOf(g), totalOf(a)) };
}

/** How a variance reads: within 5% either way is on target. */
export function varianceTone(share: number | null): "success" | "warning" | "muted" {
  if (share === null) return "muted";
  return Math.abs(share) <= 0.05 ? "success" : "warning";
}

// ---- cost -----------------------------------------------------------------------

const RATE: Record<PlateLine, keyof CateringRates> = {
  veg: "rate_veg",
  "non-veg": "rate_nonveg",
  jain: "rate_jain",
  kids: "rate_kids",
  staff: "rate_staff",
};

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

export type CostOf = {
  amount: number;
  /** Lines with plates but no rate to price them: the amount leaves them out. */
  unpriced: PlateLine[];
};

/**
 * What a set of plates costs under a meal's rates, or null when the meal isn't
 * priced, or there are no plates to price.
 *  - per_type: each line at its own rate.
 *  - per_plate: every plate at one rate; kids and staff at their own rate
 *    when one is given (caterers often charge those differently).
 *  - package: a flat amount covering a number of plates; every plate past
 *    that at the extra-plate rate.
 */
export function costOf(counts: PlateCounts, rates: CateringRates | null | undefined): CostOf | null {
  if (!rates || rates.pricing === "none") return null;
  const total = totalOf(counts);
  if (total === null) return null;
  const unpriced: PlateLine[] = [];
  if (rates.pricing === "package") {
    const amount = num(rates.package_amount);
    if (amount === null) return { amount: 0, unpriced: PLATE_LINES.filter((l) => (counts[l] || 0) > 0) };
    const extra = Math.max(0, total - (num(rates.package_plates) || 0));
    const extraRate = num(rates.extra_plate_rate);
    if (extra > 0 && extraRate === null) unpriced.push(...PLATE_LINES.filter((l) => (counts[l] || 0) > 0));
    return { amount: amount + extra * (extraRate || 0), unpriced };
  }
  let amount = 0;
  PLATE_LINES.forEach((l) => {
    const n = counts[l] || 0;
    if (n <= 0) return;
    const own = num(rates[RATE[l]]);
    const rate =
      rates.pricing === "per_type"
        ? own
        : (l === "kids" || l === "staff") && own !== null
          ? own
          : num(rates.rate_plate);
    if (rate === null) unpriced.push(l);
    else amount += n * rate;
  });
  return { amount, unpriced };
}

export type CateringCost = {
  guaranteed: CostOf | null;
  actual: CostOf | null;
  /** What the caterer bills, by the meal's bill_on rule. */
  billed: CostOf | null;
  billedOn: "guaranteed" | "actual" | null;
};

export function cateringCost(meal: CateringMeal, rates: CateringRates | null | undefined): CateringCost {
  const guaranteed = costOf(guaranteedOf(meal), rates);
  const actual = costOf(actualOf(meal), rates);
  const rule = rates?.bill_on || "higher";
  let billedOn: "guaranteed" | "actual" | null;
  if (rule === "guaranteed") billedOn = guaranteed ? "guaranteed" : null;
  else if (rule === "actual") billedOn = actual ? "actual" : null;
  else if (guaranteed && actual) billedOn = actual.amount > guaranteed.amount ? "actual" : "guaranteed";
  else billedOn = actual ? "actual" : guaranteed ? "guaranteed" : null;
  const billed = billedOn === "actual" ? actual : billedOn === "guaranteed" ? guaranteed : null;
  return { guaranteed, actual, billed, billedOn };
}

// ---- naming and order -----------------------------------------------------------

/** "Wedding", or "Wedding · dinner" when the ceremony has more than one meal. */
export function mealTitle(meal: Pick<CateringMeal, "meal_label">, ceremonyName: string): string {
  const label = (meal.meal_label || "").trim();
  return label ? `${ceremonyName} · ${label}` : ceremonyName;
}

/** A menu's dishes grouped by course, in serving order. */
export function menuByCourse(items: MenuItem[]): { course: string; items: MenuItem[] }[] {
  const order = (c: string) => {
    const i = (COURSES as readonly string[]).indexOf(c);
    return i === -1 ? COURSES.length - 1 : i;
  };
  const groups: Record<string, MenuItem[]> = {};
  items.forEach((it) => {
    const key = (COURSES as readonly string[]).includes(it.course) ? it.course : "other";
    (groups[key] ||= []).push(it);
  });
  return Object.entries(groups)
    .sort(([a], [b]) => order(a) - order(b))
    .map(([course, list]) => ({
      course,
      items: list.slice().sort((x, y) => x.sort_order - y.sort_order || x.name.localeCompare(y.name)),
    }));
}

/** How many dishes of each diet a menu has, for the meal card's summary. */
export function menuDietCounts(items: MenuItem[]): Record<MenuDiet, number> {
  const out: Record<MenuDiet, number> = { veg: 0, "non-veg": 0, jain: 0 };
  items.forEach((it) => (out[it.diet] = (out[it.diet] || 0) + 1));
  return out;
}
