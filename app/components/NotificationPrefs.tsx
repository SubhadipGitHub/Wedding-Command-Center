"use client";

import React, { useEffect, useState } from "react";
import { BellRing, Loader2, Moon } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { card, input } from "../../lib/ui";
import type { ToastTone } from "./StateViews";

// Profile → Notifications: which pushes reach this member for this wedding,
// and when to keep quiet (member_prefs, migration 20261019). The database
// applies it to every push it builds; this card only edits the row.

type Prefs = {
  tasks?: boolean;
  rituals?: boolean;
  digest?: boolean;
  rides?: boolean;
  quiet_start?: string;
  quiet_end?: string;
};

const SWITCHES: { key: keyof Prefs; label: string; help: string }[] = [
  { key: "tasks", label: "My tasks", help: "Due in two hours, overdue, and new ones given to you." },
  { key: "rituals", label: "Rituals starting", help: "An hour before each ritual, with what's still open." },
  { key: "digest", label: "Morning digest", help: "07:30 IST: today's rituals, your tasks, who's arriving." },
  { key: "rides", label: "Cabs", help: "Bookings, drivers who haven't accepted, cancellations. These ring even in quiet hours." },
];

export default function NotificationPrefs({
  eventId,
  userId,
  eventName,
  onToast,
}: {
  eventId: string;
  userId: string;
  eventName: string;
  onToast: (msg: string, tone?: ToastTone) => void;
}) {
  const [prefs, setPrefs] = useState<Prefs>({});
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    supabase
      .from("member_prefs")
      .select("prefs")
      .eq("event_id", eventId)
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!live) return;
        if (error) return setState("missing");
        setPrefs(((data?.prefs as Prefs) || {}) as Prefs);
        setState("ready");
      });
    return () => {
      live = false;
    };
  }, [eventId, userId]);

  async function save(next: Prefs) {
    setPrefs(next);
    setSaving(true);
    const { error } = await supabase.from("member_prefs").upsert({ event_id: eventId, user_id: userId, prefs: next }, { onConflict: "event_id,user_id" });
    setSaving(false);
    if (error) onToast(`Couldn't save your notification settings: ${error.message}`, "error");
    else onToast("Notification settings saved.", "success");
  }

  const quiet = !!(prefs.quiet_start && prefs.quiet_end);

  return (
    <div style={{ ...card, marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <BellRing size={17} color="var(--color-primary)" aria-hidden />
        <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16, flex: 1 }}>Notifications for {eventName}</span>
        {saving && <Loader2 size={14} className="spin" aria-label="Saving" />}
      </div>
      <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "6px 0 12px" }}>
        What reaches this phone or laptop when the deck is closed. Turn notifications on from the bell first; these choose which ones.
      </p>
      {state === "loading" && <Loader2 size={16} className="spin" />}
      {state === "missing" && (
        <p style={{ fontSize: 12.5, color: "var(--color-text-faint)", margin: 0 }}>
          Notification settings need the database update in supabase/migrations/20261019_member_prefs.sql.
        </p>
      )}
      {state === "ready" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {SWITCHES.map((s) => (
            <label key={s.key} style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
              <input
                type="checkbox"
                className="checkbox-input"
                checked={prefs[s.key] !== false}
                onChange={(e) => void save({ ...prefs, [s.key]: e.target.checked })}
                style={{ marginTop: 2 }}
              />
              <span>
                <span style={{ fontWeight: 600, fontSize: 13.5 }}>{s.label}</span>
                <span style={{ display: "block", fontSize: 12, color: "var(--color-text-muted)" }}>{s.help}</span>
              </span>
            </label>
          ))}
          <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}>
              <input
                type="checkbox"
                className="checkbox-input"
                checked={quiet}
                onChange={(e) => {
                  const { quiet_start: _a, quiet_end: _b, ...rest } = prefs;
                  void save(e.target.checked ? { ...rest, quiet_start: "22:00", quiet_end: "07:00" } : rest);
                }}
              />
              <Moon size={14} aria-hidden /> Quiet hours (IST)
            </label>
            {quiet && (
              <>
                <input
                  type="time"
                  style={{ ...input, width: 110 }}
                  value={prefs.quiet_start}
                  onChange={(e) => void save({ ...prefs, quiet_start: e.target.value })}
                  aria-label="Quiet from"
                />
                <span style={{ fontSize: 12.5 }}>to</span>
                <input
                  type="time"
                  style={{ ...input, width: 110 }}
                  value={prefs.quiet_end}
                  onChange={(e) => void save({ ...prefs, quiet_end: e.target.value })}
                  aria-label="Quiet until"
                />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
