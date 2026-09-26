"use client";

// Rooms tab → Arrivals by hotel.
//
// One row per hotel with a booking: how many people and rooms it's expecting,
// whether the hotel has opened the latest version of its list, and the ways to
// hand them the link. The list itself comes from admin_hotel_arrivals(), which
// reads the same hotel_arrivals_list() the hotel's own page does — so what the
// family previews here is exactly what the front desk sees (migration
// 20261002).
//
// It reloads whenever the deck reloads its rooms (`version`), and once a
// minute besides, so "seen by the hotel" moves on its own when they open it.

import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, Copy, ExternalLink, Eye, EyeOff, Hotel as HotelIcon, MessageCircle, RefreshCcw } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btnGhost, card } from "../../lib/ui";
import { siteOrigin, toWhatsAppDigits, whatsappUrl } from "../../lib/format";
import type { Hotel } from "../../lib/types";
import {
  formatStayDate,
  groupByArrivalDay,
  hotelLinkMessage,
  nightsOf,
  seenState,
  type AdminHotelArrivals,
} from "../../lib/arrivals";
import { daysSince } from "../../lib/reminders";
import { SectionHeader } from "./ui";

const REFRESH_MS = 60_000;

export function arrivalsLink(token: string) {
  return `${siteOrigin()}/arrivals/${token}`;
}

