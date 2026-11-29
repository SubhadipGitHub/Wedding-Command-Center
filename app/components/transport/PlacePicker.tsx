"use client";

// The map inside Transport → Places → Add/Edit place.
//
// The latitude and longitude boxes stay the source of truth: clicking the map
// writes into them, and typing into them moves the pin. So a place can be set
// either way, and whichever was used last wins — there is no second copy of the
// coordinates to drift out of step.

import React, { useMemo } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { validLatLng, type LatLng } from "../../../lib/geo";
import type { AuthorizedLocation } from "../../../lib/transport";
import type { MapMarker } from "../LiveMap";

const LiveMap = dynamic(() => import("../LiveMap"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 280,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--color-surface-alt)",
        borderRadius: "var(--radius-md)",
        color: "var(--color-text-muted)",
      }}
    >
      <Loader2 size={20} className="spin" />
    </div>
  ),
});

type Props = {
  lat: string;
  lng: string;
  radius: string;
  name: string;
  /** The place being edited, so it isn't drawn twice. Null for a new one. */
  editingId: string | null;
  /** Every place on the event — the others are drawn for bearings. */
  places: AuthorizedLocation[];
  /** Where the map should centre: set when the boxes are typed into, not on click. */
  focus: LatLng | null;
  onPick: (p: LatLng) => void;
};

// Five decimals is about a metre — finer than a phone's GPS and far finer
// than a 50 m geofence, and it keeps the boxes readable.
export const roundCoord = (n: number) => String(Math.round(n * 1e5) / 1e5);

export default function PlacePicker({ lat, lng, radius, name, editingId, places, focus, onPick }: Props) {
  const point = lat.trim() && lng.trim() ? validLatLng(Number(lat), Number(lng)) : null;
  const radiusM = Math.min(5000, Math.max(50, Number(radius) || 250));

  const markers: MapMarker[] = useMemo(() => {
    const out: MapMarker[] = places
      .filter((p) => p.id !== editingId)
      .map((p) => ({
        id: `other:${p.id}`,
        lat: p.lat,
        lng: p.lng,
        label: p.name,
        color: "var(--color-text-faint)",
        kind: "place",
      }));
    if (point) {
      out.push({
        id: "pick",
        lat: point.lat,
        lng: point.lng,
        label: name.trim() || "New place",
        // A hex, not a token: Leaflet draws the geofence ring as an SVG
        // stroke attribute, where var() doesn't resolve.
        color: "#8c1c1c",
        radiusMeters: radiusM,
        kind: "place",
      });
    }
    return out;
  }, [places, editingId, point?.lat, point?.lng, name, radiusM]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <LiveMap
        markers={markers}
        height={280}
        zoom={12}
        // An existing place opens on its own pin; a new one opens on the
        // others, so there's somewhere familiar to start from.
        fitToMarkers={!focus}
        focus={focus}
        picking
        ariaLabel="Map for placing the pin. Click a spot to set the latitude and longitude."
        onMapClick={(p) => onPick({ lat: Number(roundCoord(p.lat)), lng: Number(roundCoord(p.lng)) })}
      />
      <p className="hotel-map-hint" role="status" aria-live="polite">
        {point
          ? "Click the map to move the pin, or type the numbers. The ring is the geofence."
          : "Click the map to drop the pin, or type the latitude and longitude below."}
      </p>
    </div>
  );
}
