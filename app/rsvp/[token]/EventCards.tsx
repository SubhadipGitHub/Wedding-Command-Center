"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, Clock3, MapPin, Navigation, Shirt } from "lucide-react";
import EventArt, { taglineFor } from "./EventArt";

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

// `priority` is set on the first card only. That photo is the largest thing above
// the fold on a guest's invitation — it *is* the LCP element — and lazy-loading
// it meant the browser deliberately waited before fetching the one image the
// score is measured against. Every card below it stays lazy.
function Hero({ event, priority }: { event: EventRow; priority: boolean }) {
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
      className="event-hero"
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
        <EventArt slug={event.event_id} name={event.name} />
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

function DateStamp({ iso }: { iso: string | null }) {
  const d = parseDate(iso);
  if (!d) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 14,
        bottom: 12,
        background: "var(--color-surface)",
        borderRadius: "var(--radius-sm)",
        boxShadow: "var(--shadow-md)",
        padding: "5px 10px 6px",
        textAlign: "center",
        lineHeight: 1.05,
        minWidth: 46,
      }}
    >
      <div style={{ fontFamily: "var(--font-heading)", fontSize: 20, color: "var(--color-primary)" }}>
        {d.getDate()}
      </div>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          letterSpacing: 0.6,
          textTransform: "uppercase",
          color: "var(--color-text-muted)",
        }}
      >
        {MONTHS[d.getMonth()]}
      </div>
    </div>
  );
}

function EventCard({
  event,
  index,
  open,
  onOpen,
  selectable,
  selected,
  onToggle,
}: {
  event: EventRow;
  index: number;
  open: boolean;
  onOpen: () => void;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const when = formatEventDate(event.event_date);
  const time = formatTimeRange(event.start_time, event.end_time);
  const panelId = `event-panel-${event.event_id}`;
  // True only in the fallback case — the event exists on the invitation but we
  // have nothing filled in for it yet.
  const bare = !when && !time && !event.venue_name && !event.venue_address && !event.dress_code && !event.guest_note;

  return (
    <div
      className="fade-slide-up event-card"
      style={{
        animationDelay: `${index * 70}ms`,
        border: `1px solid ${selected ? "var(--color-primary)" : "var(--color-border)"}`,
        borderRadius: "var(--radius-lg)",
        background: "var(--color-surface)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "relative" }}>
        <Hero event={event} priority={index === 0} />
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
            <Check size={13} /> You&apos;re in
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        aria-controls={panelId}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "14px 16px",
          background: "transparent",
          border: "none",
          borderBottom: open ? "1px solid var(--color-border)" : "none",
          cursor: "pointer",
          textAlign: "left",
          fontFamily: "var(--font-body)",
          color: "var(--color-text)",
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              display: "block",
              fontFamily: "var(--font-heading)",
              fontSize: 19,
              lineHeight: 1.25,
              color: "var(--color-text)",
            }}
          >
            {event.name}
          </span>
          <span
            style={{
              display: "block",
              fontSize: 13,
              color: "var(--color-text-muted)",
              marginTop: 3,
              fontStyle: "italic",
            }}
          >
            {taglineFor(event.event_id, event.name)}
          </span>
        </span>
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
        <ChevronDown
          size={18}
          style={{
            flexShrink: 0,
            color: "var(--color-text-faint)",
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform var(--transition-base)",
          }}
        />
      </button>

      {open && (
        <div
          id={panelId}
          className="fade-slide-down"
          style={{ padding: "14px 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}
        >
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
      )}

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
  // The next ceremony that hasn't happened yet opens by default; everything
  // else stays collapsed so the page is short enough to read on a phone.
  const defaultOpen = useMemo(() => {
    if (events.length === 0) return null;
    const today = new Date().toISOString().slice(0, 10);
    const next = events.find((e) => e.event_date && e.event_date >= today);
    return (next || events[0]).event_id;
  }, [events]);

  const [openId, setOpenId] = useState<string | null>(defaultOpen);
  useEffect(() => setOpenId(defaultOpen), [defaultOpen]);

  if (events.length === 0) return null;

  return (
    <div style={{ marginBottom: 24 }}>
      <span style={label}>{celebrationName ? `${celebrationName} — your invitation` : "Your invitation"}</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {events.map((e, i) => (
          <EventCard
            key={e.event_id}
            event={e}
            index={i}
            open={openId === e.event_id}
            onOpen={() => setOpenId((cur) => (cur === e.event_id ? null : e.event_id))}
            selectable={selectable}
            selected={selected.includes(e.event_id)}
            onToggle={() => onToggle(e.event_id)}
          />
        ))}
      </div>
      {selectable && (
        <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 10 }}>
          Tap “Count me in” on each ceremony you can make — you can change any of them later.
        </div>
      )}
    </div>
  );
}
