"use client";

// Rooms → Map: where the hotels are, and how much room each has left.
//
// One pin per hotel, coloured by its free rooms (or beds) on the night picked
// above the map — or, with every night showing, by its tightest night. The
// wedding's venues from Transport go on too, so "which hotel is nearest the
// mandap" can be read off the map.
//
// Hotels carry coordinates of their own (migration 20261009), set by hand:
// from a Transport stop with the same name, a pasted Google Maps link, or a
// click on the map. Nothing is geocoded — that would hand the hotel list to a
// third party.

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Crosshair, Link2, MapPin, MapPinOff, Navigation } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { matchPlaceByName, parseMapsLink, type LatLng } from "../../lib/geo";
import { freeTone, tightestNight, weekdayNight, type Availability, type AvailabilityUnit, type FreeTone } from "../../lib/rooms";
import type { Hotel } from "../../lib/types";
import type { MapMarker } from "./LiveMap";
import { btn, btnGhost, input } from "../../lib/ui";

const LiveMap = dynamic(() => import("./LiveMap"), {
  ssr: false,
  loading: () => <div className="hotel-map-loading">Loading map…</div>,
});

type Stop = { id: string; name: string; lat: number; lng: number; type: string };

const TONE_COLOR: Record<FreeTone, string> = {
  plenty: "var(--color-success-fg)",
  few: "var(--color-warning-fg)",
  full: "var(--color-danger-fg)",
  none: "var(--color-text-faint)",
};

type Props = {
  eventId: string;
  /** Hotels with at least one booking. */
  hotels: Hotel[];
  avail: Availability;
  unit: AvailabilityUnit;
  night: string | null;
  canEdit: boolean;
  online: boolean;
  /** Saves a pin (null takes it off). Resolves true when it stuck. */
  onSavePin: (hotelId: string, p: LatLng | null) => Promise<boolean>;
};

