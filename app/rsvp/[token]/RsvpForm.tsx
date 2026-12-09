"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { CheckCircle2, AlertCircle, Pencil, RefreshCw, Users, Utensils, Car } from "lucide-react";
import ThemeToggle from "../../ThemeToggle";
import CategoryArt from "./CategoryArt";
import TravelTab from "./TravelTab";
import EventCards, { CeremonyChecklist, type EventRow } from "./EventCards";
import StayCard, { type RoomRow } from "./StayCard";
import InviteHero from "./InviteHero";
import ScrollGate from "./ScrollGate";
import Gallery from "./Gallery";
import Quiz from "./Quiz";
import { MusicToggle, useInviteMusic } from "./Music";
import { useReveal } from "./useReveal";
import { scriptFont } from "./fonts";
import InviteRoom from "./InviteRoom";
import Confetti from "./Confetti";
import { ActionBar, ActionsSheet, FloatingCall, QuickBar, contactsFrom, namesLine, replyHintFor, type PrimaryAction, type ReplyState } from "./CallOuts";
import ChoiceChips from "./ChoiceChips";
import ReplyStep from "./ReplyStep";
import { ArtImage, hasArt } from "./InviteArt";
import { Diya, Prajapati, ShankhaPola } from "./Ornaments";
import type { DrishtiPhase } from "./ShubhoDrishti";
import { prefersReducedMotion } from "./invitation";
import type { GalleryRow, InvitationRow, QuizRow } from "./invitation";
import { oneOf, useStickyState } from "../../../lib/sticky";
import { InstallPrompt } from "../../components/InstallPrompt";
import { RIDE_STATUS_LABELS, type BookingWindow, type GuestRide } from "../../../lib/transport";
import {
  NotificationBell,
  useAudioUnlock,
  useChangeAlerts,
  useNotificationFeed,
  type PushBinding,
} from "../../components/Notifications";
import { formatLongDate, PLATE_OPTIONS } from "../../../lib/format";
import { stayDateErrors, stayWindowLine } from "../../../lib/stay";
import { useOnline } from "../../../lib/useOnline";
import { DEFAULT_DECLINED_NOTE } from "../../../lib/types";
import { slowAfter, withTimeout } from "../../../lib/request";
import { OfflineBanner, SlowHint, FieldError } from "../../components/StateViews";

// The only data this page can ever see is the single row behind the token in
// the URL — it goes through the rsvp_lookup / rsvp_submit SECURITY DEFINER
// functions, not the guests table (which anon cannot read at all).
type RsvpRow = {
  name: string;
  category: string | null;
  out_of_station: boolean | null;
  events_invited: string[] | null;
  accommodation_needed: boolean | null;
  rsvp_status: string | null;
  rsvp_attending_count: number | null;
  arrival_date: string | null;
  departure_date: string | null;
  plate_preference: string | null;
  rsvp_message: string | null;
  rsvp_submitted_at: string | null;
};

// Every event detail is read live from the events table on each load (see
// EventRow in EventCards), so an edit we make in the Command Deck shows up here
// without re-sending any link.

// An invitation is never shown empty. If the events lookup fails — the RPC not
// deployed yet — or comes back with nothing because no event row matches the
// slugs on this guest, we build a card per slug from the slug itself. The guest
// still sees what they're invited to and can still tell us which ones they'll
// make; only the venue detail is missing, and the card says so.
function titleFromSlug(slug: string) {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function eventsFromSlugs(slugs: string[]): EventRow[] {
  return slugs.map((slug) => ({
    event_id: slug,
    name: titleFromSlug(slug),
    parent_name: null,
    event_date: null,
    start_time: null,
    end_time: null,
    venue_name: null,
    venue_address: null,
    venue_map_url: null,
    dress_code: null,
    guest_note: null,
    hero_image_url: null,
  }));
}

// We never tell the guest how many seats we set aside — they know who was
// invited. They may optionally tell us the headcount, up to the wedding's own
// ceiling (events.rsvp_max_party, migration 20261006); this is what an older
// database without it gets, and what the page always had.
const DEFAULT_MAX_PARTY = 5;

// `--rsvp-card-pad` is declared here and read back by the hero's negative
// margin, so the banner reaches the card's edges at every width without the
// two numbers being kept in sync by hand.
// Its width, the kantha stitch round its inside and the shola canopy over it
// on a wide screen are `.invite-card` in globals.css, beside the room.
const card: React.CSSProperties = {
  width: "100%",
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-lg)",
  boxShadow: "var(--shadow-md)",
  ["--rsvp-card-pad" as any]: "clamp(16px, 5vw, 26px)",
  padding: "var(--rsvp-card-pad)",
  overflow: "hidden",
};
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
  // 16px, not less: iOS Safari zooms in on any field under 16px and stays zoomed.
  fontSize: 16,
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

// "Saturday 12 December 2026 · Kolkata", from the wedding's own date and place,
// for a wedding whose family hasn't written a date line of their own.
function defaultDateLine(inv: InvitationRow | null): string | null {
  if (!inv) return null;
  const d = inv.wedding_date ? new Date(inv.wedding_date + "T00:00:00") : null;
  const date =
    d && !Number.isNaN(d.getTime())
      ? d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
      : null;
  return [date, inv.location].filter(Boolean).join(" · ") || null;
}

// The scroll opens once per link per browser session: a guest coming back to
// check their cab shouldn't have to unroll it every time.
function gateSeenKey(token: string) {
  return `wcd.invite.opened.${token}`;
}
function gateSeen(token: string) {
  try {
    return window.sessionStorage.getItem(gateSeenKey(token)) === "1";
  } catch {
    return false;
  }
}
function markGateSeen(token: string) {
  try {
    window.sessionStorage.setItem(gateSeenKey(token), "1");
  } catch {
    /* private window: it just opens again next time */
  }
}

// Reachable from both of a guest's views. They are the people this app holds
// the most about and the only ones with no account through which to ask, so the
// links go on the page itself rather than behind a sign-in they don't have.
function LegalFooter() {
  return (
    <>
    <p className="invite-personal-note">
      This link is personal to you — please don&apos;t forward it.
    </p>
    <p
      style={{
        display: "flex",
        gap: "4px 12px",
        flexWrap: "wrap",
        justifyContent: "center",
        fontSize: 12,
        color: "var(--color-text-faint)",
        marginTop: 22,
        marginBottom: 0,
      }}
    >
      <a href="/privacy" style={{ color: "var(--color-text-muted)" }}>
        What we hold about you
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
    </>
  );
}

