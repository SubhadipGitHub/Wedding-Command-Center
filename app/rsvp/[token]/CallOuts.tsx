"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck, Car, HeartHandshake, Lock, MessageCircle, PenLine, Phone } from "lucide-react";
import { Modal } from "../../components/ui";
import { toWhatsAppDigits, whatsappUrl } from "../../../lib/format";
import { RIDE_STATUS_LABELS, type GuestRide } from "../../../lib/transport";

// The three things a guest comes to this page to do — reply, get a cab, ring
// somebody.
//
//   FloatingCall  a labelled Call button fixed in the bottom-left corner, on
//                 every screen and every step, so a question never means
//                 hunting for a number. One person: it dials them. Several:
//                 it opens the sheet.
//   ActionsSheet  the reply, the cab and everyone to ring, rising from the
//                 bottom on a phone and opening as a dialog on a wider screen.
//   QuickBar      under the hero, only when there's a next thing to press
//                 that isn't the form itself — "Book a cab", "See your cab".
//   ActionBar     the phone's thumb-reach copy of that one button.
//
// Every piece is optional. A wedding that hasn't set a contact has no Call;
// a guest who isn't coming, or a wedding with cabs switched off, has no cab.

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
  onOpen: () => void;
};

/** "2026-11-20" → "Friday 20 November". Midday, so no time zone moves the day. */
export function formatReplyBy(iso: string, short = false): string | null {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", short ? { day: "numeric", month: "long" } : { weekday: "long", day: "numeric", month: "long" });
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
        title: "We'd love to hear from you",
        sub: by ? (replyByPassed(replyBy) ? "There's still time to reply." : `Please reply by ${by}.`) : "Let us know either way.",
      };
    case "coming":
      return { title: "You're coming", sub: open ? "You can change your reply any time." : "Replies have closed." };
    case "declined":
      return { title: "You can't make it", sub: open ? "You can change your reply any time." : "Replies have closed." };
    case "closed":
      return { title: "Replies have closed", sub: "Please call us to let us know." };
  }
}

export type PrimaryAction = { label: string; icon: "reply" | "cab"; onClick: () => void };

/** The one thing worth a button right now, when it isn't the form below. */
export function QuickBar({ primary }: { primary: PrimaryAction | null }) {
  if (!primary) return null;
  const Icon = primary.icon === "cab" ? Car : PenLine;
  return (
    <div className="invite-quickbar" data-actionbar-hide>
      <button type="button" className="invite-quick-primary" onClick={primary.onClick}>
        <Icon size={18} aria-hidden /> {primary.label}
      </button>
    </div>
  );
}

/** "Please reply by Wednesday, 25 November." under the first question, or
 *  null once they've replied. */
export function replyHintFor(state: ReplyState, replyBy: string | null): string | null {
  if (state !== "todo") return null;
  const by = replyBy ? formatReplyBy(replyBy) : null;
  if (!by) return "Let us know either way.";
  return replyByPassed(replyBy) ? "There's still time to reply." : `Please reply by ${by}.`;
}

// Always in the same corner, opposite the music button, with a word as well
// as an icon — a phone glyph on its own is not something every guest reads
// as "press here to ring the family".
export function FloatingCall({
  contacts,
  onOpenSheet,
}: {
  /** Who to offer here: everyone, or the cab people on Travel & cab. */
  contacts: Contact[];
  onOpenSheet: () => void;
}) {
  if (contacts.length === 0) return null;
  if (contacts.length === 1) {
    const c = contacts[0];
    return (
      <a className="invite-call-fab" href={telHref(c.phone)} aria-label={`Call ${c.name}`}>
        <Phone size={18} aria-hidden /> Call {firstName(c.name)}
      </a>
    );
  }
  return (
    <button
      type="button"
      className="invite-call-fab"
      onClick={onOpenSheet}
      aria-haspopup="dialog"
      aria-label={`Call us — ${namesLine(contacts)}`}
    >
      <Phone size={18} aria-hidden /> Call us
    </button>
  );
}

