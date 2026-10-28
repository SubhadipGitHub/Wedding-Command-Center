"use client";

import React, { useEffect, useState } from "react";
import { CalendarCheck, Car, HeartHandshake, Lock, MessageCircle, PenLine, Phone } from "lucide-react";
import { Modal } from "../../components/ui";
import { toWhatsAppDigits, whatsappUrl } from "../../../lib/format";
import { RIDE_STATUS_LABELS, type GuestRide } from "../../../lib/transport";

// The three things a guest comes to this page to do — reply, get a cab, ring
// somebody. The page itself carries only the one that matters most right now
// (QuickBar: "Reply", or "Book a cab" once they're coming) beside a "Call us"
// button; everything else lives in one sheet (ActionsSheet) that rises from
// the bottom on a phone and opens as a dialog on a tablet or laptop. On a
// phone the same two buttons follow the guest down the page (ActionBar).
//
// Every piece is optional. A wedding that hasn't set a contact has no Call us;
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

/** The one thing worth a button right now, beside "Call us". */
export function QuickBar({
  primary,
  replyHint,
  hasContacts,
  onOpenSheet,
}: {
  primary: PrimaryAction | null;
  /** "Please reply by Wednesday 25 November." — only while they haven't. */
  replyHint: string | null;
  hasContacts: boolean;
  onOpenSheet: () => void;
}) {
  if (!primary && !hasContacts && !replyHint) return null;
  const Icon = primary?.icon === "cab" ? Car : PenLine;

  // Nothing to press but "Call us" — the reply form is right below — so the
  // row is the reply-by line with a small Call us beside it.
  if (!primary) {
    return (
      <div className="invite-quickbar invite-quickbar--line" data-actionbar-hide>
        {replyHint && <p className="invite-quickbar-hint">{replyHint}</p>}
        {hasContacts && (
          <button type="button" className="invite-quick-help is-compact" onClick={onOpenSheet} aria-haspopup="dialog">
            <Phone size={16} aria-hidden /> Call us
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="invite-quickbar" data-actionbar-hide>
      <div className="invite-quickbar-row">
        {primary && (
          <button type="button" className="invite-quick-primary" onClick={primary.onClick}>
            <Icon size={18} aria-hidden /> {primary.label}
          </button>
        )}
        {hasContacts && (
          <button
            type="button"
            className={`invite-quick-help${primary ? "" : " is-alone"}`}
            onClick={onOpenSheet}
            aria-haspopup="dialog"
          >
            <Phone size={17} aria-hidden /> Call us
          </button>
        )}
      </div>
      {replyHint && <p className="invite-quickbar-hint">{replyHint}</p>}
    </div>
  );
}

/** "Please reply by 25 November." for the quick bar's line, or null. Without
 *  the weekday, so it fits beside Call us on a phone; the sheet has it in full. */
export function replyHintFor(state: ReplyState, replyBy: string | null): string | null {
  if (state !== "todo") return null;
  const by = replyBy ? formatReplyBy(replyBy, true) : null;
  if (!by) return "Let us know either way.";
  return replyByPassed(replyBy) ? "There's still time to reply." : `Please reply by ${by}.`;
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
  reply: ReplyState;
  replyBy: string | null;
  rsvpOpen: boolean;
  onReply: () => void;
  cab: CabCallOut | null;
  /** Who to offer here: everyone, or the cab people on Travel & cab. */
  contacts: Contact[];
  aboutCabs: boolean;
  guestName: string | null;
}) {
  const r = replyCopy(reply, replyBy, rsvpOpen);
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

// The phone's thumb-reach copy of the quick bar. Hidden whenever something
// marked `data-actionbar-hide` is on screen — the quick bar itself, or the
// form's own Send button — so it never doubles up with what the guest can
// already see. CSS keeps it off anything wider than a phone.
export function ActionBar({
  primary,
  hasContacts,
  onOpenSheet,
  suppressed,
  watchKey,
}: {
  primary: PrimaryAction | null;
  hasContacts: boolean;
  onOpenSheet: () => void;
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

  if (!primary && !hasContacts) return null;
  const shown = !covered && !suppressed;
  const Icon = primary?.icon === "cab" ? Car : PenLine;

  return (
    <div className={`invite-actionbar${shown ? " is-shown" : ""}`} aria-hidden={!shown}>
      {primary && (
        <button type="button" className="invite-actionbar-primary" onClick={primary.onClick} tabIndex={shown ? 0 : -1}>
          <Icon size={18} aria-hidden /> {primary.label}
        </button>
      )}
      {hasContacts && (
        <button
          type="button"
          className="invite-actionbar-icon"
          onClick={onOpenSheet}
          aria-label="Call us"
          aria-haspopup="dialog"
          tabIndex={shown ? 0 : -1}
        >
          <Phone size={19} aria-hidden />
          {!primary && <span>Call us</span>}
        </button>
      )}
    </div>
  );
}
