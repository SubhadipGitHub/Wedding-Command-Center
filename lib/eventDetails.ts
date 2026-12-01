// The "where and when" message a family member sends a guest on WhatsApp:
// every ceremony they're invited to, with its date, time, venue and a map
// link they can tap.
//
// The built-in wording follows the invitation-voice rules: one emoji, plain
// labels a grandmother can read aloud ("Date:", "Venue:"), the map link on
// its own line so WhatsApp makes it tappable, and every optional part — a
// time not yet fixed, no dress code, no sign-off — dropping out cleanly. The
// family can rewrite it (DEFAULT_DETAILS_* below); a rewrite gets the same
// dropping-out, line by line, from fillTemplate.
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
  Partial<Pick<TimelineEvent, "sort_order" | "guest_note">>;

// ---- the wording, which the family can rewrite (Invitation → Messages,
// stored on events.details_message / details_item, migration 20261023).
// These defaults are what a wedding that never touches it sends.

export const DEFAULT_DETAILS_MESSAGE = [
  "Hi {{name}}! 🙏 Here are the details for {{ceremonies}}:",
  "",
  "{{events}}",
  "",
  "We look forward to celebrating with you.",
  "— {{couple}}",
].join("\n");

export const DEFAULT_DETAILS_ITEM = [
  "*{{event}}*",
  "Date: {{date}}",
  "Time: {{time}}",
  "Venue: {{venue}}",
  "Map: {{map}}",
  "Dress code: {{dress_code}}",
].join("\n");

/** What each box understands, for the editor's help text. */
export const DETAILS_MESSAGE_PLACEHOLDERS: { key: string; help: string }[] = [
  { key: "name", help: "the guest's name" },
  { key: "ceremonies", help: "their ceremonies by name — “Haldi, Sangeet and Reception”" },
  { key: "events", help: "every ceremony's block, written with the box below" },
  { key: "couple", help: "the couple's names from the Invitation tab" },
];

export const DETAILS_ITEM_PLACEHOLDERS: { key: string; help: string }[] = [
  { key: "event", help: "the ceremony's name" },
  { key: "date", help: "Thursday, 10 December 2026" },
  { key: "time", help: "6:30 PM – 10:00 PM" },
  { key: "venue", help: "venue name and address" },
  { key: "map", help: "the map link" },
  { key: "dress_code", help: "the dress code" },
  { key: "note", help: "the ceremony's note to guests" },
];

export type DetailsTemplate = { message?: string | null; item?: string | null };

/**
 * Fills `{{placeholders}}` from `vars`. A line whose placeholders all come
 * out empty is dropped — so "Time: {{time}}" disappears for a ceremony with
 * no time yet instead of going out as a bare "Time:". A placeholder `vars`
 * doesn't know (a typo) is left exactly as typed, so the preview shows it.
 * Runs of blank lines left behind collapse to one.
 */
export function fillTemplate(body: string, vars: Record<string, string>): string {
  const known = (key: string) => Object.prototype.hasOwnProperty.call(vars, key);
  const out: string[] = [];
  for (const line of body.replace(/\r\n?/g, "\n").split("\n")) {
    const keys = [...line.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).filter(known);
    if (keys.length > 0 && keys.every((k) => !vars[k]!.trim())) continue;
    out.push(line.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, k: string) => (known(k) ? vars[k]! : whole)));
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^(\s*\n)+/, "")
    .replace(/(\n\s*)+$/, "");
}

/** "Haldi", "Haldi and Reception", "Haldi, Sangeet and Reception". */
export function listNames(names: string[]): string {
  const n = names.map((s) => s.trim()).filter(Boolean);
  if (n.length <= 1) return n[0] || "";
  return `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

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

/** What one ceremony's placeholders fill in with; empty where it isn't known. */
export function eventDetailsVars(ev: EventDetailsFields): Record<string, string> {
  const venue = [ev.venue_name?.trim(), ev.venue_address?.trim()].filter(Boolean) as string[];
  // An address that already starts with the hall's name shouldn't say it twice.
  if (venue.length === 2 && venue[1]!.toLowerCase().startsWith(venue[0]!.toLowerCase())) venue.shift();
  return {
    event: ev.name.trim(),
    date: ev.event_date ? formatEventDate(ev.event_date) : "",
    time: formatEventTime(ev.start_time, ev.end_time) || "",
    venue: venue.join(", "),
    map: eventMapLink(ev) || "",
    dress_code: ev.dress_code?.trim() || "",
    note: ev.guest_note?.trim() || "",
  };
}

/** One ceremony's block, written with the family's template or the built-in one. */
export function eventDetailsBlock(ev: EventDetailsFields, itemTemplate?: string | null): string {
  return fillTemplate(itemTemplate?.trim() ? itemTemplate : DEFAULT_DETAILS_ITEM, eventDetailsVars(ev));
}

/**
 * The whole message. Null when there's nothing to send — a guest invited to
 * no ceremony gets no message rather than an empty greeting. A blank
 * template box means the built-in wording for that box.
 */
export function eventDetailsMessage(opts: {
  name: string;
  events: EventDetailsFields[];
  /** "Subhadip & Sneha". */
  signOff?: string | null;
  template?: DetailsTemplate | null;
}): string | null {
  if (opts.events.length === 0) return null;
  const events = [...opts.events].sort(compareByWhen);
  const message = opts.template?.message?.trim() ? opts.template.message : DEFAULT_DETAILS_MESSAGE;
  return fillTemplate(message, {
    name: opts.name.trim(),
    ceremonies: listNames(events.map((e) => e.name)),
    events: events.map((ev) => eventDetailsBlock(ev, opts.template?.item)).join("\n\n"),
    couple: opts.signOff?.trim() || "",
  });
}
