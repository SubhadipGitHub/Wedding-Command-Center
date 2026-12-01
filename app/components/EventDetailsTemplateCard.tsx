"use client";

// Invitation → Messages → Event details message: the wording of the "where
// and when" message that Events → Send and the guest row's "Send event
// details on WhatsApp" open (lib/eventDetails.ts).
//
// Two boxes, because the message has a part that repeats: the message itself
// (greeting, sign-off, and {{events}} where the ceremonies go) and the block
// written once for each ceremony. Stored on the wedding's own row
// (events.details_message / details_item, migration 20261023), so the whole
// family sends the same wording. A box saved as the built-in wording is
// stored as null, so it keeps following the app's default if that improves.
//
// Writing to events is owner/admin only (events_update policy) — the same
// people who edit the rest of the invitation's wording. Everyone else sees
// the wording and its preview, read-only.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MapPin, RotateCcw, Save } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../../lib/ui";
import { canAdmin, describeAccessError, type EventRole } from "../../lib/eventAccess";
import {
  DEFAULT_DETAILS_ITEM,
  DEFAULT_DETAILS_MESSAGE,
  DETAILS_ITEM_PLACEHOLDERS,
  DETAILS_MESSAGE_PLACEHOLDERS,
  eventDetailsMessage,
  guestEvents,
  type EventDetailsFields,
  type GuestStay,
} from "../../lib/eventDetails";
import type { Guest, TimelineEvent } from "../../lib/types";
import { SectionHeader } from "./ui";

const MESSAGE_MAX = 2000;
const ITEM_MAX = 1000;

// What the preview shows before there's a ceremony to show it with.
const SAMPLE_CEREMONY: EventDetailsFields = {
  event_id: "sample",
  name: "Reception",
  event_date: "2026-12-12",
  start_time: "19:30",
  end_time: "23:00",
  venue_name: "The Grand",
  venue_address: "Chowringhee, Kolkata",
  venue_map_url: "https://maps.app.goo.gl/…",
  dress_code: "Indo-western",
  guest_note: null,
};

const SAMPLE_STAY: GuestStay = {
  hotel: "Hotel Elgin",
  location: "Park Street, Kolkata",
  rooms: ["204"],
  firstNight: "2026-12-10",
  lastNight: "2026-12-12",
};

