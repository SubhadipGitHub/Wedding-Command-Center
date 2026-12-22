// The wedding, looked back on: who was asked and who came, what each meal
// served against what the caterer was told, the stay, the cars, the work, and
// (for those who see money) what it all cost.
//
// Built from what the deck already counts: computeGuestTotals, ceremonyMatrix,
// paymentTotals and lib/catering. An owner or admin can save it (migration
// 20261031: event_recaps, and event_recap_money for the money half) so that
// clearing guests' details afterwards doesn't rewrite it. A saved copy carries
// `version`; a later shape must still read an older one.

import type { Guest } from "./types";
import type { GuestTotals } from "./guests";
import type { CeremonyRow } from "./insights";
import type { PaymentTotals } from "./vendorMoney";
import type { CsvCell } from "./csv";
import {
  actualOf,
  cateringCost,
  estimatePlates,
  guaranteedOf,
  mealTitle,
  totalOf,
  type CateringMeal,
  type CateringRates,
  type CostOf,
  type PlateCounts,
  type PlateEstimate,
  type PricingMode,
} from "./catering";

export const RECAP_VERSION = 1;

export type RecapMeal = {
  id: string;
  title: string;
  /** The meal's own name ("dinner"); blank when the ceremony has one meal. */
  label: string;
  estimated: PlateEstimate;
  guaranteed: PlateCounts;
  actual: PlateCounts;
  guaranteedTotal: number | null;
  actualTotal: number | null;
  /** actual − guaranteed, in plates, when both are known. */
  diff: number | null;
  share: number | null;
};

export type RecapCeremony = {
  slug: string;
  name: string;
  date: string | null;
  invited: number;
  confirmed: number;
  declined: number;
  /** Never replied, or never sent their link. */
  unanswered: number;
  /** Kids aged 2 and under: shown, never counted. */
  kids: number;
  meals: RecapMeal[];
};

export type Tally = { invitations: number; people: number };

export type RecapStats = {
  version: number;
  wedding: { name: string; date: string | null };
  guests: {
    invited: Tally;
    confirmed: Tally;
    declined: Tally;
    pending: Tally;
    notSent: Tally;
    kidsUnder2: number;
    /** Confirmed people who travelled in (out of station). */
    travelledIn: number;
    /** Share of invitations that were sent and got an answer; null when none were sent. */
    replyRate: number | null;
  };
  ceremonies: RecapCeremony[];
  plates: {
    meals: number;
    /** Meals with a served count recorded. */
    recorded: number;
    /** The guest list's estimate, over the meals planned. */
    estimated: number;
    guaranteed: number | null;
    actual: number | null;
    diff: number | null;
    share: number | null;
  };
  stay: { hotels: number; bookings: number; roomsBooked: number; roomNights: number; peopleHoused: number };
  /** Null when transport isn't set up, or isn't readable by this member. */
  transport: { completed: number; cancelled: number; other: number; peopleMoved: number } | null;
  tasks: { done: number; skipped: number; open: number; total: number };
};

export type RecapCateringCost = {
  id: string;
  title: string;
  pricing: PricingMode;
  guaranteed: CostOf | null;
  actual: CostOf | null;
  billed: CostOf | null;
  billedOn: "guaranteed" | "actual" | null;
};

export type RecapMoney = {
  version: number;
  totalCost: number;
  totalPaid: number;
  remaining: number;
  byCategory: Record<string, { cost: number; paid: number }>;
  /** Total cost per confirmed person; null when either is missing. */
  perHead: number | null;
  catering: {
    meals: RecapCateringCost[];
    /** What the priced meals bill, added up; null when none are priced. */
    billed: number | null;
    guaranteed: number | null;
    /** The billed catering, per plate served; null without both. */
    perPlate: number | null;
  };
};

export type RecapInput = {
  wedding: { name: string; date: string | null };
  guests: Guest[];
  /** computeGuestTotals over the whole wedding (no ceremony scope). */
  totals: GuestTotals;
  /** ceremonyMatrix over the leaf ceremonies, in the order to show them. */
  ceremonies: CeremonyRow[];
  meals: CateringMeal[];
  stay: { hotels: number; bookings: number; roomsBooked: number; roomNights: number };
  rides: { status: string; party_size?: number | null }[] | null;
  tasks: { status: string }[];
  /** Only for a member who sees money; leave it out otherwise. */
  money?: { totals: PaymentTotals; perHead: number | null; rates: Record<string, CateringRates> } | null;
};

