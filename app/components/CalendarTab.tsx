"use client";

// The Calendar tab: the room-booking grid, and beds wanted against beds held,
// night by night. Every night is clickable: the page opens that night's rooms,
// across every hotel, underneath (RoomBoard).
//
// Moved out of app/page.tsx as it was. It only draws what the page has
// already derived — the date axis, the per-night bed counts, the bookings —
// so the counting stays where the Overview and the Guests tab can share it.

import React from "react";
import { BedDouble, CalendarDays, Grid3x3 } from "lucide-react";
import { card } from "../../lib/ui";
import { paymentBg, paymentFg } from "../../lib/format";
import type { Hotel, RoomBooking } from "../../lib/types";
import { SectionHeader } from "./ui";

export type CalendarView = "bookings" | "beds";

/** One night on the "beds by night" view. */
export type NightBeds = {
  date: string;
  needed: number;
  assigned: number;
  short: number;
  events: string[];
};

export default function CalendarTab({
  view,
  onViewChange,
  calendarDates,
  bedsByNight,
  bookings,
  hotelById,
  eventDateById,
  assignedCountForBookingOnDate,
  openNight,
  onOpenNight,
}: {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
  /** Every night from the first event or booking to the last. */
  calendarDates: string[];
  bedsByNight: NightBeds[];
  bookings: RoomBooking[];
  hotelById: Record<string, Hotel>;
  /** Ceremony slug → its date. */
  eventDateById: Record<string, string>;
  assignedCountForBookingOnDate: (bookingId: string, date: string) => number;
  /** The night currently open below the grid, if any. */
  openNight: string | null;
  onOpenNight: (date: string) => void;
}) {
  // A date heading that opens the night's rooms.
  const nightHead = (date: string, events: string[]) => (
    <button
      key={date}
      type="button"
      className={"calendar-night-btn" + (openNight === date ? " active" : "")}
      aria-pressed={openNight === date}
      onClick={() => onOpenNight(date)}
      title={`Open every hotel and room for ${date}`}
    >
      {date.slice(5)}
      {events.length > 0 && <div style={{ fontSize: 10, color: "var(--color-primary)" }}>{events.join(", ")}</div>}
    </button>
  );

  return (
    <div key="calendar" className="fade-slide-up" style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
        <SectionHeader
          icon={CalendarDays}
          title={view === "bookings" ? "Calendar — room bookings" : "Calendar — beds by night"}
          help={
            view === "bookings"
              ? "Each row is a booking; shaded cells are the nights it covers. Cell text is rooms in use / rooms booked. Color follows payment status (green = paid, amber = partial, red = pending). Click a date or a cell to open that night's rooms."
              : "Beds wanted against beds already held, one column per night. Wanted counts confirmed guests who asked for a room, on every night their invited ceremonies span. Held counts the people actually assigned to a room that night — a whole-stay assignment covers every night of its booking. Click a date to open that night's rooms."
          }
        />
        <div className="view-toggle">
          <button
            type="button"
            className={"view-toggle-btn" + (view === "bookings" ? " active" : "")}
            onClick={() => onViewChange("bookings")}
          >
            <Grid3x3 size={13} /> Bookings
          </button>
          <button
            type="button"
            className={"view-toggle-btn" + (view === "beds" ? " active" : "")}
            onClick={() => onViewChange("beds")}
          >
            <BedDouble size={13} /> Beds by night
          </button>
        </div>
      </div>
      {view === "beds" ? (
        calendarDates.length === 0 ? (
          <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
            No event dates or bookings yet — nothing to lay a night against.
          </p>
        ) : (
          <div className="scroll-x" style={{ marginTop: 14 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `200px repeat(${calendarDates.length}, 84px)`,
                gap: 3,
                minWidth: 200 + calendarDates.length * 87,
              }}
            >
              <div />
              {bedsByNight.map((d) => nightHead(d.date, d.events))}

              <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                <strong>Beds wanted</strong>
                <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>confirmed, asked for a room</span>
              </div>
              {bedsByNight.map((d) => (
                <div
                  key={d.date}
                  style={{
                    background: d.needed > 0 ? "var(--color-surface-alt)" : "transparent",
                    color: d.needed > 0 ? "var(--color-text)" : "var(--color-text-faint)",
                    borderRadius: 4,
                    fontSize: 12,
                    textAlign: "center",
                    padding: "8px 0",
                  }}
                >
                  {d.needed || "—"}
                </div>
              ))}

              <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                <strong>Beds held</strong>
                <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>already assigned a room</span>
              </div>
              {bedsByNight.map((d) => (
                <div
                  key={d.date}
                  style={{
                    background: d.assigned > 0 ? "var(--color-success-bg)" : "transparent",
                    color: d.assigned > 0 ? "var(--color-success-fg)" : "var(--color-text-faint)",
                    borderRadius: 4,
                    fontSize: 12,
                    textAlign: "center",
                    padding: "8px 0",
                  }}
                >
                  {d.assigned || "—"}
                </div>
              ))}

              <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                <strong>Short</strong>
                <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>still to place</span>
              </div>
              {bedsByNight.map((d) => (
                <div
                  key={d.date}
                  style={{
                    background: d.short > 0 ? "var(--color-danger-bg)" : d.needed > 0 ? "var(--color-success-bg)" : "transparent",
                    color: d.short > 0 ? "var(--color-danger-fg)" : d.needed > 0 ? "var(--color-success-fg)" : "var(--color-text-faint)",
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    textAlign: "center",
                    padding: "8px 0",
                  }}
                >
                  {d.needed === 0 ? "—" : d.short > 0 ? d.short : "0"}
                </div>
              ))}
            </div>
          </div>
        )
      ) : calendarDates.length === 0 || bookings.length === 0 ? (
        <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>No bookings yet.</p>
      ) : (
        <div className="scroll-x" style={{ marginTop: 14 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `200px repeat(${calendarDates.length}, 84px)`,
              gap: 3,
              minWidth: 200 + calendarDates.length * 87,
            }}
          >
            <div />
            {calendarDates.map((d) => {
              const evNames = Object.entries(eventDateById)
                .filter(([, v]) => v === d)
                .map(([k]) => k);
              return nightHead(d, evNames);
            })}
            {bookings.map((b) => (
              <React.Fragment key={b.id}>
                <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  <strong>{hotelById[b.hotel_id]?.name || "—"}</strong>
                  <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>{b.rooms_booked} rooms</span>
                </div>
                {calendarDates.map((d) => {
                  const inRange = d >= b.start_date && d <= b.end_date;
                  const assignedCount = inRange ? assignedCountForBookingOnDate(b.id, d) : 0;
                  const cellStyle: React.CSSProperties = {
                    // No payment status for a coordinator (20261015): a neutral cell, not "unpaid".
                    background: inRange ? (b.payment_status ? paymentBg(b.payment_status) : "var(--color-surface-alt)") : "transparent",
                    color: inRange ? (b.payment_status ? paymentFg(b.payment_status) : "var(--color-text-muted)") : "var(--color-text-faint)",
                    borderRadius: 4,
                    fontSize: 11,
                    textAlign: "center",
                    padding: "8px 0",
                    transition: "background var(--transition-fast)",
                  };
                  if (!inRange) return <div key={d} style={cellStyle} />;
                  return (
                    <button
                      key={d}
                      type="button"
                      className="calendar-cell-btn"
                      style={cellStyle}
                      onClick={() => onOpenNight(d)}
                      aria-label={`${hotelById[b.hotel_id]?.name || "Booking"}, ${d}: ${assignedCount} of ${b.rooms_booked} rooms in use. Open this night's rooms.`}
                    >
                      {`${assignedCount}/${b.rooms_booked}`}
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
