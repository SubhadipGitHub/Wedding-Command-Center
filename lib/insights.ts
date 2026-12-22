// What the Overview tells you to go and do.
//
// The deck already alerts on things that *arrive* — an RSVP lands, a guest
// books a cab (app/components/useDeckAlerts.ts). This is the other half: the
// things that are quietly true and stay true. Five confirmed guests with no
// bed, a ceremony with no venue, twelve invitations nobody ever sent. None of
// those fire an event; they just sit there until somebody clicks through six
// tabs and notices.
//
// So every rule below is a plain function of the rows already loaded. No
// model, no network, no writes: a rule reads the data, decides whether it is
// open, and names the filtered list that answers it. The readiness score is
// the same set weighed up rather than a second calculation, which is the only
// way the number and the list can't contradict each other.

import { GuestFocus, rsvpStatus, plateBucket, seatsOf, roomsFor, eventSeats } from "./guests";
import type { GuestTotals } from "./guests";
import { addDaysISO, daysBetweenISO, todayISO } from "./dates";
import type { Guest, RoomBooking, TimelineEvent, Vendor } from "./types";
import type { MoneyFocus } from "./vendorMoney";

export type DeckTab =
  | "overview"
  | "tasks"
  | "calendar"
  | "rooms"
  | "events"
  | "guests"
  | "vendors"
  | "transport"
  | "sharing"
  | "profile"
  | "catering"
  | "recap";

export type InsightSeverity = "critical" | "warning" | "info";

/** Where the button on an insight takes you. */
export type InsightTarget =
  | { kind: "tab"; tab: DeckTab }
  | { kind: "guests"; focus: GuestFocus }
  /** The Vendors tab, narrowed to one of its Money tiles. */
  | { kind: "money"; focus: MoneyFocus }
  | { kind: "ceremony"; eventId: string };

export type Insight = {
  /** Stable across renders — the React key, and the tie-break in the sort. */
  id: string;
  severity: InsightSeverity;
  title: string;
  body: string;
  /** How much of the readiness score this one check is worth. */
  weight: number;
  /** False when there is nothing yet to judge — no vendors entered, so
      "a vendor has no cost" is not a failure. Excluded from the score's
      denominator, which is what stops a fresh project reading 0%. */
  applicable: boolean;
  /** False when the check passes. Kept in the array so the score has a
      denominator and so "nothing needs you" is a fact rather than an absence. */
  open: boolean;
  /** False for a check that says what is happening rather than what is
      filled in. A driver waiting to be unlocked needs answering now, but it
      is not the plan being incomplete — counting it would make an event with
      nothing in it but one stuck cab read "0% complete", which says nothing
      about the plan at all. Defaults to true. */
  scored?: boolean;
  actions: { label: string; target: InsightTarget }[];
};

const SEVERITY_ORDER: Record<InsightSeverity, number> = { critical: 0, warning: 1, info: 2 };

/** One row of the Overview's night-by-night demand table. */
export type NightDemand = {
  date: string;
  supply: number;
  demandRooms: number;
  demandParties: number;
  demandHeadcount: number;
  gap: number;
  eventsToday: string[];
};

export type InsightInput = {
  /** The whole guest list, not a ceremony slice — the Overview is the
      whole-wedding view. */
  guests: Guest[];
  totals: GuestTotals;
  bookings: RoomBooking[];
  vendors: Vendor[];
  /** Leaf ceremonies only: a guest is never invited to an umbrella event. */
  leafEvents: TimelineEvent[];
  nights: NightDemand[];
  roomsUnassigned: number;
  bookingsWithoutVendor: number;
  guestsNeedingParty: number;
  guestsOverInvited: number;
  payments: { totalCost: number; totalPaid: number };
  /** Null once the wedding has started, or while no ceremony has a date. */
  daysToGo: number | null;
  /** Null when the rides table could not be read at all — every transport
      rule then simply never applies. */
  rides: RideLike[] | null;
};

