"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { CheckCircle2, Loader2, AlertCircle, HeartHandshake, MapPin, Clock3, Shirt } from "lucide-react";
import CategoryArt from "./CategoryArt";

// The only data this page can ever see is the single row behind the token in
// the URL — it goes through the rsvp_lookup / rsvp_submit SECURITY DEFINER
// functions, not the guests table (which anon cannot read at all).
type RsvpRow = {
  name: string;
  category: string | null;
  out_of_station: boolean | null;
  events_invited: string[] | null;
  accommodation_needed: boolean | null;
  rsvp_status: string | null;
  rsvp_attending_count: number | null;
  arrival_date: string | null;
  departure_date: string | null;
  plate_preference: string | null;
  rsvp_message: string | null;
  rsvp_submitted_at: string | null;
};

// Every detail below is read live from the events table on each load, so an
// edit we make in the Command Deck shows up here without re-sending any link.
type EventRow = {
  event_id: string;
  name: string;
  parent_name: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  dress_code: string | null;
  guest_note: string | null;
};

function formatEventDate(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function formatTimeRange(start: string | null, end: string | null) {
  if (!start) return null;
  return end ? `${start.slice(0, 5)} – ${end.slice(0, 5)}` : `from ${start.slice(0, 5)}`;
}
const PLATE_OPTIONS = ["veg", "non-veg", "jain", "no preference"];
// We never tell the guest how many seats we set aside — they know who was
// invited. They may optionally tell us the headcount, up to this ceiling.
const MAX_PARTY = 5;
const WINDOW_START = "2026-12-08";
const WINDOW_END = "2026-12-16";

const shell: React.CSSProperties = {
  minHeight: "100vh",
  background: "var(--color-bg)",
  padding: "32px 16px 64px",
  display: "flex",
  justifyContent: "center",
};
const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 620,
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-md)",
  padding: "28px 26px",
};
const label: React.CSSProperties = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  letterSpacing: 0.3,
  textTransform: "uppercase",
  color: "var(--color-text-muted)",
  marginBottom: 6,
};
const input: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  fontSize: 15,
  fontFamily: "var(--font-body)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
};
const field: React.CSSProperties = { marginBottom: 18 };
const btnPrimary: React.CSSProperties = {
  width: "100%",
  padding: "12px 16px",
  border: "none",
  borderRadius: "var(--radius-sm)",
  background: "var(--color-primary)",
  color: "#fff",
  fontSize: 15,
  fontWeight: 600,
  fontFamily: "var(--font-body)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};

export default function RsvpForm({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [row, setRow] = useState<RsvpRow | null>(null);
  const [eventRows, setEventRows] = useState<EventRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  // form state
  const [status, setStatus] = useState<"confirmed" | "declined">("confirmed");
  const [attending, setAttending] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState(false);
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [plate, setPlate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data, error: rpcError }, { data: evData }] = await Promise.all([
        supabase.rpc("rsvp_lookup", { p_token: token }),
        supabase.rpc("rsvp_events", { p_token: token }),
      ]);
      if (cancelled) return;
      if (rpcError) {
        setError("We couldn't load your invitation right now. Please try again in a moment.");
        setLoading(false);
        return;
      }
      const r: RsvpRow | undefined = Array.isArray(data) ? data[0] : data;
      if (!r) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setRow(r);
      setEventRows((evData as EventRow[]) || []);
      setStatus(r.rsvp_status === "declined" ? "declined" : "confirmed");
      setAttending(r.rsvp_attending_count ? String(r.rsvp_attending_count) : "");
      setEvents(r.events_invited || []);
      setAccommodation(!!r.accommodation_needed);
      setArrival(r.arrival_date || "");
      setDeparture(r.departure_date || "");
      setPlate(r.plate_preference || "");
      setMessage(r.rsvp_message || "");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const invitedEvents = useMemo(() => row?.events_invited || [], [row]);
  const eventNameById = useMemo(
    () => Object.fromEntries(eventRows.map((e) => [e.event_id, e.name])),
    [eventRows]
  );
  const celebrationName = eventRows.find((e) => e.parent_name)?.parent_name || null;
  const outOfStation = !!row?.out_of_station;

  function toggleEvent(e: string) {
    setEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rsvp_submit", {
      p_token: token,
      p_status: status,
      p_attending: status === "confirmed" && attending ? Number(attending) : null,
      p_events: status === "confirmed" ? events : [],
      p_accommodation: status === "confirmed" && outOfStation ? accommodation : false,
      p_arrival: status === "confirmed" && outOfStation && accommodation && arrival ? arrival : null,
      p_departure: status === "confirmed" && outOfStation && accommodation && departure ? departure : null,
      p_plate: status === "confirmed" ? plate : null,
      p_message: message,
    });
    setSaving(false);
    if (rpcError) {
      setError(rpcError.message || "Something went wrong saving your RSVP.");
      return;
    }
    if (data === false) {
      setNotFound(true);
      return;
    }
    setDone(true);
  }

  if (loading) {
    return (
      <div style={shell}>
        <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)" }}>
          <Loader2 size={22} className="spin" style={{ marginBottom: 8 }} />
          <div>Loading your invitation…</div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div style={shell}>
        <div style={{ ...card, textAlign: "center" }}>
          <AlertCircle size={26} style={{ color: "var(--color-danger-fg)" }} />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "10px 0 6px" }}>
            This invitation link isn&apos;t valid
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: 0 }}>
            Please use the exact link we sent you, or reply to our message and we&apos;ll send a fresh one.
          </p>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div style={shell}>
        <div style={{ ...card, textAlign: "center" }}>
          <CheckCircle2 size={30} style={{ color: "var(--color-success-fg)" }} />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 24, margin: "12px 0 8px" }}>
            {status === "confirmed" ? "Thank you — we can't wait to see you!" : "Thank you for letting us know"}
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 15, marginBottom: 18 }}>
            {status === "confirmed"
              ? "Your RSVP is recorded. We'll be in touch with room and travel details closer to the date."
              : "We'll miss you at the celebrations, and we're grateful you told us."}
          </p>
          <button
            type="button"
            className="btn-anim"
            style={{
              ...btnPrimary,
              background: "transparent",
              color: "var(--color-primary)",
              border: "1px solid var(--color-primary)",
            }}
            onClick={() => setDone(false)}
          >
            Change my answer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={shell}>
      <form style={card} onSubmit={submit}>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <HeartHandshake size={26} style={{ color: "var(--color-primary)" }} />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 26, margin: "10px 0 4px" }}>
            Subhadip &amp; Sneha
          </h1>
          <div style={{ color: "var(--color-text-muted)", fontSize: 14.5 }}>
            10–13 December 2026 · Kolkata
          </div>
        </div>

        <div
          style={{
            background: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "16px 16px 14px",
            marginBottom: 22,
            textAlign: "center",
          }}
        >
          <div style={{ marginBottom: 12 }}>
            <CategoryArt category={row?.category ?? null} />
          </div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>Invitation for</div>
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 20 }}>{row?.name}</div>
          {row?.rsvp_submitted_at && (
            <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
              You already replied on {new Date(row.rsvp_submitted_at).toLocaleDateString()} — you can update it below.
            </div>
          )}
        </div>

        {eventRows.length > 0 && (
          <div style={{ marginBottom: 22 }}>
            <span style={label}>{celebrationName ? `${celebrationName} — your invitation` : "Your invitation"}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {eventRows.map((e) => {
                const when = formatEventDate(e.event_date);
                const time = formatTimeRange(e.start_time, e.end_time);
                return (
                  <div
                    key={e.event_id}
                    style={{
                      border: "1px solid var(--color-border)",
                      borderLeft: "3px solid var(--color-primary)",
                      borderRadius: "var(--radius-md)",
                      padding: "12px 14px",
                    }}
                  >
                    <div style={{ fontFamily: "var(--font-heading)", fontSize: 17 }}>{e.name}</div>
                    {(when || time) && (
                      <div style={{ fontSize: 14, color: "var(--color-text)", marginTop: 3 }}>
                        {when}
                        {when && time ? " · " : ""}
                        {time}
                      </div>
                    )}
                    {(e.venue_name || e.venue_address) && (
                      <div style={{ display: "flex", gap: 6, marginTop: 6, fontSize: 13.5, color: "var(--color-text-muted)" }}>
                        <MapPin size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>
                          {e.venue_name && <strong style={{ color: "var(--color-text)", fontWeight: 600 }}>{e.venue_name}</strong>}
                          {e.venue_name && e.venue_address ? <br /> : null}
                          {e.venue_address}
                          {e.venue_map_url && (
                            <>
                              {" "}
                              <a href={e.venue_map_url} target="_blank" rel="noreferrer" style={{ color: "var(--color-primary)" }}>
                                open map
                              </a>
                            </>
                          )}
                        </span>
                      </div>
                    )}
                    {e.dress_code && (
                      <div style={{ display: "flex", gap: 6, marginTop: 5, fontSize: 13.5, color: "var(--color-text-muted)" }}>
                        <Shirt size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {e.dress_code}
                      </div>
                    )}
                    {e.guest_note && (
                      <div style={{ display: "flex", gap: 6, marginTop: 5, fontSize: 13.5, color: "var(--color-text-muted)" }}>
                        <Clock3 size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {e.guest_note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div style={field}>
          <span style={label}>Will you be joining us?</span>
          <div style={{ display: "flex", gap: 10 }}>
            {(["confirmed", "declined"] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="btn-anim"
                onClick={() => setStatus(s)}
                style={{
                  flex: 1,
                  padding: "12px",
                  borderRadius: "var(--radius-sm)",
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "var(--font-body)",
                  border: `1px solid ${status === s ? "var(--color-primary)" : "var(--color-border)"}`,
                  background: status === s ? "var(--color-primary)" : "var(--color-surface)",
                  color: status === s ? "#fff" : "var(--color-text)",
                }}
              >
                {s === "confirmed" ? "Joyfully accept" : "Regretfully decline"}
              </button>
            ))}
          </div>
        </div>

        {status === "confirmed" && (
          <>
            <div style={field}>
              <label style={label} htmlFor="attending">
                How many of you are coming? (optional)
              </label>
              <select id="attending" style={input} value={attending} onChange={(e) => setAttending(e.target.value)}>
                <option value="">— I&apos;ll confirm later —</option>
                {Array.from({ length: MAX_PARTY }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "person" : "people"}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
                Up to {MAX_PARTY} people per invitation.
              </div>
            </div>

            {invitedEvents.length > 0 && (
              <div style={field}>
                <span style={label}>Which events will you attend?</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {invitedEvents.map((e) => {
                    const on = events.includes(e);
                    return (
                      <button
                        key={e}
                        type="button"
                        className="btn-anim"
                        onClick={() => toggleEvent(e)}
                        style={{
                          padding: "8px 14px",
                          borderRadius: 999,
                          fontSize: 14,
                          cursor: "pointer",
                          fontFamily: "var(--font-body)",
                          border: `1px solid ${on ? "var(--color-primary)" : "var(--color-border)"}`,
                          background: on ? "var(--color-accent-light)" : "var(--color-surface)",
                          color: on ? "var(--color-primary)" : "var(--color-text-muted)",
                          fontWeight: on ? 600 : 400,
                        }}
                      >
                        {eventNameById[e] || e}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Only guests we know are travelling in are offered a room. */}
            {outOfStation && (
              <div style={field}>
                <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
                  <input
                    className="checkbox-input"
                    type="checkbox"
                    checked={accommodation}
                    onChange={(e) => setAccommodation(e.target.checked)}
                  />
                  I&apos;d like the family to arrange accommodation for me
                </label>
              </div>
            )}

            {outOfStation && accommodation && (
              <div style={{ ...field, display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={label} htmlFor="arrival">
                    Arriving on
                  </label>
                  <input
                    id="arrival"
                    type="date"
                    style={input}
                    min={WINDOW_START}
                    max={WINDOW_END}
                    value={arrival}
                    onChange={(e) => setArrival(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={label} htmlFor="departure">
                    Leaving on
                  </label>
                  <input
                    id="departure"
                    type="date"
                    style={input}
                    min={arrival || WINDOW_START}
                    max={WINDOW_END}
                    value={departure}
                    onChange={(e) => setDeparture(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div style={field}>
              <label style={label} htmlFor="plate">
                Meal preference
              </label>
              <select id="plate" style={input} value={plate} onChange={(e) => setPlate(e.target.value)}>
                <option value="">— select —</option>
                {PLATE_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        <div style={field}>
          <label style={label} htmlFor="message">
            Anything you&apos;d like us to know? (optional)
          </label>
          <textarea
            id="message"
            style={{ ...input, minHeight: 84, resize: "vertical" }}
            maxLength={500}
            placeholder="Travel plans, dietary needs, a note for the couple…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        {error && (
          <div
            style={{
              display: "flex",
              gap: 8,
              alignItems: "center",
              background: "var(--color-danger-bg)",
              color: "var(--color-danger-fg)",
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              fontSize: 14,
              marginBottom: 14,
            }}
          >
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <button type="submit" className="btn-anim" style={btnPrimary} disabled={saving}>
          {saving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
          {saving ? "Sending…" : row?.rsvp_submitted_at ? "Update my RSVP" : "Send my RSVP"}
        </button>

        <p
          style={{
            fontSize: 12.5,
            color: "var(--color-text-faint)",
            textAlign: "center",
            marginTop: 14,
            marginBottom: 0,
          }}
        >
          This link is personal to you. Please don&apos;t forward it — anyone with it can change your reply.
        </p>
      </form>
    </div>
  );
}
