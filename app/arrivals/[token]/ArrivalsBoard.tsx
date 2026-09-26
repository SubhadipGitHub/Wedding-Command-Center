"use client";

// A hotel's own live arrivals list, opened from the private link the family
// sends them. No account: the token is the key, and the only thing it reaches
// is hotel_arrivals(), which returns this hotel's guests and nothing else —
// no phone numbers, no travel details, no costs (migration 20261002).
//
// It refreshes itself every minute while the tab is visible and whenever the
// tab comes back into focus, so a front desk that leaves it open always has
// the current rooms. Opening it is also how the family knows the hotel has
// seen the latest version.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BedDouble, CalendarDays, Hotel, Loader2, Printer, RefreshCw, StickyNote, Users, Utensils } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import { btnGhost, card } from "../../../lib/ui";
import { normalizePlate } from "../../../lib/format";
import { addDaysISO } from "../../../lib/dates";
import { IST_TIME_ZONE } from "../../../lib/transport";
import { useOnline } from "../../../lib/useOnline";
import {
  formatStayDate,
  groupByArrivalDay,
  mealTally,
  nightsOf,
  type ArrivalParty,
  type HotelArrivals,
} from "../../../lib/arrivals";
import { ErrorState, OfflineBanner, Skeleton } from "../../components/StateViews";
import ThemeToggle from "../../ThemeToggle";

const REFRESH_MS = 60_000;
const TOKEN_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Load = { state: "loading" } | { state: "ok"; data: HotelArrivals } | { state: "missing" } | { state: "error"; message: string };

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { timeZone: IST_TIME_ZONE, hour: "numeric", minute: "2-digit", hour12: true });
}

export default function ArrivalsBoard({ token }: { token: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const online = useOnline();

  const fetchList = useCallback(async () => {
    if (!TOKEN_SHAPE.test(token)) {
      setLoad({ state: "missing" });
      return;
    }
    setRefreshing(true);
    const { data, error } = await supabase.rpc("hotel_arrivals", { p_token: token });
    setRefreshing(false);
    if (error) {
      // Keep showing the last good list through a blip; only an empty screen
      // needs the error in its place.
      setLoad((prev) => (prev.state === "ok" ? prev : { state: "error", message: error.message }));
      return;
    }
    setLoad(data ? { state: "ok", data: data as HotelArrivals } : { state: "missing" });
  }, [token]);

  useEffect(() => {
    fetchList();
    const tick = () => {
      if (document.visibilityState === "visible") fetchList();
    };
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [fetchList]);

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "20px 16px 60px" }}>
      <OfflineBanner online={online} detail="The list below is the last one we loaded; it will refresh when you're back online." />
      {load.state === "loading" && (
        <div aria-busy="true">
          <Skeleton width="60%" height={28} />
          <div style={{ height: 12 }} />
          <Skeleton width="100%" height={120} />
          <div style={{ height: 12 }} />
          <Skeleton width="100%" height={160} />
        </div>
      )}
      {load.state === "missing" && (
        <ErrorState
          title="This link isn't in use"
          message="It may have been replaced with a new one. Please ask the family who sent it for the current link."
        />
      )}
      {load.state === "error" && <ErrorState message={load.message} onRetry={fetchList} busy={refreshing} />}
      {load.state === "ok" && <Board data={load.data} refreshing={refreshing} onRefresh={fetchList} />}
    </main>
  );
}

