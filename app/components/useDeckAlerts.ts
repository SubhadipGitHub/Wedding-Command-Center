import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { formatRideTime } from "../../lib/transport";
import { useChangeAlerts, type NoticeFeed } from "./Notifications";

// What the family needs telling about, from wherever they are in the deck.
//
// Two things arrive without anybody asking: a guest replying to their
// invitation, and a guest booking a cab. Both are already loaded by the tab
// that shows them — but only while that tab is open, and the whole reason to
// ring a bell is that somebody is looking at something else.
//
// So this is a pair of deliberately tiny polls living on the page shell: four
// or five columns each, no joins. Rides every twenty-five seconds, because a
// driver stuck at a geofence is a person standing still until the family
// answers; RSVPs every two minutes, because nobody replies to a wedding
// invitation twice in a minute and the guest list is the larger read.
//
// This is only ever the *source* of alerts. Anything the family acts on still
// happens in the tab that owns it, against its own load; nothing here is
// rendered, so the two can never disagree on screen.

type AlertRide = {
  ride_id: string;
  status: string;
  override_status: string | null;
  driver_id: string | null;
  scheduled_time: string;
};

type AlertGuest = {
  id: string;
  name: string;
  rsvp_status: string | null;
  rsvp_submitted_at: string | null;
  rsvp_attending_count: number | null;
};

const RIDE_POLL_MS = 25000;
const GUEST_POLL_MS = 120000;

export function useDeckAlerts({
  eventId,
  enabled,
  push,
}: {
  eventId: string | null;
  /** False for a viewer of a project where transport was never set up, and
      while the deck is still working out which event it is showing. */
  enabled: boolean;
  push: NoticeFeed["push"];
}) {
  const [rides, setRides] = useState<AlertRide[] | null>(null);
  const [guests, setGuests] = useState<AlertGuest[] | null>(null);

  const poll = useCallback(async () => {
    if (!eventId) return;
    const { data, error } = await supabase
      .from("rides")
      .select("ride_id,status,override_status,driver_id,scheduled_time")
      .eq("event_id", eventId);
    // A project without the transport migrations, or a viewer without read
    // access, simply never produces an alert. Nothing to say on screen.
    if (error) return;
    setRides((data as AlertRide[]) || []);
  }, [eventId]);

  const pollGuests = useCallback(async () => {
    if (!eventId) return;
    const { data, error } = await supabase
      .from("guests")
      .select("id,name,rsvp_status,rsvp_submitted_at,rsvp_attending_count")
      .eq("event_id", eventId);
    if (error) return;
    setGuests((data as AlertGuest[]) || []);
  }, [eventId]);

  useEffect(() => {
    if (!enabled || !eventId) {
      setRides(null);
      setGuests(null);
      return;
    }
    poll();
    pollGuests();
    const rideTimer = setInterval(poll, RIDE_POLL_MS);
    const guestTimer = setInterval(pollGuests, GUEST_POLL_MS);
    return () => {
      clearInterval(rideTimer);
      clearInterval(guestTimer);
    };
  }, [enabled, eventId, poll, pollGuests]);

  useChangeAlerts<AlertRide>({
    items: rides,
    enabled: enabled && !!eventId,
    keyOf: (r) => r.ride_id,
    signatureOf: (r) => `${r.status}|${r.override_status || "NONE"}|${r.driver_id || ""}`,
    describe: (r, previous) => {
      const when = formatRideTime(r.scheduled_time);

      if (previous === null) {
        // A guest has just booked. This is the one the family most wants to
        // hear, because until 20260913 it was something they found out about
        // when the guest phoned to ask where the car was.
        if (r.status === "COMPLETED" || r.status === "CANCELLED") return null;
        return {
          id: `ride:${r.ride_id}:new`,
          title: r.driver_id ? "New cab booked" : "New cab request",
          body: r.driver_id ? `${when} · a driver was assigned automatically.` : `${when} · nobody assigned yet.`,
          tone: r.driver_id ? "info" : "alert",
        };
      }

      const [wasStatus, wasOverride] = previous.split("|");

      // A driver stuck at a geofence, waiting on a person. Nothing else here
      // has somebody standing still until the family answers.
      if (r.override_status === "PENDING" && wasOverride !== "PENDING") {
        return {
          id: `ride:${r.ride_id}:override:${r.scheduled_time}`,
          title: "A driver needs you to unlock a trip",
          body: `${when} · they can't start or finish where they are. Transport → Rides.`,
          tone: "alert",
        };
      }

      if (r.status !== wasStatus) {
        if (r.status === "PENDING_DISPATCH") {
          return {
            id: `ride:${r.ride_id}:undispatched`,
            title: "A cab has no driver",
            body: `${when} · nobody free was found. Check the roster or assign by hand.`,
            tone: "alert",
          };
        }
        if (r.status === "CANCELLED") {
          return {
            id: `ride:${r.ride_id}:cancelled`,
            title: "A cab was cancelled",
            body: when,
            tone: "info",
          };
        }
      }
      // EN_ROUTE, IN_PROGRESS and COMPLETED are the system working. The map
      // shows them; a chime for each would make the useful ones unhearable.
      return null;
    },
    onNotice: push,
  });

  // The other thing that arrives on its own. Only the reply itself is worth a
  // chime — a guest the family has just typed in is not news to them, and a
  // name or a headcount edited afterwards is their own hand.
  useChangeAlerts<AlertGuest>({
    items: guests,
    enabled: enabled && !!eventId,
    keyOf: (g) => g.id,
    signatureOf: (g) => `${g.rsvp_status || "pending"}|${g.rsvp_submitted_at || ""}`,
    describe: (g, previous) => {
      if (previous === null) return null; // added by the family, not replied to
      const [, wasSubmitted] = previous.split("|");
      if (!g.rsvp_submitted_at || g.rsvp_submitted_at === wasSubmitted) return null;
      if (g.rsvp_status === "confirmed") {
        const heads = g.rsvp_attending_count;
        return {
          id: `guest:${g.id}:rsvp:${g.rsvp_submitted_at}`,
          title: `${g.name} is coming`,
          body: heads ? `${heads} ${heads === 1 ? "person" : "people"}.` : "They've replied to their invitation.",
          tone: "success",
        };
      }
      if (g.rsvp_status === "declined") {
        return {
          id: `guest:${g.id}:rsvp:${g.rsvp_submitted_at}`,
          title: `${g.name} can't make it`,
          body: "They've replied to their invitation.",
          tone: "info",
        };
      }
      return null;
    },
    onNotice: push,
  });
}
