// Putting a phone's contacts next to the guest list and working out who's who.
//
// The hard part isn't the parsing, it's that a guest list and an address book
// name the same person differently. The guest list says "Priya"; the phone says
// "Priya Dps Rai". The guest list says "Alok Kumar"; the phone has both "Alok
// Kumar" and "Alok Kumar Oracle". So every suggestion carries a score and the
// reason it was made, and nothing is written until someone has agreed with it.
//
// The scores are ordinal, not probabilities — they exist to rank the shortlist
// and to decide which matches are safe to pre-select. Only a full-name match
// against exactly one contact is pre-selected; everything else starts at
// "skip", because the alternative is a 1,500-contact phone book defaulting to
// 1,500 new guests.

import { nameKey, type ImportContext, type ImportField, type ImportPlan, type PlannedRow } from "./bulkImport";
import type { PhoneContact } from "./vcard";

export type MatchReason =
  | "exact"
  | "contains"
  | "first-name"
  | "later-name"
  | "spelling"
  | "shared";

export type GuestSuggestion = {
  guestId: string;
  guestName: string;
  score: number;
  reason: MatchReason;
  /** The line shown under the suggestion, in the reader's words. */
  because: string;
};

/** What to do with one contact from the file. */
export type ContactChoice =
  | { kind: "skip" }
  | { kind: "add" }
  | { kind: "link"; guestId: string };

export type GuestLike = { id: string; name: string; contact?: string | null };

/** Fold accents, drop honorifics and punctuation — "Dr. Rina  Das" → "rina das". */
function normalise(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|dr|prof|shri|smt|sri)\b\.?/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Name-parts worth matching on. One-letter pieces are initials, not names. */
function parts(name: string) {
  return normalise(name).split(" ").filter((t) => t.length > 1);
}

/** Similarity from edit distance, 0–1. Used only to catch a misspelling, so
 *  the cheap iterative version is more than enough for names. */
function similarity(a: string, b: string) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = row;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/**
 * How well a guest's name fits a contact's, and why. Asymmetric on purpose:
 * the guest list is the shorter, more formal name, so a contact carrying extra
 * words ("Alok Kumar Oracle") still fits the guest "Alok Kumar", while a guest
 * with a surname the contact lacks does not fit nearly as well.
 */
export function scoreNames(guestName: string, contactName: string): { score: number; reason: MatchReason; because: string } | null {
  const g = normalise(guestName);
  const c = normalise(contactName);
  if (!g || !c) return null;
  if (g === c) return { score: 100, reason: "exact", because: "The name matches exactly." };

  const gp = parts(guestName);
  const cp = parts(contactName);
  const gset = new Set(gp);
  const cset = new Set(cp);
  const shared = gp.filter((t) => cset.has(t));

  if (gp.length >= 2 && gp.every((t) => cset.has(t))) {
    return { score: 92, reason: "contains", because: "Every part of the guest's name is here, plus a label." };
  }
  if (gp.length === 1 && cp.length > 0 && gp[0] === cp[0]) {
    return { score: 80, reason: "first-name", because: "Same first name, with something added after it." };
  }
  if (gp.length === 1 && cset.has(gp[0])) {
    return { score: 68, reason: "later-name", because: "The guest's name appears, but not first." };
  }

  const whole = similarity(g, c);
  if (whole >= 0.78) {
    return { score: Math.round(whole * 90), reason: "spelling", because: `Spelt slightly differently (${Math.round(whole * 100)}% alike).` };
  }
  if (gp.length >= 2 && shared.length > 0) {
    const rest = gp.filter((t) => !cset.has(t));
    const close = rest.some((r) => cp.some((t) => similarity(r, t) >= 0.85));
    return close
      ? { score: 64, reason: "shared", because: `Shares “${shared.join(" ")}”, and the rest is close.` }
      : { score: 52, reason: "shared", because: `Shares only “${shared.join(" ")}”.` };
  }
  if (gp.length === 1 && cp.some((t) => similarity(gp[0], t) >= 0.86)) {
    return { score: 58, reason: "spelling", because: "A near-spelling of one of these names." };
  }
  if (gset.size === 0) return null;
  return null;
}

/** The shortlist shown under one contact, best first. */
export function suggestGuests(contact: PhoneContact, guests: GuestLike[], limit = 5): GuestSuggestion[] {
  const hits: GuestSuggestion[] = [];
  guests.forEach((g) => {
    const s = scoreNames(g.name, contact.name);
    if (!s || s.score < 52) return;
    hits.push({ guestId: g.id, guestName: g.name, score: s.score, reason: s.reason, because: s.because });
  });
  hits.sort((a, b) => b.score - a.score || a.guestName.localeCompare(b.guestName));
  return hits.slice(0, limit);
}

/**
 * Safe to tick in advance *as far as this contact knows*: one guest, matched on
 * the whole name, clear of whatever came second.
 *
 * This is only half the question — see {@link confidentLinks}, which is what
 * the screen actually uses.
 */
export function isConfidentMatch(suggestions: GuestSuggestion[]) {
  if (suggestions.length === 0) return false;
  if (suggestions[0].score < 92) return false;
  return suggestions.length === 1 || suggestions[1].score < suggestions[0].score - 10;
}

