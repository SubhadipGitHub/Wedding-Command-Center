"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { CheckCircle2, Loader2, AlertCircle, HeartHandshake } from "lucide-react";

// The only data this page can ever see is the single row behind the token in
// the URL — it goes through the rsvp_lookup / rsvp_submit SECURITY DEFINER
// functions, not the guests table (which anon cannot read at all).
type RsvpRow = {
  name: string;
  invited_count: number | null;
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

const EVENT_LABELS: Record<string, string> = {
  sangeet: "Sangeet",
  haldi: "Haldi",
  wedding: "Wedding (Lagna)",
  reception: "Reception",
};
const PLATE_OPTIONS = ["veg", "non-veg", "jain", "no preference"];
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
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  // form state
  const [status, setStatus] = useState<"confirmed" | "declined">("confirmed");
  const [attending, setAttending] = useState(1);
  const [events, setEvents] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState(false);
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [plate, setPlate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: rpcError } = await supabase.rpc("rsvp_lookup", { p_token: token });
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
      setStatus(r.rsvp_status === "declined" ? "declined" : "confirmed");
      setAttending(r.rsvp_attending_count ?? r.invited_count ?? 1);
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
  const maxGuests = row?.invited_count ?? 1;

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
      p_attending: status === "confirmed" ? attending : 0,
      p_events: status === "confirmed" ? events : [],
      p_accommodation: status === "confirmed" ? accommodation : false,
      p_arrival: status === "confirmed" && arrival ? arrival : null,
      p_departure: status === "confirmed" && departure ? departure : null,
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
            padding: "14px 16px",
            marginBottom: 22,
          }}
        >
          <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>Invitation for</div>
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 20 }}>{row?.name}</div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 2 }}>
            {maxGuests > 1 ? `${maxGuests} seats reserved in your name` : "1 seat reserved in your name"}
          </div>
          {row?.rsvp_submitted_at && (
            <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
              You already replied on {new Date(row.rsvp_submitted_at).toLocaleDateString()} — you can update it below.
            </div>
          )}
        </div>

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
            {maxGuests > 1 && (
              <div style={field}>
                <label style={label} htmlFor="attending">
                  How many of you are coming?
                </label>
                <select
                  id="attending"
                  style={input}
                  value={attending}
                  onChange={(e) => setAttending(Number(e.target.value))}
                >
                  {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "person" : "people"}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
                        {EVENT_LABELS[e] || e}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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

            {accommodation && (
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