export default function ArrivalsPanel({
  hotels,
  hotelIdsWithBookings,
  version,
  wedding,
  canEdit,
  onError,
  onToast,
}: {
  hotels: Hotel[];
  /** Only hotels with a booking have anyone to expect. */
  hotelIdsWithBookings: Set<string>;
  /** Changes whenever the deck reloads its rooms, bookings or guests. */
  version: unknown;
  /** How the wedding is named in the message to the hotel. */
  wedding: string;
  canEdit: boolean;
  onError: (message: string | null) => void;
  onToast: (message: string) => void;
}) {
  const [lists, setLists] = useState<Record<string, AdminHotelArrivals>>({});
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const shown = hotels.filter((h) => hotelIdsWithBookings.has(h.id));
  const shownKey = shown.map((h) => h.id).join(",");

  const loadAll = useCallback(async () => {
    const ids = shownKey ? shownKey.split(",") : [];
    const results = await Promise.all(ids.map((id) => supabase.rpc("admin_hotel_arrivals", { p_hotel: id })));
    const next: Record<string, AdminHotelArrivals> = {};
    let absent = false;
    results.forEach((r, i) => {
      if (r.error) {
        // A database without 20261002 has no such function: say which file,
        // once, rather than an error per hotel.
        if (/admin_hotel_arrivals|schema cache|does not exist/i.test(r.error.message)) absent = true;
        return;
      }
      if (r.data) next[ids[i]] = r.data as AdminHotelArrivals;
    });
    setMissing(absent);
    setLists(next);
  }, [shownKey]);

  useEffect(() => {
    loadAll();
  }, [loadAll, version]);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") loadAll();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [loadAll]);

  async function copyLink(a: AdminHotelArrivals) {
    try {
      await navigator.clipboard.writeText(arrivalsLink(a.token));
      onToast(`Link for ${a.hotel} copied.`);
    } catch {
      onError(`Couldn't copy automatically. The link is: ${arrivalsLink(a.token)}`);
    }
  }

  function sendOnWhatsApp(h: Hotel, a: AdminHotelArrivals) {
    const message = hotelLinkMessage({ hotel: a.hotel, wedding, link: arrivalsLink(a.token) });
    window.open(whatsappUrl(toWhatsAppDigits(h.contact_phone), message), "_blank", "noreferrer");
  }

  async function rotate(a: AdminHotelArrivals) {
    if (!window.confirm(`Give ${a.hotel} a new link? The one they have stops working straight away, so you'll need to send them the new one.`)) return;
    onError(null);
    const { error } = await supabase.rpc("admin_rotate_hotel_arrivals_link", { p_hotel: a.hotel_id });
    if (error) {
      onError(error.message);
      return;
    }
    onToast(`New link for ${a.hotel}. The old one no longer works.`);
    await loadAll();
  }

  return (
    <div style={{ ...card, marginBottom: 20 }}>
      <SectionHeader
        icon={HotelIcon}
        title="Arrivals by hotel"
        help="Each hotel gets a private link to its own live list: who is arriving, their rooms, nights, meal preferences and room notes — never phone numbers or costs. It updates by itself as you assign rooms, and this tells you whether the hotel has opened the latest version."
      />

      {missing ? (
        <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
          Run <code>supabase/migrations/20261002_hotel_arrivals.sql</code> to switch on hotel arrivals lists.
        </p>
      ) : shown.length === 0 ? (
        <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
          No hotel bookings yet — each hotel appears here once it has one.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
          {shown.map((h) => {
            const a = lists[h.id];
            const isOpen = open === h.id;
            return (
              <div key={h.id} style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>{h.name}</div>
                    <div style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 2 }}>
                      {a
                        ? `${a.totals.people} ${a.totals.people === 1 ? "person" : "people"} · ${a.totals.rooms} ${a.totals.rooms === 1 ? "room" : "rooms"} allotted`
                        : "Loading…"}
                    </div>
                    {a && <SeenLine a={a} />}
                  </div>
                  {a && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" className="btn-anim" style={smallBtn} onClick={() => sendOnWhatsApp(h, a)}>
                        <MessageCircle size={13} /> Send on WhatsApp
                      </button>
                      <button type="button" className="btn-anim" style={smallBtn} onClick={() => copyLink(a)} aria-label={`Copy the link for ${h.name}`}>
                        <Copy size={13} />
                      </button>
                      <a
                        className="btn-anim"
                        style={{ ...smallBtn, textDecoration: "none" }}
                        href={arrivalsLink(a.token)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open what ${h.name} sees`}
                      >
                        <ExternalLink size={13} />
                      </a>
                      {canEdit && (
                        <button type="button" className="btn-anim" style={smallBtn} onClick={() => rotate(a)} aria-label={`Give ${h.name} a new link`}>
                          <RefreshCcw size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-anim"
                        style={smallBtn}
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : h.id)}
                      >
                        List <ChevronDown size={13} style={{ transform: isOpen ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    </div>
                  )}
                </div>

                {a && isOpen && (
                  <div className="fade-slide-down" style={{ marginTop: 12 }}>
                    {a.parties.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
                        Nobody has a room here yet. Assign rooms on the map above and they'll appear here — and on the hotel's link.
                      </p>
                    ) : (
                      groupByArrivalDay(a.parties).map((day) => (
                        <div key={day.date} style={{ marginBottom: 10 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--color-text-muted)", marginBottom: 4 }}>
                            Arriving {formatStayDate(day.date)} · {day.people} {day.people === 1 ? "person" : "people"}
                          </div>
                          {day.parties.map((p, i) => (
                            <div key={`${p.name}-${i}`} style={{ fontSize: 13, padding: "4px 0", borderBottom: "1px solid var(--color-surface-alt)" }}>
                              <strong>{p.name}</strong> · {p.people} {p.people === 1 ? "person" : "people"} · {p.rooms.map((r) => r.room).join(", ")} ·{" "}
                              {nightsOf(p)} {nightsOf(p) === 1 ? "night" : "nights"}, out {formatStayDate(p.check_out)}
                              {p.members.some((m) => !m.confirmed) && (
                                <span style={{ color: "var(--color-warning-fg)" }}> · some not yet confirmed</span>
                              )}
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const smallBtn: React.CSSProperties = { ...btnGhost, padding: "5px 10px", fontSize: 12.5, minHeight: 32 };

function SeenLine({ a }: { a: AdminHotelArrivals }) {
  const state = seenState(a);
  const when = a.seen_at ? agoText(a.seen_at) : "";
  if (state === "never") {
    return (
      <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 3, display: "flex", gap: 5, alignItems: "center" }}>
        <EyeOff size={12} aria-hidden /> The hotel hasn't opened their link yet
      </div>
    );
  }
  if (state === "current") {
    return (
      <div style={{ fontSize: 12.5, color: "var(--color-success-fg)", marginTop: 3, display: "flex", gap: 5, alignItems: "center" }}>
        <Eye size={12} aria-hidden /> The hotel has seen the latest list ({when})
      </div>
    );
  }
  return (
    <div style={{ fontSize: 12.5, color: "var(--color-warning-fg)", marginTop: 3, display: "flex", gap: 5, alignItems: "center" }}>
      <Eye size={12} aria-hidden /> Rooms changed since the hotel last looked ({when}) — worth a message
    </div>
  );
}

function agoText(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const d = daysSince(iso);
  if (d === 0) return `${Math.floor(mins / 60)} h ago`;
  return d === 1 ? "yesterday" : `${d} days ago`;
}
