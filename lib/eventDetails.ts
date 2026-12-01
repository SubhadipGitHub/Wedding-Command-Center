// The "where and when" message a family member sends a guest on WhatsApp:
// every ceremony they're invited to, with its date, time, venue and a map
// link they can tap.
//
// Written to the invitation-voice rules: one emoji, plain labels a
// grandmother can read aloud ("Date:", "Venue:"), the map link on its own
// line so WhatsApp makes it tappable, and every optional part — a time not
// yet fixed, no dress code, no sign-off — dropping out cleanly.
//
// Dates and times are assembled from their parts rather than one locale
// call, whose punctuation varies between ICU builds: this text goes out in a
// message, so it should read the same from every phone the deck runs on.
//
// Pure functions: no React, no network.

import type { Guest, TimelineEvent } from "./types";
import { mapsUrl } from "./format";

export type EventDetailsFields = Pick<
  TimelineEvent,
  "event_id" | "name" | "event_date" | "start_time" | "end_time" | "venue_name" | "venue_address" | "venue_map_url" | "dress_code"
> &
  Partial<Pick<TimelineEvent, "sort_order">>;

/** "Thursday, 10 December 2026" for a `YYYY-MM-DD` ceremony date. */
export function formatEventDate(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  return `${part({ weekday: "long" })}, ${part({ day: "numeric" })} ${part({ month: "long" })} ${part({ year: "numeric" })}`;
}

/** "6:30 PM" for a Postgres `time` ("18:30" or "18:30:00"); null when unreadable. */
export function formatClock(time: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((time || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  if (h > 23) return null;
  const suffix = h < 12 ? "AM" : "PM";
  return `${h % 12 || 12}:${m[2]} ${suffix}`;
}

/** "6:30 PM – 10:00 PM", "6:30 PM onwards", or null when there's no start time. */
export function formatEventTime(start: string | null | undefined, end: string | null | undefined): string | null {
  const from = formatClock(start);
  if (!from) return null;
  const to = formatClock(end);
  return to ? `${from} – ${to}` : `${from} onwards`;
}

/**
 * Where "Map:" points. A pasted map link wins; otherwise a Google Maps search
 * for the address, prefixed with the venue's name so a hall in a busy street
 * resolves to the hall. A venue name alone isn't searched — "Dutta Bari" on
 * its own could land the guest anywhere.
 */
export function eventMapLink(ev: Pick<TimelineEvent, "venue_name" | "venue_address" | "venue_map_url">): string | null {
  const pasted = ev.venue_map_url?.trim();
  if (pasted) return /^https?:\/\//i.test(pasted) ? pasted : mapsUrl(pasted);
  const address = ev.venue_address?.trim();
  if (!address) return null;
  const name = ev.venue_name?.trim();
  return mapsUrl(name && !address.toLowerCase().includes(name.toLowerCase()) ? `${name}, ${address}` : address);
}

/** Earliest first: by date, then start time, then the planner's own order. Undated last. */
export function compareByWhen(a: EventDetailsFields, b: EventDetailsFields): number {
  return (
    (a.event_date || "9999").localeCompare(b.event_date || "9999") ||
    (a.start_time || "99").localeCompare(b.start_time || "99") ||
    (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
    a.name.localeCompare(b.name)
  );
}

/**
 * The ceremonies one guest is invited to, in the order they happen. A slug in
 * events_invited with no ceremony behind it (renamed, or deleted) is skipped
 * rather than sent as a bare id.
 */
export function guestEvents<E extends EventDetailsFields>(g: Pick<Guest, "events_invited">, events: E[]): E[] {
  const invited = new Set(g.events_invited || []);
  return events.filter((e) => invited.has(e.event_id)).sort(compareByWhen);
}

/** One ceremony's block: bold name, then whichever of its details are known. */
export function eventDetailsBlock(ev: EventDetailsFields): string[] {
  const lines = [`*${ev.name.trim()}*`];
  if (ev.event_date) lines.push(`Date: ${formatEventDate(ev.event_date)}`);
  const time = formatEventTime(ev.start_time, ev.end_time);
  if (time) lines.push(`Time: ${time}`);
  const venue = [ev.venue_name?.trim(), ev.venue_address?.trim()].filter(Boolean);
  // An address that already starts with the hall's name shouldn't say it twice.
  if (venue.length === 2 && venue[1]!.toLowerCase().startsWith(venue[0]!.toLowerCase())) venue.shift();
  if (venue.length) lines.push(`Venue: ${venue.join(", ")}`);
  const map = eventMapLink(ev);
  if (map) lines.push(`Map: ${map}`);
  if (ev.dress_code?.trim()) lines.push(`Dress code: ${ev.dress_code.trim()}`);
  return lines;
}

/**
 * The whole message. Null when there's nothing to send — a guest invited to
 * no ceremony gets no message rather than an empty greeting.
 */
export function eventDetailsMessage(opts: {
  name: string;
  events: EventDetailsFields[];
  /** "Subhadip & Sneha". */
  signOff?: string | null;
}): string | null {
  if (opts.events.length === 0) return null;
  const events = [...opts.events].sort(compareByWhen);
  const intro =
    events.length === 1
      ? `Here are the details for the ${events[0]!.name.trim()}:`
      : "Here are the details for the ceremonies you're invited to:";
  const lines = [`Hi ${opts.name.trim()}! 🙏 ${intro}`];
  for (const ev of events) lines.push("", ...eventDetailsBlock(ev));
  lines.push("", "We look forward to celebrating with you.");
  if (opts.signOff?.trim()) lines.push(`— ${opts.signOff.trim()}`);
  return lines.join("\n");
}
