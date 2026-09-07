"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { CheckCircle2, Loader2, AlertCircle, HeartHandshake, Pencil, Users, Utensils, Car } from "lucide-react";
import ThemeToggle from "../../ThemeToggle";
import CategoryArt from "./CategoryArt";
import TravelTab from "./TravelTab";
import EventCards, { type EventRow } from "./EventCards";
import StayCard, { type RoomRow } from "./StayCard";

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

// Every event detail is read live from the events table on each load (see
// EventRow in EventCards), so an edit we make in the Command Deck shows up here
// without re-sending any link.

// An invitation is never shown empty. If the events lookup fails — the RPC not
// deployed yet — or comes back with nothing because no event row matches the
// slugs on this guest, we build a card per slug from the slug itself. The guest
// still sees what they're invited to and can still tell us which ones they'll
// make; only the venue detail is missing, and the card says so.
function titleFromSlug(slug: string) {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function eventsFromSlugs(slugs: string[]): EventRow[] {
  return slugs.map((slug) => ({
    event_id: slug,
    name: titleFromSlug(slug),
    parent_name: null,
    event_date: null,
    start_time: null,
    end_time: null,
    venue_name: null,
    venue_address: null,
    venue_map_url: null,
    dress_code: null,
    guest_note: null,
    hero_image_url: null,
  }));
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
  padding: "clamp(16px, 4vw, 32px) clamp(12px, 4vw, 24px) 64px",
  display: "flex",
  justifyContent: "center",
  position: "relative",
};
// `--rsvp-card-pad` is declared here and read back by the hero's negative
// margin, so the banner reaches the card's edges at every width without the
// two numbers being kept in sync by hand.
const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 680,
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-md)",
  ["--rsvp-card-pad" as any]: "clamp(16px, 5vw, 26px)",
  padding: "var(--rsvp-card-pad)",
  overflow: "hidden",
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
  background: "var(--gradient-primary)",
  color: "var(--color-on-primary)",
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
  const [roomRows, setRoomRows] = useState<RoomRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  // A guest who has already replied lands on their summary; this flips them
  // back to the form when they want to change something.
  const [editing, setEditing] = useState(false);
  // A guest who is coming can also book their airport/station cab from here.
  const [pane, setPane] = useState<"details" | "travel">("details");

  // form state
  const [status, setStatus] = useState<"confirmed" | "declined">("confirmed");
  const [attending, setAttending] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState(false);
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [plate, setPlate] = useState("");
  const [message, setMessage] = useState("");

  // Also re-run after a submit: the server narrows the events to what the guest
  // picked and decides the accommodation outcome itself, so re-reading is the
  // only way the summary shows what was actually recorded rather than what we
  // hoped we sent.
  const load = useCallback(async () => {
    const [{ data, error: rpcError }, { data: evData, error: evError }, { data: roomData, error: roomError }] =
      await Promise.all([
        supabase.rpc("rsvp_lookup", { p_token: token }),
        supabase.rpc("rsvp_events", { p_token: token }),
        supabase.rpc("rsvp_room", { p_token: token }),
      ]);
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
    // A missing rsvp_events function used to fail silently and leave the
    // invitation blank — say so in the console, and fall back to the slugs.
    if (evError) console.warn("rsvp_events unavailable, falling back to invited slugs:", evError.message);
    const rows = (evData as EventRow[]) || [];
    const invited = r.events_invited || [];
    setEventRows(rows.length > 0 ? rows : eventsFromSlugs(invited));
    // Same posture for rooms: no room news is not an error, it just means we
    // haven't put them anywhere yet.
    if (roomError) console.warn("rsvp_room unavailable:", roomError.message);
    setRoomRows((roomData as RoomRow[]) || []);
    setStatus(r.rsvp_status === "declined" ? "declined" : "confirmed");
    setAttending(r.rsvp_attending_count ? String(r.rsvp_attending_count) : "");
    setEvents(r.events_invited || []);
    setAccommodation(!!r.accommodation_needed);
    setArrival(r.arrival_date || "");
    setDeparture(r.departure_date || "");
    setPlate(r.plate_preference || "");
    setMessage(r.rsvp_message || "");
    setLoading(false);
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const celebrationName = eventRows.find((e) => e.parent_name)?.parent_name || null;
  const outOfStation = !!row?.out_of_station;

  // Days until the first ceremony, from the events themselves so it stays right
  // if a date moves. Falls back to nothing rather than showing a wrong number.
  const daysToGo = useMemo(() => {
    const first = eventRows.map((e) => e.event_date).filter(Boolean).sort()[0];
    if (!first) return null;
    const then = new Date(first + "T00:00:00").getTime();
    if (Number.isNaN(then)) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((then - today.getTime()) / 86400000);
    return days > 0 ? days : null;
  }, [eventRows]);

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
    if (rpcError) {
      setSaving(false);
      setError(rpcError.message || "Something went wrong saving your RSVP.");
      return;
    }
    if (data === false) {
      setSaving(false);
      setNotFound(true);
      return;
    }
    await load();
    setSaving(false);
    setEditing(false);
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

  const replied = !!row?.rsvp_submitted_at;
  const coming = row?.rsvp_status === "confirmed";

  // Header and the "invitation for" card are the same in both views, so the
  // page never appears to jump when a guest switches between them.
  const header = (
    <div
      className="surface-hero rsvp-hero"
      style={{
        textAlign: "center",
        margin: "calc(-1 * var(--rsvp-card-pad)) calc(-1 * var(--rsvp-card-pad)) 22px",
        padding: "26px 20px 22px",
        borderRadius: "var(--radius-lg) var(--radius-lg) 0 0",
        position: "relative",
      }}
    >
      <div style={{ position: "absolute", top: 12, right: 12 }}>
        <ThemeToggle compact />
      </div>
      <HeartHandshake size={26} style={{ color: "var(--color-gold-leaf)" }} />
      <h1
        style={{
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(22px, 6vw, 28px)",
          margin: "10px 0 4px",
          color: "var(--color-on-primary)",
        }}
      >
        Subhadip &amp; Sneha
      </h1>
      <div style={{ color: "rgba(255, 250, 247, 0.82)", fontSize: "clamp(13px, 3.5vw, 15px)" }}>
        10–13 December 2026 · Kolkata
      </div>
      {daysToGo !== null && (
        <div
          className="fade-in"
          style={{
            display: "inline-block",
            marginTop: 12,
            background: "rgba(255, 250, 247, 0.16)",
            border: "1px solid rgba(232, 183, 58, 0.5)",
            color: "var(--color-on-primary)",
            borderRadius: 999,
            padding: "4px 13px",
            fontSize: 12.5,
            fontWeight: 600,
            letterSpacing: 0.3,
          }}
        >
          {daysToGo} {daysToGo === 1 ? "day" : "days"} to go
        </div>
      )}
    </div>
  );

  const guestCard = (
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
    </div>
  );

  // Once a guest has replied they get their own details back, not the form
  // again: what they said, where to be and when, and their room if we have
  // given them one. Anything that does not apply to them is simply not here.
  if (replied && !editing) {
    return (
      <div style={shell}>
        <div style={card}>
          {header}
          {guestCard}

          {coming && (
            <div className="subtab-row">
              <button
                type="button"
                className={`subtab-btn${pane === "details" ? " active" : ""}`}
                onClick={() => setPane("details")}
              >
                Your details
              </button>
              <button
                type="button"
                className={`subtab-btn${pane === "travel" ? " active" : ""}`}
                onClick={() => setPane("travel")}
              >
                <Car size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                Travel &amp; cab
              </button>
            </div>
          )}

          {coming && pane === "travel" ? (
            <TravelTab token={token} maxParty={MAX_PARTY} />
          ) : (
          <>
          <div
            className="fade-slide-up"
            style={{
              display: "flex",
              gap: 11,
              alignItems: "flex-start",
              background: coming ? "var(--color-success-bg)" : "var(--color-surface-alt)",
              color: coming ? "var(--color-success-fg)" : "var(--color-text-muted)",
              border: `1px solid ${coming ? "transparent" : "var(--color-border)"}`,
              borderRadius: "var(--radius-md)",
              padding: "14px 16px",
              marginBottom: 24,
              fontSize: 14.5,
              lineHeight: 1.5,
            }}
          >
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong style={{ fontWeight: 600 }}>
                {done ? (coming ? "Thank you — you're on the list!" : "Thank you for letting us know.") : coming ? "You're coming." : "You've let us know you can't make it."}
              </strong>
              {coming
                ? " Everything you need for the days themselves is below."
                : " We'll miss you, and we're grateful you told us."}
            </span>
          </div>

          {coming && (
            <>
              <EventCards
                events={eventRows}
                celebrationName={celebrationName}
                selectable={false}
                selected={events}
                onToggle={toggleEvent}
              />

              {(row?.rsvp_attending_count || row?.plate_preference) && (
                <div style={{ marginBottom: 24 }}>
                  <span style={label}>What you told us</span>
                  <div
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "12px 16px",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px 22px",
                      fontSize: 14,
                      color: "var(--color-text-muted)",
                    }}
                  >
                    {row?.rsvp_attending_count ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <Users size={15} style={{ color: "var(--color-accent)" }} />
                        {row.rsvp_attending_count} {row.rsvp_attending_count === 1 ? "person" : "people"}
                      </span>
                    ) : null}
                    {row?.plate_preference ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                        <Utensils size={15} style={{ color: "var(--color-accent)" }} />
                        {row.plate_preference}
                      </span>
                    ) : null}
                  </div>
                </div>
              )}

              <StayCard
                rooms={roomRows}
                requested={!!row?.accommodation_needed}
                arrival={row?.arrival_date ?? null}
                departure={row?.departure_date ?? null}
              />
            </>
          )}

          <button
            type="button"
            className="btn-anim"
            style={{
              ...btnPrimary,
              background: "transparent",
              color: "var(--color-primary)",
              border: "1px solid var(--color-primary)",
            }}
            onClick={() => {
              setDone(false);
              setEditing(true);
            }}
          >
            <Pencil size={15} /> Update my reply
          </button>

          {row?.rsvp_submitted_at && (
            <p
              style={{
                fontSize: 12.5,
                color: "var(--color-text-faint)",
                textAlign: "center",
                marginTop: 14,
                marginBottom: 0,
              }}
            >
              You replied on {new Date(row.rsvp_submitted_at).toLocaleDateString()}. Keep this link — we&apos;ll add
              details here as they&apos;re confirmed.
            </p>
          )}
          </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={shell}>
      <form style={card} onSubmit={submit}>
        {header}
        {guestCard}
        {row?.rsvp_submitted_at && (
          <div style={{ fontSize: 13, color: "var(--color-text-faint)", textAlign: "center", marginTop: -12, marginBottom: 20 }}>
            Updating the reply you sent on {new Date(row.rsvp_submitted_at).toLocaleDateString()}.
          </div>
        )}

        <EventCards
          events={eventRows}
          celebrationName={celebrationName}
          selectable={status === "confirmed"}
          selected={events}
          onToggle={toggleEvent}
        />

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
                  background: status === s ? "var(--gradient-primary)" : "var(--color-surface)",
                  color: status === s ? "var(--color-on-primary)" : "var(--color-text)",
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

            {/* Only guests we know are travelling in are offered a room. Given
                its own block so it reads as a real question rather than a
                stray tickbox halfway down the form. */}
            {outOfStation && (
              <div
                style={{
                  ...field,
                  border: `1px solid ${accommodation ? "var(--color-primary)" : "var(--color-border)"}`,
                  background: accommodation ? "var(--color-accent-light)" : "var(--color-surface-alt)",
                  borderRadius: "var(--radius-md)",
                  padding: "14px 16px",
                  transition: "background var(--transition-base), border-color var(--transition-base)",
                }}
              >
                <span style={label}>Somewhere to stay</span>
                <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 15, cursor: "pointer" }}>
                  <input
                    className="checkbox-input"
                    type="checkbox"
                    checked={accommodation}
                    onChange={(e) => setAccommodation(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    Yes, please arrange a room for me
                    <span style={{ display: "block", fontSize: 13, color: "var(--color-text-muted)", marginTop: 3 }}>
                      We&apos;ll book it and show you the hotel and room number on this page once it&apos;s confirmed.
                    </span>
                  </span>
                </label>

                {accommodation && (
                  <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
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

        {editing && (
          <button
            type="button"
            className="btn-anim"
            style={{
              ...btnPrimary,
              marginTop: 10,
              background: "transparent",
              color: "var(--color-text-muted)",
              border: "1px solid var(--color-border)",
            }}
            onClick={() => setEditing(false)}
          >
            Back without changing anything
          </button>
        )}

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
