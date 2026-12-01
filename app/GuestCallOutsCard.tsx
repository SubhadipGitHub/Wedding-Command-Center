"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, BedDouble, Car, CheckCircle2, Loader2, Megaphone, Phone, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../lib/ui";
import { EventRole, canAdmin, canWrite, describeAccessError } from "../lib/eventAccess";
import { DECLINED_NOTE_MAX, DEFAULT_DECLINED_NOTE, type GuestCallOutSettings, type InviteContact } from "../lib/types";
import { toWhatsAppDigits } from "../lib/format";
import { SectionHeader } from "./components/ui";

// The three call-outs under the hero of every guest's invitation — Reply, Book
// a cab, Call — and the settings behind them. Lives on the Invitation tab
// beside the wording, because it is part of what every guest reads.
//
// The contacts and reply settings are columns on the event's own row
// (migrations 20261004 and 20261005), which only admins and the owner can
// change. The cab switch is
// the same one as on the Events tab (`admin_set_transport_booking`, any
// editor): it is handed in from the page so `my_events` stays the one place
// the deck reads it from, rather than this card keeping a second copy.

const EMPTY: GuestCallOutSettings = {
  invite_contacts: [],
  transport_guest_note: null,
  rsvp_open: true,
  rsvp_reply_by: null,
  rsvp_max_party: 5,
  stay_window_start: null,
  stay_window_end: null,
  declined_note_enabled: true,
  declined_note: null,
};