export type RideLike = {
  ride_id: string;
  status: string;
  override_status: string | null;
  driver_id: string | null;
  scheduled_time: string;
  accepted_at?: string | null;
  dispatch_mode?: string | null;
};

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const invites = (n: number) => `${n} ${n === 1 ? "invitation" : "invitations"}`;
const guestWord = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`;
const listNames = (rows: { name: string }[], max = 3): string => {
  const names = rows.slice(0, max).map((r) => r.name);
  const rest = rows.length - names.length;
  return rest > 0 ? `${names.join(", ")} and ${rest} more` : names.join(", ");
};

/** A ceremony's own label, falling back to its slug. */
const eventLabel = (e: TimelineEvent) => e.name || e.event_id;

/**
 * Every check, open or not, worst first.
 *
 * Sorted by severity, then by weight, then by id — all three so the list is
 * stable. It re-renders on every poll, and a list that reshuffles under the
 * cursor is unusable.
 */
export function buildInsights(input: InsightInput): Insight[] {
  const { totals, guests, bookings, vendors, leafEvents, nights, payments, daysToGo, rides } = input;
  const out: Insight[] = [];
  const add = (i: Insight) => out.push(i);

  const anyGuests = guests.length > 0;
  const anyCeremonies = leafEvents.length > 0;
  const urgent = daysToGo !== null && daysToGo <= 30;

  // ---- critical: the wedding does not work without these ------------------

  const shortNights = nights.filter((n) => n.gap < 0);
  const worstShort = shortNights.reduce((a, b) => (b.gap < a.gap ? b : a), shortNights[0]);
  add({
    id: "rooms-short",
    severity: "critical",
    title: shortNights.length
      ? `${shortNights.length === 1 ? "One night is" : `${shortNights.length} nights are`} short of rooms`
      : "Every night has rooms for the people who need them",
    body: shortNights.length
      ? `Worst is ${worstShort.date}, ${Math.abs(worstShort.gap)} ${Math.abs(worstShort.gap) === 1 ? "room" : "rooms"} short. ` +
        `Counted in whole rooms at ${totals.room.capacity} to a room, because a party never shares with another party.`
      : "Rooms booked cover the confirmed demand on every night of the window.",
    weight: 5,
    applicable: nights.length > 0,
    open: shortNights.length > 0,
    actions: [
      { label: "Open Rooms", target: { kind: "tab", tab: "rooms" } },
      { label: "See the nights", target: { kind: "tab", tab: "calendar" } },
    ],
  });

  add({
    id: "guests-without-a-bed",
    severity: "critical",
    title: totals.room.guestsPending > 0
      ? `${guestWord(totals.room.guestsPending)} asked for a room and haven't got one`
      : "Everyone who asked for a room has one",
    body: totals.room.guestsPending > 0
      ? `${people(totals.room.seatsPending)} across ${invites(totals.room.guestsPending)} — about ` +
        `${totals.room.roomsPending} ${totals.room.roomsPending === 1 ? "room" : "rooms"} still to find or assign.`
      : "Every confirmed guest who wanted a bed has been placed in one.",
    weight: 5,
    applicable: totals.room.guestsNeeded > 0,
    open: totals.room.guestsPending > 0,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "room-pending" } }],
  });

  const undated = leafEvents.filter((e) => !e.event_date);
  add({
    id: "ceremonies-undated",
    severity: "critical",
    title: undated.length
      ? `${undated.length === 1 ? "A ceremony has" : `${undated.length} ceremonies have`} no date`
      : "Every ceremony has a date",
    body: undated.length
      ? `${listNames(undated.map((e) => ({ name: eventLabel(e) })))} — without a date a ceremony drops out of the ` +
        `wedding window silently, so nobody invited to it is counted in room demand and it never appears on a night.`
      : "All of them sit on the calendar, so guest stays and room demand can be worked out.",
    weight: 5,
    applicable: anyCeremonies,
    open: undated.length > 0,
    actions: [{ label: "Open Events", target: { kind: "tab", tab: "events" } }],
  });

  // ---- warning: these cost money or goodwill ------------------------------

  const draft = totals.byStatus.draft || { guests: 0, seats: 0 };
  add({
    id: "invitations-unsent",
    severity: "warning",
    title: draft.guests > 0
      ? `${invites(draft.guests)} never went out`
      : "Every invitation has been sent",
    body: draft.guests > 0
      ? `${people(draft.seats)} who have not been handed their link yet. Nothing about them is real planning ` +
        `until they can reply — they are not in any RSVP number below.`
      : "Everyone on the list has their link.",
    weight: 4,
    applicable: anyGuests,
    open: draft.guests > 0,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "draft" } }],
  });

  const pending = totals.byStatus.pending || { guests: 0, seats: 0 };
  add({
    id: "replies-outstanding",
    severity: urgent ? "warning" : "info",
    title: pending.guests > 0
      ? `${invites(pending.guests)} still haven't replied`
      : "Everyone who was asked has replied",
    body: pending.guests > 0
      ? `${people(pending.seats)} unaccounted for` +
        (daysToGo !== null ? `, with ${daysToGo} ${daysToGo === 1 ? "day" : "days"} to go` : "") +
        `. Rooms and plates are sized from confirmed guests, so each of these is either a bed you haven't booked ` +
        `or a bed you'll pay for empty.`
      : "No invitation is outstanding.",
    weight: urgent ? 4 : 2,
    applicable: anyGuests,
    open: pending.guests > 0,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "pending" } }],
  });

  add({
    id: "stay-unanswered",
    severity: "warning",
    title: totals.room.guestsUnknown > 0
      ? `${guestWord(totals.room.guestsUnknown)} confirmed but haven't said if they need a bed`
      : "Every confirmed guest's stay is answered",
    body: totals.room.guestsUnknown > 0
      ? `Travelling in, coming, and the accommodation question is still blank — about ` +
        `${totals.room.roomsUnknown} ${totals.room.roomsUnknown === 1 ? "room" : "rooms"} that is neither demand nor not. ` +
        `They are left out of every count above until you set it.`
      : "Nothing is being left out of the room counts.",
    weight: 4,
    applicable: totals.byStatus.confirmed?.guests > 0,
    open: totals.room.guestsUnknown > 0,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "room-unknown" } }],
  });

  add({
    id: "over-invited",
    severity: "warning",
    title: input.guestsOverInvited > 0
      ? `${guestWord(input.guestsOverInvited)} replied with more people than planned for`
      : "Every reply fits the seats set aside",
    body: input.guestsOverInvited > 0
      ? `Rooms and plates are both sized from the invited count, not from the reply, so these are undercounted ` +
        `everywhere until the two agree. The Guests tab can raise them to what they answered in one go.`
      : "No reply came back larger than its invitation.",
    weight: 3,
    applicable: anyGuests,
    open: input.guestsOverInvited > 0,
    actions: [{ label: "Open Guests", target: { kind: "tab", tab: "guests" } }],
  });

  add({
    id: "parties-missing",
    severity: "warning",
    title: input.guestsNeedingParty > 0
      ? `${invites(input.guestsNeedingParty)} for more than one person have no party`
      : "Every multi-person invitation is a party",
    body: input.guestsNeedingParty > 0
      ? `A room is booked for a party, so until each of these is one its people can't be put in a room together. ` +
        `The Guests tab makes one per invitation, sized to its headcount.`
      : "Each can be placed in a room as a group.",
    weight: 3,
    applicable: anyGuests,
    open: input.guestsNeedingParty > 0,
    actions: [{ label: "Open Guests", target: { kind: "tab", tab: "guests" } }],
  });

  add({
    id: "bookings-unlinked",
    severity: "warning",
    title: input.bookingsWithoutVendor > 0
      ? `${input.bookingsWithoutVendor} room ${input.bookingsWithoutVendor === 1 ? "booking is" : "bookings are"} not linked to a vendor`
      : "Every room booking is linked to a vendor",
    body: input.bookingsWithoutVendor > 0
      ? `Costs are tracked on the vendor, so these ${input.bookingsWithoutVendor === 1 ? "is" : "are"} invisible to the ` +
        `money figures above — which means the total cost shown is lower than the real one.`
      : "Nothing is missing from the money totals.",
    weight: 3,
    applicable: bookings.length > 0,
    open: input.bookingsWithoutVendor > 0,
    actions: [{ label: "Open Vendors", target: { kind: "tab", tab: "vendors" } }],
  });

  const costless = vendors.filter((v) => !v.total_cost);
  add({
    id: "vendors-costless",
    severity: "warning",
    title: costless.length
      ? `${costless.length} ${costless.length === 1 ? "vendor has" : "vendors have"} no cost entered`
      : "Every vendor has a cost",
    body: costless.length
      ? `${listNames(costless)} — the total above is only as complete as this list, so it is currently an underestimate.`
      : "The money figures cover every vendor on the list.",
    weight: 2,
    applicable: vendors.length > 0,
    open: costless.length > 0,
    actions: [{ label: "Show them", target: { kind: "money", focus: "unpriced" } }],
  });

  const dated = leafEvents.filter((e) => !!e.event_date);
  const venueless = dated.filter((e) => !e.venue_name && !e.venue_address);
  add({
    id: "ceremonies-no-venue",
    severity: "warning",
    title: venueless.length
      ? `${venueless.length === 1 ? "A ceremony has" : `${venueless.length} ceremonies have`} no venue`
      : "Every ceremony has a venue",
    body: venueless.length
      ? `${listNames(venueless.map((e) => ({ name: eventLabel(e) })))} — guests see a blank address on their ` +
        `invitation, and an edit here reaches them immediately.`
      : "Guests can see where to go for all of them.",
    weight: 3,
    applicable: dated.length > 0,
    open: venueless.length > 0,
    actions: [{ label: "Open Events", target: { kind: "tab", tab: "events" } }],
  });

  const timeless = dated.filter((e) => !e.start_time);
  add({
    id: "ceremonies-no-time",
    severity: "info",
    title: timeless.length
      ? `${timeless.length === 1 ? "A ceremony has" : `${timeless.length} ceremonies have`} no start time`
      : "Every ceremony has a start time",
    body: timeless.length
      ? `${listNames(timeless.map((e) => ({ name: eventLabel(e) })))} — their invitation shows a date and no hour, ` +
        `which is the question guests ring up to ask.`
      : "Guests know when to arrive.",
    weight: 2,
    applicable: dated.length > 0,
    open: timeless.length > 0,
    actions: [{ label: "Open Events", target: { kind: "tab", tab: "events" } }],
  });

  // Vendors mostly want the balance inside the last fortnight, so the pace
  // only reads as behind once the wedding is genuinely close. Before that a
  // low percentage is normal and saying otherwise would be noise.
  const paidShare = payments.totalCost > 0 ? payments.totalPaid / payments.totalCost : 0;
  const behindOnPay = payments.totalCost > 0 && daysToGo !== null && daysToGo <= 30 && paidShare < 0.6;
  add({
    id: "payment-pace",
    severity: "warning",
    title: behindOnPay
      ? `Only ${Math.round(paidShare * 100)}% paid with ${daysToGo} ${daysToGo === 1 ? "day" : "days"} to go`
      : "Payments are keeping pace",
    body: behindOnPay
      ? `Most vendors want the balance inside the last fortnight, so the remaining amount is about to come due all ` +
        `at once. Worth checking which of them have a date on the balance.`
      : payments.totalCost > 0
        ? `${Math.round(paidShare * 100)}% of the total is paid.`
        : "No costs entered yet.",
    weight: 3,
    applicable: payments.totalCost > 0 && daysToGo !== null && daysToGo <= 30,
    open: behindOnPay,
    actions: [{ label: "Show what's due", target: { kind: "money", focus: "due" } }],
  });

  const notSaid = totals.meals["not said"] || { guests: 0, seats: 0 };
  add({
    id: "plates-unknown",
    severity: "warning",
    title: notSaid.guests > 0
      ? `${people(notSaid.seats)} confirmed with no meal preference`
      : "Every confirmed guest's meal is recorded",
    body: notSaid.guests > 0
      ? `Across ${invites(notSaid.guests)}. The caterer needs one number per kind of plate, and these are in none ` +
        `of them.`
      : "The caterer's counts add up to the confirmed headcount.",
    weight: 3,
    applicable: (totals.byStatus.confirmed?.guests || 0) > 0,
    open: notSaid.guests > 0,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "meal-not said" } }],
  });

  // ---- info: worth knowing, nothing broken --------------------------------

  const spareRooms = nights.length ? Math.min(...nights.map((n) => n.gap)) : 0;
  const forecastBites = totals.room.roomsForecast > 0 && totals.room.roomsForecast > Math.max(spareRooms, 0);
  add({
    id: "forecast-demand",
    severity: "info",
    title: forecastBites
      ? `${totals.room.roomsForecast} more ${totals.room.roomsForecast === 1 ? "room" : "rooms"} if the rest say yes`
      : "Outstanding replies would still fit",
    body: forecastBites
      ? `${people(totals.room.seatsForecast)} have asked for a room but not replied. The tightest night currently has ` +
        `${spareRooms > 0 ? `${spareRooms} spare` : "none spare"}, so this is the demand to book ahead of rather than react to.`
      : "The rooms already booked would absorb every outstanding request.",
    weight: 2,
    applicable: totals.room.guestsForecast > 0,
    open: forecastBites,
    actions: [{ label: "Show them", target: { kind: "guests", focus: "room-forecast" } }],
  });

  add({
    id: "rooms-empty",
    severity: "info",
    title: input.roomsUnassigned > 0
      ? `${input.roomsUnassigned} booked ${input.roomsUnassigned === 1 ? "room has" : "rooms have"} nobody in them`
      : "Every booked room has somebody in it",
    body: input.roomsUnassigned > 0
      ? `Paid for and unassigned. Either somebody should be in them, or the booking is bigger than it needs to be.`
      : "Nothing is being paid for empty.",
    weight: 2,
    applicable: bookings.length > 0,
    open: input.roomsUnassigned > 0,
    actions: [{ label: "Open Rooms", target: { kind: "tab", tab: "rooms" } }],
  });

  const noContact = guests.filter((g) => !g.contact || !g.contact.trim());
  add({
    id: "guests-no-contact",
    severity: "info",
    title: noContact.length
      ? `${guestWord(noContact.length)} have no phone number`
      : "Every guest has a phone number",
    body: noContact.length
      ? `${listNames(noContact)} — no way to send their invitation link or ring them on the day. A phone's contact ` +
        `export can fill these in from the Guests tab.`
      : "Everyone can be sent their link and reached on the day.",
    weight: 2,
    applicable: anyGuests,
    open: noContact.length > 0,
    actions: [{ label: "Open Guests", target: { kind: "tab", tab: "guests" } }],
  });

  // Transport rules only exist where the rides table could be read. A project
  // without the transport migrations has nothing to be behind on.
  if (rides) {
    // A ride booked by hand is waiting on the family's choice of car, not on
    // dispatch, and is never cancelled by the queue sweep.
    const undispatched = rides.filter((r) => r.status === "PENDING_DISPATCH" && r.dispatch_mode !== "MANUAL");
    add({
      id: "rides-undispatched",
      severity: "warning",
      title: undispatched.length
        ? `${undispatched.length} cab ${undispatched.length === 1 ? "request has" : "requests have"} no driver`
        : "Every cab request has a driver",
      body: undispatched.length
        ? `Nobody free was found when the guest asked. They are waiting on a car, and a request left in the queue is ` +
          `cancelled after 24 hours.`
        : "Nothing is sitting in the dispatch queue.",
      weight: 4,
      applicable: rides.length > 0,
      scored: false,
      open: undispatched.length > 0,
      actions: [{ label: "Open Transport", target: { kind: "tab", tab: "transport" } }],
    });

    const overrides = rides.filter((r) => r.override_status === "PENDING");
    add({
      id: "rides-override",
      severity: "critical",
      title: overrides.length
        ? `${overrides.length} ${overrides.length === 1 ? "driver is" : "drivers are"} waiting to be unlocked`
        : "No driver is waiting on you",
      body: overrides.length
        ? `They can't start or finish where they are, so somebody is standing still until this is answered.`
        : "Every trip can start and finish on its own.",
      weight: 5,
      applicable: rides.length > 0,
      scored: false,
      open: overrides.length > 0,
      actions: [{ label: "Open Transport", target: { kind: "tab", tab: "transport" } }],
    });

    const unaccepted = rides.filter((r) => r.status === "SCHEDULED" && r.driver_id && !r.accepted_at);
    add({
      id: "rides-unaccepted",
      severity: "warning",
      title: unaccepted.length
        ? `${unaccepted.length} assigned ${unaccepted.length === 1 ? "trip hasn't" : "trips haven't"} been accepted`
        : "Every assigned trip is accepted",
      body: unaccepted.length
        ? `The driver has it and hasn't confirmed. Worth a call before the pickup rather than after it.`
        : "Every driver has confirmed the trips they hold.",
      weight: 3,
      applicable: rides.length > 0,
      scored: false,
      open: unaccepted.length > 0,
      actions: [{ label: "Open Transport", target: { kind: "tab", tab: "transport" } }],
    });
  }

  return out.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      b.weight - a.weight ||
      a.id.localeCompare(b.id)
  );
}

