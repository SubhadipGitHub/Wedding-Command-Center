// The arrivals list a hotel works from.
//
// The list itself is built in Postgres — hotel_arrivals_list() in migration
// 20261002 — so the hotel's own link and the deck's Arrivals view read one
// definition. What's here is everything *around* it that both screens share:
// the row shapes, grouping by arrival day, the meal tally a kitchen wants, and
// whether the hotel has seen the latest version. Pure functions.

import { daysBetweenISO } from "./dates";
import { plateBucket } from "./guests";

export type ArrivalRoom = { room: string; people: number | null; first_night: string; last_night: string };
export type ArrivalMember = { name: string; people: number; meal: string | null; confirmed: boolean };
export type ArrivalParty = {
  name: string;
  check_in: string;
  /** The morning they leave: the last night + 1. */
  check_out: string;
  people: number;
  rooms: ArrivalRoom[];
  notes: string[];
  members: ArrivalMember[];
};
export type ArrivalsList = {
  parties: ArrivalParty[];
  totals: { parties: number; people: number; rooms: number };
  fingerprint: string;
};

/** What the hotel's link returns (`hotel_arrivals`). */
export type HotelArrivals = ArrivalsList & {
  hotel: string;
  wedding: string;
  date_line: string | null;
  generated_at: string;
};

/** What the deck's view returns (`admin_hotel_arrivals`). */
export type AdminHotelArrivals = ArrivalsList & {
  hotel_id: string;
  hotel: string;
  token: string;
  seen_at: string | null;
  seen_fingerprint: string | null;
};

export function nightsOf(p: Pick<ArrivalParty, "check_in" | "check_out">): number {
  return Math.max(0, daysBetweenISO(p.check_in, p.check_out));
}

export type ArrivalDay = { date: string; parties: ArrivalParty[]; people: number; rooms: number };

/** The list by the day people arrive, earliest first — how a front desk plans. */
export function groupByArrivalDay(parties: ArrivalParty[]): ArrivalDay[] {
  const days = new Map<string, ArrivalDay>();
  parties.forEach((p) => {
    const d = days.get(p.check_in) || { date: p.check_in, parties: [], people: 0, rooms: 0 };
    d.parties.push(p);
    d.people += p.people;
    d.rooms += p.rooms.length;
    days.set(p.check_in, d);
  });
  return Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Plates by preference, counted in people — the same buckets the Guests tab
 * uses, so "veg", "Vegetarian" and "pure veg" land together. Only the buckets
 * that have anyone in them, biggest first; "not said" last.
 */
export function mealTally(parties: ArrivalParty[]): { bucket: string; people: number }[] {
  const tally = new Map<string, number>();
  parties.forEach((p) =>
    p.members.forEach((m) => {
      const b = plateBucket(m.meal);
      tally.set(b, (tally.get(b) || 0) + (m.people || 1));
    })
  );
  return Array.from(tally.entries())
    .map(([bucket, people]) => ({ bucket, people }))
    .sort((a, b) => (a.bucket === "not said" ? 1 : b.bucket === "not said" ? -1 : b.people - a.people || a.bucket.localeCompare(b.bucket)));
}

export type SeenState = "never" | "current" | "changed";

/** Has the hotel opened the version of the list that's there now? */
export function seenState(a: Pick<AdminHotelArrivals, "seen_at" | "seen_fingerprint" | "fingerprint">): SeenState {
  if (!a.seen_at) return "never";
  return a.seen_fingerprint === a.fingerprint ? "current" : "changed";
}

/** "Thu, 10 Dec" for a `YYYY-MM-DD`. Assembled from parts so it reads the same on every device. */
export function formatStayDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  return `${part({ weekday: "short" })}, ${part({ day: "numeric" })} ${part({ month: "short" })}`;
}

/**
 * What the family sends the hotel with the link. To a front desk, not a guest:
 * plain and practical, and it says the one thing that matters about this link
 * — it keeps itself up to date, so there's no second list to reconcile.
 */
export function hotelLinkMessage(opts: { hotel: string; wedding: string; link: string }): string {
  return [
    `Hello ${opts.hotel} team,`,
    "",
    `Here is the list of everyone staying with you for the wedding (${opts.wedding.trim()}) — who is arriving, their rooms, nights and meal preferences:`,
    opts.link,
    "",
    "It updates by itself whenever we change a room, so please check this link rather than any earlier list. Thank you!",
  ].join("\n");
}
