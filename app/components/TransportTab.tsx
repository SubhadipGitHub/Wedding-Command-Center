"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { supabase } from "../../lib/supabaseClient";
import {
  derivePaymentStatus,
  filterRows,
  formatINR,
  paymentBg,
  paymentFg,
  toWhatsAppDigits,
  whatsappUrl,
} from "../../lib/format";
import { btn, btnGhost, card, input, td, th } from "../../lib/ui";
import {
  DropdownMenu,
  Modal,
  NoMatches,
  Pager,
  SearchInput,
  SectionHeader,
  usePagedList,
} from "./ui";
import {
  formatClock,
  formatRideTime,
  LOCATION_TYPE_LABELS,
  navigationUrl,
  rideStatusColors,
  RIDE_STATUS_LABELS,
  type AuthorizedLocation,
  type Driver,
  type DriverLocation,
  type FleetVehicle,
  type LocationType,
  type Ride,
} from "../../lib/transport";
import type { MapMarker } from "./LiveMap";
import {
  AlertCircle,
  Car,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  MoreVertical,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  UserPlus,
  Users2,
  X,
} from "lucide-react";

const LiveMap = dynamic(() => import("./LiveMap"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: 420,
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

type VendorLite = { id: string; name: string; category: string };
type GuestLite = { id: string; name: string; contact: string | null };

type Props = {
  /** The wedding currently open in the deck. Every row here is scoped to it. */
  eventId: string;
  /** False for a viewer — the database refuses their writes either way, but
      the UI shouldn't offer buttons that are only going to be rejected. */
  canEdit: boolean;
  vendors: VendorLite[];
  guests: GuestLite[];
};

const PAGE_SIZE = 25;
const LOCATION_TYPES: LocationType[] = ["AIRPORT", "STATION", "HOTEL", "VENUE", "OTHER"];

export default function TransportTab({ eventId, canEdit, vendors, guests }: Props) {
  const [sub, setSub] = useState<"live" | "rides" | "drivers" | "fleet" | "places">("live");

  const [locations, setLocations] = useState<AuthorizedLocation[]>([]);
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [positions, setPositions] = useState<Record<string, DriverLocation>>({});
  const [rides, setRides] = useState<Ride[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [rideQuery, setRideQuery] = useState("");
  const [driverQuery, setDriverQuery] = useState("");
  const [vehicleQuery, setVehicleQuery] = useState("");

  // ---- forms ----
  const [vehicleModal, setVehicleModal] = useState<string | null>(null); // "__new__" | id
  const [veName, setVeName] = useState("");
  const [vePlate, setVePlate] = useState("");
  const [veSeats, setVeSeats] = useState("4");
  const [veVendor, setVeVendor] = useState("");
  const [veStart, setVeStart] = useState("");
  const [veEnd, setVeEnd] = useState("");
  const [veCost, setVeCost] = useState("");
  const [vePaid, setVePaid] = useState("");
  const [veNotes, setVeNotes] = useState("");

  const [driverModal, setDriverModal] = useState<string | null>(null);
  const [drName, setDrName] = useState("");
  const [drPhone, setDrPhone] = useState("");
  const [drVehicle, setDrVehicle] = useState("");
  const [drPin, setDrPin] = useState("");

  const [placeModal, setPlaceModal] = useState<string | null>(null);
  const [plName, setPlName] = useState("");
  const [plLat, setPlLat] = useState("");
  const [plLng, setPlLng] = useState("");
  const [plRadius, setPlRadius] = useState("250");
  const [plType, setPlType] = useState<LocationType>("HOTEL");

  const [reassignRide, setReassignRide] = useState<Ride | null>(null);
  const [reassignDriver, setReassignDriver] = useState("");

  // ---- loading ------------------------------------------------------------
  const loadAll = useCallback(async () => {
    const [l, v, d, p, r] = await Promise.all([
      supabase.from("authorized_locations").select("*").eq("event_id", eventId).order("name"),
      supabase.from("fleet_vehicles").select("*").eq("event_id", eventId).order("vehicle_name"),
      supabase.from("drivers").select("*").eq("event_id", eventId).order("name"),
      supabase.from("driver_locations").select("*").eq("event_id", eventId),
      supabase.from("rides").select("*").eq("event_id", eventId).order("scheduled_time"),
    ]);
    const firstError = l.error || v.error || d.error || p.error || r.error;
    if (firstError) {
      setError(firstError.message);
      return;
    }
    setError(null);
    setLocations((l.data as AuthorizedLocation[]) || []);
    setVehicles((v.data as FleetVehicle[]) || []);
    setDrivers((d.data as Driver[]) || []);
    setRides((r.data as Ride[]) || []);
    const map: Record<string, DriverLocation> = {};
    ((p.data as DriverLocation[]) || []).forEach((row) => (map[row.driver_id] = row));
    setPositions((prev) => ({ ...prev, ...map }));
  }, [eventId]);

  useEffect(() => {
    loadAll();
    const t = setInterval(loadAll, 20000);
    return () => clearInterval(t);
  }, [loadAll]);

  // Broadcast gives sub-second marker movement; the 20s poll above is the
  // fallback if a project has Realtime broadcast turned off.
  useEffect(() => {
    const channel = supabase.channel(`drivers-live:${eventId}`, {
      config: { broadcast: { self: false } },
    });
    channel.on("broadcast", { event: "pos" }, ({ payload }) => {
      if (!payload?.driver_id) return;
      setPositions((prev) => ({
        ...prev,
        [payload.driver_id]: {
          driver_id: payload.driver_id,
          lat: payload.lat,
          lng: payload.lng,
          heading: payload.heading ?? null,
          speed: payload.speed ?? null,
          last_updated: payload.at || new Date().toISOString(),
        },
      }));
    });
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  // Auto-dispatch keeps working while this tab is open: anything nobody was
  // free for, and anything now inside its 90-minute window, gets another pass.
  useEffect(() => {
    if (!canEdit) return; // a viewer can't dispatch, and the RPC would refuse
    async function run() {
      await supabase.rpc("redispatch_due_rides", { p_event: eventId });
      loadAll();
    }
    run();
    const t = setInterval(run, 60000);
    return () => clearInterval(t);
  }, [loadAll, canEdit, eventId]);

  // ---- lookups ------------------------------------------------------------
  const driverById = useMemo(() => {
    const m: Record<string, Driver> = {};
    drivers.forEach((d) => (m[d.driver_id] = d));
    return m;
  }, [drivers]);

  const vehicleById = useMemo(() => {
    const m: Record<string, FleetVehicle> = {};
    vehicles.forEach((v) => (m[v.id] = v));
    return m;
  }, [vehicles]);

  const locationById = useMemo(() => {
    const m: Record<string, AuthorizedLocation> = {};
    locations.forEach((l) => (m[l.id] = l));
    return m;
  }, [locations]);

  const guestById = useMemo(() => {
    const m: Record<string, GuestLite> = {};
    guests.forEach((g) => (m[g.id] = g));
    return m;
  }, [guests]);

  const transportVendors = useMemo(
    () => vendors.filter((v) => v.category === "transport"),
    [vendors]
  );

  const activeRideByDriver = useMemo(() => {
    const m: Record<string, Ride> = {};
    rides.forEach((r) => {
      if (!r.driver_id) return;
      if (r.status === "EN_ROUTE" || r.status === "IN_PROGRESS") m[r.driver_id] = r;
    });
    return m;
  }, [rides]);

  const needsAttention = useMemo(
    () =>
      rides.filter((r) => r.status === "PENDING_DISPATCH" || r.override_status === "PENDING"),
    [rides]
  );

  const upcoming = useMemo(
    () => rides.filter((r) => r.status === "SCHEDULED" || r.status === "EN_ROUTE" || r.status === "IN_PROGRESS"),
    [rides]
  );

  // ---- map markers --------------------------------------------------------
  const markers: MapMarker[] = useMemo(() => {
    const out: MapMarker[] = [];

    locations.forEach((l) =>
      out.push({
        id: `loc:${l.id}`,
        lat: l.lat,
        lng: l.lng,
        label: l.name,
        sublabel: `${LOCATION_TYPE_LABELS[l.type]} · ${l.radius_meters} m geofence`,
        color: "#b8902e",
        radiusMeters: l.radius_meters,
      })
    );

    drivers.forEach((d) => {
      const pos = positions[d.driver_id];
      if (!pos || !d.is_active) return;
      const onTrip = !!activeRideByDriver[d.driver_id];
      out.push({
        id: `drv:${d.driver_id}`,
        lat: pos.lat,
        lng: pos.lng,
        label: d.name,
        sublabel: `${vehicleById[d.vehicle_id || ""]?.vehicle_plate || "no vehicle"} · last seen ${formatClock(
          pos.last_updated
        )}`,
        color: onTrip ? "#1e6b1e" : "#8c1c1c",
        heading: pos.heading,
      });
    });

    return out;
  }, [locations, drivers, positions, activeRideByDriver, vehicleById]);

  // ---- filtered + paged lists --------------------------------------------
  const filteredRides = useMemo(
    () =>
      filterRows(rides, rideQuery, (r) => [
        driverById[r.driver_id || ""]?.name,
        vehicleById[r.vehicle_id || ""]?.vehicle_plate,
        guestById[r.requested_by_guest_id || ""]?.name,
        locationById[r.pickup_location_id || ""]?.name,
        locationById[r.dropoff_location_id || ""]?.name,
        r.status,
        r.flight_train_ref,
      ]),
    [rides, rideQuery, driverById, vehicleById, guestById, locationById]
  );

  const filteredDrivers = useMemo(
    () =>
      filterRows(drivers, driverQuery, (d) => [
        d.name,
        d.phone,
        vehicleById[d.vehicle_id || ""]?.vehicle_name,
        vehicleById[d.vehicle_id || ""]?.vehicle_plate,
      ]),
    [drivers, driverQuery, vehicleById]
  );

  const filteredVehicles = useMemo(
    () =>
      filterRows(vehicles, vehicleQuery, (v) => [
        v.vehicle_name,
        v.vehicle_plate,
        vendors.find((x) => x.id === v.vendor_id)?.name,
        v.notes,
      ]),
    [vehicles, vehicleQuery, vendors]
  );

  const pagedRides = usePagedList(filteredRides, PAGE_SIZE);
  const pagedDrivers = usePagedList(filteredDrivers, PAGE_SIZE);
  const pagedVehicles = usePagedList(filteredVehicles, PAGE_SIZE);

  // ---- actions ------------------------------------------------------------
  async function runDispatch() {
    setBusy(true);
    const { error: e } = await supabase.rpc("redispatch_due_rides", { p_event: eventId });
    setBusy(false);
    if (e) setError(e.message);
    else setNotice("Dispatch re-run.");
    loadAll();
  }

  async function resolveOverride(rideId: string, approve: boolean) {
    const { error: e } = await supabase
      .from("rides")
      .update({ override_status: approve ? "APPROVED" : "DENIED" })
      .eq("ride_id", rideId);
    if (e) setError(e.message);
    else setNotice(approve ? "Override approved — the driver can proceed." : "Override denied.");
    loadAll();
  }

  async function cancelRide(rideId: string) {
    if (!window.confirm("Cancel this ride?")) return;
    const { error: e } = await supabase.from("rides").update({ status: "CANCELLED" }).eq("ride_id", rideId);
    if (e) setError(e.message);
    loadAll();
  }

  async function saveReassign() {
    if (!reassignRide) return;
    const driver = driverById[reassignDriver];
    const { error: e } = await supabase
      .from("rides")
      .update({
        driver_id: reassignDriver || null,
        vehicle_id: driver?.vehicle_id || null,
        status: reassignDriver ? "SCHEDULED" : "PENDING_DISPATCH",
      })
      .eq("ride_id", reassignRide.ride_id);
    if (e) setError(e.message);
    setReassignRide(null);
    setReassignDriver("");
    loadAll();
  }

  function openVehicle(v?: FleetVehicle) {
    setVehicleModal(v ? v.id : "__new__");
    setVeName(v?.vehicle_name || "");
    setVePlate(v?.vehicle_plate || "");
    setVeSeats(String(v?.seats ?? 4));
    setVeVendor(v?.vendor_id || "");
    setVeStart(v?.hire_start || "");
    setVeEnd(v?.hire_end || "");
    setVeCost(v?.total_cost === null || v?.total_cost === undefined ? "" : String(v.total_cost));
    setVePaid(String(v?.amount_paid ?? 0));
    setVeNotes(v?.notes || "");
  }

  async function saveVehicle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const payload = {
      vehicle_name: veName,
      vehicle_plate: vePlate,
      seats: Number(veSeats) || 4,
      vendor_id: veVendor || null,
      hire_start: veStart || null,
      hire_end: veEnd || null,
      total_cost: veCost === "" ? null : Number(veCost),
      amount_paid: vePaid === "" ? 0 : Number(vePaid),
      notes: veNotes || null,
    };
    const res =
      vehicleModal === "__new__"
        ? await supabase.from("fleet_vehicles").insert({ ...payload, event_id: eventId })
        : await supabase.from("fleet_vehicles").update(payload).eq("id", vehicleModal);
    setBusy(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setVehicleModal(null);
    loadAll();
  }

  async function saveDriver(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (driverModal === "__new__") {
      const { error: e1 } = await supabase.rpc("admin_create_driver", {
        p_event: eventId,
        p_name: drName,
        p_phone: drPhone || null,
        p_vehicle_id: drVehicle || null,
        p_pin: drPin,
      });
      if (e1) {
        setBusy(false);
        setError(e1.message);
        return;
      }
    } else {
      const { error: e1 } = await supabase
        .from("drivers")
        .update({ name: drName, phone: drPhone || null, vehicle_id: drVehicle || null })
        .eq("driver_id", driverModal);
      if (e1) {
        setBusy(false);
        setError(e1.message);
        return;
      }
      if (drPin) {
        const { error: e2 } = await supabase.rpc("admin_set_driver_pin", {
          p_driver_id: driverModal,
          p_pin: drPin,
        });
        if (e2) {
          setBusy(false);
          setError(e2.message);
          return;
        }
      }
    }
    setBusy(false);
    setDriverModal(null);
    setDrPin("");
    loadAll();
  }

  async function toggleDriver(d: Driver) {
    await supabase.from("drivers").update({ is_active: !d.is_active }).eq("driver_id", d.driver_id);
    loadAll();
  }

  async function rotateToken(d: Driver) {
    if (!window.confirm(`Issue ${d.name} a new link? Their old one stops working immediately.`)) return;
    await supabase
      .from("drivers")
      .update({ driver_token: crypto.randomUUID() })
      .eq("driver_id", d.driver_id);
    setNotice("New link issued — send it to the driver.");
    loadAll();
  }

  async function savePlace(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const payload = {
      name: plName,
      lat: Number(plLat),
      lng: Number(plLng),
      radius_meters: Number(plRadius) || 250,
      type: plType,
    };
    const res =
      placeModal === "__new__"
        ? await supabase.from("authorized_locations").insert({ ...payload, event_id: eventId })
        : await supabase.from("authorized_locations").update(payload).eq("id", placeModal);
    setBusy(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setPlaceModal(null);
    loadAll();
  }

  async function seedLocations() {
    setBusy(true);
    const { error: e } = await supabase.rpc("seed_transport_locations", { p_event: eventId });
    setBusy(false);
    if (e) setError(e.message);
    else setNotice("Airport and station pickup points added.");
    loadAll();
  }

  function driveLink(d: Driver) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/drive/${d.driver_token}`;
  }

  async function copyDriveLink(d: Driver) {
    try {
      await navigator.clipboard.writeText(driveLink(d));
      setNotice(`Driver link for ${d.name} copied.`);
    } catch {
      setError("Couldn't copy — long-press the link instead.");
    }
  }

  // ---- render -------------------------------------------------------------
  const banner = (error || notice) && (
    <div
      style={{
        ...card,
        marginBottom: 16,
        background: error ? "var(--color-danger-bg)" : "var(--color-success-bg)",
        color: error ? "var(--color-danger-fg)" : "var(--color-success-fg)",
        display: "flex",
        gap: 8,
        alignItems: "center",
        cursor: "pointer",
        fontSize: 13.5,
      }}
      onClick={() => {
        setError(null);
        setNotice(null);
      }}
    >
      {error ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
      {error || notice}
    </div>
  );

  return (
    <div key="transport" className="fade-slide-up">
      {banner}

      <div className="subtab-row" style={{ maxWidth: 620 }}>
        {(
          [
            ["live", "Live"],
            ["rides", "Rides"],
            ["drivers", "Drivers"],
            ["fleet", "Fleet"],
            ["places", "Places"],
          ] as const
        ).map(([key, lbl]) => (
          <button
            key={key}
            type="button"
            className={`subtab-btn${sub === key ? " active" : ""}`}
            onClick={() => setSub(key)}
          >
            {lbl}
            {key === "rides" && needsAttention.length > 0 && (
              <span
                style={{
                  marginLeft: 6,
                  background: "var(--color-danger-fg)",
                  color: "#fff",
                  borderRadius: 999,
                  padding: "1px 6px",
                  fontSize: 11,
                }}
              >
                {needsAttention.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ---------------- LIVE ---------------- */}
      {sub === "live" && (
        <>
          <div className="stat-grid stat-grid-4" style={{ marginBottom: 20 }}>
            <Tile label="Drivers on duty" value={drivers.filter((d) => d.is_active).length} />
            <Tile label="Trips under way" value={Object.keys(activeRideByDriver).length} />
            <Tile label="Upcoming trips" value={upcoming.length} />
            <Tile label="Needs attention" value={needsAttention.length} />
          </div>

          <div style={{ ...card, marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <SectionHeader
                icon={MapIconSafe}
                title="Where everyone is"
                help="Gold rings are the geofences a trip can start or end inside. Green pins are drivers on a trip, red are free. Positions stream live; the map also refreshes every 20 seconds."
              />
              {canEdit && (
                <button className="btn-anim" style={btnGhost} onClick={runDispatch} disabled={busy}>
                  {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Re-run dispatch
                </button>
              )}
            </div>
            <div style={{ marginTop: 14 }}>
              <LiveMap markers={markers} height={440} />
            </div>
          </div>

          {needsAttention.length > 0 && (
            <div style={{ ...card, marginBottom: 20, borderColor: "var(--color-danger-fg)" }}>
              <SectionHeader
                icon={ShieldAlert}
                title="Dispatch queue"
                help="Rides nobody was free for, and drivers asking to start or finish outside a geofence."
              />
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                {needsAttention.map((r) => (
                  <div
                    key={r.ride_id}
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-sm)",
                      padding: "12px 14px",
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <div style={{ fontSize: 13.5, minWidth: 0 }}>
                      <strong>{guestById[r.requested_by_guest_id || ""]?.name || "Guest"}</strong>{" "}
                      · {formatRideTime(r.scheduled_time)}
                      <div style={{ color: "var(--color-text-muted)", marginTop: 3 }}>
                        {locationById[r.pickup_location_id || ""]?.name || "—"} →{" "}
                        {locationById[r.dropoff_location_id || ""]?.name || "—"}
                      </div>
                      {r.override_status === "PENDING" && (
                        <div style={{ color: "var(--color-warning-fg)", marginTop: 4 }}>
                          {driverById[r.driver_id || ""]?.name} asks to override the geofence:{" "}
                          “{r.override_reason || "no reason given"}”
                        </div>
                      )}
                      {r.status === "PENDING_DISPATCH" && (
                        <div style={{ color: "var(--color-danger-fg)", marginTop: 4 }}>
                          No driver was free — add a vehicle, free someone up, or assign by hand.
                        </div>
                      )}
                    </div>
                    <div style={{ display: canEdit ? "flex" : "none", gap: 8, flexWrap: "wrap" }}>
                      {r.override_status === "PENDING" ? (
                        <>
                          <button className="btn-anim" style={btn} onClick={() => resolveOverride(r.ride_id, true)}>
                            <ShieldCheck size={14} /> Approve
                          </button>
                          <button className="btn-anim" style={btnGhost} onClick={() => resolveOverride(r.ride_id, false)}>
                            Deny
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn-anim"
                          style={btnGhost}
                          onClick={() => {
                            setReassignRide(r);
                            setReassignDriver(r.driver_id || "");
                          }}
                        >
                          <UserPlus size={14} /> Assign by hand
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- RIDES ---------------- */}
      {sub === "rides" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Car}
              title="Rides"
              help="Every pickup a guest has asked for. Drivers are assigned automatically — the nearest one who's free — and re-checked as each trip comes within 90 minutes."
            />
            <SearchInput value={rideQuery} onChange={setRideQuery} placeholder="Search guest, driver, place…" width={250} />
          </div>

          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 900 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>When</th>
                  <th style={th}>Guest</th>
                  <th style={th}>Route</th>
                  <th style={th}>Driver / vehicle</th>
                  <th style={th}>Status</th>
                  <th style={th}>Trip</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {pagedRides.pageItems.length === 0 && rideQuery ? (
                  <NoMatches colSpan={7} query={rideQuery} />
                ) : (
                  pagedRides.pageItems.map((r) => {
                    const colors = rideStatusColors(r.status);
                    const d = driverById[r.driver_id || ""];
                    const v = vehicleById[r.vehicle_id || ""];
                    return (
                      <tr key={r.ride_id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                        <td style={td}>{formatRideTime(r.scheduled_time)}</td>
                        <td style={td}>
                          {guestById[r.requested_by_guest_id || ""]?.name || "—"}
                          <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
                            {r.party_size} {r.party_size === 1 ? "person" : "people"}
                            {r.flight_train_ref ? ` · ${r.flight_train_ref}` : ""}
                          </div>
                        </td>
                        <td style={td}>
                          {locationById[r.pickup_location_id || ""]?.name || "—"}
                          <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
                            → {locationById[r.dropoff_location_id || ""]?.name || "—"}
                          </div>
                        </td>
                        <td style={td}>
                          {d ? (
                            <>
                              {d.name}
                              <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
                                {v?.vehicle_plate || "—"}
                              </div>
                            </>
                          ) : (
                            <span style={{ color: "var(--color-text-faint)" }}>unassigned</span>
                          )}
                        </td>
                        <td style={td}>
                          <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                            {RIDE_STATUS_LABELS[r.status]}
                          </span>
                          {r.override_status === "PENDING" && (
                            <div style={{ color: "var(--color-warning-fg)", fontSize: 11.5, marginTop: 4 }}>
                              override requested
                            </div>
                          )}
                        </td>
                        <td style={td}>
                          {r.status === "COMPLETED" ? (
                            <>
                              {r.total_distance_km ?? 0} km
                              <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>
                                {r.total_duration_minutes ?? 0} min
                              </div>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={td}>
                          {canEdit && (
                          <DropdownMenu
                            align="right"
                            trigger={(open, toggle) => (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btnGhost, border: "none", padding: 6 }}
                                onClick={toggle}
                                aria-label="Ride actions"
                              >
                                <MoreVertical size={15} />
                              </button>
                            )}
                            items={[
                              {
                                label: "Assign by hand",
                                icon: UserPlus,
                                onClick: () => {
                                  setReassignRide(r);
                                  setReassignDriver(r.driver_id || "");
                                },
                              },
                              {
                                label: "Re-run auto-dispatch",
                                icon: RefreshCw,
                                onClick: async () => {
                                  await supabase.rpc("dispatch_ride_for_event", {
                                    p_event: eventId,
                                    p_ride_id: r.ride_id,
                                  });
                                  loadAll();
                                },
                              },
                              { label: "Cancel ride", icon: Trash2, danger: true, onClick: () => cancelRide(r.ride_id) },
                            ]}
                          />
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pager
            page={pagedRides.page}
            totalPages={pagedRides.totalPages}
            totalItems={pagedRides.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedRides.setPage}
          />
        </div>
      )}

      {/* ---------------- DRIVERS ---------------- */}
      {sub === "drivers" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Users2}
              title="Drivers"
              help="Each driver gets a personal link and a 4-digit PIN. Send them the link on WhatsApp and tell them the PIN separately — never put the PIN in the same message."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SearchInput value={driverQuery} onChange={setDriverQuery} placeholder="Search drivers…" width={200} />
              {canEdit && (
                <button
                  className="btn-anim"
                  style={btn}
                  onClick={() => {
                    setDriverModal("__new__");
                    setDrName("");
                    setDrPhone("");
                    setDrVehicle("");
                    setDrPin("");
                  }}
                >
                  <Plus size={14} /> Add driver
                </button>
              )}
            </div>
          </div>

          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 760 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>Name</th>
                  <th style={th}>Phone</th>
                  <th style={th}>Vehicle</th>
                  <th style={th}>Last seen</th>
                  <th style={th}>Total km</th>
                  <th style={th}>Status</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {pagedDrivers.pageItems.length === 0 && driverQuery ? (
                  <NoMatches colSpan={7} query={driverQuery} />
                ) : (
                  pagedDrivers.pageItems.map((d) => {
                    const pos = positions[d.driver_id];
                    const v = vehicleById[d.vehicle_id || ""];
                    const digits = toWhatsAppDigits(d.phone);
                    return (
                      <tr key={d.driver_id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                        <td style={td}>{d.name}</td>
                        <td style={td}>{d.phone || "—"}</td>
                        <td style={td}>
                          {v ? (
                            <>
                              {v.vehicle_name}
                              <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{v.vehicle_plate}</div>
                            </>
                          ) : (
                            <span style={{ color: "var(--color-danger-fg)" }}>none — can't be dispatched</span>
                          )}
                        </td>
                        <td style={td}>{pos ? formatClock(pos.last_updated) : "—"}</td>
                        <td style={td}>{Number(d.total_kms_completed || 0).toFixed(1)}</td>
                        <td style={td}>
                          <span
                            className="ride-pill"
                            style={{
                              background: d.is_active ? "var(--color-success-bg)" : "var(--color-surface-alt)",
                              color: d.is_active ? "var(--color-success-fg)" : "var(--color-text-muted)",
                            }}
                          >
                            {d.is_active ? "Active" : "Off duty"}
                          </span>
                        </td>
                        <td style={td}>
                          {canEdit && (
                          <DropdownMenu
                            align="right"
                            trigger={(open, toggle) => (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btnGhost, border: "none", padding: 6 }}
                                onClick={toggle}
                                aria-label="Driver actions"
                              >
                                <MoreVertical size={15} />
                              </button>
                            )}
                            items={[
                              { label: "Copy driver link", icon: Copy, onClick: () => copyDriveLink(d) },
                              ...(digits
                                ? [
                                    {
                                      label: "Send link on WhatsApp",
                                      icon: MessageCircle,
                                      onClick: () =>
                                        window.open(
                                          whatsappUrl(
                                            digits,
                                            `Namaste ${d.name}, this is your driver page for the Dutta wedding (10-13 Dec 2026). Please open it on your phone and keep it open while you drive: ${driveLink(
                                              d
                                            )}`
                                          ),
                                          "_blank"
                                        ),
                                    },
                                  ]
                                : []),
                              {
                                label: "Edit / reset PIN",
                                icon: Pencil,
                                onClick: () => {
                                  setDriverModal(d.driver_id);
                                  setDrName(d.name);
                                  setDrPhone(d.phone || "");
                                  setDrVehicle(d.vehicle_id || "");
                                  setDrPin("");
                                },
                              },
                              {
                                label: d.is_active ? "Take off duty" : "Put on duty",
                                icon: d.is_active ? X : CheckCircle2,
                                onClick: () => toggleDriver(d),
                              },
                              { label: "Issue a new link", icon: RefreshCw, danger: true, onClick: () => rotateToken(d) },
                            ]}
                          />
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pager
            page={pagedDrivers.page}
            totalPages={pagedDrivers.totalPages}
            totalItems={pagedDrivers.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedDrivers.setPage}
          />
        </div>
      )}

      {/* ---------------- FLEET ---------------- */}
      {sub === "fleet" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={Truck}
              title="Fleet"
              help="Every hired vehicle and what it costs. Link each one to a Transport vendor — the vendor's own total is what the Overview payments table counts, exactly as accommodation works, so nothing is double-counted."
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <SearchInput value={vehicleQuery} onChange={setVehicleQuery} placeholder="Search vehicles…" width={200} />
              {canEdit && (
                <button className="btn-anim" style={btn} onClick={() => openVehicle()}>
                  <Plus size={14} /> Add vehicle
                </button>
              )}
            </div>
          </div>

          {transportVendors.length === 0 && (
            <p
              style={{
                marginTop: 12,
                marginBottom: 0,
                fontSize: 13,
                color: "var(--color-text-muted)",
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
              }}
            >
              <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
              No Transport vendors yet. Add one on the Vendors tab first — that's where the cost is tracked and
              rolled up.
            </p>
          )}

          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 860 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>Vehicle</th>
                  <th style={th}>Plate</th>
                  <th style={th}>Seats</th>
                  <th style={th}>Vendor</th>
                  <th style={th}>Hired</th>
                  <th style={th}>Cost / paid / left</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {pagedVehicles.pageItems.length === 0 && vehicleQuery ? (
                  <NoMatches colSpan={7} query={vehicleQuery} />
                ) : (
                  pagedVehicles.pageItems.map((v) => {
                    const remaining = (v.total_cost || 0) - (v.amount_paid || 0);
                    const status = derivePaymentStatus(v.total_cost, v.amount_paid || 0);
                    const vendor = vendors.find((x) => x.id === v.vendor_id);
                    return (
                      <tr key={v.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                        <td style={td}>{v.vehicle_name}</td>
                        <td style={td}>{v.vehicle_plate}</td>
                        <td style={td}>{v.seats}</td>
                        <td style={td}>
                          {vendor ? (
                            vendor.name
                          ) : (
                            <span style={{ color: "var(--color-warning-fg)" }}>not linked — cost won&apos;t roll up</span>
                          )}
                        </td>
                        <td style={td}>
                          {v.hire_start && v.hire_end ? `${v.hire_start} → ${v.hire_end}` : "—"}
                        </td>
                        <td style={td}>
                          {v.total_cost ? (
                            <>
                              <span
                                className="ride-pill"
                                style={{ background: paymentBg(status), color: paymentFg(status) }}
                              >
                                {status}
                              </span>
                              <div style={{ color: "var(--color-text-muted)", fontSize: 12, marginTop: 4 }}>
                                {formatINR(v.total_cost)} · {formatINR(v.amount_paid || 0)} paid ·{" "}
                                {formatINR(Math.max(remaining, 0))} left
                              </div>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={td}>
                          {canEdit && (
                            <button
                              type="button"
                              className="btn-anim"
                              style={{ ...btnGhost, border: "none", padding: 6 }}
                              onClick={() => openVehicle(v)}
                              aria-label="Edit vehicle"
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pager
            page={pagedVehicles.page}
            totalPages={pagedVehicles.totalPages}
            totalItems={pagedVehicles.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={pagedVehicles.setPage}
          />
        </div>
      )}

      {/* ---------------- PLACES ---------------- */}
      {sub === "places" && (
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <SectionHeader
              icon={MapPin}
              title="Pickup &amp; drop-off points"
              help="A trip can only start or end inside one of these circles, unless you approve an override. Airports and stations are seeded; add your hotels and venues with their coordinates."
            />
            {canEdit && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn-anim" style={btnGhost} onClick={seedLocations} disabled={busy}>
                  {busy ? <Loader2 size={14} className="spin" /> : <MapPin size={14} />} Add airport
                  &amp; stations
                </button>
                <button
                  className="btn-anim"
                  style={btn}
                  onClick={() => {
                    setPlaceModal("__new__");
                    setPlName("");
                    setPlLat("");
                    setPlLng("");
                    setPlRadius("250");
                    setPlType("HOTEL");
                  }}
                >
                  <Plus size={14} /> Add place
                </button>
              </div>
            )}
          </div>

          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 700 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>Name</th>
                  <th style={th}>Type</th>
                  <th style={th}>Coordinates</th>
                  <th style={th}>Geofence</th>
                  <th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {locations.length === 0 && (
                  <tr>
                    <td style={{ ...td, color: "var(--color-text-muted)" }} colSpan={5}>
                      No pickup points yet. A guest cannot book a cab until there is somewhere to be
                      collected from{canEdit ? " — start with the airport and stations above." : "."}
                    </td>
                  </tr>
                )}
                {locations.map((l) => (
                  <tr key={l.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                    <td style={td}>{l.name}</td>
                    <td style={td}>{LOCATION_TYPE_LABELS[l.type]}</td>
                    <td style={td}>
                      <a
                        href={navigationUrl(l.lat, l.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 5 }}
                      >
                        <Navigation size={12} />
                        {l.lat.toFixed(5)}, {l.lng.toFixed(5)}
                      </a>
                    </td>
                    <td style={td}>{l.radius_meters} m</td>
                    <td style={td}>
                      {canEdit && (
                      <button
                        type="button"
                        className="btn-anim"
                        style={{ ...btnGhost, border: "none", padding: 6 }}
                        onClick={() => {
                          setPlaceModal(l.id);
                          setPlName(l.name);
                          setPlLat(String(l.lat));
                          setPlLng(String(l.lng));
                          setPlRadius(String(l.radius_meters));
                          setPlType(l.type);
                        }}
                        aria-label="Edit place"
                      >
                        <Pencil size={15} />
                      </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------- modals ---------------- */}
      <Modal
        open={!!vehicleModal}
        onClose={() => setVehicleModal(null)}
        title={vehicleModal === "__new__" ? "Add vehicle" : "Edit vehicle"}
        icon={Truck}
      >
        <form id="vehicle-form" onSubmit={saveVehicle} className="form-grid">
          <input style={input} required placeholder="vehicle (e.g. Toyota Innova Crysta)" value={veName} onChange={(e) => setVeName(e.target.value)} />
          <input style={input} required placeholder="plate (e.g. WB01AB1234)" value={vePlate} onChange={(e) => setVePlate(e.target.value)} />
          <input style={input} type="number" min={1} placeholder="seats" value={veSeats} onChange={(e) => setVeSeats(e.target.value)} />
          <select style={input} value={veVendor} onChange={(e) => setVeVendor(e.target.value)}>
            <option value="">— link a Transport vendor —</option>
            {transportVendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <input style={input} type="date" value={veStart} onChange={(e) => setVeStart(e.target.value)} aria-label="Hire from" />
          <input style={input} type="date" value={veEnd} onChange={(e) => setVeEnd(e.target.value)} aria-label="Hire until" />
          <input style={input} type="number" min={0} placeholder="total cost ₹" value={veCost} onChange={(e) => setVeCost(e.target.value)} />
          <input style={input} type="number" min={0} placeholder="amount paid ₹" value={vePaid} onChange={(e) => setVePaid(e.target.value)} />
          <input style={input} placeholder="notes" value={veNotes} onChange={(e) => setVeNotes(e.target.value)} />
        </form>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="vehicle-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {vehicleModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setVehicleModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!driverModal}
        onClose={() => setDriverModal(null)}
        title={driverModal === "__new__" ? "Add driver" : "Edit driver"}
        icon={UserPlus}
      >
        <form id="driver-form" onSubmit={saveDriver} className="form-grid">
          <input style={input} required placeholder="driver name" value={drName} onChange={(e) => setDrName(e.target.value)} />
          <input style={input} placeholder="phone (for WhatsApp)" value={drPhone} onChange={(e) => setDrPhone(e.target.value)} />
          <select style={input} value={drVehicle} onChange={(e) => setDrVehicle(e.target.value)}>
            <option value="">— assign a vehicle —</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.vehicle_name} · {v.vehicle_plate}
              </option>
            ))}
          </select>
          <input
            style={input}
            required={driverModal === "__new__"}
            placeholder={driverModal === "__new__" ? "4-digit PIN" : "new 4-digit PIN (leave blank to keep)"}
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            value={drPin}
            onChange={(e) => setDrPin(e.target.value.replace(/\D/g, ""))}
          />
        </form>
        <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "12px 0 0" }}>
          A driver without a vehicle can&apos;t be auto-dispatched — the vehicle is what carries the seat count and
          the hire dates. Tell them the PIN by phone, not in the same message as their link.
        </p>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="driver-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {driverModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setDriverModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!placeModal}
        onClose={() => setPlaceModal(null)}
        title={placeModal === "__new__" ? "Add place" : "Edit place"}
        icon={MapPin}
      >
        <form id="place-form" onSubmit={savePlace} className="form-grid">
          <input style={input} required placeholder="name (e.g. Lakeside Banquet)" value={plName} onChange={(e) => setPlName(e.target.value)} />
          <select style={input} value={plType} onChange={(e) => setPlType(e.target.value as LocationType)}>
            {LOCATION_TYPES.map((t) => (
              <option key={t} value={t}>
                {LOCATION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <input style={input} required type="number" step="any" placeholder="latitude (e.g. 22.5726)" value={plLat} onChange={(e) => setPlLat(e.target.value)} />
          <input style={input} required type="number" step="any" placeholder="longitude (e.g. 88.3639)" value={plLng} onChange={(e) => setPlLng(e.target.value)} />
          <input style={input} type="number" min={50} max={5000} placeholder="geofence radius in metres" value={plRadius} onChange={(e) => setPlRadius(e.target.value)} />
        </form>
        <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "12px 0 0" }}>
          To get coordinates: open the spot in Google Maps, long-press it, and copy the two numbers it shows.
        </p>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} type="submit" form="place-form" disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            {placeModal === "__new__" ? "Add" : "Update"}
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setPlaceModal(null)}>
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={!!reassignRide}
        onClose={() => setReassignRide(null)}
        title="Assign a driver by hand"
        icon={UserPlus}
        maxWidth={480}
      >
        <p style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 0 }}>
          Auto-dispatch normally handles this. Use it when you know something the system doesn&apos;t — a driver
          who&apos;s already nearby, or one you want kept free.
        </p>
        <select style={{ ...input, width: "100%" }} value={reassignDriver} onChange={(e) => setReassignDriver(e.target.value)}>
          <option value="">— leave for auto-dispatch —</option>
          {drivers
            .filter((d) => d.is_active && d.vehicle_id)
            .map((d) => (
              <option key={d.driver_id} value={d.driver_id}>
                {d.name} · {vehicleById[d.vehicle_id || ""]?.vehicle_plate}
              </option>
            ))}
        </select>
        <div className="modal-actions-row">
          <button className="btn-anim" style={btn} onClick={saveReassign}>
            <CheckCircle2 size={14} /> Save
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => setReassignRide(null)}>
            Cancel
          </button>
        </div>
      </Modal>
    </div>
  );
}

// Small local copy of the Overview tile, so the transport stats read the same
// as the rest of the app without exporting yet another primitive.
function Tile({ label, value }: { label: string; value: number | string }) {
  return (
    <div style={{ ...card, padding: 14 }}>
      <div style={{ fontSize: 12, color: "var(--color-text-muted)", marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 22, fontFamily: "var(--font-heading)" }}>{value}</div>
    </div>
  );
}

// lucide exports Map as a reserved-ish name; alias it once here.
function MapIconSafe({ size }: { size?: number }) {
  return <MapPin size={size} />;
}