export type Readiness = {
  /** Null while nothing is set up enough to judge. */
  score: number | null;
  open: number;
  checked: number;
};

/**
 * How much of the plan is done, from the checks that apply.
 *
 * Weighted rather than a count, so a night short of rooms moves the number
 * more than a missing start time. Checks that can't yet be judged are left
 * out of the denominator entirely, and so are the ones marked unscored —
 * otherwise an event with nothing set up but one stuck cab reads 0%, which
 * says nothing about the plan at all.
 */
export function readinessScore(all: Insight[]): Readiness {
  const applicable = all.filter((i) => i.applicable && i.scored !== false);
  const denom = applicable.reduce((n, i) => n + i.weight, 0);
  const missed = applicable.filter((i) => i.open).reduce((n, i) => n + i.weight, 0);
  return {
    score: denom > 0 ? Math.round(100 * (1 - missed / denom)) : null,
    open: applicable.filter((i) => i.open).length,
    checked: applicable.length,
  };
}

// ---- per-ceremony breakdown ----------------------------------------------

export type CeremonyRow = {
  eventId: string;
  name: string;
  date: string | null;
  invitations: number;
  invited: number;
  confirmed: number;
  pending: number;
  declined: number;
  /** Still draft — nobody has been handed their link. Without this column
      confirmed + awaiting + declined mysteriously falls short of invited. */
  notSent: number;
  roomsNeeded: number;
  platesUnknown: number;
  /** Kids (2 and under) invited to this ceremony: shown, never counted. */
  kids: number;
};