// The database holds the list to four: enough for a parent, the couple and
// whoever runs the cars, short enough to read at a glance on a phone.
const MAX_CONTACTS = 4;
const NEW_CONTACT: InviteContact = { name: "", phone: "", whatsapp: true, cabs: false };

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
  // 20261004/5 are there but 20261006 isn't: everything but the headcount
  // ceiling and the room dates still works, so only those are held back.
  const [limitsMissing, setLimitsMissing] = useState(false);
  // Likewise 20261024: without it there's no note setting to read or write,
  // and guests who declined get the built-in line.
  const [declinedMissing, setDeclinedMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<GuestCallOutSettings>(EMPTY);
  const [saved, setSaved] = useState<GuestCallOutSettings>(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const base = "invite_contacts, transport_guest_note, rsvp_open, rsvp_reply_by";
    const isMissing = (m: string) => /does not exist|could not find|schema cache/i.test(m);
    let { data, error: err } = await supabase
      .from("events")
      .select(`${base}, rsvp_max_party, stay_window_start, stay_window_end`)
      .eq("id", eventId)
      .single();
    let noLimits = false;
    if (err && isMissing(err.message)) {
      ({ data, error: err } = await supabase.from("events").select(base).eq("id", eventId).single());
      noLimits = !err;
    }
    setLimitsMissing(noLimits);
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
    // Read on its own so a database without 20261024 loads everything else.
    const { data: note, error: noteErr } = await supabase
      .from("events")
      .select("declined_note_enabled, declined_note")
      .eq("id", eventId)
      .single();
    setDeclinedMissing(!!noteErr && isMissing(noteErr.message));
    const row = { ...(data as Partial<GuestCallOutSettings>), ...((noteErr ? {} : note) as Partial<GuestCallOutSettings>) };
    const s: GuestCallOutSettings = {
      ...EMPTY,
      ...row,
      invite_contacts: Array.isArray(row.invite_contacts) ? row.invite_contacts : [],
    };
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
  const contacts = settings.invite_contacts;
  // Per row: what's wrong with it, if anything. A row with neither a name
  // nor a number is simply dropped on save, so it isn't an error.
  const rowProblems = contacts.map((c) => {
    if (!c.name.trim() && !c.phone.trim()) return null;
    if (!c.phone.trim()) return "Add their number.";
    if (!c.name.trim()) return "Add a name — guests see “Call …”.";
    return phoneProblem(c.phone);
  });
  const anyProblem = rowProblems.some(Boolean);
  const windowBackwards =
    !!settings.stay_window_start && !!settings.stay_window_end && settings.stay_window_end < settings.stay_window_start;

  function setContact(i: number, patch: Partial<InviteContact>) {
    setSettings((s) => ({
      ...s,
      invite_contacts: s.invite_contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    }));
  }
  function moveContact(i: number, by: -1 | 1) {
    setSettings((s) => {
      const next = [...s.invite_contacts];
      const j = i + by;
      if (j < 0 || j >= next.length) return s;
      [next[i], next[j]] = [next[j], next[i]];
      return { ...s, invite_contacts: next };
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (anyProblem) {
      setError("Please check the people guests can call before saving.");
      return;
    }
    if (windowBackwards) {
      setError("The last day guests can stay is before the first — please check the room dates.");
      return;
    }
    setError(null);
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const payload: GuestCallOutSettings = {
      invite_contacts: contacts
        .map((c) => ({ name: c.name.trim(), phone: c.phone.trim(), whatsapp: c.whatsapp, cabs: c.cabs }))
        .filter((c) => c.name && c.phone),
      transport_guest_note: clean(settings.transport_guest_note),
      rsvp_open: settings.rsvp_open,
      rsvp_reply_by: settings.rsvp_reply_by || null,
      rsvp_max_party: Math.min(10, Math.max(1, Number(settings.rsvp_max_party) || 5)),
      stay_window_start: settings.stay_window_start || null,
      stay_window_end: settings.stay_window_end || null,
      declined_note_enabled: settings.declined_note_enabled,
      // The built-in wording is stored as null, so it keeps following the app's.
      declined_note: clean(settings.declined_note) === DEFAULT_DECLINED_NOTE ? null : clean(settings.declined_note),
    };
    setSaving(true);
    // Without 20261006 / 20261024 those columns don't exist to be written.
    const { rsvp_max_party, stay_window_start, stay_window_end, declined_note_enabled, declined_note, ...older } = payload;
    const { error: err } = await supabase
      .from("events")
      .update({
        ...older,
        ...(limitsMissing ? {} : { rsvp_max_party, stay_window_start, stay_window_end }),
        ...(declinedMissing ? {} : { declined_note_enabled, declined_note }),
        updated_at: new Date().toISOString(),
      })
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
          These settings need the database updates <code>20261004_invitation_callouts.sql</code>,{" "}
          <code>20261005_invitation_contacts.sql</code> and <code>20261006_invitation_reply_limits.sql</code>.
          Run whichever haven&apos;t been yet in the Supabase SQL editor (see <em>Migrations</em> in the README), then
          reload this tab.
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
                : "Locked. Each guest's page is just their details — ceremonies for everyone invited, plus room and cab for those coming. The form and their reply are gone, and the database refuses any reply."}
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
        <div style={{ ...switchRow, marginTop: 10, flexDirection: "column", alignItems: "stretch" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>A note for guests who declined</div>
              <div style={{ ...hint, marginTop: 2 }}>
                Shown above their ceremony details while replies are locked, so the venues and times don&apos;t read as
                if they&apos;re still expected.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.declined_note_enabled}
              aria-label="A note for guests who declined"
              className="feature-switch"
              disabled={declinedMissing}
              onClick={() => set("declined_note_enabled", !settings.declined_note_enabled)}
            />
          </div>
          {declinedMissing ? (
            <p style={{ ...warn, margin: "8px 0 0" }}>
              Run migration <code>20261024_declined_guest_note.sql</code> to change or switch off this note. Until then
              guests who declined see: “{DEFAULT_DECLINED_NOTE}”
            </p>
          ) : (
            settings.declined_note_enabled && (
              <label style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 10 }}>
                <span style={labelText}>Wording</span>
                <textarea
                  style={{ ...input, width: "100%", minHeight: 64, resize: "vertical", lineHeight: 1.5, fontFamily: "var(--font-body)" }}
                  value={settings.declined_note || ""}
                  placeholder={DEFAULT_DECLINED_NOTE}
                  maxLength={DECLINED_NOTE_MAX}
                  onChange={(e) => set("declined_note", e.target.value || null)}
                />
                <span style={hint}>Leave blank to use the wording shown. Up to {DECLINED_NOTE_MAX} characters.</span>
              </label>
            )
          )}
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
          {!limitsMissing && (
          <Labeled
            label="People per invitation, at most"
            note={<span style={hint}>Guests choose how many are coming, up to this. It also caps the cab form.</span>}
          >
            <select
              style={{ ...input, width: "100%" }}
              value={settings.rsvp_max_party}
              onChange={(e) => set("rsvp_max_party", Number(e.target.value))}
            >
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "person" : "people"}
                </option>
              ))}
            </select>
          </Labeled>
          )}
        </div>

        {limitsMissing ? (
          <p style={{ ...hint, margin: "12px 0 0" }}>
            Setting how many people per invitation and the room dates needs the database update{" "}
            <code>20261006_invitation_reply_limits.sql</code>.
          </p>
        ) : (
        <>
        <h3 style={subhead}>
          <BedDouble size={16} /> Rooms
        </h3>
        <p style={{ ...hint, margin: "0 0 10px" }}>
          The dates a guest who needs a room can pick between. Left blank, guests can pick any dates.
        </p>
        <div className="form-grid" style={{ alignItems: "start" }}>
          <Labeled label="First night guests can arrive">
            <input
              type="date"
              style={{ ...input, width: "100%" }}
              value={settings.stay_window_start || ""}
              onChange={(e) => set("stay_window_start", e.target.value || null)}
            />
          </Labeled>
          <Labeled
            label="Last day guests can leave"
            note={
              windowBackwards ? <span style={warn}>That&apos;s before the first night above.</span> : undefined
            }
          >
            <input
              type="date"
              style={{ ...input, width: "100%", borderColor: windowBackwards ? "var(--color-danger-fg)" : undefined }}
              value={settings.stay_window_end || ""}
              min={settings.stay_window_start || undefined}
              aria-invalid={windowBackwards}
              onChange={(e) => set("stay_window_end", e.target.value || null)}
            />
          </Labeled>
        </div>
        </>
        )}

        <h3 style={subhead}>
          <Phone size={16} /> Who guests can call
        </h3>
        <p style={{ ...hint, margin: "0 0 10px" }}>
          In the order shown. One person, and the call tile is their number; more than one, and it reads “Call the
          family” and opens the list. Whoever handles cabs is who the Travel &amp; cab tab offers.
        </p>
        {contacts.length === 0 && (
          <p style={{ ...hint, margin: "0 0 10px" }}>Nobody yet — guests get no call button until you add someone.</p>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {contacts.map((c, i) => {
            const problem = rowProblems[i];
            const noWhatsApp = c.whatsapp && !!c.phone.trim() && !problem && !toWhatsAppDigits(c.phone);
            return (
              <div
                key={i}
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: "12px 12px 10px",
                  background: "var(--color-surface-alt)",
                }}
              >
                <div className="form-grid" style={{ alignItems: "start" }}>
                  <Labeled label="Name">
                    <input
                      style={{ ...input, width: "100%" }}
                      value={c.name}
                      placeholder="Sadananda Dutta"
                      maxLength={60}
                      onChange={(e) => setContact(i, { name: e.target.value })}
                    />
                  </Labeled>
                  <Labeled label="Phone">
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      style={{ ...input, width: "100%", borderColor: problem ? "var(--color-danger-fg)" : undefined }}
                      value={c.phone}
                      placeholder="+91 98300 12345"
                      aria-invalid={!!problem}
                      onChange={(e) => setContact(i, { phone: e.target.value })}
                    />
                  </Labeled>
                </div>
                {problem ? (
                  <div style={{ ...warn, marginTop: 6 }}>{problem}</div>
                ) : noWhatsApp ? (
                  <div style={{ ...warn, marginTop: 6 }}>
                    This won&apos;t open on WhatsApp — use a full mobile number with its country code.
                  </div>
                ) : null}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px", alignItems: "center", marginTop: 10 }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, cursor: "pointer" }}>
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      checked={c.whatsapp}
                      onChange={(e) => setContact(i, { whatsapp: e.target.checked })}
                    />
                    WhatsApp
                  </label>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, cursor: "pointer" }}>
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      checked={c.cabs}
                      onChange={(e) => setContact(i, { cabs: e.target.checked })}
                    />
                    Handles cabs
                  </label>
                  <span style={{ flex: 1 }} />
                  <button
                    type="button"
                    className="btn-anim"
                    style={btnGhost}
                    disabled={i === 0}
                    onClick={() => moveContact(i, -1)}
                    aria-label={`Move ${c.name || "this person"} up`}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-anim"
                    style={btnGhost}
                    disabled={i === contacts.length - 1}
                    onClick={() => moveContact(i, 1)}
                    aria-label={`Move ${c.name || "this person"} down`}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, color: "var(--color-danger-fg)" }}
                    onClick={() =>
                      setSettings((s) => ({ ...s, invite_contacts: s.invite_contacts.filter((_, j) => j !== i) }))
                    }
                    aria-label={`Remove ${c.name || "this person"}`}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {contacts.length < MAX_CONTACTS && (
          <button
            type="button"
            className="btn-anim"
            style={{ ...btnGhost, marginTop: 10 }}
            onClick={() => setSettings((s) => ({ ...s, invite_contacts: [...s.invite_contacts, { ...NEW_CONTACT }] }))}
          >
            <Plus size={14} /> Add a person
          </button>
        )}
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
        </div>
      </fieldset>

      {admin && (
        <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn-anim" style={btn} type="submit" disabled={saving || !dirty || windowBackwards}>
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
