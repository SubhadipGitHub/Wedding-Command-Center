"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { useOnline } from "../../../lib/useOnline";
import { checkGeofence, formatDistance, type LatLng } from "../../../lib/geo";
import {
  formatClock,
  formatRideTime,
  formatShift,
  formatShiftDate,
  istToday,
  navigationUrl,
  rideStatusColors,
  RIDE_STATUS_LABELS,
  type DriverLinkInfo,
  type DriverHistoryRide,
  type DriverShift,
  type ManifestRide,
  HISTORY_OUTCOME_LABELS,
} from "../../../lib/transport";
import { InstallPrompt } from "../../components/InstallPrompt";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Delete,
  Gauge,
  Loader2,
  LogOut,
  MapPin,
  MapPinOff,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  ShieldAlert,
  Clock,
  Trash2,
  User,
  Users2,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { oneOf, useStickyState } from "../../../lib/sticky";
import { fileToSquareDataUrl } from "../../../lib/photo";
import DriverPhoto from "../../components/DriverPhoto";
import {
  NotificationBell,
  useAudioUnlock,
  useChangeAlerts,
  useNotificationFeed,
  type PushBinding,
} from "../../components/Notifications";
import { playChime } from "../../../lib/notify";

// The driver's phone. Everything here goes through the SECURITY DEFINER
// functions in 20260913_transport_fleet.sql — this page never touches a table
// directly, and the anon key it uses can read none of them.
//
// Trip start/end are gated twice: the geofence check below is for instant
// feedback in the driver's hand, and driver_start_trip / driver_end_trip run
// the same check in Postgres, which is what actually decides.

type DriverMe = {
  driver_id: string;
  name: string;
  phone: string | null;
  vehicle_name: string | null;
  vehicle_plate: string | null;
  seats: number | null;
  total_kms_completed: number;
  /** Names the broadcast channel the family's map listens on. Absent until
      20260915 is applied, and the console falls back to durable pings alone. */
  event_id?: string | null;
  /** The driver's own photograph, which the guest waiting for them also sees.
      Absent until 20260917 is applied — the Profile tab then says so rather
      than failing on save. */
  photo_url?: string | null;
};

type QueuedPoint = { lat: number; lng: number; t: string };

const PING_INTERVAL_MS = 15000; // durable upsert into driver_locations
const BROADCAST_INTERVAL_MS = 3000; // low-latency nudge to the admin map
const FLUSH_INTERVAL_MS = 20000; // breadcrumb queue flush
const SESSION_KEY = "wcd_driver_session";

const shell: React.CSSProperties = {
  minHeight: "100vh",
  background: "var(--color-bg)",
  padding: "20px 16px 32px",
  display: "flex",
  justifyContent: "center",
};
const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 560,
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-md)",
  padding: "22px 20px",
};
const label: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: 0.3,
  textTransform: "uppercase",
  color: "var(--color-text-muted)",
  marginBottom: 6,
};
const btnPrimary: React.CSSProperties = {
  width: "100%",
  padding: "14px 16px",
  border: "none",
  borderRadius: "var(--radius-sm)",
  background: "var(--gradient-primary)",
  color: "var(--color-on-primary)",
  fontSize: 15.5,
  fontWeight: 600,
  fontFamily: "var(--font-body)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
};
const btnOutline: React.CSSProperties = {
  ...btnPrimary,
  background: "transparent",
  color: "var(--color-primary)",
  border: "1px solid var(--color-primary)",
};

function PinPad({
  value,
  onChange,
  onSubmit,
  disabled,
}: {
  value: string;
  // A state setter, not a plain callback: every update below is computed from
  // the previous value. Reading the `value` prop instead would drop digits when
  // a driver taps quickly, because React batches the renders and each handler
  // would close over the same stale string.
  onChange: React.Dispatch<React.SetStateAction<string>>;
  onSubmit: () => void;
  disabled?: boolean;
}) {
  const press = (d: string) => {
    if (disabled) return;
    onChange((prev) => (prev.length >= 4 ? prev : prev + d));
  };
  return (
    <>
      <div className="pin-display">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`pin-dot${value[i] ? " filled" : ""}`}>
            {value[i] ? "•" : ""}
          </div>
        ))}
      </div>
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" className="pin-key" onClick={() => press(d)} disabled={disabled}>
            {d}
          </button>
        ))}
        <button
          type="button"
          className="pin-key muted"
          onClick={() => onChange("")}
          disabled={disabled}
        >
          Clear
        </button>
        <button type="button" className="pin-key" onClick={() => press("0")} disabled={disabled}>
          0
        </button>
        <button
          type="button"
          className="pin-key muted"
          onClick={() => onChange((prev) => prev.slice(0, -1))}
          disabled={disabled}
          aria-label="Backspace"
        >
          <Delete size={18} />
        </button>
      </div>
      <div style={{ marginTop: 20 }}>
        <button
          type="button"
          className="btn-anim"
          style={btnPrimary}
          onClick={onSubmit}
          disabled={disabled || value.length !== 4}
        >
          {disabled ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
          Confirm
        </button>
      </div>
    </>
  );
}