/**
 * One row per ceremony, in people.
 *
 * A guest invited to three ceremonies counts in all three — these are
 * attendance at each, not slices of one total, so the column does not add up
 * to the guest list and is not meant to. Rooms are rounded up per invitation
 * for the same reason they are everywhere else.
 */
export function ceremonyMatrix(guests: Guest[], leafEvents: TimelineEvent[], capacity: number): CeremonyRow[] {
  return leafEvents.map((e) => {
    const going = guests.filter((g) => (g.events_invited || []).includes(e.event_id));
    // People at *this* ceremony: a guest may bring fewer to the haldi than
    // to the wedding (guests.event_counts). Adults only, as everywhere.
    const at = (g: Guest) => eventSeats(g, e.event_id).adults;
    const sum = (rows: Guest[]) => rows.reduce((n, g) => n + at(g), 0);
    const confirmed = going.filter((g) => rsvpStatus(g) === "confirmed");
    const wantRoom = confirmed.filter((g) => g.accommodation_needed === true);
    return {
      eventId: e.event_id,
      name: eventLabel(e),
      date: e.event_date,
      invitations: going.length,
      invited: sum(going),
      confirmed: sum(confirmed),
      pending: sum(going.filter((g) => rsvpStatus(g) === "pending")),
      declined: sum(going.filter((g) => rsvpStatus(g) === "declined")),
      notSent: sum(going.filter((g) => rsvpStatus(g) === "draft")),
      // A room is for the stay, so it is sized from the whole invitation.
      roomsNeeded: wantRoom.reduce((n, g) => n + roomsFor(seatsOf(g), capacity), 0),
      platesUnknown: sum(confirmed.filter((g) => plateBucket(g.plate_preference) === "not said")),
      kids: going.reduce((n, g) => n + eventSeats(g, e.event_id).kids, 0),
    };
  });
}

