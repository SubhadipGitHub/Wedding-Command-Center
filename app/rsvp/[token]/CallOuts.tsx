"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck, Car, MessageCircle, Phone, PenLine, Lock } from "lucide-react";
import { toWhatsAppDigits, whatsappUrl } from "../../../lib/format";
import { RIDE_STATUS_LABELS, type GuestRide } from "../../../lib/transport";

// The three things a guest comes to this page to do — reply, get a cab, ring
// somebody — as large tiles straight under the hero, so none of them is found
// by scrolling past four ceremonies first. On a phone the most useful one also
// rides along at the bottom of the screen once the tiles have scrolled away.
//
// Every tile is optional. A wedding that hasn't set a contact has no call
// tile; a guest who isn't coming, or a wedding with cabs switched off, has no
// cab tile. The reply tile is always there, because there is always something
// to say about the reply.

export type ReplyState = "todo" | "coming" | "declined" | "closed";

export type Contact = {
  /** Who the guest will be talking to — "Sadananda Dutta". */
  name: string;
  phone: string;
  whatsapp: boolean;
  /** Answers about cars: the one the Travel & cab tab offers. */
  cabs: boolean;
};

/**
 * The people a guest can ring, from the invitation row. `contacts` is the
 * list from migration 20261005; on a database that only has 20261004 the
 * single contact and the cab-desk number stand in for it. An empty list is a
 * real answer (the family removed everyone) and never falls back.
 */
export function contactsFrom(inv: {
  contacts?: unknown;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_whatsapp?: boolean | null;
  transport_phone?: string | null;
} | null): Contact[] {
  if (!inv) return [];
  if (Array.isArray(inv.contacts)) {
    return inv.contacts
      .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
      .map((c) => ({
        name: String(c.name || "").trim(),
        phone: String(c.phone || "").trim(),
        whatsapp: c.whatsapp !== false,
        cabs: c.cabs === true,
      }))
      .filter((c) => c.name && c.phone);
  }
  const out: Contact[] = [];
  const main = inv.contact_phone?.trim();
  const cab = inv.transport_phone?.trim();
  if (main) {
    out.push({ name: inv.contact_name?.trim() || "us", phone: main, whatsapp: inv.contact_whatsapp !== false, cabs: !cab });
  }
  if (cab && cab !== main) out.push({ name: "the cab desk", phone: cab, whatsapp: true, cabs: true });
  return out;
}

function firstName(name: string) {
  return name.split(/\s+/)[0] || name;
}

