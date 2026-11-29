"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CalendarDays, HeartHandshake, Loader2, LogOut, MapPin, Plus, Users2 } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../lib/ui";
import { EventSummary, ROLE_LABELS } from "../lib/eventAccess";
import type { RitualTradition } from "../lib/types";
import { TraditionPicker } from "./components/RitualWizard";

// The screen between signing in and the deck itself: which wedding are we
// looking at? Most people will only ever have one, so the list is short and
// the "start a new one" form is right underneath it.

export default function EventPicker({
  events,
  loading,
  onPick,
  onCreated,
  onCancel,
  onSignOut,
  accountEmail,
}: {
  events: EventSummary[];
  loading: boolean;
  onPick: (id: string) => void;
  onCreated: (id: string) => void;
  onCancel?: () => void;
  onSignOut: () => void;
  accountEmail: string;
}) {
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [location, setLocation] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  // Which traditions the wedding follows (migration 20261017). Saved on the
  // new event; the deck then offers to lay out the rituals from them.
  const [traditions, setTraditions] = useState<RitualTradition[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (!showForm || traditions.length) return;
    supabase
      .from("ritual_traditions")
      .select("*")
      .order("sort_order")
      .then(({ data }) => setTraditions(((data as RitualTradition[]) || []).filter((t) => t.active)));
  }, [showForm, traditions.length]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Give the event a name — “Sneha & Subhadip”, say.");
      return;
    }
    setCreating(true);
    const { data, error } = await supabase.rpc("create_event", {
      p_name: name.trim(),
      p_wedding_date: date || null,
      p_location: location.trim() || null,
    });
    if (error) {
      setCreating(false);
      setError(error.message);
      return;
    }
    if (picked.length) {
      // Best effort: the event exists either way, and traditions can be
      // picked again from Tasks → Set up rituals.
      await supabase.from("events").update({ tradition_ids: picked }).eq("id", data as string);
    }
    setCreating(false);
    onCreated(data as string);
  }

  const empty = !loading && events.length === 0;

  return (
    <div
      className="deck-scope"
      style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--color-bg)", padding: 20 }}
    >
      <div className="scale-in" style={{ width: 520, maxWidth: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <div
            className="rail-brand-mark"
            style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 14px" }}
          >
            <HeartHandshake size={26} />
          </div>
          <h1 style={{ fontSize: 26, margin: "0 0 6px", fontFamily: "var(--font-display)", fontWeight: 600 }}>{empty ? "Start your first event" : "Choose an event"}</h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 13.5, margin: 0 }}>
            {empty
              ? "Everything you add — guests, vendors, rooms, ceremonies — belongs to an event, and an event is what you share with the people helping you."
              : "Guests, vendors and rooms are kept separately per event."}
          </p>
        </div>

        {loading ? (
          <div style={{ ...card, textAlign: "center" }}>
            <Loader2 size={22} className="spin" color="var(--color-primary)" />
          </div>
        ) : (
          <>
            {events.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                {events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    className="btn-anim"
                    onClick={() => onPick(ev.id)}
                    style={{
                      ...card,
                      cursor: "pointer",
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      width: "100%",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16 }}>{ev.name}</div>
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 4 }}>
                        {ev.wedding_date && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <CalendarDays size={12} /> {ev.wedding_date}
                          </span>
                        )}
                        {ev.location && (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <MapPin size={12} /> {ev.location}
                          </span>
                        )}
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Users2 size={12} /> {ev.member_count} {ev.member_count === 1 ? "person" : "people"}
                        </span>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        letterSpacing: 0.4,
                        borderRadius: 999,
                        padding: "3px 10px",
                        background: ev.role === "viewer" || ev.role === "coordinator" ? "var(--color-border)" : "var(--color-accent-light)",
                        color: ev.role === "viewer" || ev.role === "coordinator" ? "var(--color-text-muted)" : "var(--color-primary-dark)",
                        flexShrink: 0,
                      }}
                    >
                      {ROLE_LABELS[ev.role]}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {showForm || empty ? (
              <form onSubmit={create} style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 14.5 }}>New event</div>
                <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Name</span>
                  <input style={input} required placeholder="e.g. Sneha &amp; Subhadip" value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1, minWidth: 150 }}>
                    <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Wedding date</span>
                    <input style={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1, minWidth: 150 }}>
                    <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Where</span>
                    <input style={input} placeholder="e.g. Kolkata" value={location} onChange={(e) => setLocation(e.target.value)} />
                  </label>
                </div>
                {traditions.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>
                      Traditions (optional): the deck lays out each ritual and the work it needs. Pick more than one for an interfaith or
                      two-region wedding.
                    </span>
                    <TraditionPicker traditions={traditions} value={picked} onChange={setPicked} disabled={creating} />
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn-anim" style={btn} type="submit" disabled={creating}>
                    {creating ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                    {creating ? "Creating…" : "Create event"}
                  </button>
                  {!empty && (
                    <button type="button" className="btn-anim" style={btnGhost} onClick={() => setShowForm(false)}>
                      Cancel
                    </button>
                  )}
                </div>
                {error && (
                  <div style={{ fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {error}
                  </div>
                )}
              </form>
            ) : (
              <button type="button" className="btn-anim" style={{ ...btnGhost, width: "100%", justifyContent: "center" }} onClick={() => setShowForm(true)}>
                <Plus size={14} /> Start another event
              </button>
            )}
          </>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "var(--color-text-faint)", wordBreak: "break-all" }}>Signed in as {accountEmail}</span>
          <div style={{ display: "flex", gap: 8 }}>
            {onCancel && (
              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 12px", fontSize: 12.5 }} onClick={onCancel}>
                Back
              </button>
            )}
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "5px 12px", fontSize: 12.5, color: "var(--color-text-muted)", borderColor: "var(--color-border)" }}
              onClick={onSignOut}
            >
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </div>

        {!loading && events.length === 0 && (
          <p style={{ fontSize: 12.5, color: "var(--color-text-faint)", textAlign: "center", marginTop: 14, lineHeight: 1.6 }}>
            Been invited to someone else's event? It appears here the first time you sign in with the email address it was
            sent to.
          </p>
        )}
      </div>
    </div>
  );
}