// ---- how fast replies are coming in --------------------------------------

export type VelocityPoint = { date: string; replies: number; cumulative: number };

/**
 * Round gridline values covering 0..max.
 *
 * A scale that reads 0, 11, 21, 32, 42 makes the reader do arithmetic to
 * place a point. Steps come from the 1/2/5 family — no 2.5, because every
 * scale here counts whole people and a 2.5 step rounds to labels like
 * 0, 3, 5, 8, 10, which is no better than where we started. The top tick is
 * returned as the axis maximum so the line never runs past the last
 * gridline.
 */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / Math.max(target, 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((c) => c >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let t = 0, guard = 0; t < max + step && guard < 40; t += step, guard++) out.push(Math.round(t));
  return out;
}

/** Not enough replies to say anything about a rate. */
export type VelocityTooEarly = { tooEarly: true; replyDays: number; outstanding: number };

export type VelocityTrend = {
      tooEarly: false;
      points: VelocityPoint[];
      /** Replies per day over the trailing window. */
      rate: number;
      outstanding: number;
      /** How many of the outstanding are likely to reply before the day, on
          that rate. Capped at the number actually outstanding. */
      projected: number;
      /** Outstanding minus projected — the ones who look like they never will. */
      unlikely: number;
      /** Null when there is no wedding date to count down to. */
      chaseBy: string | null;
    };

