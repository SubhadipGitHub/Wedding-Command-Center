"use client";

import React from "react";
import { BedDouble, CalendarDays, MapPin, Navigation } from "lucide-react";
import { formatEventDate } from "./EventCards";
import { addDaysISO } from "../../../lib/dates";

// One room the family has put this guest in. Read live from rsvp_room(token),
// so the moment a room is assigned in the Command Deck it appears here.
export type RoomRow = {
  hotel_name: string | null;
  hotel_location: string | null;
  room_label: string | null;
  slot_number: number | null;
  check_in: string | null;
  check_out: string | null;
  assignment_date: string | null;
};

// Same rule the Command Deck uses: a pasted link is already a map, anything
// else is an address we hand to Google Maps as a search.
function mapsUrl(location: string) {
  const t = location.trim();
  if (/^https?:\/\//i.test(t)) return t;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}`;
}

function isUrl(location: string) {
  return /^https?:\/\//i.test(location.trim());
}

function roomName(r: RoomRow) {
  return r.room_label || (r.slot_number != null ? `Room ${r.slot_number}` : null);
}

const label: React.CSSProperties = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  letterSpacing: 0.3,
  textTransform: "uppercase",
  color: "var(--color-text-muted)",
  marginBottom: 10,
};

const detailRow: React.CSSProperties = {
  display: "flex",
  gap: 9,
  fontSize: 14,
  color: "var(--color-text-muted)",
  lineHeight: 1.5,
};

function DetailIcon({ children }: { children: React.ReactNode }) {
  return <span style={{ flexShrink: 0, marginTop: 2, color: "var(--color-accent)" }}>{children}</span>;
}

// A party too big for one room spills into a second, and the older per-guest
// flow can write one row per night — so rooms that share a hotel and the same
// dates are shown as one stay listing several rooms, not as repeated cards.
type Stay = { hotel: string | null; location: string | null; from: string | null; to: string | null; rooms: string[] };

function groupStays(rooms: RoomRow[]): Stay[] {
  const out: Stay[] = [];
  for (const r of rooms) {
    // A dated row is that one night; an undated row is the whole booking.
    const from = r.assignment_date || r.check_in;
    const to = r.assignment_date || r.check_out;
    const key = `${r.hotel_name}|${from}|${to}`;
    let stay = out.find((s) => `${s.hotel}|${s.from}|${s.to}` === key);
    if (!stay) {
      stay = { hotel: r.hotel_name, location: r.hotel_location, from, to, rooms: [] };
      out.push(stay);
    }
    const name = roomName(r);
    if (name && !stay.rooms.includes(name)) stay.rooms.push(name);
  }
  return out;
}

function joinRooms(rooms: string[]) {
  if (rooms.length <= 1) return rooms[0] || null;
  return `${rooms.slice(0, -1).join(", ")} and ${rooms[rooms.length - 1]}`;
}

export default function StayCard({
  rooms,
  requested,
  arrival,
  departure,
}: {
  rooms: RoomRow[];
  requested: boolean;
  arrival: string | null;
  departure: string | null;
}) {
  // Nothing to say to a guest who never asked for a room and hasn't been given
  // one — the section simply isn't theirs.
  if (rooms.length === 0 && !requested) return null;

  const stays = groupStays(rooms);

  return (
    <div style={{ marginBottom: 24 }}>
      <span style={label}>Where you&apos;re staying</span>

      {stays.length === 0 ? (
        <div
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            background: "var(--color-surface-alt)",
            padding: "16px 18px",
            fontSize: 14,
            color: "var(--color-text-muted)",
            lineHeight: 1.6,
          }}
        >
          We&apos;re sorting out your room now — this page will show the hotel and room number as soon as it&apos;s
          confirmed, so keep your link handy.
          {(arrival || departure) && (
            <div style={{ marginTop: 10, ...detailRow }}>
              <DetailIcon>
                <CalendarDays size={15} />
              </DetailIcon>
              <span>
                You asked for {arrival ? formatEventDate(arrival) : "your arrival"} to{" "}
                {departure ? formatEventDate(departure) : "your departure"}.
              </span>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {stays.map((stay, i) => {
            const rooms = joinRooms(stay.rooms);
            const link = stay.location ? mapsUrl(stay.location) : null;
            return (
              <div
                key={`${stay.hotel}-${stay.from}-${i}`}
                className="fade-slide-up"
                style={{
                  animationDelay: `${i * 70}ms`,
                  border: "1px solid var(--color-border)",
                  borderLeft: "3px solid var(--color-primary)",
                  borderRadius: "var(--radius-lg)",
                  background: "var(--color-surface)",
                  boxShadow: "var(--shadow-sm)",
                  padding: "16px 18px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontFamily: "var(--font-heading)", fontSize: 18, lineHeight: 1.3 }}>
                  {stay.hotel || "Your hotel"}
                </div>

                {rooms && (
                  <div style={detailRow}>
                    <DetailIcon>
                      <BedDouble size={15} />
                    </DetailIcon>
                    <span style={{ color: "var(--color-text)", fontWeight: 600 }}>{rooms}</span>
                  </div>
                )}

                {stay.from && (
                  <div style={detailRow}>
                    <DetailIcon>
                      <CalendarDays size={15} />
                    </DetailIcon>
                    <span>
                      Check in {formatEventDate(stay.from)}
                      {stay.to && (
                        <>
                          <br />
                          {/* `to` is the last night held; they leave the morning after. */}
                          Check out {formatEventDate(addDaysISO(stay.to, 1))}
                        </>
                      )}
                    </span>
                  </div>
                )}

                {stay.location && !isUrl(stay.location) && (
                  <div style={detailRow}>
                    <DetailIcon>
                      <MapPin size={15} />
                    </DetailIcon>
                    <span>{stay.location}</span>
                  </div>
                )}

                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-anim"
                    style={{
                      alignSelf: "flex-start",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      marginTop: 2,
                      padding: "8px 14px",
                      borderRadius: 999,
                      border: "1px solid var(--color-primary)",
                      color: "var(--color-primary)",
                      fontSize: 13.5,
                      fontWeight: 600,
                      textDecoration: "none",
                    }}
                  >
                    <Navigation size={14} /> Open in Maps
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