function Board({ data, refreshing, onRefresh }: { data: HotelArrivals; refreshing: boolean; onRefresh: () => void }) {
  const days = useMemo(() => groupByArrivalDay(data.parties), [data.parties]);
  const meals = useMemo(() => mealTally(data.parties), [data.parties]);

  return (
    <>
      <header style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--color-text-muted)", fontSize: 13 }}>
            <Hotel size={15} aria-hidden /> {data.hotel}
          </div>
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 26, margin: "4px 0 2px", lineHeight: 1.2 }}>Guests arriving</h1>
          <div style={{ fontSize: 14, color: "var(--color-text-muted)" }}>
            For the wedding of {data.wedding}
            {data.date_line ? ` · ${data.date_line}` : ""}
          </div>
          <div role="status" aria-live="polite" style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
            Updated {clock(data.generated_at)} · this page keeps itself up to date
          </div>
        </div>
        <div className="no-print" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" className="btn-anim" style={btnGhost} onClick={onRefresh} disabled={refreshing} aria-label="Refresh now">
            {refreshing ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => window.print()}>
            <Printer size={14} /> Print
          </button>
          <ThemeToggle compact />
        </div>
      </header>

      <section className="print-keep" style={{ ...card, display: "flex", flexWrap: "wrap", gap: 18, marginBottom: 18 }} aria-label="Totals">
        <Total icon={Users} label="People" value={data.totals.people} />
        <Total icon={BedDouble} label="Rooms" value={data.totals.rooms} />
        <Total icon={CalendarDays} label="Families / parties" value={data.totals.parties} />
        {meals.length > 0 && (
          <div style={{ flexBasis: "100%", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
            <Utensils size={14} color="var(--color-text-muted)" aria-hidden />
            <span style={{ color: "var(--color-text-muted)" }}>Meals:</span>
            {meals.map((m) => (
              <span
                key={m.bucket}
                style={{ padding: "2px 10px", borderRadius: 999, background: "var(--color-surface-alt)", color: "var(--color-text)" }}
              >
                {m.bucket} {m.people}
              </span>
            ))}
          </div>
        )}
      </section>

      {days.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)", fontSize: 14, lineHeight: 1.6 }}>
          No guests have been given rooms here yet. This page fills in by itself as the family assigns them.
        </div>
      ) : (
        days.map((day) => (
          <section key={day.date} style={{ marginBottom: 22 }}>
            <h2 style={{ fontSize: 15, margin: "0 0 10px", display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-heading)", fontSize: 18 }}>Arriving {formatStayDate(day.date)}</span>
              <span style={{ fontWeight: 400, fontSize: 13, color: "var(--color-text-muted)" }}>
                {day.parties.length} {day.parties.length === 1 ? "party" : "parties"} · {day.people}{" "}
                {day.people === 1 ? "person" : "people"} · {day.rooms} {day.rooms === 1 ? "room" : "rooms"}
              </span>
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {day.parties.map((p) => (
                <PartyCard key={`${p.name}-${p.check_in}-${p.rooms.map((r) => r.room).join("|")}`} p={p} />
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}

function Total({ icon: Icon, label, value }: { icon: React.ComponentType<{ size?: number }>; label: string; value: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 120 }}>
      <span aria-hidden style={{ color: "var(--color-primary)", display: "inline-flex" }}>
        <Icon size={18} />
      </span>
      <div>
        <div style={{ fontSize: 22, fontWeight: 700, fontFamily: "var(--font-heading)", lineHeight: 1 }}>{value}</div>
        <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{label}</div>
      </div>
    </div>
  );
}

function PartyCard({ p }: { p: ArrivalParty }) {
  const nights = nightsOf(p);
  return (
    <article className="print-keep" style={{ ...card, padding: "14px 16px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 16.5 }}>{p.name}</h3>
        <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
          {p.people} {p.people === 1 ? "person" : "people"}
        </span>
        <span style={{ marginLeft: "auto", fontSize: 13, color: "var(--color-text-muted)" }}>
          {formatStayDate(p.check_in)} → {formatStayDate(p.check_out)} · {nights} {nights === 1 ? "night" : "nights"}
        </span>
      </div>

      <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "flex", flexWrap: "wrap", gap: 8 }}>
        {p.rooms.map((r, i) => (
          <li
            key={`${r.room}-${r.first_night}-${i}`}
            style={{ fontSize: 13, padding: "4px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}
          >
            <strong>{r.room}</strong>
            {r.people ? ` · ${r.people} ${r.people === 1 ? "person" : "people"}` : ""}
            {r.first_night !== p.check_in || r.last_night !== addDaysISO(p.check_out, -1)
              ? ` · nights ${formatStayDate(r.first_night)}${r.first_night === r.last_night ? "" : ` – ${formatStayDate(r.last_night)}`}`
              : ""}
          </li>
        ))}
      </ul>

      <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "flex", flexDirection: "column", gap: 4 }}>
        {p.members.map((m) => {
          const meal = normalizePlate(m.meal);
          return (
            <li key={m.name} style={{ fontSize: 13.5, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span>
                {m.name}
                {m.people > 1 ? <span style={{ color: "var(--color-text-muted)" }}> (+{m.people - 1})</span> : null}
              </span>
              {meal && (
                <span style={{ fontSize: 12, padding: "1px 8px", borderRadius: 999, background: "var(--color-surface-alt)" }}>{meal}</span>
              )}
              {!m.confirmed && <span style={{ fontSize: 12, color: "var(--color-warning-fg)" }}>not yet confirmed</span>}
            </li>
          );
        })}
      </ul>

      {p.notes.length > 0 && (
        <div style={{ marginTop: 10, fontSize: 13, color: "var(--color-text)", display: "flex", gap: 6, alignItems: "flex-start" }}>
          <StickyNote size={14} color="var(--color-text-muted)" style={{ marginTop: 2, flexShrink: 0 }} aria-hidden />
          <span>{p.notes.join(" · ")}</span>
        </div>
      )}
    </article>
  );
}