export type Velocity = VelocityTooEarly | VelocityTrend;

/**
 * Replies per day, and what the trailing rate implies.
 *
 * The projection is deliberately timid. Fewer than three days with a reply on
 * them is not a trend, it is three points — and a confident line drawn through
 * those would be worse than no line at all, because somebody would plan
 * against it. So that case says so and draws nothing.
 */
export function rsvpVelocity(
  guests: Guest[],
  opts: { today?: string; weddingStart?: string | null; window?: number } = {}
): Velocity {
  const today = opts.today || todayISO();
  const window = opts.window ?? 14;
  const outstanding = guests.filter((g) => rsvpStatus(g) === "pending").length;

  const byDay: Record<string, number> = {};
  guests.forEach((g) => {
    if (!g.rsvp_submitted_at) return;
    const d = g.rsvp_submitted_at.slice(0, 10);
    if (!d) return;
    byDay[d] = (byDay[d] || 0) + 1;
  });
  const days = Object.keys(byDay).sort();
  if (days.length < 3) return { tooEarly: true, replyDays: days.length, outstanding };

  // Every day from the first reply to today, so a gap reads as a gap rather
  // than closing up and flattering the rate.
  const points: VelocityPoint[] = [];
  let running = 0;
  const first = days[0];
  const last = today >= days[days.length - 1] ? today : days[days.length - 1];
  for (let d = first, guard = 0; d <= last && guard < 400; d = addDaysISO(d, 1), guard++) {
    running += byDay[d] || 0;
    points.push({ date: d, replies: byDay[d] || 0, cumulative: running });
  }

  const tail = points.slice(-window);
  const spanDays = Math.max(tail.length, 1);
  const rate = tail.reduce((n, p) => n + p.replies, 0) / spanDays;

  const daysLeft = opts.weddingStart ? Math.max(daysBetweenISO(today, opts.weddingStart), 0) : null;
  const projected = daysLeft === null ? 0 : Math.min(Math.round(rate * daysLeft), outstanding);
  return {
    tooEarly: false,
    points,
    rate,
    outstanding,
    projected,
    unlikely: Math.max(outstanding - projected, 0),
    // Two weeks before the first ceremony: past that, a yes is too late to
    // book a room against.
    chaseBy: opts.weddingStart ? addDaysISO(opts.weddingStart, -14) : null,
  };
}

