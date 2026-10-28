"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Car, CheckCircle2, Loader2, Megaphone, Phone, Save } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../lib/ui";
import { EventRole, canAdmin, canWrite, describeAccessError } from "../lib/eventAccess";
import type { GuestCallOutSettings } from "../lib/types";
import { toWhatsAppDigits } from "../lib/format";
import { SectionHeader } from "./components/ui";

// The three call-outs under the hero of every guest's invitation — Reply, Book
// a cab, Call — and the settings behind them. Lives on the Invitation tab
// beside the wording, because it is part of what every guest reads.
//
// The contact and reply settings are columns on the event's own row (migration
// 20261004), which only admins and the owner can change. The cab switch is
// the same one as on the Events tab (`admin_set_transport_booking`, any
// editor): it is handed in from the page so `my_events` stays the one place
// the deck reads it from, rather than this card keeping a second copy.

const EMPTY: GuestCallOutSettings = {
  invite_contact_name: null,
  invite_contact_phone: null,
  invite_contact_whatsapp: true,
  transport_contact_phone: null,
  transport_guest_note: null,
  rsvp_open: true,
  rsvp_reply_by: null,
};

// The same shape the database checks, so a bad number is caught here with a
// sentence rather than there with a constraint name.
const PHONE_SHAPE = /^\+?[0-9 ()-]{7,20}$/;

const labelText: React.CSSProperties = { fontSize: 12, color: "var(--color-text-muted)" };
const hint: React.CSSProperties = { fontSize: 12, color: "var(--color-text-faint)", lineHeight: 1.5 };
const warn: React.CSSProperties = { fontSize: 12, color: "var(--color-warning-fg)", lineHeight: 1.5 };
const subhead: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 7,
  fontSize: 14,
  margin: "22px 0 10px",
  fontFamily: "var(--font-heading)",
};
const switchRow: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 14,
  padding: "12px 14px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  background: "var(--color-surface-alt)",
};

function Labeled({ label, children, note }: { label: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
      <span style={labelText}>{label}</span>
      {children}
      {note}
    </label>
  );
}

function phoneProblem(v: string | null): string | null {
  const t = (v || "").trim();
  if (!t) return null;
  return PHONE_SHAPE.test(t) ? null : "Digits only, with an optional + and spaces — e.g. +91 98300 12345.";
}

