"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { interpolate, type LatLng } from "../../lib/geo";

// Raw Leaflet rather than react-leaflet: markers move on a requestAnimationFrame
// loop between GPS fixes, and driving that imperatively is far simpler than
// round-tripping every frame through React state. It also keeps the dependency
// list to one package.
//
// This component touches `window` at import time, so every consumer must pull
// it in with next/dynamic({ ssr: false }).

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  /** Any CSS colour — drives the pin fill. */
  color?: string;
  /** Degrees, 0 = north. Turns the car to face the way it is going. */
  heading?: number | null;
  /** Draw a translucent geofence circle of this radius around the point. */
  radiusMeters?: number;
  /**
   * What this pin *is*. A `place` is the dot this map has always drawn; a
   * `driver` is a car, seen from above, turned to face its heading. Drivers and
   * venues used to be the same coloured circle, which on a map showing four
   * hotels and three cars is a puzzle rather than a picture.
   *
   * Defaults to `place` — every caller says which it means.
   */
  kind?: "driver" | "place";
};

type Props = {
  markers: MapMarker[];
  /** Breadcrumb trail to draw, oldest first. */
  trail?: LatLng[];
  height?: number | string;
  /** Re-centre on these coordinates when they change. */
  focus?: LatLng | null;
  zoom?: number;
  /** Fit the viewport to all markers on first paint. */
  fitToMarkers?: boolean;
  /** Ring the marker with this id — which of the cars is being followed. */
  selectedId?: string | null;
  /** Called with the spot clicked on the map — for pinning a place by hand. */
  onMapClick?: (p: LatLng) => void;
  /** Show a crosshair: the next click is going to place something. */
  picking?: boolean;
  /** What a screen reader hears the map called. */
  ariaLabel?: string;
};

// Kolkata, so an empty map still lands somewhere useful.
const DEFAULT_CENTRE: LatLng = { lat: 22.5726, lng: 88.3639 };
const ANIM_MS = 1400;

/**
 * A car seen from above, nose pointing north, drawn in the marker's colour.
 *
 * Deliberately a shape and not a glyph font or an image: it inherits the pin
 * colour that already encodes duty state, it stays sharp at any zoom, and it
 * costs no request on a venue's wifi.
 */
const CAR_SVG = (color: string) => `
  <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">
    <g fill="#26201d" opacity=".85">
      <rect x="4.1" y="6.2" width="2.1" height="4.3" rx=".9"/>
      <rect x="17.8" y="6.2" width="2.1" height="4.3" rx=".9"/>
      <rect x="4.1" y="13.6" width="2.1" height="4.3" rx=".9"/>
      <rect x="17.8" y="13.6" width="2.1" height="4.3" rx=".9"/>
    </g>
    <path d="M12 1.5c2.9 0 5 1.9 5.4 4.6l.4 4.1c.2 2 .2 5.7 0 7.7l-.3 3.1c-.2 1.4-1.1 2.4-2.4 2.4H8.9c-1.3 0-2.2-1-2.4-2.4l-.3-3.1c-.2-2-.2-5.7 0-7.7l.4-4.1C7 3.4 9.1 1.5 12 1.5z" fill="${color}"/>
    <path d="M12 4c1.8 0 3 .9 3.3 2.3l.3 1.3c-2.4-.7-4.8-.7-7.2 0l.3-1.3C9 4.9 10.2 4 12 4z" fill="#fffaf7" opacity=".85"/>
    <rect x="8.5" y="14.2" width="7" height="3.3" rx="1.2" fill="#fffaf7" opacity=".6"/>
  </svg>`;

/**
 * Only ever our own palette or a theme token reaches these pins, but this is
 * interpolated straight into markup, so anything that isn't recognisably a
 * colour is dropped rather than trusted.
 */
function safeColor(value: string | undefined): string {
  const fallback = "#8c1c1c";
  if (!value) return fallback;
  return /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\)|[a-z]+)$/i.test(value.trim()) ? value.trim() : fallback;
}