// The headcount chips: a number, or "not sure yet" (an empty value, which the
// server stores as "they didn't say").
function partyOptions(max: number) {
  return [
    ...Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
    { value: "", label: "Not sure yet" },
  ];
}

const PLATE_CHOICES = PLATE_OPTIONS.map((p) => ({ value: p, label: p.charAt(0).toUpperCase() + p.slice(1) }));

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

export default function RsvpForm({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // The load didn't work, as opposed to the token not matching anybody. The
  // first is worth a Try again; the second never will be.
  const [loadFailed, setLoadFailed] = useState(false);
  const online = useOnline();
  const confirmationRef = useRef<HTMLDivElement | null>(null);
  // The load is taking long enough to be worth saying so.
  const [slow, setSlow] = useState(false);
  const [row, setRow] = useState<RsvpRow | null>(null);
  const [eventRows, setEventRows] = useState<EventRow[]>([]);
  const [roomRows, setRoomRows] = useState<RoomRow[]>([]);
  // The invitation around the form — wording, hero, music, gallery, quiz.
  // Each is optional: a database without migration 20260927 simply leaves
  // these empty and the page is the plain RSVP it was before.
  const [invitation, setInvitation] = useState<InvitationRow | null>(null);
  const [gallery, setGallery] = useState<GalleryRow[]>([]);
  const [quiz, setQuiz] = useState<QuizRow[]>([]);
  const [gateOpen, setGateOpen] = useState(false);
  // Until the first load says otherwise, a visit opens on the scroll: the
  // very first paint — server-rendered, before the invitation has loaded — is
  // the scroll's room, not a loading card the scroll would then cover. A
  // guest who has already opened it this session gets the plain loading card
  // once the page knows that (sessionStorage isn't readable on the server).
  const [expectGate, setExpectGate] = useState(true);
  useEffect(() => {
    if (gateSeen(token)) setExpectGate(false);
  }, [token]);
  // The paan leaves over the hero (ShubhoDrishti): decided once, on the first
  // load, for the same once-per-session visit the scroll is shown on.
  const [drishti, setDrishti] = useState<DrishtiPhase>("off");
  const introDecided = useRef(false);
  // Bumped when a guest sends a yes — the shower of petals and rice.
  const [celebrate, setCelebrate] = useState(0);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  // A guest who has already replied lands on their summary; this flips them
  // back to the form when they want to change something.
  const [editing, setEditing] = useState(false);
  // A guest who is coming can also book their airport/station cab from here.
  // Which half of the invitation they were reading. Remembered per link, so a
  // guest watching their cab who pulls to refresh does not land back on the
  // details they filled in a week ago. See lib/sticky.ts.
  const [pane, setPane] = useStickyState<"details" | "travel">(
    `wcd.rsvp.pane.${token}`,
    "details",
    oneOf("details", "travel")
  );

  // The guest's rides live here rather than in TravelTab, because the whole
  // point of an alert is that they are not looking at the travel tab when it
  // arrives. TravelTab is handed this list and asks for a reload after it books
  // or cancels; it still owns the pickup points, the booking window and the map.
  const [rides, setRides] = useState<GuestRide[]>([]);
  const [ridesLoading, setRidesLoading] = useState(true);
  const [ridesError, setRidesError] = useState<string | null>(null);
  const [bookingWindow, setBookingWindow] = useState<BookingWindow | null>(null);
  // Whether we have an answer yet, error or not — separate from the answer
  // itself, so the tab isn't shown on a guess and then pulled back.
  const [bookingChecked, setBookingChecked] = useState(false);

  // The guest's link token is their credential, here as everywhere else on
  // this page. Constant for the life of the surface, so no memo dependency
  // beyond it.
  const pushBinding = useMemo<PushBinding>(
    () => ({
      save: async (endpoint, p256dh, auth) => {
        await supabase.rpc("rsvp_save_push_subscription", {
          p_token: token,
          p_endpoint: endpoint,
          p_p256dh: p256dh,
          p_auth: auth,
        });
      },
      forget: async (endpoint) => {
        await supabase.rpc("push_forget", { p_endpoint: endpoint, p_audience: "GUEST" });
      },
    }),
    [token]
  );

  const feed = useNotificationFeed(`guest.${token}`, pushBinding);
  useAudioUnlock();

  // form state
  const [status, setStatus] = useState<"confirmed" | "declined">("confirmed");
  const [attending, setAttending] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState(false);
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  const [plate, setPlate] = useState("");
  const [message, setMessage] = useState("");
  // Which question of the reply the guest is on (see `steps` below).
  const [step, setStep] = useState(0);
  // "More from us" — the gallery and quiz, folded until the guest opens it.
  const [moreOpen, setMoreOpen] = useState(false);
  // The sheet behind "Call us": reply, cab and everyone to ring.
  const [sheetOpen, setSheetOpen] = useState(false);

  // Also re-run after a submit: the server narrows the events to what the guest
  // picked and decides the accommodation outcome itself, so re-reading is the
  // only way the summary shows what was actually recorded rather than what we
  // hoped we sent.
  const load = useCallback(async () => {
    setLoadFailed(false);
    setError(null);
    setLoading(true);
    // Past a few seconds, say the connection looks slow rather than leaving a
    // spinner that could mean anything. Most slow requests still arrive.
    setSlow(false);
    const stopSlowTimer = slowAfter(() => setSlow(true));
    let result;
    try {
      result = await withTimeout(
        Promise.all([
          supabase.rpc("rsvp_lookup", { p_token: token }),
          supabase.rpc("rsvp_events", { p_token: token }),
          supabase.rpc("rsvp_room", { p_token: token }),
          supabase.rpc("rsvp_invitation", { p_token: token }),
          supabase.rpc("rsvp_gallery", { p_token: token }),
          supabase.rpc("rsvp_quiz", { p_token: token }),
        ])
      );
    } catch (err) {
      // A timeout or a host we can't reach. This used to be a dead end: a
      // sentence with no button, on a page a guest opened from a WhatsApp
      // message and cannot otherwise get back to.
      setError(
        navigator.onLine
          ? "We couldn't load your invitation — your connection looks slow. Please try again."
          : "You're offline, so we can't load your invitation. It'll work as soon as you're back on the network."
      );
      setLoadFailed(true);
      setLoading(false);
      return;
    } finally {
      stopSlowTimer();
      setSlow(false);
      // Only the first load waits behind the scroll; a reload after a reply
      // (or a Try again) shows the ordinary loading card.
      setExpectGate(false);
    }
    const [
      { data, error: rpcError },
      { data: evData, error: evError },
      { data: roomData, error: roomError },
      { data: invData, error: invError },
      { data: galleryData, error: galleryError },
      { data: quizData, error: quizError },
    ] = result;
    if (rpcError) {
      setError("We couldn't load your invitation right now. Please try again in a moment.");
      setLoadFailed(true);
      setLoading(false);
      return;
    }
    const r: RsvpRow | undefined = Array.isArray(data) ? data[0] : data;
    if (!r) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setRow(r);
    // A missing rsvp_events function used to fail silently and leave the
    // invitation blank — say so in the console, and fall back to the slugs.
    if (evError) console.warn("rsvp_events unavailable, falling back to invited slugs:", evError.message);
    const rows = (evData as EventRow[]) || [];
    const invited = r.events_invited || [];
    setEventRows(rows.length > 0 ? rows : eventsFromSlugs(invited));
    // Same posture for rooms: no room news is not an error, it just means we
    // haven't put them anywhere yet.
    if (roomError) console.warn("rsvp_room unavailable:", roomError.message);
    setRoomRows((roomData as RoomRow[]) || []);
    // The invitation's extras never block the reply. Missing functions (the
    // migration not applied yet) just leave each section out.
    if (invError) console.warn("rsvp_invitation unavailable:", invError.message);
    if (galleryError) console.warn("rsvp_gallery unavailable:", galleryError.message);
    if (quizError) console.warn("rsvp_quiz unavailable:", quizError.message);
    const inv: InvitationRow | null = (Array.isArray(invData) ? invData[0] : invData) || null;
    setInvitation(inv);
    setGallery((galleryData as GalleryRow[]) || []);
    setQuiz((quizData as QuizRow[]) || []);
    // Only on the first load — a reload after submitting must not roll the
    // scroll back up over the confirmation.
    setGateOpen((open) => open || (!!inv && inv.gate_enabled !== false && !gateSeen(token)));
    // The leaves cover the photo while the scroll is up and part when it
    // lifts; with the scroll switched off they part straight away. Read
    // before anything marks the visit seen.
    if (!introDecided.current && inv) {
      introDecided.current = true;
      if (!gateSeen(token) && !prefersReducedMotion()) {
        if (inv.gate_enabled !== false) {
          setDrishti("hold");
        } else {
          setDrishti("play");
          markGateSeen(token);
        }
      }
    }
    setStatus(r.rsvp_status === "declined" ? "declined" : "confirmed");
    setAttending(r.rsvp_attending_count ? String(r.rsvp_attending_count) : "");
    setEvents(r.events_invited || []);
    setAccommodation(!!r.accommodation_needed);
    setArrival(r.arrival_date || "");
    setDeparture(r.departure_date || "");
    setPlate(r.plate_preference || "");
    setMessage(r.rsvp_message || "");
    setLoading(false);
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- the guest's cabs, and telling them when one moves --------------------
  // Only for a guest who said they are coming: nobody else can book a car, so
  // polling for them would be a request every thirty seconds that can only ever
  // return nothing.
  const watchingRides = row?.rsvp_status === "confirmed";

  const loadRides = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("rsvp_transport_lookup", { p_token: token });
    if (rpcError) {
      setRidesError("We couldn't load your travel details right now.");
    } else {
      setRidesError(null);
      setRides((data as GuestRide[]) || []);
    }
    setRidesLoading(false);
  }, [token]);

  useEffect(() => {
    if (!watchingRides) return;
    loadRides();
    const t = setInterval(loadRides, 30000);
    return () => clearInterval(t);
  }, [watchingRides, loadRides]);

  // Whether the family has cab booking switched on, and the days they can
  // serve. It lives here rather than in TravelTab because the *tab itself*
  // depends on it — a component that only renders once you have opened it
  // cannot decide whether it should be openable.
  const loadBookingWindow = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("transport_booking_window", {
      p_token: token,
    });
    // An error is "we couldn't ask", never "it's off": leaving the window null
    // keeps the tab exactly as it behaved before the switch existed. Either
    // way we now have an answer, which is what unblocks the tab.
    if (!rpcError) {
      setBookingWindow((Array.isArray(data) ? data[0] : data) as BookingWindow | null);
    }
    setBookingChecked(true);
  }, [token]);

  useEffect(() => {
    if (!watchingRides) return;
    loadBookingWindow();
    // The switch and the roster change when the family edits them, which is
    // rare — the rides themselves are on the thirty-second poll above.
    const t = setInterval(loadBookingWindow, 120000);
    return () => clearInterval(t);
  }, [watchingRides, loadBookingWindow]);

  // A ride the guest called off themselves. `rsvp_transport_lookup` doesn't
  // return cancelled rides, so their own cancellation looks exactly like the
  // family cancelling on them — and being told "your cab was cancelled" one
  // second after tapping Cancel is the app repeating you back at yourself.
  const selfCancelled = useRef<Set<string>>(new Set());
  const noteSelfCancel = useCallback((rideId: string) => {
    selfCancelled.current.add(rideId);
  }, []);

  useChangeAlerts<GuestRide>({
    items: rides,
    enabled: watchingRides && !ridesLoading,
    keyOf: (r) => r.ride_id,
    signatureOf: (r) => `${r.status}|${r.driver_name || ""}|${r.vehicle_plate || ""}`,
    describe: (r, previous) => {
      const driver = [r.driver_name, r.vehicle_name, r.vehicle_plate].filter(Boolean).join(" · ");
      // A car booked by hand before anyone is named to drive it (20261025).
      const carOnly =
        !r.driver_name && r.vehicle_name
          ? {
              id: `ride:${r.ride_id}:car:${r.vehicle_plate || r.vehicle_name}`,
              title: "Your car is booked",
              body: `${driver}. We'll tell you who is driving.`,
              tone: "success" as const,
            }
          : null;
      if (previous === null) {
        // A car that was found for them. "Looking for a driver" is not news —
        // they have just pressed the button and the page already says so.
        if (r.status !== "SCHEDULED") return null;
        if (carOnly) return carOnly;
        return {
          // Scoped to the driver, not just the ride: the feed de-duplicates by
          // id, so a ride that is re-dispatched to somebody else would
          // otherwise never announce the replacement.
          id: `ride:${r.ride_id}:assigned:${r.driver_name || "?"}`,
          title: "Your cab is booked",
          body: driver || "A driver has been assigned to you.",
          tone: "success",
        };
      }
      const [wasStatus, wasDriver] = previous.split("|");
      if (r.status !== wasStatus) {
        switch (r.status) {
          case "SCHEDULED":
            if (carOnly) return carOnly;
            return {
              id: `ride:${r.ride_id}:assigned:${r.driver_name || "?"}`,
              // Coming back from PENDING_DISPATCH means a driver dropped it
              // and somebody else has picked it up — worth saying so plainly,
              // because the guest was told a different name a moment ago.
              title: wasStatus === "PENDING_DISPATCH" ? "You have a new driver" : "Driver assigned",
              body: driver || "A driver has been assigned to you.",
              tone: "success",
            };
          case "EN_ROUTE":
            return {
              id: `ride:${r.ride_id}:en-route`,
              title: "Your driver is on the way",
              body: `${r.driver_name || "Your driver"} is coming to ${r.pickup_name || "your pickup point"}. Have your PIN ready.`,
              tone: "success",
            };
          case "IN_PROGRESS":
            return {
              id: `ride:${r.ride_id}:started`,
              title: "You're on your way",
              body: `To ${r.dropoff_name || "your destination"}.`,
              tone: "info",
            };
          case "PENDING_DISPATCH":
            // Their driver has handed the trip back. The booking is intact and
            // the system is already looking for another car — but silence here
            // would leave the guest watching a name quietly change, or not
            // watching at all.
            return {
              id: `ride:${r.ride_id}:redispatch:${wasDriver || "?"}`,
              title: "We're finding you another car",
              body: "Your booking is safe — your driver couldn't make it, so we're assigning someone else.",
              tone: "alert",
            };
          default:
            // COMPLETED and anything new: the card says it, and it is not
            // something the guest needs to be interrupted for.
            return null;
        }
      }
      if (r.driver_name && r.driver_name !== wasDriver) {
        return {
          id: `ride:${r.ride_id}:driver:${r.driver_name}`,
          title: "Your driver has changed",
          body: driver,
          tone: "info",
        };
      }
      return null;
    },
    describeRemoved: (rideId, previous) => {
      if (selfCancelled.current.has(rideId)) {
        selfCancelled.current.delete(rideId);
        return null;
      }
      const [wasStatus] = previous.split("|");
      // A request that ran out of time in the queue and a car the family
      // called off are the same disappearance from here, and want entirely
      // different sentences: nobody did the first one to them, and they are
      // the one who now has to make other arrangements.
      if (wasStatus === "PENDING_DISPATCH") {
        return {
          id: `ride:${rideId}:cancelled`,
          title: "We couldn't find you a car",
          body: "That request has expired. Please book again, or ask the family to arrange one.",
          tone: "alert",
        };
      }
      return {
        id: `ride:${rideId}:cancelled`,
        title: "Your cab was cancelled",
        body:
          wasStatus === "EN_ROUTE"
            ? "The driver has been called back. Please book another when you're ready."
            : "Book another whenever you need one.",
        tone: "alert",
      };
    },
    onNotice: feed.push,
  });

  // The family's switch. Absent — an older database, or an RPC we couldn't
  // reach — reads as on, because booking worked before the switch existed and
  // the wrong failure here is hiding a cab the guest has already been promised.
  const cabBookingOpen = bookingWindow?.booking_enabled !== false;

  // Switched off, the tab does not disappear from under a guest who already
  // has a car coming: `rsvp_transport_lookup` returns everything that isn't
  // cancelled, so as long as they have one, they keep the pane it lives on —
  // the PIN, the driver's number and the map. What they lose is the form.
  //
  // Held back until the switch has actually answered: appearing a beat late is
  // nothing, whereas showing the tab and snatching it away reads as a bug.
  const showTravelPane = bookingChecked && (cabBookingOpen || rides.length > 0);

  // A cab that is actually moving, for the badge on the travel tab — the one
  // thing worth pulling a guest out of the details pane for.
  const liveRide = useMemo(
    () => rides.find((r) => r.status === "EN_ROUTE" || r.status === "IN_PROGRESS") || null,
    [rides]
  );

  const celebrationName = eventRows.find((e) => e.parent_name)?.parent_name || null;
  const outOfStation = !!row?.out_of_station;

  // When the first ceremony begins, from the events themselves so it stays
  // right if a date moves; the wedding's own date otherwise. Nothing rather
  // than a wrong number.
  const countdownTo = useMemo(() => {
    const first = eventRows
      .filter((e) => e.event_date)
      .sort((a, b) => `${a.event_date}${a.start_time || ""}`.localeCompare(`${b.event_date}${b.start_time || ""}`))[0];
    const iso = first
      ? `${first.event_date}T${(first.start_time || "00:00").slice(0, 5)}:00`
      : invitation?.wedding_date
        ? `${invitation.wedding_date}T00:00:00`
        : null;
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [eventRows, invitation]);

  const music = useInviteMusic(invitation?.music_url?.trim() || null);
  useReveal(pageRef, `${loading}|${row?.rsvp_submitted_at}|${editing}|${pane}|${gallery.length}|${quiz.length}|${moreOpen}`);

  // The wedding's own limits (migration 20261006). Absent, the page is as it
  // always was for the headcount, and leaves the room dates open.
  const maxParty = Math.min(10, Math.max(1, invitation?.max_party || DEFAULT_MAX_PARTY));
  const stayFrom = invitation?.stay_from || null;
  const stayTo = invitation?.stay_to || null;

  // What's wrong with the stay dates, if anything — see lib/stay.ts. Computed
  // rather than held in state so it can never go stale against the fields.
  const wantsRoom = status === "confirmed" && outOfStation && accommodation;
  const { arrival: arrivalError, departure: departureError } = stayDateErrors({
    wantsRoom,
    arrival,
    departure,
    from: stayFrom,
    to: stayTo,
  });
  const stayInvalid = !!(arrivalError || departureError);

  // The reply, one question at a time, from the answers so far: a decline is
  // the question and a note; a yes adds the ceremonies (when there's a choice
  // to make), the headcount and meal, and a room for anyone travelling in.
  type StepId = "joining" | "ceremonies" | "party" | "stay" | "note";
  const steps: StepId[] =
    status === "confirmed"
      ? ["joining", ...(eventRows.length > 1 ? (["ceremonies"] as const) : []), "party", ...(outOfStation ? (["stay"] as const) : []), "note"]
      : ["joining", "note"];
  const stepIndex = Math.min(step, steps.length - 1);
  const currentStep = steps[stepIndex];

  // ---- the call-outs: who to ring, whether replies are open ------------------
  // All optional (migrations 20261004 and 20261005). Absent reads as:
  // replies open, nobody to call — exactly the page as it was before.
  const rsvpOpen = invitation?.rsvp_open !== false;
  const replyBy = invitation?.reply_by || null;
  const contacts = contactsFrom(invitation);
  // On the travel pane, whoever handles cabs; everyone, if nobody is marked.
  const cabContacts = contacts.filter((c) => c.cabs);
  const whoToCall =
    contacts.length === 1
      ? `${contacts[0].name} on ${contacts[0].phone}`
      : contacts.length > 1
        ? namesLine(contacts)
        : null;
  const closedSentence = whoToCall
    ? `Replies have closed. If anything has changed, please call ${whoToCall}.`
    : "Replies have closed. If anything has changed, please get in touch with the family directly.";

  function toggleEvent(e: string) {
    setEvents((prev) => (prev.includes(e) ? prev.filter((x) => x !== e) : [...prev, e]));
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    // Enter in a field on an earlier step means "next", not "send".
    if (currentStep !== "note") {
      if (!(currentStep === "stay" && stayInvalid)) setStep(stepIndex + 1);
      return;
    }
    // The messages are already under the fields; this is what stops the send.
    if (stayInvalid) {
      setError("Please check your arrival and departure dates before sending.");
      return;
    }
    if (!online) {
      setError("You're offline, so we can't send this yet. It'll work again as soon as you're back on the network — nothing you've typed is lost.");
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rsvp_submit", {
      p_token: token,
      p_status: status,
      p_attending: status === "confirmed" && attending ? Number(attending) : null,
      p_events: status === "confirmed" ? events : [],
      p_accommodation: status === "confirmed" && outOfStation ? accommodation : false,
      p_arrival: status === "confirmed" && outOfStation && accommodation && arrival ? arrival : null,
      p_departure: status === "confirmed" && outOfStation && accommodation && departure ? departure : null,
      p_plate: status === "confirmed" ? plate : null,
      p_message: message,
    });
    if (rpcError) {
      setSaving(false);
      // The family closed replies while this form was open. Say so in their
      // words and re-read, so the page settles into its closed state.
      if (/have closed/i.test(rpcError.message || "")) {
        setError(closedSentence);
        setEditing(false);
        load();
        return;
      }
      // The server's own checks on the room dates, should the page's ever be
      // skipped: said the way the fields say them.
      if (/outside the stay window/i.test(rpcError.message || "")) {
        setError(stayWindowLine(stayFrom, stayTo) || "Please check your arrival and departure dates.");
        return;
      }
      if (/leaving before arriving/i.test(rpcError.message || "")) {
        setError("Your leaving date is before the day you arrive — please check them.");
        return;
      }
      setError(rpcError.message || "Something went wrong saving your RSVP.");
      return;
    }
    if (data === false) {
      setSaving(false);
      setNotFound(true);
      return;
    }
    await load();
    setSaving(false);
    setEditing(false);
    setStep(0);
    setDone(true);
    // Cleared again once it has fallen, so opening the form to change
    // something and coming back doesn't throw it all over again.
    if (status === "confirmed") {
      setCelebrate((c) => c + 1);
      window.setTimeout(() => setCelebrate(0), 3000);
    }
    // After the summary has rendered in place of the form.
    requestAnimationFrame(() => {
      confirmationRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }

  if (loading && expectGate) {
    // The same element, in the same place, as `gate` below: when the
    // invitation arrives React keeps this scroll and fills in its names,
    // rather than swapping in a new one that fades in all over again.
    return (
      <InviteRoom className={scriptFont.variable} roomRef={pageRef}>
        <ScrollGate
          pending
          slow={slow}
          coupleNames=""
          dateLine={null}
          guestName={null}
          onDone={() => {
            markGateSeen(token);
            setExpectGate(false);
          }}
        />
      </InviteRoom>
    );
  }

  if (loading) {
    return (
      <InviteRoom>
        <div className="invite-card" style={{ ...card, textAlign: "center", color: "var(--color-text-muted)" }}>
          <Prajapati flap size={44} className="invite-loader" />
          <div>Loading your invitation…</div>
          {slow && (
            <div style={{ marginTop: 8 }}>
              <SlowHint show>Still loading — your connection looks slow. Hang on.</SlowHint>
            </div>
          )}
        </div>
      </InviteRoom>
    );
  }

  // Couldn't load, as opposed to a link that matches nobody. This one has a way
  // out of it: the guest is holding a link from a message thread and often has
  // no easy way back to this page if they close it.
  if (loadFailed) {
    return (
      <InviteRoom>
        <div className="invite-card" style={{ ...card, textAlign: "center" }}>
          <AlertCircle size={26} style={{ color: "var(--color-danger-fg)" }} />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "10px 0 6px" }}>
            We couldn&apos;t open your invitation
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: "0 0 18px", lineHeight: 1.55 }}>
            {error || "Something went wrong at our end."}
          </p>
          <button type="button" className="btn-anim" style={btnPrimary} onClick={load}>
            <RefreshCw size={16} /> Try again
          </button>
        </div>
      </InviteRoom>
    );
  }

  if (notFound) {
    return (
      <InviteRoom>
        <div className="invite-card" style={{ ...card, textAlign: "center" }}>
          <Diya painted={hasArt("obj-diya")} className="invite-notfound-diya" />
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 22, margin: "10px 0 6px" }}>
            This invitation link isn&apos;t valid
          </h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 14.5, margin: 0 }}>
            Please use the exact link we sent you, or reply to our message and we&apos;ll send a fresh one.
          </p>
        </div>
      </InviteRoom>
    );
  }

  const replied = !!row?.rsvp_submitted_at;
  const coming = row?.rsvp_status === "confirmed";

  // Header and the "invitation for" card are the same in both views, so the
  // page never appears to jump when a guest switches between them.
  const coupleNames =
    invitation?.couple_names?.trim() || invitation?.event_name?.trim() || celebrationName || "You're invited";
  const dateLine = invitation?.date_line?.trim() || defaultDateLine(invitation);

  const header = (
    <InviteHero
      coupleNames={coupleNames}
      dateLine={dateLine}
      tagline={invitation?.tagline?.trim() || null}
      imageUrl={invitation?.hero_image_url || null}
      countdownTo={countdownTo}
      drishti={drishti}
      onDrishtiDone={() => setDrishti("off")}
      topRight={<ThemeToggle compact />}
      topLeft={
        // Only for a guest who is coming: they are the only ones with a cab to
        // be told about, and a bell that can never ring is furniture.
        row?.rsvp_status === "confirmed" ? (
          <NotificationBell feed={feed} align="left" label="Travel updates" />
        ) : null
      }
    />
  );

  // Everything around the reply itself: the scroll that opens it, the music
  // button, and the gallery and quiz beneath. The same in both views.
  const gate = gateOpen ? (
    <ScrollGate
      coupleNames={coupleNames}
      dateLine={dateLine}
      guestName={row?.name || null}
      onUnroll={music.start}
      onDone={() => {
        markGateSeen(token);
        setGateOpen(false);
        setDrishti((d) => (d === "hold" ? "play" : d));
      }}
    />
  ) : null;
  // The gallery and the quiz, folded into one "More from us" once the guest
  // has replied — before that, nothing should compete with the reply. Named
  // for what is actually in it, and absent when the family has added neither.
  const moreParts = [gallery.length > 0 ? "photos" : null, quiz.length > 0 ? "a little quiz" : null].filter(Boolean);
  const extras =
    moreParts.length > 0 ? (
      <details
        className="invite-more"
        open={moreOpen}
        onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary>
          <span className="invite-more-title">More from us</span>
          <span className="invite-more-sub">{moreParts.join(" and ")}</span>
        </summary>
        <Gallery items={gallery} />
        <Quiz token={token} initial={quiz} />
      </details>
    ) : null;
  const musicButton = <MusicToggle music={music} title={invitation?.music_title?.trim() || null} />;

  // ---- the call-outs under the hero ----------------------------------------
  const inSummary = replied && !editing;
  // Replies switched off (Invitation → call-outs → Accepting replies) locks the
  // page: no form, no summary of what they said, just the details of the days
  // — their ceremonies, and for a guest who's coming, their room and cab. A
  // guest the family marked as coming by phone counts too, link reply or not.
  const locked = !rsvpOpen;
  const replyState: ReplyState = !rsvpOpen && !replied ? "closed" : !replied ? "todo" : coming ? "coming" : "declined";
  const cabAvailable = (locked || inSummary) && coming && showTravelPane;
  const onTravel = cabAvailable && pane === "travel";
  const aboutCabs = onTravel && cabContacts.length > 0;
  const callContacts = aboutCabs ? cabContacts : contacts;

  function goToReply() {
    if (pane === "travel") setPane("details");
    requestAnimationFrame(() => scrollToId("invite-reply"));
  }
  function goToCab() {
    setPane("travel");
    requestAnimationFrame(() => scrollToId("invite-panes"));
  }

  // The one thing worth a button on the page: replying, for anyone who
  // hasn't; the cab, for a guest who is coming and could have one. Everything
  // else is in the sheet behind "Call us".
  const primary: PrimaryAction | null =
    replyState === "todo"
      ? { label: "Reply now", icon: "reply", onClick: goToReply }
      : cabAvailable && !onTravel
        ? { label: liveRide ? "See your cab" : "Book a cab", icon: "cab", onClick: goToCab }
        : null;

  const quickBar = (
    <QuickBar
      // Not while the reply form is the page: it starts just below.
      primary={replyState === "todo" ? null : primary}
    />
  );

  // Rendered beside the action bar, outside the card: the card clips its
  // overflow and animates in, and a fixed overlay inside it could be caught.
  const sheet = (
    <ActionsSheet
      open={sheetOpen}
      onClose={() => setSheetOpen(false)}
      reply={locked ? null : replyState}
      replyBy={replyBy}
      rsvpOpen={rsvpOpen}
      onReply={goToReply}
      cab={
        cabAvailable
          ? { live: liveRide, note: invitation?.transport_note?.trim() || null, onOpen: goToCab }
          : null
      }
      contacts={callContacts}
      aboutCabs={aboutCabs}
      guestName={row?.name || null}
    />
  );

  const actionBar = (
    <>
      <ActionBar
        primary={primary}
        suppressed={gateOpen || sheetOpen}
        // The quick bar only exists once there's a main action, and that can
        // arrive late (the cab switch is its own request), so its arrival has
        // to re-arm the watcher too.
        watchKey={`${inSummary}|${pane}|${status}|${rsvpOpen}|${gateOpen}|${primary?.label ?? ""}|${stepIndex}`}
      />
      <FloatingCall contacts={callContacts} onOpenSheet={() => setSheetOpen(true)} />
      {sheet}
    </>
  );

  const greeting = <CategoryArt compact category={row?.category ?? null} name={row?.name || null} />;

  // "Your details | Travel & cab", for a guest who's coming and can have a cab.
  const paneTabs =
    coming && showTravelPane ? (
      <div className="subtab-row" id="invite-panes" style={{ scrollMarginTop: 12 }}>
        <button
          type="button"
          className={`subtab-btn${pane === "details" ? " active" : ""}`}
          onClick={() => setPane("details")}
        >
          Your details
        </button>
        <button
          type="button"
          className={`subtab-btn${pane === "travel" ? " active" : ""}`}
          onClick={() => setPane("travel")}
        >
          <Car size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
          Travel &amp; cab
          {/* A car actually moving for them, so the tab says so from the
              other pane rather than only once they open it. */}
          {liveRide && (
            <span
              className="pulse-soft"
              style={{
                display: "inline-block",
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "var(--color-success-fg)",
                marginLeft: 6,
                verticalAlign: "middle",
              }}
              title={RIDE_STATUS_LABELS[liveRide.status]}
            />
          )}
        </button>
      </div>
    ) : null;

  const travelPane =
    coming && showTravelPane && pane === "travel" ? (
      <TravelTab
        token={token}
        maxParty={maxParty}
        bookingOpen={cabBookingOpen}
        bookingWindow={bookingWindow}
        rides={rides}
        ridesLoading={ridesLoading}
        ridesError={ridesError}
        reloadRides={loadRides}
        onSelfCancel={noteSelfCancel}
      />
    ) : null;

  // Where to be and when, and — for a guest who's coming — their room and the
  // nudge to keep the page on their phone for cab updates.
  const dayDetails = (
    <>
      <EventCards
        events={eventRows}
        celebrationName={celebrationName}
        selectable={false}
        selected={events}
        onToggle={toggleEvent}
      />
      {coming && (
        <>
          <StayCard
            rooms={roomRows}
            requested={!!row?.accommodation_needed}
            arrival={row?.arrival_date ?? null}
            departure={row?.departure_date ?? null}
          />
          {/* Only a guest who is coming has a cab to be told about, so
              only they are asked to install anything. */}
          <InstallPrompt
            surface="guest"
            label="Keep this on your phone"
            hint="Add your invitation to the home screen for travel updates."
          />
        </>
      )}
    </>
  );

  // Locked: the details of the days and nothing about replying — no form, no
  // "you're coming" card, no "replies have closed". Everyone invited still
  // sees their ceremonies; the Call button is there if anything has changed.
  // A guest who declined would otherwise see venues and times with nothing
  // saying they aren't expected. The family can turn the line off or reword it
  // (20261024); a database without that migration doesn't return the setting
  // at all, and gets the line in the built-in wording.
  const declinedNote =
    locked && row?.rsvp_status === "declined"
      ? invitation && "declined_note_on" in invitation
        ? invitation.declined_note_on
          ? invitation.declined_note?.trim() || DEFAULT_DECLINED_NOTE
          : null
        : DEFAULT_DECLINED_NOTE
      : null;

  if (locked) {
    return (
      <InviteRoom className={scriptFont.variable} roomRef={pageRef}>
        {gate}
        {musicButton}
        {actionBar}
        <div className="invite-card" style={card}>
          <OfflineBanner
            online={online}
            detail="You're offline. These are the details from your last visit — anything about your cab may be out of date until you're back."
          />
          {header}
          {quickBar}
          {greeting}
          {declinedNote && (
            <p role="note" className="invite-summary fade-slide-up" style={{ margin: "0 0 24px", fontSize: 15, lineHeight: 1.55, textAlign: "center" }}>
              {declinedNote}
            </p>
          )}
          {paneTabs}
          {travelPane || dayDetails}
          {extras}
          <LegalFooter />
        </div>
      </InviteRoom>
    );
  }

  // Once a guest has replied they get their own details back, not the form
  // again: what they said, where to be and when, and their room if we have
  // given them one. Anything that does not apply to them is simply not here.
  if (inSummary) {
    return (
      <InviteRoom className={scriptFont.variable} roomRef={pageRef}>
        {gate}
        {musicButton}
        {actionBar}
        {celebrate > 0 && <Confetti key={celebrate} fire={celebrate} variant="shower" fixed />}
        <div className="invite-card" style={card}>
          <OfflineBanner
            online={online}
            detail="You're offline. This is your last saved reply — anything about your cab may be out of date until you're back."
          />
          {header}
          {quickBar}
          {greeting}

          {paneTabs}

          {travelPane || (
          <>
          {/* One card for the whole reply: what they said, what they told us,
              when, and the way to change it. */}
          <section
            id="invite-reply"
            className={`invite-summary fade-slide-up${coming ? " is-coming" : ""}`}
            ref={confirmationRef}
          >
            {coming && (
              <ArtImage name="scene-thank-you" className="thank-you-art" sizes="(max-width: 560px) 60vw, 240px" />
            )}
            <div className="invite-summary-head" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
              <span>
                <strong style={{ fontWeight: 600 }}>
                  {done ? (coming ? "Thank you — you're on the list!" : "Thank you for letting us know.") : coming ? "You're coming." : "You've let us know you can't make it."}
                </strong>
                {coming
                  ? " Everything you need for the days themselves is below."
                  : " We'll miss you, and we're grateful you told us."}
              </span>
            </div>

            {coming && (row?.rsvp_attending_count || row?.plate_preference) ? (
              <div className="invite-summary-facts" aria-label="What you told us">
                {row?.rsvp_attending_count ? (
                  <span>
                    <Users size={15} aria-hidden />
                    {row.rsvp_attending_count} {row.rsvp_attending_count === 1 ? "person" : "people"}
                  </span>
                ) : null}
                {row?.plate_preference ? (
                  <span>
                    <Utensils size={15} aria-hidden />
                    {row.plate_preference.charAt(0).toUpperCase() + row.plate_preference.slice(1)}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="invite-summary-foot">
              {row?.rsvp_submitted_at && (
                <span>
                  You replied on {formatLongDate(row.rsvp_submitted_at)}. Keep this link — we&apos;ll add details
                  here as they&apos;re confirmed.
                </span>
              )}
              <button
                type="button"
                className="btn-anim"
                style={{
                  ...btnPrimary,
                  background: "transparent",
                  color: "var(--color-primary)",
                  border: "1px solid var(--color-primary)",
                }}
                onClick={() => {
                  setDone(false);
                  setStep(0);
                  setEditing(true);
                  requestAnimationFrame(() => scrollToId("invite-reply"));
                }}
              >
                <Pencil size={15} /> Update my reply
              </button>
            </div>
          </section>

          {coming && dayDetails}
          </>
          )}
          {extras}
          <LegalFooter />
        </div>
      </InviteRoom>
    );
  }

  // What they're about to send, in a line, above the Send button.
  const sendingLine =
    status === "declined"
      ? "You're letting us know you can't make it."
      : [
          "You're coming",
          eventRows.length > 1 ? `${eventRows.filter((e) => events.includes(e.event_id)).length} of ${eventRows.length} ceremonies` : null,
          attending ? `${attending} ${attending === "1" ? "person" : "people"}` : null,
          plate ? PLATE_CHOICES.find((p) => p.value === plate)?.label : null,
          outOfStation && accommodation ? "a room, please" : null,
        ]
          .filter(Boolean)
          .join(" · ") + ".";

  const stepTitle: Record<StepId, string> = {
    joining: "Will you be joining us?",
    ceremonies: "Which ceremonies can you make?",
    party: "How many of you, and what would you like to eat?",
    stay: "Do you need somewhere to stay?",
    note: status === "declined" ? "Anything you'd like to tell us?" : "Anything else?",
  };

  return (
    <InviteRoom className={scriptFont.variable} roomRef={pageRef}>
      {gate}
      {musicButton}
      {actionBar}
      <div className="invite-card" style={card}>
        <OfflineBanner
          online={online}
          detail="You're offline. You can keep filling this in — you just can't send it until you're back on the network."
        />
        {header}
        {quickBar}
        {greeting}

        <form onSubmit={submit} id="invite-reply" className="invite-form">
        {row?.rsvp_submitted_at && stepIndex === 0 && (
          <div style={{ fontSize: 13, color: "var(--color-text-faint)", textAlign: "center", marginBottom: 12 }}>
            Updating the reply you sent on {formatLongDate(row.rsvp_submitted_at)}.
          </div>
        )}

        <ReplyStep
          index={stepIndex}
          total={steps.length}
          title={stepTitle[currentStep]}
          hint={
            currentStep === "joining"
              ? replyHintFor(replyState, replyBy) || undefined
              : currentStep === "ceremonies"
              ? "Tick the ones you'll be at."
              : currentStep === "stay"
                ? [stayWindowLine(stayFrom, stayTo), "We'll book it and show you the hotel and room number on this page once it's confirmed."]
                    .filter(Boolean)
                    .join(" ")
                : undefined
          }
          onBack={stepIndex > 0 ? () => setStep(stepIndex - 1) : null}
          last={currentStep === "note"}
          // Picking an answer already moves on; a Next under it is one more
          // thing to read, and the first thing the Call button would cover.
          hideNext={currentStep === "joining"}
          nextDisabled={currentStep === "stay" && stayInvalid}
          saving={saving}
          submitLabel={row?.rsvp_submitted_at ? "Update my reply" : "Send my reply"}
          footer={
            editing && stepIndex === 0 ? (
              <button
                type="button"
                className="btn-anim"
                style={{
                  ...btnPrimary,
                  marginTop: 10,
                  background: "transparent",
                  color: "var(--color-text-muted)",
                  border: "1px solid var(--color-border)",
                }}
                onClick={() => setEditing(false)}
              >
                Back without changing anything
              </button>
            ) : null
          }
        >
          {currentStep === "joining" && (
            <div style={{ display: "flex", gap: 10 }} role="group" aria-label="Will you be joining us?">
              {(["confirmed", "declined"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className="btn-anim"
                  aria-pressed={status === s}
                  onClick={() => {
                    setStatus(s);
                    setStep(1);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 56,
                    padding: "12px 10px",
                    borderRadius: "var(--radius-sm)",
                    fontSize: 15.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontFamily: "var(--font-body)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    border: `1px solid ${status === s ? "var(--color-primary)" : "var(--color-border)"}`,
                    background: status === s ? "var(--gradient-primary)" : "var(--color-surface)",
                    color: status === s ? "var(--color-on-primary)" : "var(--color-text)",
                  }}
                >
                  {s === "confirmed" && status === s && (
                    <span className="accept-icon">
                      <ShankhaPola size={17} />
                    </span>
                  )}
                  {s === "confirmed" ? "Joyfully accept" : "Regretfully decline"}
                </button>
              ))}
            </div>
          )}

          {currentStep === "ceremonies" && (
            <CeremonyChecklist events={eventRows} selected={events} onToggle={toggleEvent} />
          )}

          {currentStep === "party" && (
            <div className="invite-form-pair">
              <div style={field}>
                <span style={label} id="rsvp-party">
                  How many of you are coming?
                </span>
                <ChoiceChips
                  labelId="rsvp-party"
                  options={partyOptions(maxParty)}
                  value={attending}
                  onChange={setAttending}
                />
                <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 6 }}>
                  Up to {maxParty} per invitation. Little ones aged 2 and under don&apos;t need a seat, so leave them out.
                </div>
              </div>

              <div style={field}>
                <span style={label} id="rsvp-plate">
                  Meal preference
                </span>
                <ChoiceChips labelId="rsvp-plate" options={PLATE_CHOICES} value={plate} onChange={setPlate} />
              </div>
            </div>
          )}

          {/* Only guests we know are travelling in are offered a room. */}
          {currentStep === "stay" && (
            <div
              style={{
                ...field,
                border: `1px solid ${accommodation ? "var(--color-primary)" : "var(--color-border)"}`,
                background: accommodation ? "var(--color-accent-light)" : "var(--color-surface-alt)",
                borderRadius: "var(--radius-md)",
                padding: "14px 16px",
                transition: "background var(--transition-base), border-color var(--transition-base)",
              }}
            >
              <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 15, cursor: "pointer" }}>
                <input
                  className="checkbox-input"
                  type="checkbox"
                  checked={accommodation}
                  onChange={(e) => setAccommodation(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>Yes, please arrange a room for me</span>
              </label>

              {accommodation && (
                <div className="invite-stay-dates">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <label style={label} htmlFor="arrival">
                      Arriving on
                    </label>
                    <input
                      id="arrival"
                      type="date"
                      style={{ ...input, borderColor: arrivalError ? "var(--color-danger-fg)" : undefined }}
                      min={stayFrom || undefined}
                      max={stayTo || undefined}
                      value={arrival}
                      aria-invalid={!!arrivalError}
                      aria-describedby={arrivalError ? "arrival-error" : undefined}
                      onChange={(e) => setArrival(e.target.value)}
                    />
                    <span id="arrival-error" style={{ display: "block", marginTop: 5 }}>
                      <FieldError message={arrivalError} />
                    </span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <label style={label} htmlFor="departure">
                      Leaving on
                    </label>
                    <input
                      id="departure"
                      type="date"
                      style={{ ...input, borderColor: departureError ? "var(--color-danger-fg)" : undefined }}
                      min={arrival || stayFrom || undefined}
                      max={stayTo || undefined}
                      value={departure}
                      aria-invalid={!!departureError}
                      aria-describedby={departureError ? "departure-error" : undefined}
                      onChange={(e) => setDeparture(e.target.value)}
                    />
                    <span id="departure-error" style={{ display: "block", marginTop: 5 }}>
                      <FieldError message={departureError} />
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {currentStep === "note" && (
            <>
              <p className="reply-step-summary">{sendingLine}</p>
              <div style={field}>
                <label style={label} htmlFor="message">
                  A note for the family (optional)
                </label>
                <textarea
                  id="message"
                  style={{ ...input, minHeight: 84, resize: "vertical" }}
                  maxLength={500}
                  placeholder="Travel plans, dietary needs, a note for the couple…"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    background: "var(--color-danger-bg)",
                    color: "var(--color-danger-fg)",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-sm)",
                    fontSize: 14,
                    marginBottom: 14,
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0 }} /> {error}
                </div>
              )}
            </>
          )}
        </ReplyStep>
        </form>
        <LegalFooter />
      </div>
    </InviteRoom>
  );
}