export default function HotelMap({ eventId, hotels, avail, unit, night, canEdit, online, onSavePin }: Props) {
  const [stops, setStops] = useState<Stop[]>([]);
  const [placing, setPlacing] = useState<string | null>(null);
  const [pasted, setPasted] = useState<Record<string, string>>({});
  const [pasteError, setPasteError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Transport's places: venues for the map, hotels as pin suggestions. A
  // project without the transport tables simply has none.
  useEffect(() => {
    let live = true;
    supabase
      .from("authorized_locations")
      .select("id,name,lat,lng,type")
      .eq("event_id", eventId)
      .then(({ data }) => {
        if (live && data) setStops(data as Stop[]);
      });
    return () => {
      live = false;
    };
  }, [eventId]);

  const hotelStops = useMemo(() => stops.filter((s) => s.type === "HOTEL"), [stops]);
  const venues = useMemo(() => stops.filter((s) => s.type === "VENUE"), [stops]);

  const countFor = (hotelId: string) => (night ? avail.perHotel[hotelId]?.[night] || null : tightestNight(avail.perHotel[hotelId]));
  const when = night ? weekdayNight(night) : "tightest night";

  const pinned = useMemo(() => hotels.filter((h) => h.lat != null && h.lng != null).sort((a, b) => a.name.localeCompare(b.name)), [hotels]);
  const unpinned = useMemo(() => hotels.filter((h) => h.lat == null || h.lng == null), [hotels]);

  const markers: MapMarker[] = useMemo(() => {
    const out: MapMarker[] = venues.map((v) => ({
      id: `venue:${v.id}`,
      lat: v.lat,
      lng: v.lng,
      label: v.name,
      sublabel: "Venue",
      color: "var(--color-accent)",
      kind: "place",
    }));
    pinned.forEach((h) => {
      const c = countFor(h.id);
      out.push({
        id: `hotel:${h.id}`,
        lat: h.lat as number,
        lng: h.lng as number,
        label: c ? `${h.name} · ${c.free} free` : h.name,
        sublabel: c ? `${c.free} of ${c.booked} ${unit} free · ${when}` : `Not booked · ${when}`,
        color: TONE_COLOR[freeTone(c)],
        kind: "place",
      });
    });
    return out;
    // countFor and when read avail and night, both listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venues, pinned, avail, night, unit]);

  async function save(hotelId: string, p: LatLng | null) {
    setBusy(hotelId);
    const ok = await onSavePin(hotelId, p);
    setBusy(null);
    if (ok) {
      setPlacing(null);
      setPasted((prev) => ({ ...prev, [hotelId]: "" }));
      setPasteError((prev) => ({ ...prev, [hotelId]: "" }));
    }
  }

  function savePasted(hotelId: string) {
    const p = parseMapsLink(pasted[hotelId] || "");
    if (!p) {
      setPasteError((prev) => ({
        ...prev,
        [hotelId]: "No coordinates in that. Open the hotel in Google Maps, copy the link from the address bar (not a maps.app.goo.gl share link), or paste numbers like 22.54, 88.33.",
      }));
      return;
    }
    save(hotelId, p);
  }

  const placingHotel = placing ? hotels.find((h) => h.id === placing) : null;
  const writable = canEdit && online;

  return (
    <div className="hotel-map">
      <div className="hotel-map-canvas">
        <LiveMap
          markers={markers}
          height={440}
          zoom={12}
          fitToMarkers
          picking={!!placing}
          ariaLabel="Map of the hotels, coloured by free rooms"
          onMapClick={placing ? (p) => save(placing, p) : undefined}
        />
        <p className="hotel-map-hint" role="status" aria-live="polite">
          {placingHotel
            ? `Click where ${placingHotel.name} is on the map.`
            : pinned.length === 0
              ? "No hotel is on the map yet — pin one from the list."
              : `Pins show free ${unit} on ${night ? weekdayNight(night) : "each hotel's tightest night"}.`}
        </p>
      </div>

      <div className="hotel-map-side">
        {pinned.length > 0 && (
          <>
            <h3 className="hotel-map-h">
              Free {unit} · {when}
            </h3>
            {pinned.map((h) => {
                const c = countFor(h.id);
                const tone = freeTone(c);
                return (
                  <div key={h.id} className="hotel-map-row">
                    <span className="hotel-map-name">
                      <span className="hotel-map-dot" style={{ background: TONE_COLOR[tone] }} aria-hidden />
                      <span className="cell-clip">{h.name}</span>
                    </span>
                    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                      <span className="rt-free" data-tone={tone}>
                        {c ? c.free : "—"}
                        {c && <small>/ {c.booked}</small>}
                      </span>
                      {writable && (
                        <button
                          type="button"
                          className="hotel-map-icon-btn"
                          onClick={() => setPlacing(placing === h.id ? null : h.id)}
                          aria-pressed={placing === h.id}
                          aria-label={`Move ${h.name}'s pin`}
                          title="Move pin"
                        >
                          <Crosshair size={14} />
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
          </>
        )}

        {unpinned.length > 0 && (
          <>
            <h3 className="hotel-map-h">
              <MapPinOff size={12} aria-hidden /> Not on the map yet
            </h3>
            {unpinned.map((h) => {
              const stop = matchPlaceByName(h.name, hotelStops);
              const pid = `pin-link-${h.id}`;
              return (
                <div key={h.id} className="hotel-map-row hotel-map-row--unpinned">
                  <div style={{ minWidth: 0 }}>
                    <div className="hotel-map-name">
                      <span className="cell-clip">{h.name}</span>
                    </div>
                    {h.location && <div className="hotel-map-meta">{h.location}</div>}
                  </div>
                  {writable ? (
                    <>
                      {stop && (
                        <button type="button" className="btn-anim" style={{ ...btn, justifyContent: "center" }} disabled={busy === h.id} onClick={() => save(h.id, { lat: stop.lat, lng: stop.lng })}>
                          <Navigation size={13} /> Use Transport stop “{stop.name}”
                        </button>
                      )}
                      <label htmlFor={pid} className="hotel-map-meta">
                        Google Maps link or coordinates
                      </label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input
                          id={pid}
                          style={{ ...input, flex: 1, minWidth: 0 }}
                          value={pasted[h.id] || ""}
                          placeholder="22.5381, 88.3326"
                          onChange={(e) => setPasted((prev) => ({ ...prev, [h.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") savePasted(h.id);
                          }}
                        />
                        <button type="button" className="btn-anim" style={btnGhost} disabled={busy === h.id || !(pasted[h.id] || "").trim()} onClick={() => savePasted(h.id)}>
                          <Link2 size={13} /> Pin
                        </button>
                      </div>
                      {pasteError[h.id] && (
                        <p className="hotel-map-error" role="alert">
                          {pasteError[h.id]}
                        </p>
                      )}
                      <button
                        type="button"
                        className="btn-anim"
                        style={{ ...btnGhost, justifyContent: "center" }}
                        aria-pressed={placing === h.id}
                        onClick={() => setPlacing(placing === h.id ? null : h.id)}
                      >
                        <MapPin size={13} /> {placing === h.id ? "Click the map… (cancel)" : "Pick on the map"}
                      </button>
                    </>
                  ) : (
                    <p className="hotel-map-meta">{canEdit ? "You're offline — pin it when you're back." : "Ask an organiser to pin it."}</p>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