function pinHtml(marker: MapMarker, selected: boolean) {
  const color = safeColor(marker.color);
  const ring = selected ? " live-map-pin-selected" : "";
  const label = `<div class="live-map-pin-label">${escapeHtml(marker.label)}</div>`;

  if (marker.kind === "driver") {
    // The car body itself carries the heading, so there is no separate arrow —
    // a triangle above a car pointing the same way is one indicator too many.
    // Without a fix the car simply sits upright rather than guessing north.
    const rotation = Number.isFinite(marker.heading as number) ? Number(marker.heading) : 0;
    return `
      <div class="live-map-car-wrap${ring}">
        <div class="live-map-car" style="transform: rotate(${rotation.toFixed(1)}deg)">
          ${CAR_SVG(color)}
        </div>
        ${label}
      </div>`;
  }

  return `
    <div class="live-map-pin-wrap${ring}">
      <div class="live-map-pin" style="background:${color}"></div>
      ${label}
    </div>`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string)
  );
}

type Tracked = {
  marker: L.Marker;
  circle: L.Circle | null;
  from: LatLng;
  to: LatLng;
  startedAt: number;
};

export default function LiveMap({
  markers,
  trail,
  height = 420,
  focus,
  zoom = 12,
  fitToMarkers = true,
  selectedId = null,
  onMapClick,
  picking = false,
  ariaLabel = "Live driver map",
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const trackedRef = useRef<globalThis.Map<string, Tracked>>(new globalThis.Map());
  const trailRef = useRef<L.Polyline | null>(null);
  const rafRef = useRef<number | null>(null);
  const fittedRef = useRef(false);
  // The fit has to be retried from the resize observer, which has no access to
  // the render's props, so the latest markers are parked here.
  const markersRef = useRef<MapMarker[]>(markers);
  markersRef.current = markers;
  // The click handler is bound once, when the map is made; it reads the
  // latest callback through here.
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // ---- create the map once ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [DEFAULT_CENTRE.lat, DEFAULT_CENTRE.lng],
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    mapRef.current = map;
    map.on("click", (e: L.LeafletMouseEvent) => onMapClickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));

    // The container is often laid out after the map is created (inside a tab
    // that was hidden, for instance), which leaves Leaflet with a 0×0 canvas.
    const t = setTimeout(() => map.invalidateSize(), 60);

    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      trackedRef.current.clear();
      trailRef.current = null;
      fittedRef.current = false;
    };
    // zoom is only an initial value; changing it later shouldn't rebuild the map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- sync markers, animating anything that moved ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const tracked = trackedRef.current;
    const seen = new Set<string>();
    const now = performance.now();

    markers.forEach((m) => {
      seen.add(m.id);
      const next: LatLng = { lat: m.lat, lng: m.lng };
      const existing = tracked.get(m.id);

      // A car needs more room than a dot, and the anchor has to stay the
      // centre of the shape or the vehicle drifts off its own position as it
      // rotates.
      const size = m.kind === "driver" ? 34 : 22;
      const icon = L.divIcon({
        html: pinHtml(m, m.id === selectedId),
        className: "live-map-icon",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      if (existing) {
        // Animate from wherever the marker is right now, not from its last
        // target — otherwise a fix arriving mid-animation makes it jump back.
        const current = existing.marker.getLatLng();
        existing.from = { lat: current.lat, lng: current.lng };
        existing.to = next;
        existing.startedAt = now;
        existing.marker.setIcon(icon);
        // What a pin says can change without it moving — a hotel's free rooms
        // as the night being looked at changes.
        if (m.sublabel) existing.marker.bindPopup(`<strong>${escapeHtml(m.label)}</strong><br/>${escapeHtml(m.sublabel)}`);
        else existing.marker.unbindPopup();
        // The ring follows the radius too — the place dialog changes it as
        // the geofence box is typed into.
        if (m.radiusMeters) {
          if (existing.circle) {
            existing.circle.setLatLng([next.lat, next.lng]);
            existing.circle.setRadius(m.radiusMeters);
          } else {
            existing.circle = L.circle([next.lat, next.lng], {
              radius: m.radiusMeters,
              color: m.color || "#8c1c1c",
              weight: 1,
              fillOpacity: 0.07,
            }).addTo(map);
          }
        } else if (existing.circle) {
          existing.circle.remove();
          existing.circle = null;
        }
      } else {
        const marker = L.marker([next.lat, next.lng], { icon }).addTo(map);
        if (m.sublabel) marker.bindPopup(`<strong>${escapeHtml(m.label)}</strong><br/>${escapeHtml(m.sublabel)}`);

        let circle: L.Circle | null = null;
        if (m.radiusMeters) {
          circle = L.circle([next.lat, next.lng], {
            radius: m.radiusMeters,
            color: m.color || "#8c1c1c",
            weight: 1,
            fillOpacity: 0.07,
          }).addTo(map);
        }

        tracked.set(m.id, { marker, circle, from: next, to: next, startedAt: now });
      }
    });

    // Drop markers that are no longer in the list.
    Array.from(tracked.keys()).forEach((id) => {
      if (seen.has(id)) return;
      const t = tracked.get(id);
      if (t) {
        t.marker.remove();
        t.circle?.remove();
      }
      tracked.delete(id);
    });

    if (fitToMarkers) fitOnce(map);
    // `selectedId` is a dependency because it changes the icons: re-running
    // this only re-sets them, and animates from the marker's current position
    // to the same place, which is a no-op.
  }, [markers, fitToMarkers, selectedId]);

  /**
   * Fit to the markers, but only once the container has a real size.
   *
   * Leaflet works out the zoom that fits the bounds into the current pixel
   * size, so fitting a 0×0 canvas asks for the zoom at which a few kilometres
   * fit into no pixels at all — which is the whole subcontinent. The map is
   * created inside a tab that is often still laying out, so that is not a rare
   * case, and because the fit was recorded as done the view never recovered.
   */
  function fitOnce(map: L.Map) {
    if (fittedRef.current) return;
    const pts = markersRef.current;
    if (pts.length === 0) return;
    const size = map.getSize();
    if (size.x < 50 || size.y < 50) return; // not laid out yet — the observer retries
    map.fitBounds(L.latLngBounds(pts.map((m) => [m.lat, m.lng] as [number, number])), {
      padding: [40, 40],
      maxZoom: 15,
    });
    fittedRef.current = true;
  }

  // ---- keep Leaflet in step with the container ----
  useEffect(() => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!map || !el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      if (fitToMarkers) fitOnce(map);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // fitOnce reads its inputs through refs, so it does not need to be a dep
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitToMarkers]);

  // ---- the animation loop ----
  useEffect(() => {
    function step() {
      const now = performance.now();
      trackedRef.current.forEach((t) => {
        const progress = Math.min(1, (now - t.startedAt) / ANIM_MS);
        if (progress >= 1) {
          t.marker.setLatLng([t.to.lat, t.to.lng]);
          return;
        }
        // ease-out, so the marker settles rather than stopping dead
        const eased = 1 - Math.pow(1 - progress, 3);
        const p = interpolate(t.from, t.to, eased);
        t.marker.setLatLng([p.lat, p.lng]);
      });
      rafRef.current = requestAnimationFrame(step);
    }
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ---- breadcrumb trail ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!trail || trail.length < 2) {
      trailRef.current?.remove();
      trailRef.current = null;
      return;
    }

    const points = trail.map((p) => [p.lat, p.lng] as [number, number]);
    if (trailRef.current) {
      trailRef.current.setLatLngs(points);
    } else {
      trailRef.current = L.polyline(points, {
        color: "#8c1c1c",
        weight: 4,
        opacity: 0.65,
        smoothFactor: 1.2,
      }).addTo(map);
    }
  }, [trail]);

  // ---- follow a chosen point ----
  // Panning alone is no help from a zoomed-out view — "locate this driver"
  // means show me the street, so close in if we are further out than that.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    const target = Math.max(map.getZoom(), 15);
    map.setView([focus.lat, focus.lng], target, { animate: true, duration: 0.8 });
  }, [focus]);

  return (
    <div
      ref={containerRef}
      className={"live-map" + (picking ? " live-map-picking" : "")}
      style={{ height, width: "100%" }}
      role="application"
      aria-label={ariaLabel}
    />
  );
}
