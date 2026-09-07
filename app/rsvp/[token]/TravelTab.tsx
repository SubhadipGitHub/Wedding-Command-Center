"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { supabase } from "../../../lib/supabaseClient";
import type { LatLng } from "../../../lib/geo";
import {
  formatRideTime,
  rideStatusColors,
  RIDE_STATUS_LABELS,
  TRAVEL_WINDOW_END,
  TRAVEL_WINDOW_START,
  type AuthorizedLocation,
  type GuestRide,
} from "../../../lib/transport";
import {
  AlertCircle,
  Car,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Radio,
  X,
} from "lucide-react";

// Leaflet reaches for `window` on import, so the map can never be part of the
// server render.
const LiveMap = dynamic(() => import("../../components/LiveMap"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 260,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--color-text-muted)",
        background: "var(--color-surface-alt)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <Loader2 size={18} className="spin" />
    </div>
  ),
});

const label: React.CSSProperties = {
  display: "block",
  fontSize: 12.5,
  fontWeight: 600,
  letterSpacing: 0.3,
  textTransform: "uppercase",
  color: "var(--color-text-muted)",
  marginBottom: 6,
};
const input: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  fontSize: 15,
  fontFamily: "var(--font-body)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
};
const field: React.CSSProperties = { marginBottom: 18 };
const btnPrimary: React.CSSProperties = {
  width: "100%",
  padding: "12px 16px",
  border: "none",
  borderRadius: "var(--radius-sm)",
  background: "var(--gradient-primary)",
  color: "var(--color-on-primary)",
  fontSize: 15,
  fontWeight: 600,
  fontFamily: "var(--font-body)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};
const rideCard: React.CSSProperties = {
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  padding: "16px 16px 14px",
  marginBottom: 14,
  background: "var(--color-surface)",
};

// maxParty is only the ceiling on the picker. The real limit is the guest's
// invited_count, which rsvp_ride_request clamps to server-side - the RSVP page
// deliberately never tells a guest how many seats were set aside for them.
export default function TravelTab({ token, maxParty }: { token: string; maxParty: number }) {
  const [loading, setLoading] = useState(true);
  const [rides, setRides] = useState<GuestRide[]>([]);
  const [locations, setLocations] = useState<AuthorizedLocation[]>([]);
  const [error, setError] = useState<string | null>(null);

  // request form
  const [showForm, setShowForm] = useState(false);
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [when, setWhen] = useState("");
  const [party, setParty] = useState(1);
  const [ref, setRef] = useState("");
  const [saving, setSaving] = useState(false);

  // live tracking
  const [driverPos, setDriverPos] = useState<Record<string, LatLng>>({});

  const load = useCallback(async () => {
    const [ridesRes, locRes] = await Promise.all([
      supabase.rpc("rsvp_transport_lookup", { p_token: token }),
      supabase.rpc("transport_locations", { p_token: token }),
    ]);
    if (ridesRes.error) {
      setError("We couldn't load your travel details right now.");
    } else {
      setRides((ridesRes.data as GuestRide[]) || []);
    }
    setLocations((locRes.data as AuthorizedLocation[]) || []);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const trackable = useMemo(() => rides.filter((r) => r.can_track), [rides]);

  // Poll the driver's position for any ride that is actually under way. The
  // RPC itself refuses outside that window, so there is nothing to leak here.
  useEffect(() => {
    if (trackable.length === 0) {
      setDriverPos({});
      return;
    }
    let cancelled = false;

    async function tick() {
      const next: Record<string, LatLng> = {};
      await Promise.all(
        trackable.map(async (r) => {
          const { data } = await supabase.rpc("ride_driver_position", {
            p_token: token,
            p_ride_id: r.ride_id,
          });
          const row = Array.isArray(data) ? data[0] : data;
          if (row) next[r.ride_id] = { lat: row.lat, lng: row.lng };
        })
      );
      if (!cancelled) setDriverPos(next);
    }

    tick();
    const t = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [trackable, token]);

  async function requestCab(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rsvp_ride_request", {
      p_token: token,
      p_pickup: pickup,
      p_dropoff: dropoff,
      // The datetime-local value is wall-clock Kolkata time, which is what the
      // whole app runs on.
      p_when: when ? new Date(when).toISOString() : null,
      p_party: party,
      p_ref: ref || null,
    });
    setSaving(false);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    if (!data) {
      setError("We couldn't book that — please check the details and try again.");
      return;
    }
    setShowForm(false);
    setPickup("");
    setDropoff("");
    setWhen("");
    setRef("");
    setParty(1);
    load();
  }

  async function cancelRide(rideId: string) {
    if (!window.confirm("Cancel this cab?")) return;
    await supabase.rpc("rsvp_ride_cancel", { p_token: token, p_ride_id: rideId });
    load();
  }

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: "40px 0", color: "var(--color-text-muted)" }}>
        <Loader2 size={20} className="spin" />
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            background: "var(--color-danger-bg)",
            color: "var(--color-danger-fg)",
            padding: "10px 12px",
            borderRadius: "var(--radius-sm)",
            fontSize: 14,
            marginBottom: 16,
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} /> {error}
        </div>
      )}

      {rides.length === 0 && !showForm && (
        <div
          style={{
            textAlign: "center",
            padding: "26px 20px",
            background: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            marginBottom: 18,
          }}
        >
          <Car size={26} style={{ color: "var(--color-primary)" }} />
          <h2 style={{ fontFamily: "var(--font-heading)", fontSize: 19, margin: "10px 0 6px" }}>
            Need a cab from the airport or station?
          </h2>
          <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: 0 }}>
            Tell us when you land and we&apos;ll have one of the wedding cars waiting for you.
          </p>
        </div>
      )}

      {rides.map((r) => {
        const colors = rideStatusColors(r.status);
        const pos = driverPos[r.ride_id];
        return (
          <div key={r.ride_id} style={rideCard}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
              <div style={{ fontFamily: "var(--font-heading)", fontSize: 17 }}>
                {formatRideTime(r.scheduled_time)}
              </div>
              <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                {r.can_track && <Radio size={11} />}
                {RIDE_STATUS_LABELS[r.status]}
              </span>
            </div>

            <div style={{ fontSize: 14, color: "var(--color-text-muted)", marginBottom: 12 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <MapPin size={13} /> {r.pickup_name || "—"}
              </span>
              {" → "}
              {r.dropoff_name || "—"}
              {r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}
            </div>

            {r.driver_name ? (
              <div
                style={{
                  background: "var(--color-surface-alt)",
                  borderRadius: "var(--radius-sm)",
                  padding: "12px 14px",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Your driver</div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{r.driver_name}</div>
                    <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 2 }}>
                      {r.vehicle_name}
                      {r.vehicle_plate ? ` · ${r.vehicle_plate}` : ""}
                    </div>
                    {r.driver_phone && (
                      <a
                        href={`tel:${r.driver_phone}`}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          marginTop: 8,
                          color: "var(--color-primary)",
                          textDecoration: "none",
                          fontWeight: 600,
                          fontSize: 14,
                        }}
                      >
                        <Phone size={13} /> Call driver
                      </a>
                    )}
                  </div>

                  {/* The handshake code. The driver cannot start the trip
                      without it, which is what stops anyone else getting in. */}
                  <div style={{ textAlign: "center", flexShrink: 0 }}>
                    <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginBottom: 3 }}>
                      YOUR PIN
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-heading)",
                        fontSize: 27,
                        letterSpacing: 4,
                        color: "var(--color-primary)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {r.my_pin}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 10 }}>
                  Read this PIN to your driver when you get in — it&apos;s how we know you&apos;re in the right car.
                </div>
              </div>
            ) : (
              <div
                style={{
                  background: "var(--color-warning-bg)",
                  color: "var(--color-warning-fg)",
                  borderRadius: "var(--radius-sm)",
                  padding: "10px 12px",
                  fontSize: 13.5,
                  marginBottom: 12,
                }}
              >
                We&apos;re finding a driver for you — check back shortly.
              </div>
            )}

            {r.can_track && (
              <div style={{ marginBottom: 12 }}>
                {pos ? (
                  <LiveMap
                    height={240}
                    zoom={14}
                    focus={pos}
                    markers={[
                      {
                        id: r.ride_id,
                        lat: pos.lat,
                        lng: pos.lng,
                        label: r.driver_name || "Your cab",
                        color: "#8c1c1c",
                      },
                    ]}
                  />
                ) : (
                  <div
                    style={{
                      height: 90,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "var(--color-surface-alt)",
                      borderRadius: "var(--radius-md)",
                      color: "var(--color-text-muted)",
                      fontSize: 13.5,
                      gap: 8,
                    }}
                  >
                    <Loader2 size={15} className="spin" /> Waiting for your driver&apos;s location…
                  </div>
                )}
              </div>
            )}

            {(r.status === "PENDING_DISPATCH" || r.status === "SCHEDULED") && (
              <button
                type="button"
                className="btn-anim"
                onClick={() => cancelRide(r.ride_id)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-text-muted)",
                  cursor: "pointer",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: 0,
                }}
              >
                <X size={13} /> Cancel this cab
              </button>
            )}
          </div>
        );
      })}

      {showForm ? (
        <form
          onSubmit={requestCab}
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "18px 16px",
            background: "var(--color-surface-alt)",
          }}
        >
          <h3 style={{ fontFamily: "var(--font-heading)", fontSize: 18, margin: "0 0 16px" }}>
            Book a cab
          </h3>

          <div style={field}>
            <label style={label} htmlFor="pickup">
              Picking you up from
            </label>
            <select
              id="pickup"
              style={input}
              required
              value={pickup}
              onChange={(e) => setPickup(e.target.value)}
            >
              <option value="">— select —</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div style={field}>
            <label style={label} htmlFor="dropoff">
              Taking you to
            </label>
            <select
              id="dropoff"
              style={input}
              required
              value={dropoff}
              onChange={(e) => setDropoff(e.target.value)}
            >
              <option value="">— select —</option>
              {locations
                .filter((l) => l.id !== pickup)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          </div>

          <div style={field}>
            <label style={label} htmlFor="when">
              When do you land / arrive?
            </label>
            <input
              id="when"
              type="datetime-local"
              style={input}
              required
              min={`${TRAVEL_WINDOW_START}T00:00`}
              max={`${TRAVEL_WINDOW_END}T23:59`}
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
            <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 5 }}>
              All times are Kolkata time.
            </div>
          </div>

          {maxParty > 1 && (
            <div style={field}>
              <label style={label} htmlFor="party">
                How many of you?
              </label>
              <select id="party" style={input} value={party} onChange={(e) => setParty(Number(e.target.value))}>
                {Array.from({ length: maxParty }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "person" : "people"}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={field}>
            <label style={label} htmlFor="ref">
              Flight or train number (optional)
            </label>
            <input
              id="ref"
              style={input}
              maxLength={40}
              placeholder="e.g. 6E 455, or 12313 Sealdah Rajdhani"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
            />
            <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 5 }}>
              Helps your driver find you if you&apos;re delayed.
            </div>
          </div>

          <button type="submit" className="btn-anim" style={btnPrimary} disabled={saving}>
            {saving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            {saving ? "Booking…" : "Book my cab"}
          </button>
          <button
            type="button"
            className="btn-anim"
            style={{
              ...btnPrimary,
              background: "transparent",
              color: "var(--color-text-muted)",
              marginTop: 8,
            }}
            onClick={() => setShowForm(false)}
          >
            Cancel
          </button>
        </form>
      ) : (
        <button type="button" className="btn-anim" style={btnPrimary} onClick={() => setShowForm(true)}>
          <Plus size={16} /> Book a cab
        </button>
      )}

      <p
        style={{
          fontSize: 12.5,
          color: "var(--color-text-faint)",
          textAlign: "center",
          marginTop: 18,
          marginBottom: 0,
        }}
      >
        A driver is assigned automatically. You&apos;ll see their name, car and your PIN here as soon as they are.
      </p>
    </div>
  );
}