/** "Sadananda, Subhadip or Uma". */
export function namesLine(contacts: Contact[]) {
  const names = contacts.map((c) => firstName(c.name));
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

export type CabCallOut = {
  live: GuestRide | null;
  /** The family's one line, e.g. "Airport and Howrah pickups, 10–13 Dec". */
  note: string | null;
  active: boolean;
  onOpen: () => void;
};

/** "2026-11-20" → "Friday 20 November". Midday, so no time zone moves the day. */
export function formatReplyBy(iso: string): string | null {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
}

function replyByPassed(iso: string | null): boolean {
  if (!iso) return false;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return iso < today;
}

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

export function hasWhatsApp(c: Contact) {
  return c.whatsapp && !!toWhatsAppDigits(c.phone);
}

/** A number laid out so it never splits across two lines. */
function phoneText(phone: string) {
  return phone.replace(/ /g, "\u00a0");
}

function waHref(phone: string, guestName: string | null) {
  const hello = guestName ? `Hi, it's ${guestName} — about the wedding.` : "Hi — about the wedding.";
  return whatsappUrl(toWhatsAppDigits(phone), hello);
}

function replyCopy(state: ReplyState, replyBy: string | null, open: boolean) {
  const by = replyBy ? formatReplyBy(replyBy) : null;
  switch (state) {
    case "todo":
      return {
        title: "Reply",
        sub: by ? (replyByPassed(replyBy) ? "There's still time — reply now" : `Please reply by ${by}`) : "Let us know either way",
      };
    case "coming":
      return { title: "You're coming", sub: open ? "See or change your reply" : "Your reply" };
    case "declined":
      return { title: "You can't make it", sub: open ? "Change your reply" : "Your reply" };
    case "closed":
      return { title: "Replies have closed", sub: "Call us to let us know" };
  }
}

export default function CallOuts({
  reply,
  replyBy,
  rsvpOpen,
  onReply,
  cab,
  contacts,
  aboutCabs,
  contactsOpen,
  onToggleContacts,
  guestName,
}: {
  reply: ReplyState;
  replyBy: string | null;
  rsvpOpen: boolean;
  onReply: () => void;
  cab: CabCallOut | null;
  /** Who to offer on this pane: everyone, or the cab people on Travel & cab. */
  contacts: Contact[];
  aboutCabs: boolean;
  contactsOpen: boolean;
  onToggleContacts: () => void;
  guestName: string | null;
}) {
  const r = replyCopy(reply, replyBy, rsvpOpen);
  const ReplyIcon = reply === "todo" ? PenLine : reply === "closed" ? Lock : CalendarCheck;
  const wantsReply = reply === "todo";
  const liveLabel = cab?.live ? RIDE_STATUS_LABELS[cab.live.status] : null;

  return (
    <nav className="invite-callouts" aria-label="What you can do here" data-actionbar-hide>
      <button
        type="button"
        className={`invite-callout${wantsReply ? " invite-callout--primary" : ""}`}
        onClick={onReply}
      >
        <ReplyIcon size={20} aria-hidden className="invite-callout-icon" />
        <span className="invite-callout-text">
          <span className="invite-callout-title">{r.title}</span>
          <span className="invite-callout-sub">{r.sub}</span>
        </span>
      </button>

      {cab && (
        <button
          type="button"
          className={`invite-callout${cab.active ? " is-active" : ""}`}
          onClick={cab.onOpen}
          aria-pressed={cab.active}
        >
          <Car size={20} aria-hidden className="invite-callout-icon" />
          <span className="invite-callout-text">
            <span className="invite-callout-title">
              {cab.live ? "Your cab" : "Book a cab"}
              {cab.live && <span className="invite-callout-live pulse-soft" aria-hidden />}
            </span>
            <span className="invite-callout-sub">{liveLabel || cab.note || "Station and airport pickups"}</span>
          </span>
        </button>
      )}

      {contacts.length === 1 && (
        // One person: the tile is their number, with WhatsApp beside it.
        <div className="invite-callout invite-callout--split">
          <a className="invite-callout-main" href={telHref(contacts[0].phone)}>
            <Phone size={20} aria-hidden className="invite-callout-icon" />
            <span className="invite-callout-text">
              <span className="invite-callout-title">Call {contacts[0].name}</span>
              <span className="invite-callout-sub">{phoneText(contacts[0].phone)}</span>
            </span>
          </a>
          {hasWhatsApp(contacts[0]) && (
            <a
              className="invite-callout-wa"
              href={waHref(contacts[0].phone, guestName)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Message ${contacts[0].name} on WhatsApp`}
              title="WhatsApp"
            >
              <MessageCircle size={20} aria-hidden />
            </a>
          )}
        </div>
      )}

      {contacts.length > 1 && (
        // Several: the tile names them and opens the list beneath the row.
        <button
          type="button"
          className={`invite-callout${contactsOpen ? " is-active" : ""}`}
          onClick={onToggleContacts}
          aria-expanded={contactsOpen}
          aria-controls="invite-contacts"
        >
          <Phone size={20} aria-hidden className="invite-callout-icon" />
          <span className="invite-callout-text">
            <span className="invite-callout-title">{aboutCabs ? "Call about your cab" : "Call the family"}</span>
            <span className="invite-callout-sub">{namesLine(contacts)}</span>
          </span>
        </button>
      )}

      {contacts.length > 1 && contactsOpen && (
        <ul className="invite-contacts" id="invite-contacts" aria-label="Who you can call">
          {contacts.map((c) => (
            <li key={`${c.name}|${c.phone}`} className="invite-contact">
              <span className="invite-contact-who">
                <span className="invite-contact-name">{c.name}</span>
                <span className="invite-contact-phone">
                  {phoneText(c.phone)}
                  {c.cabs && !aboutCabs && <span className="invite-contact-tag">Cabs &amp; travel</span>}
                </span>
              </span>
              <a className="invite-contact-call" href={telHref(c.phone)} aria-label={`Call ${c.name}`}>
                <Phone size={17} aria-hidden /> Call
              </a>
              {hasWhatsApp(c) && (
                <a
                  className="invite-contact-wa"
                  href={waHref(c.phone, guestName)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Message ${c.name} on WhatsApp`}
                  title="WhatsApp"
                >
                  <MessageCircle size={18} aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

// The phone's thumb-reach copy of the most useful tile. Hidden whenever
// something marked `data-actionbar-hide` is on screen — the tiles themselves,
// or the form's own Send button — so it never doubles up with what the guest
// can already see. CSS keeps it off anything wider than a phone.
export function ActionBar({
  primary,
  contacts,
  onShowContacts,
  guestName,
  suppressed,
  watchKey,
}: {
  primary: { label: string; icon: "reply" | "cab"; onClick: () => void } | null;
  contacts: Contact[];
  /** Several people to call: the phone button opens their list instead. */
  onShowContacts: () => void;
  guestName: string | null;
  /** The scroll gate is up, or anything else that should own the screen. */
  suppressed: boolean;
  /** Changes whenever the marked elements may have been swapped out. */
  watchKey: string;
}) {
  const [covered, setCovered] = useState(true);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const targets = Array.from(document.querySelectorAll("[data-actionbar-hide]"));
    if (targets.length === 0) {
      setCovered(false);
      return;
    }
    const visible = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target);
          else visible.delete(e.target);
        }
        setCovered(visible.size > 0);
      },
      { threshold: 0.15 }
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [watchKey]);

  const contact = contacts.length === 1 ? contacts[0] : null;
  if (!primary && contacts.length === 0) return null;
  const shown = !covered && !suppressed;
  const Icon = primary?.icon === "cab" ? Car : PenLine;

  return (
    <div className={`invite-actionbar${shown ? " is-shown" : ""}`} aria-hidden={!shown}>
      {primary && (
        <button type="button" className="invite-actionbar-primary" onClick={primary.onClick} tabIndex={shown ? 0 : -1}>
          <Icon size={18} aria-hidden /> {primary.label}
        </button>
      )}
      {contact ? (
        <>
          <a
            className="invite-actionbar-icon"
            href={telHref(contact.phone)}
            aria-label={`Call ${contact.name}`}
            tabIndex={shown ? 0 : -1}
          >
            <Phone size={19} aria-hidden />
            {!primary && <span>Call {contact.name}</span>}
          </a>
          {hasWhatsApp(contact) && (
            <a
              className="invite-actionbar-icon"
              href={waHref(contact.phone, guestName)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Message ${contact.name} on WhatsApp`}
              tabIndex={shown ? 0 : -1}
            >
              <MessageCircle size={19} aria-hidden />
            </a>
          )}
        </>
      ) : contacts.length > 1 ? (
        <button
          type="button"
          className="invite-actionbar-icon"
          onClick={onShowContacts}
          aria-label={`Call ${namesLine(contacts)}`}
          tabIndex={shown ? 0 : -1}
        >
          <Phone size={19} aria-hidden />
          {!primary && <span>Call the family</span>}
        </button>
      ) : null}
    </div>
  );
}