// Everything, in one place: the reply, the cab, and the people to ring.
export function ActionsSheet({
  open,
  onClose,
  reply,
  replyBy,
  rsvpOpen,
  onReply,
  cab,
  contacts,
  aboutCabs,
  guestName,
}: {
  open: boolean;
  onClose: () => void;
  /** Null once replies are locked: the page is details only, so no reply section. */
  reply: ReplyState | null;
  replyBy: string | null;
  rsvpOpen: boolean;
  onReply: () => void;
  cab: CabCallOut | null;
  /** Who to offer here: everyone, or the cab people on Travel & cab. */
  contacts: Contact[];
  aboutCabs: boolean;
  guestName: string | null;
}) {
  const r = reply ? replyCopy(reply, replyBy, rsvpOpen) : null;
  const ReplyIcon = reply === "todo" ? PenLine : reply === "closed" ? Lock : CalendarCheck;
  const liveLabel = cab?.live ? RIDE_STATUS_LABELS[cab.live.status] : null;
  const replyButton =
    reply === "todo" ? "Reply now" : reply !== "closed" && rsvpOpen ? "See or change my reply" : reply !== "closed" ? "See my reply" : null;

  function then(fn: () => void) {
    onClose();
    // After the sheet has gone, so the scroll lands on the page, not under it.
    requestAnimationFrame(fn);
  }

  return (
    <Modal open={open} onClose={onClose} title="How can we help?" icon={HeartHandshake} maxWidth={480} className="invite-sheet">
      {r && (
        <div className="invite-sheet-section">
          <ReplyIcon size={20} aria-hidden className="invite-sheet-icon" />
          <div className="invite-sheet-text">
            <div className="invite-sheet-title">{r.title}</div>
            <div className="invite-sheet-sub">{r.sub}</div>
          </div>
          {replyButton && (
            <button type="button" className="invite-sheet-btn" onClick={() => then(onReply)}>
              {replyButton}
            </button>
          )}
        </div>
      )}

      {cab && (
        <div className="invite-sheet-section">
          <Car size={20} aria-hidden className="invite-sheet-icon" />
          <div className="invite-sheet-text">
            <div className="invite-sheet-title">
              {cab.live ? "Your cab" : "A cab from the station or airport"}
              {cab.live && <span className="invite-callout-live pulse-soft" aria-hidden />}
            </div>
            <div className="invite-sheet-sub">{liveLabel || cab.note || "We'll send a car to meet you."}</div>
          </div>
          <button type="button" className="invite-sheet-btn" onClick={() => then(cab.onOpen)}>
            {cab.live ? "See my cab" : "Book a cab"}
          </button>
        </div>
      )}

      {contacts.length > 0 && (
        <>
          <h3 className="invite-sheet-heading">{aboutCabs ? "About your cab, call" : "Call the family"}</h3>
          <ul className="invite-contacts" aria-label="Who you can call">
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
        </>
      )}
    </Modal>
  );
}

// The phone's thumb-reach copy of the main button. Hidden whenever something
// marked `data-actionbar-hide` is on screen — the quick bar itself, or the
// form's own Next and Send — so it never doubles up with what the guest can
// already see. CSS keeps it off anything wider than a phone. Calling is the
// floating button's job, not this bar's.
export function ActionBar({
  primary,
  suppressed,
  watchKey,
}: {
  primary: PrimaryAction | null;
  /** The scroll gate or the sheet is up — anything that should own the screen. */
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

  if (!primary) return null;
  const shown = !covered && !suppressed;
  const Icon = primary.icon === "cab" ? Car : PenLine;

  return (
    <div className={`invite-actionbar${shown ? " is-shown" : ""}`} aria-hidden={!shown}>
      <button type="button" className="invite-actionbar-primary" onClick={primary.onClick} tabIndex={shown ? 0 : -1}>
        <Icon size={18} aria-hidden /> {primary.label}
      </button>
    </div>
  );
}