export default function GuestCallOutsCard({
  eventId,
  role,
  cabBookingOn,
  onSetCabBooking,
  savingCabBooking,
}: {
  eventId: string;
  role: EventRole;
  cabBookingOn: boolean;
  onSetCabBooking: (enabled: boolean) => void;
  savingCabBooking: boolean;
}) {
  const admin = canAdmin(role);
  const writer = canWrite(role);

  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<GuestCallOutSettings>(EMPTY);
  const [saved, setSaved] = useState<GuestCallOutSettings>(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from("events")
      .select(
        "invite_contact_name, invite_contact_phone, invite_contact_whatsapp, transport_contact_phone, transport_guest_note, rsvp_open, rsvp_reply_by"
      )
      .eq("id", eventId)
      .single();
    if (err) {
      const m = err.message.toLowerCase();
      if (m.includes("does not exist") || m.includes("could not find") || m.includes("schema cache")) {
        setMissing(true);
      } else {
        setError(describeAccessError(err.message, role));
      }
      setLoading(false);
      return;
    }
    const s = { ...EMPTY, ...(data as Partial<GuestCallOutSettings>) } as GuestCallOutSettings;
    setSettings(s);
    setSaved(s);
    setMissing(false);
    setLoading(false);
  }, [eventId, role]);

  useEffect(() => {
    load();
  }, [load]);

  function set<K extends keyof GuestCallOutSettings>(key: K, value: GuestCallOutSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const contactProblem = phoneProblem(settings.invite_contact_phone);
  const cabPhoneProblem = phoneProblem(settings.transport_contact_phone);
  const noWhatsApp =
    settings.invite_contact_whatsapp &&
    !!settings.invite_contact_phone?.trim() &&
    !contactProblem &&
    !toWhatsAppDigits(settings.invite_contact_phone);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (contactProblem || cabPhoneProblem) {
      setError("Please check the phone numbers before saving.");
      return;
    }
    setError(null);
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const payload: GuestCallOutSettings = {
      invite_contact_name: clean(settings.invite_contact_name),
      invite_contact_phone: clean(settings.invite_contact_phone),
      invite_contact_whatsapp: settings.invite_contact_whatsapp,
      transport_contact_phone: clean(settings.transport_contact_phone),
      transport_guest_note: clean(settings.transport_guest_note),
      rsvp_open: settings.rsvp_open,
      rsvp_reply_by: settings.rsvp_reply_by || null,
    };
    setSaving(true);
    const { error: err } = await supabase
      .from("events")
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq("id", eventId);
    setSaving(false);
    if (err) {
      setError(describeAccessError(err.message, role));
      return;
    }
    setSettings(payload);
    setSaved(payload);
    setNotice("Saved — every guest's invitation shows this on its next load.");
    window.setTimeout(() => setNotice(null), 3500);
  }

  const cabSwitch = (
    <div style={switchRow}>
      <div>
        <div style={{ fontWeight: 600, fontSize: 14 }}>Guests can book a cab</div>
        <div style={{ ...hint, marginTop: 2 }}>
          {cabBookingOn
            ? "Guests who are coming get a Book a cab call-out and the Travel & cab tab. The same switch as on the Events tab."
            : "No cab call-out. A guest who already has a car coming still sees it. The same switch as on the Events tab."}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={cabBookingOn}
        aria-label="Guests can book a cab"
        className="feature-switch"
        disabled={!writer || savingCabBooking}
        onClick={() => onSetCabBooking(!cabBookingOn)}
      />
    </div>
  );

  if (loading) {
    return (
      <div style={{ ...card, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "center" }}>
        <Loader2 size={16} className="spin" /> Loading what guests can do…
      </div>
    );
  }

  if (missing) {
    return (
      <div style={card}>
        <SectionHeader icon={Megaphone} title="What guests can do" />
        <p style={{ fontSize: 14, color: "var(--color-text-muted)", lineHeight: 1.6, margin: "8px 0 14px" }}>
          A contact number and closing replies need the database update <code>20261004_invitation_callouts.sql</code>.
          Run it in the Supabase SQL editor (see <em>Migrations</em> in the README), then reload this tab.
        </p>
        {cabSwitch}
      </div>
    );
  }

  return (
    <form style={card} onSubmit={save}>
      <SectionHeader
        icon={Megaphone}
        title="What guests can do"
        help="The three call-outs under the photo on every guest's invitation: Reply, Book a cab, and Call. On a phone the most useful one also follows them down the page."
      />
      {!admin && (
        <p style={{ ...hint, margin: "6px 0 0" }}>Only admins and the owner can change the contact and replies. Any editor can switch cab booking.</p>
      )}
      {error && (
        <div role="alert" style={{ display: "flex", gap: 8, alignItems: "flex-start", background: "var(--color-danger-bg)", color: "var(--color-danger-fg)", padding: "10px 12px", borderRadius: "var(--radius-sm)", fontSize: 13.5, margin: "12px 0 0" }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" style={{ display: "flex", gap: 8, alignItems: "flex-start", background: "var(--color-success-bg)", color: "var(--color-success-fg)", padding: "10px 12px", borderRadius: "var(--radius-sm)", fontSize: 13.5, margin: "12px 0 0" }}>
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{notice}</span>
        </div>
      )}

      <fieldset disabled={!admin} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <h3 style={subhead}>Replies</h3>
        <div style={switchRow}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Accepting replies</div>
            <div style={{ ...hint, marginTop: 2 }}>
              {settings.rsvp_open
                ? "Guests can reply and change their reply from their link."
                : "Closed. Guests see what they told you and who to call; the form is gone, and the database refuses any reply."}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.rsvp_open}
            aria-label="Accepting replies"
            className="feature-switch"
            onClick={() => set("rsvp_open", !settings.rsvp_open)}
          />
        </div>
        <div className="form-grid" style={{ alignItems: "start", marginTop: 12 }}>
          <Labeled
            label="Please reply by"
            note={<span style={hint}>Shown on the Reply call-out. A reminder, not a cut-off — use the switch above to close.</span>}
          >
            <input
              type="date"
              style={{ ...input, width: "100%" }}
              value={settings.rsvp_reply_by || ""}
              onChange={(e) => set("rsvp_reply_by", e.target.value || null)}
            />
          </Labeled>
        </div>

        <h3 style={subhead}>
          <Phone size={16} /> Who guests can call
        </h3>
        <div className="form-grid" style={{ alignItems: "start" }}>
          <Labeled label="Name" note={<span style={hint}>Shown as “Call Rina”. Left blank, it reads “Call us”.</span>}>
            <input
              style={{ ...input, width: "100%" }}
              value={settings.invite_contact_name || ""}
              placeholder="Rina"
              maxLength={60}
              onChange={(e) => set("invite_contact_name", e.target.value)}
            />
          </Labeled>
          <Labeled
            label="Phone"
            note={
              contactProblem ? (
                <span style={warn}>{contactProblem}</span>
              ) : noWhatsApp ? (
                <span style={warn}>This won&apos;t open on WhatsApp — use a full mobile number with its country code.</span>
              ) : (
                <span style={hint}>Left blank, guests get no call button.</span>
              )
            }
          >
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              style={{ ...input, width: "100%", borderColor: contactProblem ? "var(--color-danger-fg)" : undefined }}
              value={settings.invite_contact_phone || ""}
              placeholder="+91 98300 12345"
              aria-invalid={!!contactProblem}
              onChange={(e) => set("invite_contact_phone", e.target.value)}
            />
          </Labeled>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginTop: 12, cursor: "pointer" }}>
          <input
            className="checkbox-input"
            type="checkbox"
            checked={settings.invite_contact_whatsapp}
            onChange={(e) => set("invite_contact_whatsapp", e.target.checked)}
          />
          Offer WhatsApp beside the call button
        </label>
      </fieldset>

      <h3 style={subhead}>
        <Car size={16} /> Cabs
      </h3>
      {cabSwitch}
      <fieldset disabled={!admin} style={{ border: 0, padding: 0, margin: "12px 0 0", minWidth: 0 }}>
        <div className="form-grid" style={{ alignItems: "start" }}>
          <Labeled
            label="A line on the cab call-out"
            note={<span style={hint}>Left blank, it reads “Station and airport pickups”.</span>}
          >
            <input
              style={{ ...input, width: "100%" }}
              value={settings.transport_guest_note || ""}
              placeholder="Airport and Howrah pickups, 10–13 Dec"
              maxLength={160}
              onChange={(e) => set("transport_guest_note", e.target.value)}
            />
          </Labeled>
          <Labeled
            label="Cab desk phone (optional)"
            note={
              cabPhoneProblem ? (
                <span style={warn}>{cabPhoneProblem}</span>
              ) : (
                <span style={hint}>Replaces the call button while a guest is on their Travel &amp; cab tab.</span>
              )
            }
          >
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              style={{ ...input, width: "100%", borderColor: cabPhoneProblem ? "var(--color-danger-fg)" : undefined }}
              value={settings.transport_contact_phone || ""}
              placeholder="Same as above"
              aria-invalid={!!cabPhoneProblem}
              onChange={(e) => set("transport_contact_phone", e.target.value)}
            />
          </Labeled>
        </div>
      </fieldset>

      {admin && (
        <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn-anim" style={btn} type="submit" disabled={saving || !dirty}>
            {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save
          </button>
          {dirty && (
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, border: "1px solid var(--color-border)", color: "var(--color-text-muted)" }}
              onClick={() => setSettings(saved)}
            >
              Discard changes
            </button>
          )}
        </div>
      )}
    </form>
  );
}