export default function DriverConsole({ token }: { token: string }) {
  const [session, setSession] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [loginPin, setLoginPin] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [me, setMe] = useState<DriverMe | null>(null);
  const [rides, setRides] = useState<ManifestRide[]>([]);
  const [shifts, setShifts] = useState<DriverShift[]>([]);
  const [loadingRides, setLoadingRides] = useState(false);

  // What the link itself resolves to, checked before any PIN is typed. Without
  // this a retired link and a mistyped PIN look identical from the driver's
  // side, which is exactly why "the driver page won't open" was impossible to
  // tell apart from "the driver forgot their PIN".
  const [link, setLink] = useState<DriverLinkInfo | null>(null);
  const [linkState, setLinkState] = useState<"checking" | "ok" | "retired" | "off" | "error">("checking");

  const [fix, setFix] = useState<LatLng | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  // Whether the position is actually landing in the database, as opposed to
  // merely existing on this phone. The two were indistinguishable from both
  // ends: the console said "Online" (which is only the network) while the
  // family's map stayed empty and the guest waited on a spinner.
  const [lastPingAt, setLastPingAt] = useState<string | null>(null);
  const [pingError, setPingError] = useState<string | null>(null);
  // Moved to `lib/useOnline.ts` once the deck and the RSVP page needed the
  // same thing. Behaviour is unchanged — this was the implementation.
  const online = useOnline();
  const [queueDepth, setQueueDepth] = useState(0);

  // trip-start PIN sheet
  const [pinForRide, setPinForRide] = useState<string | null>(null);
  const [tripPin, setTripPin] = useState("");
  const [tripBusy, setTripBusy] = useState(false);

  // Trips or profile. Remembered per link, so a phone that reloads itself in
  // a pocket comes back where the driver left it rather than at the top.
  const [view, setView] = useStickyState<"trips" | "history" | "profile">(
    `wcd.driver.view.${token}`,
    "trips",
    oneOf("trips", "history", "profile")
  );

  // The record, as opposed to the runsheet. Fetched only when the tab is
  // opened — a driver who never looks never pays for it.
  const [history, setHistory] = useState<DriverHistoryRide[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Which trip is mid-accept or mid-decline, so its own button spins rather
  // than all of them.
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  // profile photo
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // The bell, its feed and its chime. Scoped to this link: two drivers sharing
  // a phone don't share a list, and the driver's own alerts don't follow them
  // into a guest link opened in the same browser.
  // How this surface stores a push subscription: through the same signed-in
  // session every other driver_* call uses. Null until they have signed in,
  // which is exactly when there is nobody to attribute a subscription to.
  const pushBinding = useMemo<PushBinding | null>(
    () =>
      session
        ? {
            save: async (endpoint, p256dh, auth) => {
              await supabase.rpc("driver_save_push_subscription", {
                p_session: session,
                p_endpoint: endpoint,
                p_p256dh: p256dh,
                p_auth: auth,
              });
            },
            // Only this browser's DRIVER row. The deck open in the same browser
            // keeps its own.
            forget: async (endpoint) => {
              await supabase.rpc("push_forget", { p_endpoint: endpoint, p_audience: "DRIVER" });
            },
          }
        : null,
    [session]
  );

  const feed = useNotificationFeed(`driver.${token}`, pushBinding);
  useAudioUnlock();

  // The reporting intervals below read the fix through a ref rather than
  // closing over the state. Depending on `fix` restarted both timers on every
  // GPS update, and watchPosition fires far more often than either interval —
  // so while the car was actually moving, neither one ever reached its tick
  // and the family's map showed nothing at all.
  const fixRef = useRef<LatLng | null>(null);
  const headingRef = useRef<number | null>(null);
  const speedRef = useRef<number | null>(null);
  const wakeLockRef = useRef<any>(null);
  const channelRef = useRef<any>(null);

  const activeRide = useMemo(() => rides.find((r) => r.status === "IN_PROGRESS") || null, [rides]);

  // What the driver is doing *now*, first — the runsheet used to be flat time
  // order, so a trip already under way could sit below two later ones and the
  // driver had to scroll past tomorrow to find today. A cancelled trip is kept
  // (the manifest returns it for two hours on purpose) but sinks to the bottom:
  // it is a notice, not a job.
  const RIDE_ORDER: Record<string, number> = { IN_PROGRESS: 0, EN_ROUTE: 1, SCHEDULED: 2, CANCELLED: 3 };
  const sortedRides = useMemo(
    () =>
      [...rides].sort((a, b) => {
        const rank = (RIDE_ORDER[a.status] ?? 2) - (RIDE_ORDER[b.status] ?? 2);
        if (rank !== 0) return rank;
        return a.scheduled_time.localeCompare(b.scheduled_time);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rides]
  );

  /** The one that is happening, if any — drawn larger and on its own. */
  const primaryRide = useMemo(
    () => sortedRides.find((r) => r.status === "IN_PROGRESS" || r.status === "EN_ROUTE") || null,
    [sortedRides]
  );

  /**
   * Trips this driver has been given but not yet said yes to.
   *
   * `accepted` is absent on a project where 20260919 hasn't been applied, and
   * absent must mean "nothing to accept" — otherwise every driver on an older
   * database would be nagged for ever about a button that cannot work.
   */
  const awaitingAccept = useMemo(
    () => sortedRides.filter((r) => r.status === "SCHEDULED" && r.accepted === false),
    [sortedRides]
  );

  // Today by the Kolkata calendar, not the phone's — a driver whose handset is
  // still on another zone should see the same roster as everyone else.
  const todayShift = useMemo(() => {
    const today = istToday();
    return shifts.find((sh) => sh.work_date === today) || null;
  }, [shifts]);

  const nextShifts = useMemo(() => {
    const today = istToday();
    return shifts.filter((sh) => sh.work_date > today).slice(0, 4);
  }, [shifts]);

  // ---- session restore -----------------------------------------------------
  useEffect(() => {
    try {
      const stored = localStorage.getItem(`${SESSION_KEY}:${token}`);
      if (stored) setSession(stored);
    } catch {
      /* private mode — the driver just signs in again */
    }
    setChecking(false);
  }, [token]);

  // ---- does this link still work? -----------------------------------------
  useEffect(() => {
    let cancelled = false;
    async function check() {
      // A malformed token would make Postgres reject the whole call, so catch
      // the obvious case here and give the driver a sentence they can act on.
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
        if (!cancelled) setLinkState("retired");
        return;
      }
      const { data, error: rpcError } = await supabase.rpc("driver_link_check", { p_token: token });
      if (cancelled) return;
      if (rpcError) {
        // Most likely the migration hasn't been applied yet. Fall through to
        // the PIN pad rather than blocking a driver who could otherwise work.
        setLinkState("error");
        return;
      }
      const row = (Array.isArray(data) ? data[0] : data) as DriverLinkInfo | undefined;
      if (!row) {
        setLinkState("retired");
        return;
      }
      setLink(row);
      setLinkState(row.is_active ? "ok" : "off");
    }
    check();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function signIn() {
    setLoginBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("driver_login", {
      p_token: token,
      p_pin: loginPin,
    });
    setLoginBusy(false);
    setLoginPin("");
    if (rpcError) {
      setError(rpcError.message || "Could not sign in.");
      return;
    }
    if (!data) {
      setError("That PIN is not right. Please try again.");
      return;
    }
    try {
      localStorage.setItem(`${SESSION_KEY}:${token}`, data as string);
    } catch {
      /* ignore */
    }
    setSession(data as string);
  }

  function signOut() {
    try {
      localStorage.removeItem(`${SESSION_KEY}:${token}`);
    } catch {
      /* ignore */
    }
    setSession(null);
    setMe(null);
    setRides([]);
  }

  // ---- load driver + manifest ---------------------------------------------
  const refresh = useCallback(async () => {
    if (!session) return;
    setLoadingRides(true);
    const [meRes, ridesRes, shiftsRes] = await Promise.all([
      supabase.rpc("driver_me", { p_session: session }),
      supabase.rpc("driver_manifest", { p_session: session }),
      supabase.rpc("driver_my_shifts", { p_session: session }),
    ]);
    setLoadingRides(false);

    const meRow = Array.isArray(meRes.data) ? meRes.data[0] : meRes.data;
    if (!meRow) {
      // Session expired or the driver was deactivated.
      signOut();
      setError("Your session has ended. Please enter your PIN again.");
      return;
    }
    setMe(meRow as DriverMe);
    setRides((ridesRes.data as ManifestRide[]) || []);
    // Missing until 20260914 is applied; an empty roster just means no hours
    // have been set, which is also how the database reads it.
    setShifts(shiftsRes.error ? [] : ((shiftsRes.data as DriverShift[]) || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  useEffect(() => {
    if (!session) return;
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [session, refresh]);

  // ---- what's worth interrupting a driver for -------------------------------
  // The runsheet already refreshes itself every thirty seconds, silently. These
  // are the three changes a driver cannot afford to notice late: a trip they
  // have been given, a trip taken away from them, and an answer to the override
  // they asked for. Everything else stays on the page without a sound.
  useChangeAlerts<ManifestRide>({
    items: rides,
    enabled: !!session && !!me,
    keyOf: (r) => r.ride_id,
    signatureOf: (r) => `${r.status}|${r.override_status}`,
    describe: (r, previous) => {
      const when = formatRideTime(r.scheduled_time);
      const where = r.pickup_name || "your pickup point";
      if (previous === null) {
        // Only a genuinely new job. A trip already under way when the page
        // loaded arrives here too, and announcing that would be a lie.
        if (r.status !== "SCHEDULED") return null;
        return {
          id: `ride:${r.ride_id}:new`,
          title: "New trip assigned",
          body: `${when} · ${where}${r.guest_names ? ` · ${r.guest_names}` : ""}`,
          tone: "info",
        };
      }
      if (r.status === "CANCELLED") {
        return {
          id: `ride:${r.ride_id}:cancelled`,
          title: "Trip cancelled",
          body: `${when} · ${where}. You don't need to go.`,
          tone: "alert",
        };
      }
      const [wasStatus, wasOverride] = previous.split("|");
      if (r.override_status !== wasOverride && r.override_status === "APPROVED") {
        return {
          id: `ride:${r.ride_id}:override-approved`,
          title: "Override approved",
          body: `The family has unlocked ${when}. You can start or finish from where you are.`,
          tone: "success",
        };
      }
      if (r.override_status !== wasOverride && r.override_status === "DENIED") {
        return {
          id: `ride:${r.ride_id}:override-denied`,
          title: "Override refused",
          body: `${when} still has to be started at ${where}.`,
          tone: "alert",
        };
      }
      // Status changes the driver made themselves — they tapped the button, so
      // chiming at them about it would be telling them what they just did.
      void wasStatus;
      return null;
    },
    onNotice: feed.push,
  });

  // ---- keep asking until they say yes --------------------------------------
  // The feed cannot do this. `push` de-duplicates by notice id, and nothing
  // about an unaccepted ride *changes* between polls — so one entry is all it
  // would ever produce, which is exactly the silence this is meant to break.
  // The list entry therefore comes from the watcher above, and the repeat is a
  // plain interval ringing the chime directly.
  //
  // It stops the instant the ride is accepted, declined, cancelled or taken
  // away, because `awaitingAccept` is recomputed from the manifest every poll.
  const nagCount = awaitingAccept.length;
  // Through a ref, not a dependency: depending on the switch would restart the
  // cycle every time it is flipped, and closing over it would leave the tick
  // ringing after the driver has turned the sound off.
  const soundOnRef = useRef(feed.soundOn);
  soundOnRef.current = feed.soundOn;

  useEffect(() => {
    if (nagCount === 0) return;
    // One straight away so a driver who has just picked the phone up hears it,
    // then every twenty seconds. Deliberately not faster: this is a car, and a
    // sound that arrives too often gets silenced rather than answered.
    const ring = () => {
      if (soundOnRef.current) playChime("alert");
    };
    ring();
    const t = setInterval(ring, 20000);
    return () => clearInterval(t);
  }, [nagCount]);

  // ---- history -------------------------------------------------------------
  const loadHistory = useCallback(async () => {
    if (!session) return;
    setHistoryLoading(true);
    const { data, error: rpcError } = await supabase.rpc("driver_ride_history", {
      p_session: session,
      p_limit: 40,
      p_before: null,
    });
    setHistoryLoading(false);
    if (rpcError) {
      // Absent until 20260921 is applied. Say so rather than showing an empty
      // list, which reads as "you have never driven anything".
      setHistoryError(
        /driver_ride_history/i.test(rpcError.message || "")
          ? "Your past trips aren't switched on for this wedding yet."
          : rpcError.message
      );
      setHistory([]);
      return;
    }
    setHistoryError(null);
    setHistory((data as DriverHistoryRide[]) || []);
  }, [session]);

  useEffect(() => {
    // Re-fetched on each visit rather than polled: a finished trip does not
    // change, and the driver came here on purpose.
    if (view === "history") loadHistory();
  }, [view, loadHistory]);

  // ---- profile photo -------------------------------------------------------
  // Shrunk on the phone before it goes anywhere (lib/photo.ts): the original
  // is never uploaded, and what the guest receives is a 320px square.
  async function pickPhoto(file: File | null | undefined) {
    if (!file || !session) return;
    setPhotoError(null);
    setPhotoBusy(true);
    let dataUrl: string;
    try {
      dataUrl = await fileToSquareDataUrl(file);
    } catch (e: any) {
      setPhotoBusy(false);
      setPhotoError(e?.message || "We couldn't read that photo.");
      return;
    }
    const { data, error: rpcError } = await supabase.rpc("driver_set_photo", {
      p_session: session,
      p_photo: dataUrl,
    });
    setPhotoBusy(false);
    if (rpcError) {
      // The likeliest cause by far is that 20260917 hasn't been applied yet,
      // which is the family's job and not something the driver can act on.
      setPhotoError(
        /driver_set_photo/i.test(rpcError.message || "")
          ? "Photos aren't switched on for this wedding yet. Ask the family."
          : rpcError.message
      );
      return;
    }
    if (data === false) {
      setPhotoError("Your session has ended. Please enter your PIN again.");
      return;
    }
    setMe((prev) => (prev ? { ...prev, photo_url: dataUrl } : prev));
    setNotice("Photo saved. Your guests will see this when you're on your way.");
  }

  async function removePhoto() {
    if (!session) return;
    setPhotoError(null);
    setPhotoBusy(true);
    const { error: rpcError } = await supabase.rpc("driver_set_photo", {
      p_session: session,
      p_photo: null,
    });
    setPhotoBusy(false);
    if (rpcError) {
      setPhotoError(rpcError.message);
      return;
    }
    setMe((prev) => (prev ? { ...prev, photo_url: null } : prev));
  }

  // ---- breadcrumb queue ----------------------------------------------------
  const queueKey = useCallback((rideId: string) => `wcd_route_q:${rideId}`, []);

  const enqueuePoint = useCallback(
    (rideId: string, p: LatLng) => {
      try {
        const raw = localStorage.getItem(queueKey(rideId));
        const arr: QueuedPoint[] = raw ? JSON.parse(raw) : [];
        arr.push({ lat: p.lat, lng: p.lng, t: new Date().toISOString() });
        // Keep the queue bounded — a very long offline stretch shouldn't fill
        // the device's storage quota.
        const trimmed = arr.slice(-800);
        localStorage.setItem(queueKey(rideId), JSON.stringify(trimmed));
        setQueueDepth(trimmed.length);
      } catch {
        /* storage unavailable — live pings still work, only the trail suffers */
      }
    },
    [queueKey]
  );

  const flushQueue = useCallback(
    async (rideId: string) => {
      if (!session || !navigator.onLine) return;
      let arr: QueuedPoint[] = [];
      try {
        const raw = localStorage.getItem(queueKey(rideId));
        arr = raw ? JSON.parse(raw) : [];
      } catch {
        return;
      }
      if (arr.length === 0) return;

      const batch = arr.slice(0, 500);
      const { error: rpcError } = await supabase.rpc("driver_push_route", {
        p_session: session,
        p_ride_id: rideId,
        p_points: batch,
      });
      if (rpcError) return; // keep the queue; try again next tick

      const rest = arr.slice(batch.length);
      try {
        if (rest.length) localStorage.setItem(queueKey(rideId), JSON.stringify(rest));
        else localStorage.removeItem(queueKey(rideId));
      } catch {
        /* ignore */
      }
      setQueueDepth(rest.length);
    },
    [session, queueKey]
  );

  useEffect(() => {
    if (!activeRide) return;
    const t = setInterval(() => flushQueue(activeRide.ride_id), FLUSH_INTERVAL_MS);
    // Flush immediately when the connection comes back rather than waiting.
    const onOnline = () => flushQueue(activeRide.ride_id);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", onOnline);
    };
  }, [activeRide, flushQueue]);

  // ---- GPS -----------------------------------------------------------------
  useEffect(() => {
    if (!session) return;
    if (!("geolocation" in navigator)) {
      setGpsError("This phone can't share its location.");
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        headingRef.current = Number.isFinite(pos.coords.heading as number)
          ? (pos.coords.heading as number)
          : null;
        speedRef.current = Number.isFinite(pos.coords.speed as number)
          ? (pos.coords.speed as number)
          : null;
        fixRef.current = p;
        setFix(p);
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location is blocked. Allow it in your browser so the family can see where you are."
            : "Waiting for a GPS signal…"
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [session]);

  // Record the trail while a trip is under way.
  useEffect(() => {
    if (!fix || !activeRide) return;
    enqueuePoint(activeRide.ride_id, fix);
  }, [fix, activeRide, enqueuePoint]);

  // Durable position, every 15s.
  //
  // The result used to be dropped on the floor, so a ping that failed — an
  // expired session, a network refusal, a function that isn't there — looked
  // exactly like one that worked. Now it is recorded either way, and the
  // header says which.
  const sendPing = useCallback(async () => {
    const p = fixRef.current;
    if (!session || !p || !navigator.onLine) return;
    const { data, error: rpcError } = await supabase.rpc("driver_ping", {
      p_session: session,
      p_lat: p.lat,
      p_lng: p.lng,
      p_heading: headingRef.current,
      p_speed: speedRef.current,
    });
    if (rpcError) {
      setPingError(rpcError.message);
      return;
    }
    // The function returns false rather than raising when it won't record the
    // fix — a session that has expired out from under a page left open.
    if (data === false) {
      setPingError("Your sign-in has expired. Sign out and open your link again.");
      return;
    }
    setPingError(null);
    setLastPingAt(new Date().toISOString());
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const t = setInterval(sendPing, PING_INTERVAL_MS);
    return () => clearInterval(t);
  }, [session, sendPing]);

  // …and one as soon as there is a first fix, so a driver who has just opened
  // the page appears on the family's map now rather than a quarter-minute
  // later. `hasFix` flips once, unlike the fix itself.
  const hasFix = !!fix;
  useEffect(() => {
    if (hasFix) sendPing();
  }, [hasFix, sendPing]);

  // Low-latency broadcast, every 3s, so the admin map moves in near real time
  // without a database write per tick.
  //
  // The channel is named per event, which is what the family's map listens on.
  // This used to broadcast on a bare "drivers-live" that nothing subscribed to,
  // so every one of these sends went nowhere — and it tore the channel down and
  // resubscribed on each GPS fix besides. Without event_id (an older database)
  // there is no channel to name, and the 15s ping above carries the position
  // instead.
  const driverId = me?.driver_id;
  const eventId = me?.event_id;
  useEffect(() => {
    if (!session || !driverId || !eventId) return;
    const channel = supabase.channel(`drivers-live:${eventId}`, {
      config: { broadcast: { self: false } },
    });
    channel.subscribe();
    channelRef.current = channel;

    const t = setInterval(() => {
      const p = fixRef.current;
      if (!p || !navigator.onLine) return;
      channel.send({
        type: "broadcast",
        event: "pos",
        payload: {
          driver_id: driverId,
          lat: p.lat,
          lng: p.lng,
          heading: headingRef.current,
          speed: speedRef.current,
          at: new Date().toISOString(),
        },
      });
    }, BROADCAST_INTERVAL_MS);

    return () => {
      clearInterval(t);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [session, driverId, eventId]);

  // ---- keep the screen awake while driving --------------------------------
  useEffect(() => {
    let cancelled = false;

    async function acquire() {
      if (!activeRide || !("wakeLock" in navigator)) return;
      try {
        wakeLockRef.current = await (navigator as any).wakeLock.request("screen");
      } catch {
        /* denied or unsupported — not fatal, the driver just locks their screen */
      }
    }

    async function release() {
      try {
        await wakeLockRef.current?.release();
      } catch {
        /* ignore */
      }
      wakeLockRef.current = null;
    }

    if (activeRide) acquire();
    else release();

    // Android drops the lock whenever the tab is backgrounded.
    const onVisible = () => {
      if (document.visibilityState === "visible" && activeRide && !cancelled) acquire();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      release();
    };
  }, [activeRide]);

  // ---- trip actions --------------------------------------------------------
  async function setEnRoute(rideId: string) {
    if (!session) return;
    // The answer used to be thrown away, so a refusal looked exactly like
    // success: the notice appeared, nothing changed, and the driver had no
    // idea why. 20260920 makes this refuse an unaccepted ride, so it has to
    // say something a driver at a kerb can act on.
    const { data, error: rpcError } = await supabase.rpc("driver_set_en_route", {
      p_session: session,
      p_ride_id: rideId,
    });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    if (data === false) {
      setError("That didn't go through. Tap Accept on the trip first, then try again.");
      refresh();
      return;
    }
    setNotice("The family and your guest can now see you on the map.");
    refresh();
  }

  /** Say yes to a trip. Until this happens the console keeps asking. */
  async function acceptRide(rideId: string) {
    if (!session) return;
    setAcceptingId(rideId);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("driver_accept_ride", {
      p_session: session,
      p_ride_id: rideId,
    });
    setAcceptingId(null);
    if (rpcError) {
      // Most likely 20260919 hasn't been applied yet, which is the family's
      // job and nothing a driver can do about it.
      setError(
        /driver_accept_ride/i.test(rpcError.message || "")
          ? "Accepting isn't switched on for this wedding yet — just drive as usual."
          : rpcError.message
      );
      return;
    }
    if (data === "NOT_AUTHORISED") {
      setError("Your session has ended. Please enter your PIN again.");
      return;
    }
    if (data === "NOT_FOUND") {
      setError("That trip is no longer yours.");
      refresh();
      return;
    }
    setNotice("Thank you — the family and your guest know you're coming.");
    refresh();
  }

  /**
   * Hand a trip back.
   *
   * One action for two situations — turning it down before accepting, and
   * giving it up afterwards — because the effect is identical and the server
   * works out which it was. Never offered once the trip is under way: the PIN
   * handshake has happened, the guest is in the car, and that is a
   * conversation rather than a button.
   */
  async function declineRide(ride: ManifestRide) {
    if (!session) return;
    const accepted = ride.accepted === true;
    const reason = window.prompt(
      accepted
        ? "Let the family know why you can't do this trip after all:"
        : "Let the family know why you can't take this trip:"
    );
    if (reason === null) return; // they changed their mind about declining

    setDecliningId(ride.ride_id);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("driver_decline_ride", {
      p_session: session,
      p_ride_id: ride.ride_id,
      p_reason: reason,
    });
    setDecliningId(null);
    if (rpcError) {
      setError(
        /driver_decline_ride/i.test(rpcError.message || "")
          ? "Handing a trip back isn't switched on for this wedding yet — please ring the family."
          : rpcError.message
      );
      return;
    }
    if (data === "NOT_AUTHORISED") {
      setError("Your session has ended. Please enter your PIN again.");
      return;
    }
    if (data === "NOT_FOUND") {
      setError("That trip is no longer yours.");
      refresh();
      return;
    }
    // OK means another car took it; PENDING means nobody was free and it is
    // now sitting in the family's queue. That difference matters to a guest
    // waiting at arrivals, so the driver is told plainly which happened.
    setNotice(
      data === "OK"
        ? "Thank you for saying — another car has taken it."
        : "Thank you for saying. No other car was free, so the family has been asked to sort it."
    );
    refresh();
  }

  async function startTrip() {
    if (!session || !pinForRide) return;
    setTripBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("driver_start_trip", {
      p_session: session,
      p_ride_id: pinForRide,
      p_pin: tripPin,
      p_lat: fix?.lat ?? null,
      p_lng: fix?.lng ?? null,
    });
    setTripBusy(false);
    setTripPin("");

    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    switch (data) {
      case "OK":
        setPinForRide(null);
        setNotice("Trip started. Drive safe.");
        refresh();
        return;
      case "BAD_PIN":
        setError("That PIN doesn't match. Ask the guest to read it from their invitation page.");
        return;
      case "OUTSIDE_GEOFENCE":
        setError("You're too far from the pickup point to start. Move closer, or request an override below.");
        return;
      case "NO_GPS":
        setError("We can't read your location yet. Wait for a GPS signal and try again.");
        return;
      case "NOT_ACCEPTED":
        // Its own case, not the catch-all: "that ride isn't available to
        // start" is the one message that would genuinely confuse a driver
        // standing at a kerb with the guest in front of them.
        setPinForRide(null);
        setTripPin("");
        setError("Tap Accept on this trip first — then you can start it.");
        refresh();
        return;
      default:
        setError("That ride isn't available to start.");
    }
  }

  async function endTrip(rideId: string) {
    if (!session) return;
    setTripBusy(true);
    setError(null);
    // Push whatever is still queued so the distance is computed from a
    // complete trail rather than a truncated one.
    await flushQueue(rideId);
    const { data, error: rpcError } = await supabase.rpc("driver_end_trip", {
      p_session: session,
      p_ride_id: rideId,
      p_lat: fix?.lat ?? null,
      p_lng: fix?.lng ?? null,
    });
    setTripBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    if (data === "OUTSIDE_GEOFENCE") {
      setError("You're not at the drop-off point yet. Move closer, or request an override.");
      return;
    }
    if (data === "NO_GPS") {
      setError("We can't read your location yet. Wait for a GPS signal and try again.");
      return;
    }
    if (data !== "OK") {
      setError("That trip couldn't be closed.");
      return;
    }
    setNotice("Trip completed. Thank you.");
    refresh();
  }

  async function requestOverride(rideId: string) {
    if (!session) return;
    const reason = window.prompt(
      "Tell the family why you can't start or finish here (they'll approve it on their side):"
    );
    if (reason === null) return;
    await supabase.rpc("driver_request_override", {
      p_session: session,
      p_ride_id: rideId,
      p_reason: reason,
    });
    setNotice("Override requested. The family will be notified.");
    refresh();
  }

  // ---- render --------------------------------------------------------------
  // `linkState` is still resolving on a first visit; waiting for it stops the
  // sign-in heading from rendering as "Driver sign in" and then jumping to the
  // driver's name a moment later.
  if (checking || (!session && linkState === "checking")) {
    return (
      <div style={shell}>
        <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)" }}>
          <Loader2 size={22} className="spin" />
        </div>
      </div>
    );
  }

  // A link that resolves to nothing, or to a driver taken off duty, can never
  // be signed into — so say so plainly instead of showing a PIN pad that is
  // going to reject every PIN the driver tries.
  if (!session && (linkState === "retired" || linkState === "off")) {
    return (
      <div style={shell}>
        <div style={{ ...card, textAlign: "center" }}>
          <ShieldAlert size={26} style={{ color: "var(--color-danger-fg)" }} />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "10px 0 8px" }}>
            {linkState === "off" ? "You're off duty" : "This link no longer works"}
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: "0 0 4px", lineHeight: 1.5 }}>
            {linkState === "off"
              ? `The family has taken you off duty for now${link?.driver_name ? `, ${link.driver_name}` : ""}.
                 They can put you back on and this page starts working again — nothing needs reinstalling.`
              : `The family has issued a new link since this one was sent. Ask them to send you the
                 current one on WhatsApp, then open that instead.`}
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div style={shell}>
        <div style={card}>
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <Navigation size={26} style={{ color: "var(--color-primary)" }} />
            <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 24, margin: "10px 0 4px" }}>
              {link ? `Namaste, ${link.driver_name}` : "Driver sign in"}
            </h1>
            <div style={{ color: "var(--color-text-muted)", fontSize: 14 }}>
              Enter the 4-digit PIN the family gave you
            </div>
            {link?.vehicle_plate && (
              <div style={{ color: "var(--color-text-faint)", fontSize: 13, marginTop: 6 }}>
                {link.vehicle_name} · {link.vehicle_plate}
              </div>
            )}
            {link?.locked_until && (
              <div style={{ color: "var(--color-danger-fg)", fontSize: 13, marginTop: 6 }}>
                Too many wrong PINs. Try again after{" "}
                {new Date(link.locked_until).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                })}
                .
              </div>
            )}
          </div>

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

          <PinPad value={loginPin} onChange={setLoginPin} onSubmit={signIn} disabled={loginBusy} />
        </div>
      </div>
    );
  }

  return (
    <div style={shell}>
      <div style={{ width: "100%", maxWidth: 560 }}>
        {/* The one surface where installing genuinely changes things: alerts
            about a new trip reach a phone with the console shut. */}
        <InstallPrompt
          surface="driver"
          label="Install your console"
          hint="Keep it on your home screen and hear about new trips when it's closed."
        />

        {/* header */}
        <div style={{ ...card, marginBottom: 14, padding: "16px 18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <button
              type="button"
              onClick={() => setView("profile")}
              title="Your profile"
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", flexShrink: 0 }}
            >
              <DriverPhoto name={me?.name || "Driver"} photoUrl={me?.photo_url} size={44} />
            </button>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontFamily: "var(--font-heading)", fontSize: 19 }}>{me?.name || "Driver"}</div>
              <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 2 }}>
                {me?.vehicle_name || "No vehicle assigned"}
                {me?.vehicle_plate ? ` · ${me.vehicle_plate}` : ""}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: online ? "var(--color-success-fg)" : "var(--color-danger-fg)",
                  marginTop: 6,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                {online ? <Wifi size={12} /> : <WifiOff size={12} />}
                {online ? "Online" : "Offline — your trip is still being recorded"}
                {queueDepth > 0 && ` · ${queueDepth} points queued`}
              </div>
              {/* "Online" is the network and nothing more. This line is the
                  one that answers "can the family actually see me?", which is
                  what the guest's waiting spinner is really asking. */}
              <div
                style={{
                  fontSize: 12,
                  marginTop: 4,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  color: lastPingAt
                    ? "var(--color-success-fg)"
                    : "var(--color-warning-fg)",
                }}
              >
                {lastPingAt ? <Radio size={12} /> : <MapPinOff size={12} />}
                {lastPingAt
                  ? `Sharing your location · ${formatClock(lastPingAt)}`
                  : fix
                  ? "Location not shared yet — the family can't see you"
                  : "Waiting for GPS — the family can't see you yet"}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <NotificationBell feed={feed} label="Your alerts" />
              <button
                type="button"
                className="btn-anim"
                onClick={signOut}
                style={{
                  background: "none",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "6px 10px",
                  cursor: "pointer",
                  color: "var(--color-text-muted)",
                  fontFamily: "var(--font-body)",
                  fontSize: 12.5,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <LogOut size={13} /> Sign out
              </button>
            </div>
          </div>
        </div>

        {/* Two screens, remembered across a reload — see lib/sticky.ts. */}
        <div className="subtab-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`subtab-btn${view === "trips" ? " active" : ""}`}
            onClick={() => setView("trips")}
          >
            <Navigation size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            Your trips
            {rides.filter((r) => r.status !== "CANCELLED").length > 0 &&
              ` (${rides.filter((r) => r.status !== "CANCELLED").length})`}
          </button>
          <button
            type="button"
            className={`subtab-btn${view === "history" ? " active" : ""}`}
            onClick={() => setView("history")}
          >
            <Clock size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            History
          </button>
          <button
            type="button"
            className={`subtab-btn${view === "profile" ? " active" : ""}`}
            onClick={() => setView("profile")}
          >
            <User size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            Profile
          </button>
        </div>

        {view === "trips" && shifts.length > 0 && (
          <div style={{ ...card, marginBottom: 14, padding: "13px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13.5 }}>
              <Clock size={15} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
              {todayShift ? (
                <span>
                  <strong>Today {formatShift(todayShift.start_time, todayShift.end_time)}</strong>
                  {todayShift.notes ? ` · ${todayShift.notes}` : ""}
                </span>
              ) : (
                <span style={{ color: "var(--color-text-muted)" }}>
                  You are not rostered today.
                </span>
              )}
            </div>
            {nextShifts.length > 0 && (
              <div style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 6, paddingLeft: 22 }}>
                {nextShifts
                  .map((sh) => `${formatShiftDate(sh.work_date)} ${formatShift(sh.start_time, sh.end_time)}`)
                  .join(" · ")}
              </div>
            )}
          </div>
        )}

        {view === "trips" && pingError && (
          <div
            style={{
              ...card,
              marginBottom: 14,
              padding: "12px 16px",
              background: "var(--color-danger-bg)",
              color: "var(--color-danger-fg)",
              display: "flex",
              gap: 8,
              alignItems: "center",
              fontSize: 13.5,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} /> Your location isn&apos;t reaching the
            family: {pingError}
          </div>
        )}

        {view === "trips" && gpsError && (
          <div
            style={{
              ...card,
              marginBottom: 14,
              padding: "12px 16px",
              background: "var(--color-warning-bg)",
              color: "var(--color-warning-fg)",
              display: "flex",
              gap: 8,
              alignItems: "center",
              fontSize: 13.5,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} /> {gpsError}
          </div>
        )}

        {(error || notice) && (
          <div
            style={{
              ...card,
              marginBottom: 14,
              padding: "12px 16px",
              background: error ? "var(--color-danger-bg)" : "var(--color-success-bg)",
              color: error ? "var(--color-danger-fg)" : "var(--color-success-fg)",
              display: "flex",
              gap: 8,
              alignItems: "center",
              fontSize: 13.5,
            }}
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
          >
            {error ? <AlertCircle size={16} style={{ flexShrink: 0 }} /> : <CheckCircle2 size={16} style={{ flexShrink: 0 }} />}
            {error || notice}
          </div>
        )}

        {/* PIN sheet for starting a trip */}
        {view === "trips" && pinForRide && (
          <div style={{ ...card, marginBottom: 14 }}>
            <div style={{ textAlign: "center", marginBottom: 18 }}>
              <h2 style={{ fontFamily: "var(--font-heading)", fontSize: 19, margin: "0 0 4px" }}>
                Ask your guest for their PIN
              </h2>
              <div style={{ fontSize: 13.5, color: "var(--color-text-muted)" }}>
                It's on their invitation page, under Travel &amp; cab.
              </div>
            </div>
            <PinPad value={tripPin} onChange={setTripPin} onSubmit={startTrip} disabled={tripBusy} />
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnOutline, marginTop: 10 }}
              onClick={() => {
                setPinForRide(null);
                setTripPin("");
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {view === "history" && (
          <>
            {historyError && (
              <div
                style={{
                  ...card,
                  marginBottom: 14,
                  padding: "12px 16px",
                  background: "var(--color-warning-bg)",
                  color: "var(--color-warning-fg)",
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  fontSize: 13.5,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} /> {historyError}
              </div>
            )}

            {historyLoading && history === null && (
              <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)" }}>
                <Loader2 size={18} className="spin" />
              </div>
            )}

            {history !== null && history.length === 0 && !historyError && (
              <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)", fontSize: 14 }}>
                Nothing here yet. Trips show up once they're finished.
              </div>
            )}

            {(history || []).map((h) => {
              const good = h.outcome === "COMPLETED";
              const tone = good
                ? { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" }
                : h.outcome === "CANCELLED"
                ? { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" }
                : { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" };
              return (
                <div
                  // A trip declined and later driven by the same person is two
                  // entries, so the ride id alone is not unique here.
                  key={`${h.ride_id}:${h.outcome}:${h.occurred_at}`}
                  style={{ ...card, marginBottom: 12, padding: "14px 16px" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                    <div style={{ fontFamily: "var(--font-heading)", fontSize: 15.5 }}>
                      {formatRideTime(h.scheduled_time)}
                    </div>
                    <span className="ride-pill" style={{ background: tone.bg, color: tone.fg }}>
                      {HISTORY_OUTCOME_LABELS[h.outcome]}
                    </span>
                  </div>

                  <div style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 6 }}>
                    {h.pickup_name || "—"} → {h.dropoff_name || "—"}
                    {h.guest_names ? ` · ${h.guest_names}` : ""}
                  </div>

                  {good && (h.total_distance_km !== null || h.total_duration_minutes !== null) && (
                    <div style={{ fontSize: 13, color: "var(--color-text)", marginTop: 6 }}>
                      {h.total_distance_km !== null && <>{Number(h.total_distance_km).toFixed(1)} km</>}
                      {h.total_distance_km !== null && h.total_duration_minutes !== null && " · "}
                      {h.total_duration_minutes !== null && <>{h.total_duration_minutes} min</>}
                    </div>
                  )}

                  {h.outcome === "CANCELLED" && (
                    <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
                      {h.cancelled_by === "GUEST"
                        ? "The guest called it off."
                        : h.cancelled_by === "FAMILY"
                        ? "The family called it off."
                        : "Called off."}
                    </div>
                  )}

                  {h.decline_reason && (
                    <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
                      You said: “{h.decline_reason}”
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {view === "profile" && (
          <>
            {/* Who the guest is looking for.
                The photograph is the whole point of this screen: the PIN
                handshake settles who gets in the car, but only after the guest
                has already walked up to a stranger in a car park. Taken here,
                on the phone the driver is holding, and shrunk on the device —
                the full-size original never leaves it. */}
            <div style={{ ...card, marginBottom: 14, textAlign: "center" }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
                <DriverPhoto name={me?.name || "Driver"} photoUrl={me?.photo_url} size={120} ring />
              </div>
              <div style={{ fontFamily: "var(--font-heading)", fontSize: 21 }}>{me?.name || "Driver"}</div>
              <div style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 3 }}>
                {me?.vehicle_name || "No vehicle assigned"}
                {me?.vehicle_plate ? ` · ${me.vehicle_plate}` : ""}
                {me?.seats ? ` · ${me.seats} seats` : ""}
              </div>
              {me?.phone && (
                <div style={{ fontSize: 13, color: "var(--color-text-faint)", marginTop: 3 }}>{me.phone}</div>
              )}

              <p style={{ fontSize: 13, color: "var(--color-text-muted)", lineHeight: 1.55, margin: "14px 0 0" }}>
                Your guests see this photo on their invitation once you&apos;re on your way, so they know
                who to look for. Face the camera, somewhere bright.
              </p>

              {photoError && (
                <div
                  style={{
                    marginTop: 12,
                    padding: "10px 12px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--color-danger-bg)",
                    color: "var(--color-danger-fg)",
                    fontSize: 13.5,
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    textAlign: "left",
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0 }} /> {photoError}
                </div>
              )}

              {/* `capture="user"` opens the front camera straight away on a
                  phone and is ignored on a laptop, which falls back to a file
                  picker — one control, both hands. */}
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="user"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Cleared so choosing the same file twice still fires.
                  e.target.value = "";
                  pickPhoto(file);
                }}
              />
              <button
                type="button"
                className="btn-anim"
                style={{ ...btnPrimary, marginTop: 14 }}
                disabled={photoBusy}
                onClick={() => photoInputRef.current?.click()}
              >
                {photoBusy ? <Loader2 size={17} className="spin" /> : <Camera size={17} />}
                {photoBusy ? "Saving…" : me?.photo_url ? "Take a new photo" : "Take your photo"}
              </button>
              {me?.photo_url && !photoBusy && (
                <button
                  type="button"
                  className="btn-anim"
                  style={{ ...btnOutline, marginTop: 10, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                  onClick={removePhoto}
                >
                  <Trash2 size={15} /> Remove photo
                </button>
              )}
            </div>

            <div style={{ ...card, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                <Gauge size={16} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                <span>
                  <strong>{Number(me?.total_kms_completed || 0).toFixed(1)} km</strong> driven for this wedding
                </span>
              </div>
            </div>

            <div style={{ ...card, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: shifts.length ? 10 : 0 }}>
                <Clock size={16} style={{ color: "var(--color-primary)", flexShrink: 0 }} />
                <span style={{ fontFamily: "var(--font-heading)", fontSize: 16 }}>Your hours</span>
              </div>
              {shifts.length === 0 ? (
                <div style={{ fontSize: 13.5, color: "var(--color-text-muted)" }}>
                  No hours set — the family can call on you any time.
                </div>
              ) : (
                shifts.map((sh) => (
                  <div
                    key={`${sh.work_date}-${sh.start_time}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      fontSize: 13.5,
                      padding: "6px 0",
                      borderBottom: "1px solid var(--color-surface-alt)",
                      color: sh.work_date === istToday() ? "var(--color-text)" : "var(--color-text-muted)",
                      fontWeight: sh.work_date === istToday() ? 600 : 400,
                    }}
                  >
                    <span>{formatShiftDate(sh.work_date)}</span>
                    <span>{formatShift(sh.start_time, sh.end_time)}</span>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {view === "trips" && (
          <>
        {/* manifest */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "0 4px 10px" }}>
          <h2 style={{ fontFamily: "var(--font-heading)", fontSize: 17, margin: 0 }}>Your trips</h2>
          <button
            type="button"
            className="btn-anim"
            onClick={refresh}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--color-text-muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12.5,
              fontFamily: "var(--font-body)",
            }}
          >
            {loadingRides ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Refresh
          </button>
        </div>

        {rides.length === 0 && !loadingRides && (
          <div style={{ ...card, textAlign: "center", color: "var(--color-text-muted)", fontSize: 14 }}>
            No trips assigned yet. This page updates on its own — keep it open.
          </div>
        )}

        {sortedRides.map((r, i) => {
          // The trip in hand gets the whole top of the screen; everything else
          // falls below a divider so a driver at a kerb never has to work out
          // which card is theirs right now.
          const isPrimary = !!primaryRide && r.ride_id === primaryRide.ride_id;
          const startsRest = !isPrimary && !!primaryRide && i === 1;
          const pickup: LatLng | null =
            r.pickup_lat !== null && r.pickup_lng !== null ? { lat: r.pickup_lat, lng: r.pickup_lng } : null;
          const dropoff: LatLng | null =
            r.dropoff_lat !== null && r.dropoff_lng !== null ? { lat: r.dropoff_lat, lng: r.dropoff_lng } : null;
          // A trip the guest called off. The manifest keeps returning it for
          // two hours precisely so it does not vanish out from under a driver
          // who is already on the road to it — but nothing on it is actionable,
          // so no navigation, no geofence, no buttons.
          const cancelled = r.status === "CANCELLED";
          // Strictly `=== false`: the column is absent on a project without
          // 20260919, and absent has to mean "nothing to accept" rather than
          // hiding every other button behind a control that cannot work.
          const needsAccept = r.status === "SCHEDULED" && r.accepted === false;
          const target = cancelled ? null : r.status === "IN_PROGRESS" ? dropoff : pickup;
          const radius = (r.status === "IN_PROGRESS" ? r.dropoff_radius : r.pickup_radius) || 250;
          const fence = checkGeofence(fix, target, radius);
          const overridden = r.override_status === "APPROVED";
          const colors = rideStatusColors(r.status);

          return (
            <React.Fragment key={r.ride_id}>
            {startsRest && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  margin: "20px 4px 10px",
                  color: "var(--color-text-faint)",
                  fontSize: 12.5,
                  textTransform: "uppercase",
                  letterSpacing: 0.4,
                  fontWeight: 600,
                }}
              >
                <span style={{ height: 1, flex: 1, background: "var(--color-border)" }} />
                Next up
                <span style={{ height: 1, flex: 1, background: "var(--color-border)" }} />
              </div>
            )}
            <div
              style={{
                ...card,
                marginBottom: 14,
                opacity: cancelled ? 0.75 : 1,
                borderColor: cancelled
                  ? "var(--color-danger-fg)"
                  : isPrimary
                  ? "var(--color-primary)"
                  : undefined,
                borderWidth: isPrimary ? 2 : 1,
                boxShadow: isPrimary ? "var(--shadow-md)" : undefined,
              }}
            >
              {isPrimary && (
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    marginBottom: 10,
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: "var(--gradient-primary)",
                    color: "var(--color-on-primary)",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 0.5,
                  }}
                >
                  <Navigation size={11} /> {r.status === "IN_PROGRESS" ? "ON THIS TRIP" : "ON YOUR WAY"}
                </div>
              )}

              {needsAccept && (
                <div
                  className="pulse-soft"
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    padding: "10px 12px",
                    marginBottom: 12,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--color-warning-bg)",
                    color: "var(--color-warning-fg)",
                    fontSize: 13.5,
                  }}
                >
                  <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>
                    <strong>Please accept this trip.</strong> The family is waiting to hear that
                    you have it — this page will keep reminding you until you do.
                  </span>
                </div>
              )}
              {cancelled && (
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    padding: "10px 12px",
                    marginBottom: 12,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--color-danger-bg)",
                    color: "var(--color-danger-fg)",
                    fontSize: 13.5,
                  }}
                >
                  <XCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  <span>
                    <strong>This trip was cancelled.</strong> You don&apos;t need to go — if
                    you&apos;re already on your way, turn back.
                  </span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
                <div style={{ fontFamily: "var(--font-heading)", fontSize: 16 }}>
                  {formatRideTime(r.scheduled_time)}
                </div>
                <span className="ride-pill" style={{ background: colors.bg, color: colors.fg }}>
                  {RIDE_STATUS_LABELS[r.status]}
                </span>
              </div>

              <div style={{ fontSize: 14, lineHeight: 1.7, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <MapPin size={15} style={{ color: "var(--color-primary)", flexShrink: 0, marginTop: 3 }} />
                  <div>
                    <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>Pick up</div>
                    <div>{r.pickup_name || "—"}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <Navigation size={15} style={{ color: "var(--color-accent)", flexShrink: 0, marginTop: 3 }} />
                  <div>
                    <div style={{ color: "var(--color-text-muted)", fontSize: 12 }}>Drop off</div>
                    <div>{r.dropoff_name || "—"}</div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: "var(--color-surface-alt)",
                  borderRadius: "var(--radius-sm)",
                  padding: "10px 12px",
                  fontSize: 13.5,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Users2 size={14} style={{ color: "var(--color-text-faint)" }} />
                  {r.guest_names || "Guest"} · {r.party_size} {r.party_size === 1 ? "person" : "people"}
                </div>
                {r.flight_train_ref && (
                  <div style={{ color: "var(--color-text-muted)", marginTop: 4 }}>
                    Flight / train: {r.flight_train_ref}
                  </div>
                )}
                {r.guest_phone && (
                  <a
                    href={`tel:${r.guest_phone}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      marginTop: 6,
                      color: "var(--color-primary)",
                      textDecoration: "none",
                      fontWeight: 600,
                    }}
                  >
                    <Phone size={13} /> Call guest
                  </a>
                )}
              </div>

              {/* Distance to whatever the driver is heading for right now.
                  Needs a GPS fix to say anything useful — without one the
                  banner above is already telling them location is off. */}
              {target && (fix || overridden) && (
                <div
                  style={{
                    fontSize: 12.5,
                    color: fence.inside || overridden ? "var(--color-success-fg)" : "var(--color-text-muted)",
                    marginBottom: 10,
                  }}
                >
                  {overridden
                    ? "Override approved — you can start or finish from anywhere."
                    : fence.inside
                    ? `You're at the ${r.status === "IN_PROGRESS" ? "drop-off" : "pickup"} point.`
                    : `${formatDistance(fence.distanceMeters)} from the ${
                        r.status === "IN_PROGRESS" ? "drop-off" : "pickup"
                      } point.`}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {target && (
                  <a
                    href={navigationUrl(target.lat, target.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-anim"
                    style={{ ...btnOutline, textDecoration: "none" }}
                  >
                    <Navigation size={16} /> Navigate
                  </a>
                )}

                {/* Until this is tapped the console keeps chiming. It is the
                    only thing offered on an unaccepted trip, so there is
                    nothing to do first by mistake. */}
                {needsAccept && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={btnPrimary}
                    disabled={acceptingId === r.ride_id}
                    onClick={() => acceptRide(r.ride_id)}
                  >
                    {acceptingId === r.ride_id ? (
                      <Loader2 size={17} className="spin" />
                    ) : (
                      <CheckCircle2 size={17} />
                    )}
                    Accept this trip
                  </button>
                )}

                {r.status === "SCHEDULED" && !needsAccept && (
                  <button type="button" className="btn-anim" style={btnOutline} onClick={() => setEnRoute(r.ride_id)}>
                    I&apos;m on my way
                  </button>
                )}

                {/* Handing it back. Offered before and after accepting — the
                    wording differs, the effect doesn't — but never once the
                    trip is under way, because by then the guest is in the car. */}
                {!cancelled && (r.status === "SCHEDULED" || r.status === "EN_ROUTE") && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{
                      ...btnOutline,
                      color: "var(--color-text-muted)",
                      borderColor: "var(--color-border)",
                    }}
                    disabled={decliningId === r.ride_id}
                    onClick={() => declineRide(r)}
                  >
                    {decliningId === r.ride_id ? <Loader2 size={16} className="spin" /> : <XCircle size={16} />}
                    {needsAccept ? "I can't take this trip" : "I can't do this trip"}
                  </button>
                )}

                {(r.status === "SCHEDULED" || r.status === "EN_ROUTE") && !needsAccept && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={btnPrimary}
                    onClick={() => {
                      setPinForRide(r.ride_id);
                      setTripPin("");
                      setError(null);
                    }}
                  >
                    <CheckCircle2 size={16} /> Start trip
                  </button>
                )}

                {r.status === "IN_PROGRESS" && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={btnPrimary}
                    onClick={() => endTrip(r.ride_id)}
                    disabled={tripBusy}
                  >
                    {tripBusy ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
                    End trip
                  </button>
                )}

                {/* `cancelled` has no target, so the geofence never reads as
                    inside — without this guard a called-off trip would still
                    offer to have the family unlock it. */}
                {!cancelled && !fence.inside && !overridden && r.override_status !== "PENDING" && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{
                      ...btnOutline,
                      color: "var(--color-warning-fg)",
                      borderColor: "var(--color-warning-fg)",
                    }}
                    onClick={() => requestOverride(r.ride_id)}
                  >
                    <ShieldAlert size={16} /> Ask the family to unlock this
                  </button>
                )}

                {r.override_status === "PENDING" && (
                  <div
                    style={{
                      textAlign: "center",
                      fontSize: 13,
                      color: "var(--color-warning-fg)",
                      background: "var(--color-warning-bg)",
                      borderRadius: "var(--radius-sm)",
                      padding: "9px 12px",
                    }}
                  >
                    Waiting for the family to approve your override…
                  </div>
                )}
              </div>
            </div>
            </React.Fragment>
          );
        })}

        <p
          style={{
            fontSize: 12,
            color: "var(--color-text-faint)",
            textAlign: "center",
            marginTop: 18,
          }}
        >
          Keep this page open while you drive. It records your route even without signal.
        </p>
          </>
        )}
        {/* A driver's location is the most sensitive thing this app records, and
            a driver has no account through which to ask about it. So the page
            that does the recording carries the link. */}
        <p
          style={{
            display: "flex",
            gap: "4px 12px",
            flexWrap: "wrap",
            justifyContent: "center",
            fontSize: 12,
            color: "var(--color-text-faint)",
            marginTop: 18,
            marginBottom: 0,
          }}
        >
          <a href="/privacy" style={{ color: "var(--color-text-muted)" }}>
            What we record about you
          </a>
          <span aria-hidden>·</span>
          <a href="/terms" style={{ color: "var(--color-text-muted)" }}>
            Terms
          </a>
          <span aria-hidden>·</span>
          <a href="/help" style={{ color: "var(--color-text-muted)" }}>
            Help
          </a>
        </p>
      </div>
    </div>
  );
}