export default function EventDetailsTemplateCard({
  eventId,
  role,
  saved,
  guests,
  ceremonies,
  signOff,
  staysFor,
  onSaved,
}: {
  eventId: string;
  role: EventRole | null;
  /** What's stored now; null boxes are the built-in wording. */
  saved: { message: string | null; item: string | null; missing: boolean };
  guests: Guest[];
  ceremonies: TimelineEvent[];
  signOff: string | null;
  /** Where a guest is staying (lib/eventDetails guestStays). */
  staysFor?: (g: Guest) => GuestStay[];
  onSaved: (message: string | null, item: string | null) => void;
}) {
  const editable = canAdmin(role) && !saved.missing;
  const [message, setMessage] = useState(saved.message || DEFAULT_DETAILS_MESSAGE);
  const [item, setItem] = useState(saved.item || DEFAULT_DETAILS_ITEM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const itemRef = useRef<HTMLTextAreaElement>(null);

  // Follow a reload (another wedding picked, or the first load landing).
  useEffect(() => {
    setMessage(saved.message || DEFAULT_DETAILS_MESSAGE);
    setItem(saved.item || DEFAULT_DETAILS_ITEM);
  }, [saved.message, saved.item]);

  // The built-in wording is stored as null, so these compare like for like.
  const toStored = (v: string, builtIn: string) => (v.trim() === "" || v.trim() === builtIn ? null : v.trim());
  const nextMessage = toStored(message, DEFAULT_DETAILS_MESSAGE);
  const nextItem = toStored(item, DEFAULT_DETAILS_ITEM);
  const dirty = nextMessage !== (saved.message?.trim() || null) || nextItem !== (saved.item?.trim() || null);
  const isBuiltIn = message.trim() === DEFAULT_DETAILS_MESSAGE && item.trim() === DEFAULT_DETAILS_ITEM;

  // Preview with a real guest who's invited somewhere — one with a room if
  // there is one, so the stay section shows — else a sample with a room.
  const preview = useMemo(() => {
    const invited = guests.filter((x) => guestEvents(x, ceremonies).length > 0);
    const g = invited.find((x) => (staysFor?.(x) || []).length > 0) || invited[0];
    const events: EventDetailsFields[] = g ? guestEvents(g, ceremonies) : ceremonies.length ? ceremonies.slice(0, 2) : [SAMPLE_CEREMONY];
    const stays = g ? staysFor?.(g) || [] : [SAMPLE_STAY];
    return {
      name: g?.name || "Arnab",
      text: eventDetailsMessage({ name: g?.name || "Arnab", events, signOff, template: { message, item }, stays }) || "",
    };
  }, [guests, ceremonies, signOff, message, item, staysFor]);

  // Puts a placeholder where the cursor is, or at the end.
  function insert(which: "message" | "item", key: string) {
    const el = which === "message" ? messageRef.current : itemRef.current;
    const value = which === "message" ? message : item;
    const set = which === "message" ? setMessage : setItem;
    const token = `{{${key}}}`;
    const at = el && document.activeElement === el ? el.selectionStart : value.length;
    const end = el && document.activeElement === el ? el.selectionEnd : value.length;
    set(value.slice(0, at) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    const { error: err } = await supabase
      .from("events")
      .update({ details_message: nextMessage, details_item: nextItem })
      .eq("id", eventId);
    setSaving(false);
    if (err) {
      setError(describeAccessError(err.message, role));
      return;
    }
    onSaved(nextMessage, nextItem);
    setNotice("Saved — every Send uses this wording from now on.");
    window.setTimeout(() => setNotice(null), 3500);
  }

  const area: React.CSSProperties = {
    ...input,
    width: "100%",
    resize: "vertical",
    lineHeight: 1.55,
    fontFamily: "var(--font-body)",
  };

  const chips = (which: "message" | "item", list: { key: string; help: string }[]) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
      {list.map((p) => (
        <button
          key={p.key}
          type="button"
          className="chip-toggle btn-anim"
          disabled={!editable}
          onClick={() => insert(which, p.key)}
          title={`Insert {{${p.key}}} — ${p.help}`}
          aria-label={`Insert {{${p.key}}}: ${p.help}`}
          style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}
        >
          {`{{${p.key}}}`}
        </button>
      ))}
    </div>
  );

  const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, display: "block", marginBottom: 6 };
  const hint: React.CSSProperties = { fontSize: 12, color: "var(--color-text-muted)", lineHeight: 1.5, marginTop: 6 };

  return (
    <div style={{ ...card, marginBottom: 20 }}>
      <SectionHeader
        icon={MapPin}
        title="Event details message"
        help="What Events → Send and the guest row's “Send event details on WhatsApp” open: the date, time, venue and map link of each ceremony the guest is invited to, and where they're staying if they have a room."
      />

      {saved.missing ? (
        <div role="note" style={{ ...hint, marginTop: 12, padding: "8px 10px", borderRadius: "var(--radius-sm)", background: "var(--color-warning-bg)", color: "var(--color-warning-fg)" }}>
          Run migration <code>20261023_event_details_message.sql</code> to change this wording. Until then the built-in
          wording below is what goes out.
        </div>
      ) : (
        !editable && (
          <div style={{ ...hint, marginTop: 12 }}>Only the owner and admins can change this wording.</div>
        )
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 18, marginTop: 14 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div>
            <label htmlFor="details-message" style={label}>
              The message
            </label>
            <textarea
              id="details-message"
              ref={messageRef}
              style={{ ...area, minHeight: 150 }}
              value={message}
              maxLength={MESSAGE_MAX}
              readOnly={!editable}
              onChange={(e) => setMessage(e.target.value)}
            />
            {chips("message", DETAILS_MESSAGE_PLACEHOLDERS)}
          </div>
          <div>
            <label htmlFor="details-item" style={label}>
              Each ceremony
            </label>
            <textarea
              id="details-item"
              ref={itemRef}
              style={{ ...area, minHeight: 150 }}
              value={item}
              maxLength={ITEM_MAX}
              readOnly={!editable}
              onChange={(e) => setItem(e.target.value)}
            />
            {chips("item", DETAILS_ITEM_PLACEHOLDERS)}
            <div style={hint}>
              Written once for every ceremony and placed where <code>{"{{events}}"}</code> sits above, earliest first. A line
              whose placeholders are all empty is left out — “Time: {"{{time}}"}” disappears for a ceremony with no time yet.
              Use <code>*bold*</code> for WhatsApp bold.
            </div>
            <div style={hint}>
              A guest with a room also gets their hotel, room, check-in and check-out where <code>{"{{stay}}"}</code>{" "}
              sits — or straight after the ceremonies if the message doesn&apos;t mention it.
            </div>
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--color-text-muted)" }}>
            What {preview.name} will get
          </span>
          <pre
            style={{
              margin: "8px 0 0",
              background: "var(--color-accent-light)",
              borderRadius: "var(--radius-md)",
              padding: "12px 14px",
              fontFamily: "var(--font-body)",
              fontSize: 13.5,
              lineHeight: 1.55,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              color: "var(--color-text)",
            }}
          >
            {preview.text}
          </pre>
        </div>
      </div>

      {error && (
        <div role="alert" style={{ ...hint, color: "var(--color-danger-fg)" }}>
          {error}
        </div>
      )}
      {notice && (
        <div role="status" style={{ ...hint, color: "var(--color-success-fg)" }}>
          {notice}
        </div>
      )}

      {editable && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <button type="button" className="btn-anim" style={btn} onClick={save} disabled={saving || !dirty}>
            {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
            {saving ? "Saving…" : "Save wording"}
          </button>
          <button
            type="button"
            className="btn-anim"
            style={btnGhost}
            disabled={saving || isBuiltIn}
            onClick={() => {
              setMessage(DEFAULT_DETAILS_MESSAGE);
              setItem(DEFAULT_DETAILS_ITEM);
            }}
            title="Put the app's own wording back in both boxes. Save to keep it."
          >
            <RotateCcw size={14} /> Use the built-in wording
          </button>
        </div>
      )}
    </div>
  );
}
