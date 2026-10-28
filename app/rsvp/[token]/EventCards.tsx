"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, CheckCheck, Clock3, MapPin, Navigation, Shirt } from "lucide-react";
import EventArt, { taglineFor } from "./EventArt";
import SwipeTrack from "./SwipeTrack";
import { hasArt } from "./InviteArt";
import { Marigold, Rosette, ShankhaPola } from "./Ornaments";

// Everything a guest is shown about one ceremony. Read live from
// rsvp_events(token) on every load, so an edit in the Command Deck reaches
// every invitation without re-sending a link.
export type EventRow = {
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
  hero_image_url: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseDate(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00");
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatEventDate(iso: string | null) {
  const d = parseDate(iso);
  if (!d) return null;
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function formatTimeRange(start: string | null, end: string | null) {
  if (!start) return null;
  return end ? `${start.slice(0, 5)} – ${end.slice(0, 5)}` : `from ${start.slice(0, 5)}`;
}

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

// `priority` is set on the first card only. That photo is the largest thing above
// the fold on a guest's invitation — it *is* the LCP element — and lazy-loading
// it meant the browser deliberately waited before fetching the one image the
// score is measured against. Every card below it stays lazy.
function Hero({ event, priority, live }: { event: EventRow; priority: boolean; live: boolean }) {
  // A photo when the family has set one, the ceremony's illustration when they
  // haven't — and the illustration again if the photo fails to load, so a dead
  // link never leaves a grey hole on someone's invitation.
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const url = event.hero_image_url?.trim();
  const showPhoto = !!url && !broken;

  // An image that failed while the page was still loading has already fired its
  // error event by the time React attaches a handler, so check it on mount too.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [url]);

  return (
    <div
      // `is-live` is the slide on screen: its picture drifts slowly, the
      // others hold still.
      className={`event-hero event-hero--lg${live ? " is-live" : ""}`}
      style={{
        position: "relative",
        // Height (and its smaller phone value) lives in globals.css so the
        // media query can reach it.
        // The illustrations are drawn without a backdrop so this warm ground
        // runs the full width of the card whatever shape the card is.
        background: showPhoto
          ? "var(--color-surface-alt)"
          : "linear-gradient(155deg, var(--color-accent-light) 0%, var(--color-surface-alt) 100%)",
        overflow: "hidden",
      }}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={url}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          onError={() => setBroken(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : (
        <EventArt slug={event.event_id} name={event.name} priority={priority} />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: showPhoto
            ? "linear-gradient(to top, rgba(32,29,26,0.45) 0%, rgba(32,29,26,0) 55%)"
            : "none",
        }}
      />
    </div>
  );
}

// The day, on a scalloped shola rosette pinned to the corner of the picture.
function DateStamp({ iso }: { iso: string | null }) {
  const d = parseDate(iso);
  if (!d) return null;
  return (
    <div className="event-datestamp">
      <Rosette className="event-datestamp-rosette" />
      <span className="event-datestamp-day">{d.getDate()}</span>
      <span className="event-datestamp-month">{MONTHS[d.getMonth()]}</span>
    </div>
  );
}

// One ceremony, laid out as a single frame of the carousel. Always fully open:
// there is only one on screen at a time, so there is nothing to collapse for.
function EventCard({
  event,
  index,
  active,
  selectable,
  selected,
  onToggle,
}: {
  event: EventRow;
  index: number;
  active: boolean;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const when = formatEventDate(event.event_date);
  const time = formatTimeRange(event.start_time, event.end_time);
  // True only in the fallback case — the event exists on the invitation but we
  // have nothing filled in for it yet.
  const bare = !when && !time && !event.venue_name && !event.venue_address && !event.dress_code && !event.guest_note;

  return (
    <div
      className="event-card"
      style={{
        // For the kantha stitch drawn round the inside (.event-card::after).
        position: "relative",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        border: `1px solid ${selected ? "var(--color-primary)" : "var(--color-border)"}`,
        borderRadius: "var(--radius-lg)",
        background: "var(--color-surface)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
      }}
    >
      {/* The red border of a laal-paar sari, along the top of every card. */}
      <div className={`laal-paar${hasArt("mask-laal-paar") ? " has-motif" : ""}`} aria-hidden />
      <div style={{ position: "relative" }}>
        <Hero event={event} priority={index === 0} live={active} />
        <DateStamp iso={event.event_date} />
        {selected && (
          <div
            className="scale-in"
            style={{
              position: "absolute",
              top: 12,
              right: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              background: "var(--gradient-primary)",
              color: "var(--color-on-primary)",
              borderRadius: 999,
              padding: "5px 11px",
              fontSize: 12.5,
              fontWeight: 600,
              boxShadow: "var(--shadow-md)",
            }}
          >
            <ShankhaPola size={15} /> You&apos;re in
          </div>
        )}
      </div>

      <div style={{ padding: "14px 16px 4px", display: "flex", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {event.parent_name && (
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: 1.2,
                textTransform: "uppercase",
                color: "var(--color-accent)",
                marginBottom: 3,
              }}
            >
              {event.parent_name}
            </div>
          )}
          <div style={{ fontFamily: "var(--font-heading)", fontSize: 21, lineHeight: 1.2, color: "var(--color-text)" }}>
            {event.name}
          </div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 3, fontStyle: "italic" }}>
            {taglineFor(event.event_id, event.name)}
          </div>
        </div>
        {time && (
          <span
            style={{
              flexShrink: 0,
              fontSize: 12.5,
              fontWeight: 600,
              color: "var(--color-primary)",
              background: "var(--color-accent-light)",
              borderRadius: 999,
              padding: "4px 10px",
              whiteSpace: "nowrap",
            }}
          >
            {time}
          </span>
        )}
      </div>

      <div style={{ padding: "10px 16px 16px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        {when && (
          <div style={detailRow}>
            <DetailIcon>
              <CalendarDays size={15} />
            </DetailIcon>
            <span style={{ color: "var(--color-text)" }}>
              {when}
              {time ? ` · ${time}` : ""}
            </span>
          </div>
        )}

        {(event.venue_name || event.venue_address) && (
          <div style={detailRow}>
            <DetailIcon>
              <MapPin size={15} />
            </DetailIcon>
            <span>
              {event.venue_name && (
                <strong style={{ color: "var(--color-text)", fontWeight: 600 }}>{event.venue_name}</strong>
              )}
              {event.venue_name && event.venue_address ? <br /> : null}
              {event.venue_address}
            </span>
          </div>
        )}

        {event.dress_code && (
          <div style={detailRow}>
            <DetailIcon>
              <Shirt size={15} />
            </DetailIcon>
            <span>
              <strong style={{ color: "var(--color-text)", fontWeight: 600 }}>Dress code</strong> — {event.dress_code}
            </span>
          </div>
        )}

        {event.guest_note && (
          <div style={detailRow}>
            <DetailIcon>
              <Clock3 size={15} />
            </DetailIcon>
            <span>{event.guest_note}</span>
          </div>
        )}

        {bare && (
          <div style={{ ...detailRow, fontStyle: "italic" }}>
            <span>Venue, timings and dress code are still being finalised — this page will show them as soon as they are.</span>
          </div>
        )}

        {event.venue_map_url && (
          <a
            href={event.venue_map_url}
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

      {selectable && (
        <div
          style={{
            borderTop: "1px solid var(--color-border)",
            background: selected ? "var(--color-accent-light)" : "var(--color-surface-alt)",
            padding: "10px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            transition: "background var(--transition-base)",
          }}
        >
          <span style={{ fontSize: 13.5, color: selected ? "var(--color-primary)" : "var(--color-text-muted)" }}>
            {selected ? "We'll see you here" : "Not attending this one"}
          </span>
          <button
            type="button"
            className="btn-anim"
            onClick={onToggle}
            aria-pressed={selected}
            style={{
              padding: "7px 15px",
              borderRadius: 999,
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "var(--font-body)",
              border: `1px solid ${selected ? "var(--color-primary)" : "var(--color-border)"}`,
              background: selected ? "var(--gradient-primary)" : "var(--color-surface)",
              color: selected ? "var(--color-on-primary)" : "var(--color-text)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              whiteSpace: "nowrap",
            }}
          >
            {selected ? (
              <>
                <Check size={14} /> Count me in
              </>
            ) : (
              "Count me in"
            )}
          </button>
        </div>
      )}
    </div>
  );
}

// Every ceremony a guest is invited to, in one frame they swipe through rather
// than a column they scroll past. A carousel hides whatever is off screen, so
// the dots carry the one thing a guest must not miss — which ceremonies they
// have said yes to — and a line under them counts it.
export default function EventCards({
  events,
  celebrationName,
  selectable,
  selected,
  onToggle,
}: {
  events: EventRow[];
  celebrationName: string | null;
  selectable: boolean;
  selected: string[];
  onToggle: (eventId: string) => void;
}) {
  // Opens on the next ceremony that hasn't happened yet.
  const startIndex = useMemo(() => {
    if (events.length === 0) return 0;
    const today = new Date().toISOString().slice(0, 10);
    const next = events.findIndex((e) => e.event_date && e.event_date >= today);
    return next >= 0 ? next : 0;
  }, [events]);

  if (events.length === 0) return null;

  const chosen = events.filter((e) => selected.includes(e.event_id)).length;
  const allChosen = chosen === events.length;

  return (
    <div className="reveal" style={{ marginBottom: 24 }}>
      <div className="invite-eyebrow">The celebrations</div>
      <h2 className="invite-section-title">
        {celebrationName ? `${celebrationName} — your invitation` : "Your invitation"}
      </h2>
      <SwipeTrack
        count={events.length}
        label="Ceremonies you're invited to"
        initialIndex={startIndex}
        slideLabel={(i) => events[i].name}
        renderSlide={(i, active) => (
          <EventCard
            event={events[i]}
            index={i}
            active={active}
            selectable={selectable}
            selected={selected.includes(events[i].event_id)}
            onToggle={() => onToggle(events[i].event_id)}
          />
        )}
        renderDot={(i, active) => {
          const on = selected.includes(events[i].event_id);
          return (
            <span className={`event-dot${on ? " is-chosen" : ""}${active ? " is-active" : ""}`}>
              <Marigold on={on} />
            </span>
          );
        }}
        footer={
          selectable ? (
            <div className="event-tally">
              <span>
                {chosen} of {events.length} {events.length === 1 ? "ceremony" : "ceremonies"} selected
              </span>
              {!allChosen && events.length > 1 && (
                <button
                  type="button"
                  className="event-tally-all btn-anim"
                  onClick={() =>
                    events.forEach((e) => {
                      if (!selected.includes(e.event_id)) onToggle(e.event_id);
                    })
                  }
                >
                  <CheckCheck size={14} /> I&apos;ll be at all of them
                </button>
              )}
            </div>
          ) : null
        }
      />
      {selectable && (
        <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 8, textAlign: "center" }}>
          Swipe through each ceremony and tap “Count me in” on the ones you can make.
        </div>
      )}
    </div>
  );
}

/** "Thu 10 Dec" — a ceremony's date in a list, where the year is never in doubt. */
function shortEventDate(iso: string | null) {
  const d = parseDate(iso);
  if (!d) return null;
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// The ceremonies as a plain tick list, for the reply itself. The painted
// carousel above is lovely to look at and slow to operate — one card per
// swipe, a "Count me in" on each — so the form asks the question here, with
// every ceremony on screen at once, and the paintings come back on the
// guest's summary once they've replied.
export function CeremonyChecklist({
  events,
  selected,
  onToggle,
}: {
  events: EventRow[];
  selected: string[];
  onToggle: (eventId: string) => void;
}) {
  if (events.length === 0) return null;
  const chosen = events.filter((e) => selected.includes(e.event_id)).length;
  const unticked = events.length - chosen;

  return (
    <div className="ceremony-list">
      <ul role="list">
        {events.map((e) => {
          const on = selected.includes(e.event_id);
          const when = [shortEventDate(e.event_date), formatTimeRange(e.start_time, e.end_time)].filter(Boolean).join(" · ");
          return (
            <li key={e.event_id}>
              <label className={`ceremony-row${on ? " is-on" : ""}`}>
                <input
                  type="checkbox"
                  className="checkbox-input"
                  checked={on}
                  onChange={() => onToggle(e.event_id)}
                />
                <span className="ceremony-row-text">
                  <span className="ceremony-row-name">{e.name}</span>
                  {(when || e.venue_name) && (
                    <span className="ceremony-row-meta">{[when, e.venue_name].filter(Boolean).join(" · ")}</span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="ceremony-list-foot" aria-live="polite">
        <span>
          {chosen} of {events.length} selected
        </span>
        {unticked > 0 && events.length > 1 && (
          <button
            type="button"
            className="ceremony-list-all"
            onClick={() =>
              events.forEach((e) => {
                if (!selected.includes(e.event_id)) onToggle(e.event_id);
              })
            }
          >
            <CheckCheck size={15} aria-hidden /> I&apos;ll be at all of them
          </button>
        )}
      </div>
    </div>
  );
}
