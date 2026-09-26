// Chasing the guests who haven't replied.
//
// WhatsApp can't send in bulk, and the family wouldn't want it to: every
// reminder is opened in WhatsApp for a person to send. What this module
// decides is *who* is worth a nudge and what the nudge says:
//
//   * Only guests awaiting a reply (`pending`) are chased. A draft hasn't been
//     sent anything yet; confirmed and declined have answered.
//   * At most two reminders each, ever (the invitation-voice rule). After that
//     it's a phone call, not a third message.
//   * Not again within three days of the last one — nor within three days of
//     the invitation itself, which deserves the chance to be read first.
//
// Pure functions: no React, no network.

import type { Guest } from "./types";
import { rsvpStatus } from "./guests";

export const MAX_REMINDERS = 2;
export const REMINDER_GAP_DAYS = 3;

const DAY_MS = 86_400_000;

type ReminderFields = Pick<Guest, "rsvp_status"> &
  Partial<Pick<Guest, "invite_sent_at" | "last_reminded_at" | "reminder_count">>;

export type ReminderState =
  | { kind: "not-awaiting" }
  | { kind: "capped"; count: number; lastAt: string | null }
  | { kind: "resting"; count: number; lastAt: string | null; dueAt: string }
  | { kind: "due"; count: number; lastAt: string | null };

/** Where one guest stands on being reminded, at `now`. */
export function reminderState(g: ReminderFields, now: Date = new Date()): ReminderState {
  if (rsvpStatus(g) !== "pending") return { kind: "not-awaiting" };
  const count = Math.max(0, g.reminder_count || 0);
  const lastAt = g.last_reminded_at || null;
  if (count >= MAX_REMINDERS) return { kind: "capped", count, lastAt };

  // The clock runs from the last reminder, or else from the invitation. A
  // guest who went to pending before invite_sent_at existed has neither, and
  // has been waiting long enough by definition.
  const since = lastAt || g.invite_sent_at || null;
  if (since) {
    const dueMs = new Date(since).getTime() + REMINDER_GAP_DAYS * DAY_MS;
    if (Number.isFinite(dueMs) && now.getTime() < dueMs) {
      return { kind: "resting", count, lastAt, dueAt: new Date(dueMs).toISOString() };
    }
  }
  return { kind: "due", count, lastAt };
}

/** Whole days between an instant and `now`, never negative. */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS));
}

function agoWords(iso: string, now: Date) {
  const d = daysSince(iso, now);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

/** The short line under a pending guest's RSVP: "reminded once, 4 days ago". */
export function describeReminders(g: ReminderFields, now: Date = new Date()): string | null {
  if (rsvpStatus(g) !== "pending") return null;
  const count = Math.max(0, g.reminder_count || 0);
  if (count === 0) {
    return g.invite_sent_at ? `invited ${agoWords(g.invite_sent_at, now)}, not reminded yet` : "not reminded yet";
  }
  const times = count === 1 ? "once" : count === 2 ? "twice" : `${count} times`;
  const when = g.last_reminded_at ? `, ${agoWords(g.last_reminded_at, now)}` : "";
  return `reminded ${times}${when}${count >= MAX_REMINDERS ? " — call instead" : ""}`;
}

/**
 * "Sunday, 15 November" for a `YYYY-MM-DD` reply-by date. Assembled from its
 * parts rather than one locale call, whose punctuation varies between ICU
 * builds — this text goes out in a message, so it should be the same on
 * every phone the deck runs on.
 */
export function formatReplyBy(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  return `${part({ weekday: "long" })}, ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

/**
 * The reminder a family member sends on WhatsApp.
 *
 * Written to the invitation-voice rules: two or three sentences, acknowledges
 * they're busy, one call to action, the link on its own line so WhatsApp
 * previews it, one emoji, and "either answer helps" — a no is a fine reply.
 * Every optional part (the date line, the reply-by date, the sign-off) drops
 * out cleanly when it's missing.
 */
export function reminderMessage(opts: {
  name: string;
  link: string;
  /** "10–13 December 2026 · Kolkata" — the invitation's own date line. */
  dateLine?: string | null;
  /** `YYYY-MM-DD`. */
  replyBy?: string | null;
  /** "Subhadip & Sneha". */
  signOff?: string | null;
}): string {
  const occasion = opts.dateLine?.trim() ? `the wedding (${opts.dateLine.trim()})` : "the wedding";
  const ask = opts.replyBy
    ? `Could you let us know by ${formatReplyBy(opts.replyBy)}?`
    : "Could you let us know when you get a moment?";
  const lines = [
    `Hi ${opts.name.trim()}, a gentle reminder from us — we know how busy things get. 🙏`,
    "",
    `We'd love to know whether you can join us for ${occasion}. ${ask} Your personal link:`,
    opts.link,
    "",
    "Yes or no, either answer helps us plan.",
  ];
  if (opts.signOff?.trim()) lines.push(`— ${opts.signOff.trim()}`);
  return lines.join("\n");
}
