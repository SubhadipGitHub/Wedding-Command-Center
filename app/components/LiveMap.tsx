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
  /** Degrees, 0 = north. Rotates the arrow when present. */
  heading?: number | null;
  /** Draw a translucent geofence circle of this radius around the point. */
  radiusMeters?: number;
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
};

// Kolkata, so an empty map still lands somewhere useful.
const DEFAULT_CENTRE: LatLng = { lat: 22.5726, lng: 88.3639 };
const ANIM_MS = 1400;

function pinHtml(marker: MapMarker) {
  const color = marker.color || "#8c1c1c";
  const rotation = typeof marker.heading === "number" ? marker.heading : null;
  const arrow =
    rotation === null
      ? ""
      : `<div class="live-map-heading" style="transform: rotate(${rotation}deg)"></div>`;
  return `
    <div class="live-map-pin-wrap">
      ${arrow}
      <div class="live-map-pin" style="background:${color}"></div>
      <div class="live-map-pin-label">${escapeHtml(marker.label)}</div>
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
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const trackedRef = useRef<globalThis.Map<string, Tracked>>(new globalThis.Map());
  const trailRef = useRef<L.Polyline | null>(null);
  const rafRef = useRef<number | null>(null);
  const fittedRef = useRef(false);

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

      const icon = L.divIcon({
        html: pinHtml(m),
        className: "live-map-icon",
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      if (existing) {
        // Animate from wherever the marker is right now, not from its last
        // target — otherwise a fix arriving mid-animation makes it jump back.
        const current = existing.marker.getLatLng();
        existing.from = { lat: current.lat, lng: current.lng };
        existing.to = next;
        existing.startedAt = now;
        existing.marker.setIcon(icon);
        if (existing.circle) existing.circle.setLatLng([next.lat, next.lng]);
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

    if (fitToMarkers && !fittedRef.current && markers.length > 0) {
      const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
      fittedRef.current = true;
    }
  }, [markers, fitToMarkers]);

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
  useEffect(() => {
    if (!mapRef.current || !focus) return;
    mapRef.current.panTo([focus.lat, focus.lng], { animate: true, duration: 0.8 });
  }, [focus]);

  return (
    <div
      ref={containerRef}
      className="live-map"
      style={{ height, width: "100%" }}
      role="application"
      aria-label="Live driver map"
    />
  );
}