// ---- money, read a few more ways -----------------------------------------

export type MoneyDerived = {
  paidShare: number | null;
  perHead: number | null;
  perRoomNight: number | null;
  roomNights: number;
};

/**
 * The same totals per unit.
 *
 * Every figure is null rather than zero when its divisor is missing: a cost
 * per head of zero reads as "cheap" when it means "nobody has confirmed yet".
 */
export function moneyDerived(input: {
  totalCost: number;
  totalPaid: number;
  confirmedAttending: number;
  bookings: RoomBooking[];
  vendors: Vendor[];
}): MoneyDerived {
  const { totalCost, totalPaid, confirmedAttending, bookings, vendors } = input;
  const roomNights = bookings.reduce((n, b) => {
    const nights = Math.max(daysBetweenISO(b.start_date, b.end_date), 0) + 1;
    return n + nights * (b.rooms_booked || 0);
  }, 0);
  const stayCost = vendors
    .filter((v) => v.category === "accommodation")
    .reduce((n, v) => n + (v.total_cost || 0), 0);
  return {
    paidShare: totalCost > 0 ? totalPaid / totalCost : null,
    perHead: confirmedAttending > 0 && totalCost > 0 ? totalCost / confirmedAttending : null,
    perRoomNight: roomNights > 0 && stayCost > 0 ? stayCost / roomNights : null,
    roomNights,
  };
}