/**
 * The matches worth ticking before anyone has looked: the ones where the
 * contact and the guest are each other's only good answer.
 *
 * Confidence has to run both ways, and a phone book is exactly where that
 * bites. A real export holds "Alok Kumar" and "Alok Kumar Oracle", "Mukul
 * Bansal" and "Mukul Bansal Bglr", one number each. Ask only "does this contact
 * point at a single guest" and both tick themselves, and the screen opens with
 * two contacts fighting over one guest — a conflict the reader didn't create
 * and has to clear before they can start. So a guest claimed by more than one
 * confident contact is left for them to decide, which is the one question only
 * they can answer: which of these two numbers does he answer.
 */
export function confidentLinks(contacts: PhoneContact[], guests: GuestLike[]): Map<number, ContactChoice> {
  const claims = new Map<string, number[]>();
  const best = new Map<number, string>();

  contacts.forEach((c) => {
    if (!preferredPhone(c)) return; // nothing to link
    const s = suggestGuests(c, guests);
    if (!isConfidentMatch(s)) return;
    const guestId = s[0].guestId;
    best.set(c.index, guestId);
    const existing = claims.get(guestId);
    if (existing) existing.push(c.index);
    else claims.set(guestId, [c.index]);
  });

  const picked = new Map<number, ContactChoice>();
  best.forEach((guestId, index) => {
    if ((claims.get(guestId) || []).length === 1) picked.set(index, { kind: "link", guestId });
  });
  return picked;
}

/** The number a contact is imported with: its first current one. A number the
 *  phone has marked superseded is only used when it's all there is. */
export function preferredPhone(contact: PhoneContact) {
  return contact.phones.find((p) => !p.superseded) || contact.phones[0] || null;
}

export type ContactPlanInput = {
  contacts: PhoneContact[];
  choices: Map<number, ContactChoice>;
  /** Set per contact when the reader picked a number other than the default. */
  phoneOverrides: Map<number, string>;
  guests: GuestLike[];
  fields: ImportField[];
  ctx: ImportContext;
};

/**
 * Turn the reader's per-contact decisions into the same {@link ImportPlan} a
 * CSV upload produces, so both go through one write path — and so the preview,
 * the progress count and the "some rows already went in" recovery all behave
 * identically no matter which door the data came through.
 */
export function buildContactPlan({ contacts, choices, phoneOverrides, guests }: ContactPlanInput): ImportPlan {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const guestByName = new Map<string, GuestLike>();
  guests.forEach((g) => {
    const key = nameKey(g.name);
    if (!guestByName.has(key)) guestByName.set(key, g);
  });

  // A guest can only take one number, and a name can only be added once.
  const claimedGuest = new Map<string, number>();
  const claimedName = new Map<string, number>();
  const planned: PlannedRow[] = [];

  contacts.forEach((contact) => {
    const choice = choices.get(contact.index);
    if (!choice || choice.kind === "skip") return;

    const phone = phoneOverrides.get(contact.index) || preferredPhone(contact)?.e164 || "";
    const line = contact.index + 1;

    if (choice.kind === "link") {
      const guest = byId.get(choice.guestId);
      if (!guest) {
        planned.push({
          line,
          name: contact.name,
          action: "skip",
          problems: ["That guest is no longer on the list — reload and pick again."],
          payload: {},
          changes: [],
        });
        return;
      }
      const already = claimedGuest.get(guest.id);
      if (already !== undefined) {
        planned.push({
          line,
          name: contact.name,
          action: "skip",
          problems: [`“${guest.name}” is already taking a number from contact ${already}. A guest holds one number.`],
          payload: {},
          changes: [],
        });
        return;
      }
      claimedGuest.set(guest.id, line);
      if (!phone) {
        planned.push({
          line,
          name: contact.name,
          action: "skip",
          problems: ["This contact has no number that can be dialled, so there's nothing to link."],
          payload: {},
          changes: [],
        });
        return;
      }
      const unchanged = (guest.contact || "") === phone;
      planned.push({
        line,
        name: guest.name,
        action: unchanged ? "unchanged" : "update",
        problems: [],
        payload: { contact: phone },
        targetId: guest.id,
        changes: unchanged ? [] : ["Phone"],
      });
      return;
    }

    // choice.kind === "add"
    const name = contact.name.trim();
    if (!name) {
      planned.push({
        line,
        name: "",
        action: "skip",
        problems: ["This contact has no name, and a guest needs one."],
        payload: {},
        changes: [],
      });
      return;
    }
    const key = nameKey(name);
    const existing = guestByName.get(key);
    if (existing) {
      planned.push({
        line,
        name,
        action: "skip",
        problems: [`“${existing.name}” is already on the guest list. Link this contact to them instead of adding them again.`],
        payload: {},
        changes: [],
      });
      return;
    }
    const twice = claimedName.get(key);
    if (twice !== undefined) {
      planned.push({
        line,
        name,
        action: "skip",
        problems: [`Contact ${twice} is also being added as “${name}”. Only one of them can be.`],
        payload: {},
        changes: [],
      });
      return;
    }
    claimedName.set(key, line);
    planned.push({
      line,
      name,
      action: "create",
      problems: [],
      payload: phone ? { name, contact: phone } : { name },
      changes: phone ? ["Phone"] : [],
    });
  });

  planned.sort((a, b) => a.line - b.line);
  return {
    ignoredHeaders: [],
    rows: planned,
    creates: planned.filter((r) => r.action === "create"),
    updates: planned.filter((r) => r.action === "update"),
    unchanged: planned.filter((r) => r.action === "unchanged"),
    skipped: planned.filter((r) => r.action === "skip"),
  };
}