const tally = (t: { guests: number; seats: number } | undefined): Tally => ({
  invitations: t?.guests || 0,
  people: t?.seats || 0,
});

function sumOrNull(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

export function buildRecap(input: RecapInput): { stats: RecapStats; money: RecapMoney | null } {
  const { totals, guests } = input;
  const nameOf: Record<string, string> = {};
  input.ceremonies.forEach((c) => (nameOf[c.eventId] = c.name));

  // Meals in their ceremony's order, then their own.
  const mealsOf: Record<string, CateringMeal[]> = {};
  input.meals.forEach((m) => (mealsOf[m.ceremony] ||= []).push(m));
  Object.values(mealsOf).forEach((list) =>
    list.sort((a, b) => a.sort_order - b.sort_order || a.meal_label.localeCompare(b.meal_label))
  );

  const recapMeal = (m: CateringMeal): RecapMeal => {
    const guaranteed = guaranteedOf(m);
    const actual = actualOf(m);
    const guaranteedTotal = totalOf(guaranteed);
    const actualTotal = totalOf(actual);
    const diff = guaranteedTotal !== null && actualTotal !== null ? actualTotal - guaranteedTotal : null;
    return {
      id: m.id,
      title: mealTitle(m, nameOf[m.ceremony] || m.ceremony),
      label: (m.meal_label || "").trim(),
      estimated: estimatePlates(guests, m.ceremony),
      guaranteed,
      actual,
      guaranteedTotal,
      actualTotal,
      diff,
      share: diff !== null && guaranteedTotal ? diff / guaranteedTotal : null,
    };
  };

  const ceremonies: RecapCeremony[] = input.ceremonies.map((c) => ({
    slug: c.eventId,
    name: c.name,
    date: c.date,
    invited: c.invited,
    confirmed: c.confirmed,
    declined: c.declined,
    unanswered: c.pending + c.notSent,
    kids: c.kids,
    meals: (mealsOf[c.eventId] || []).map(recapMeal),
  }));
  const allMeals = ceremonies.flatMap((c) => c.meals);

  // Plates added up only over meals where both sides are known, so a meal
  // nobody recorded doesn't read as "200 fewer served".
  const both = allMeals.filter((m) => m.guaranteedTotal !== null && m.actualTotal !== null);
  const pairedG = sumOrNull(both.map((m) => m.guaranteedTotal));
  const pairedA = sumOrNull(both.map((m) => m.actualTotal));
  const platesDiff = pairedG !== null && pairedA !== null ? pairedA - pairedG : null;

  const sent = (totals.byStatus.pending?.guests || 0) + (totals.byStatus.confirmed?.guests || 0) + (totals.byStatus.declined?.guests || 0);
  const replied = (totals.byStatus.confirmed?.guests || 0) + (totals.byStatus.declined?.guests || 0);
  const travelledIn = guests
    .filter((g) => g.rsvp_status === "confirmed" && g.out_of_station)
    .reduce((n, g) => n + (g.invited_count || 1), 0);

  let transport: RecapStats["transport"] = null;
  if (input.rides && input.rides.length > 0) {
    transport = { completed: 0, cancelled: 0, other: 0, peopleMoved: 0 };
    for (const r of input.rides) {
      if (r.status === "COMPLETED") {
        transport.completed += 1;
        transport.peopleMoved += Math.max(Number(r.party_size) || 0, 0);
      } else if (r.status === "CANCELLED") transport.cancelled += 1;
      else transport.other += 1;
    }
  }

  const tasks = { done: 0, skipped: 0, open: 0, total: input.tasks.length };
  input.tasks.forEach((t) => {
    if (t.status === "done") tasks.done += 1;
    else if (t.status === "skipped") tasks.skipped += 1;
    else tasks.open += 1;
  });

  const stats: RecapStats = {
    version: RECAP_VERSION,
    wedding: input.wedding,
    guests: {
      invited: { invitations: totals.count, people: totals.totalInvited },
      confirmed: tally(totals.byStatus.confirmed),
      declined: tally(totals.byStatus.declined),
      pending: tally(totals.byStatus.pending),
      notSent: tally(totals.byStatus.draft),
      kidsUnder2: totals.totalKids,
      travelledIn,
      replyRate: sent > 0 ? replied / sent : null,
    },
    ceremonies,
    plates: {
      meals: allMeals.length,
      recorded: allMeals.filter((m) => m.actualTotal !== null).length,
      estimated: allMeals.reduce((n, m) => n + m.estimated.confirmed, 0),
      guaranteed: sumOrNull(allMeals.map((m) => m.guaranteedTotal)),
      actual: sumOrNull(allMeals.map((m) => m.actualTotal)),
      diff: platesDiff,
      share: platesDiff !== null && pairedG ? platesDiff / pairedG : null,
    },
    stay: { ...input.stay, peopleHoused: totals.room.seatsPlaced },
    transport,
    tasks,
  };

  if (!input.money) return { stats, money: null };

  const { totals: pay, perHead, rates } = input.money;
  const byId: Record<string, CateringMeal> = {};
  input.meals.forEach((m) => (byId[m.id] = m));
  const cateringMeals: RecapCateringCost[] = allMeals
    .filter((m) => rates[m.id] && rates[m.id].pricing !== "none")
    .map((m) => {
      const c = cateringCost(byId[m.id], rates[m.id]);
      return { id: m.id, title: m.title, pricing: rates[m.id].pricing, ...c };
    });
  const billed = sumOrNull(cateringMeals.map((c) => (c.billed ? c.billed.amount : null)));
  const guaranteedCost = sumOrNull(cateringMeals.map((c) => (c.guaranteed ? c.guaranteed.amount : null)));
  // Per plate over the meals whose bill came from what was served.
  const servedBilled = cateringMeals.filter((c) => c.billed && allMeals.find((m) => m.id === c.id)?.actualTotal);
  const servedPlates = servedBilled.reduce((n, c) => n + (allMeals.find((m) => m.id === c.id)?.actualTotal || 0), 0);
  const servedAmount = servedBilled.reduce((n, c) => n + (c.billed?.amount || 0), 0);

  const money: RecapMoney = {
    version: RECAP_VERSION,
    totalCost: pay.totalCost,
    totalPaid: pay.totalPaid,
    remaining: pay.remaining,
    byCategory: pay.byCategory,
    perHead,
    catering: {
      meals: cateringMeals,
      billed,
      guaranteed: guaranteedCost,
      perPlate: servedPlates > 0 ? servedAmount / servedPlates : null,
    },
  };
  return { stats, money };
}

/** Whether the wedding is over: the day after its last ceremony, or after
    the wedding date when no ceremony has a date. */
export function weddingIsOver(dates: (string | null | undefined)[], weddingDate: string | null, today: string): boolean {
  const known = dates.filter((d): d is string => !!d).map((d) => d.slice(0, 10));
  const last = known.length ? known.sort()[known.length - 1] : weddingDate ? weddingDate.slice(0, 10) : null;
  return !!last && today > last;
}

/** The recap as a CSV table (header first): one row per meal, or per
    ceremony when it had none. The billed column only with money. */
export function recapCsvRows(stats: RecapStats, money: RecapMoney | null): CsvCell[][] {
  const header: CsvCell[] = ["Ceremony", "Date", "Invited", "Confirmed", "Declined", "No reply", "Meal", "Plates estimated", "Plates guaranteed", "Plates served", "Difference"];
  if (money) header.push("Catering billed (INR)");
  const rows: CsvCell[][] = [header];
  stats.ceremonies.forEach((c) => {
    const base: CsvCell[] = [c.name, c.date, c.invited, c.confirmed, c.declined, c.unanswered];
    if (c.meals.length === 0) {
      rows.push([...base, null, null, null, null, null, ...(money ? [null] : [])]);
      return;
    }
    c.meals.forEach((m) => {
      const cost = money?.catering.meals.find((x) => x.id === m.id);
      rows.push([
        ...base,
        m.title,
        m.estimated.confirmed,
        m.guaranteedTotal,
        m.actualTotal,
        m.diff,
        ...(money ? [cost?.billed ? Math.round(cost.billed.amount) : null] : []),
      ]);
    });
  });
  return rows;
}
