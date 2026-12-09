import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { formatRideTime } from "../../lib/transport";
import { dueState, isMine, isOpen } from "../../lib/tasks";
import type { EventRole } from "../../lib/eventAccess";
import type { Task } from "../../lib/types";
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
//
// The rides poll is handed back so the Overview can count what is in flight
// without opening a second one. `null` there is not "no rides": it is a
// project without the transport migrations, or a viewer who cannot read them,
// and the difference matters — a row of zeros would be a lie.

export type AlertRide = {
  ride_id: string;
  status: string;
  override_status: string | null;
  driver_id: string | null;
  scheduled_time: string;
  /** Absent until 20260919 is applied, in which case there is nothing to
      escalate and the acceptance rules below simply never fire. */
  accepted_at?: string | null;
  assigned_at?: string | null;
  /** Who called it off. Only ever read on a cancellation, and only to tell a
      request that ran out of time in the queue from a car somebody called
      back — the family are the ones who could have prevented the first. */
  cancelled_by?: string | null;
  /** MANUAL: the family books the car by hand, so a ride with no driver is
      waiting on them, not on dispatch. Absent until 20261025. */
  dispatch_mode?: string | null;
};

type AlertGuest = {
  id: string;
  name: string;
  rsvp_status: string | null;
  rsvp_submitted_at: string | null;
  rsvp_attending_count: number | null;
};

// Tasks (migration 20261017): every minute, the handful of columns that decide
// whether one has become yours, or due, or late.
type AlertTask = Pick<Task, "id" | "title" | "status" | "due_at" | "assignee_id" | "assignee_role" | "created_by">;
const TASK_POLL_MS = 60000;

const RIDE_POLL_MS = 25000;
const GUEST_POLL_MS = 120000;

/** Grace before an unanswered assignment is worth a person's attention. */
const ACCEPT_GRACE_MS = 5 * 60 * 1000;
/** …unless the pickup is this close, in which case it is worth it immediately. */
const ACCEPT_URGENT_MS = 60 * 60 * 1000;

/**
 * Has this assignment gone unanswered long enough to raise?
 *
 * Two triggers, whichever fires first. Elapsed time alone is wrong at both
 * ends: a trip tomorrow that nobody has accepted is not urgent, and a trip in
 * forty minutes that nobody has accepted very much is. `assigned_at` is null on
 * assignments made before 20260919, so those fall back to proximity alone
 * rather than looking overdue the moment the migration lands.
 */
function overdueUnaccepted(r: { assigned_at?: string | null; scheduled_time: string }): boolean {
  const now = Date.now();
  const assigned = r.assigned_at ? new Date(r.assigned_at).getTime() : NaN;
  const pickup = new Date(r.scheduled_time).getTime();
  const heldTooLong = Number.isFinite(assigned) && now - assigned > ACCEPT_GRACE_MS;
  const soon = Number.isFinite(pickup) && pickup - now < ACCEPT_URGENT_MS && pickup > now;
  return heldTooLong || soon;
}

export type DeckAlerts = {
  /** Every ride on this event as of the last poll, or null when the rides
      table could not be read at all (no transport migrations, or no access).
      An empty array means transport is there and nothing is booked. */
  rides: AlertRide[] | null;
  /** A fingerprint of every guest's reply as of the last RSVP poll, or null
      before the first. It changes when anyone replies, changes their reply,
      or is added or removed — the page reloads the guest list when it does,
      so the bell and the list never disagree for long. */
  guestsSig: string | null;
};

export function useDeckAlerts({
  eventId,
  enabled,
  push,
  userId = null,
  role = null,
}: {
  eventId: string | null;
  /** Whose tasks ring: the signed-in member's, by name or by role. */
  userId?: string | null;
  role?: EventRole | null;
  /** False for a viewer of a project where transport was never set up, and
      while the deck is still working out which event it is showing. */
  enabled: boolean;
  push: NoticeFeed["push"];
}): DeckAlerts {
  const [rides, setRides] = useState<AlertRide[] | null>(null);
  const [guests, setGuests] = useState<AlertGuest[] | null>(null);
  const [tasks, setTasks] = useState<AlertTask[] | null>(null);

  const pollTasks = useCallback(async () => {
    if (!eventId) return;
    const { data, error } = await supabase
      .from("tasks")
      .select("id,title,status,due_at,assignee_id,assignee_role,created_by")
      .eq("event_id", eventId);
    if (error) return; // no tasks migration yet: nothing to ring about
    setTasks((data as AlertTask[]) || []);
  }, [eventId]);

  const poll = useCallback(async () => {
    if (!eventId) return;
    const cols = "ride_id,status,override_status,driver_id,scheduled_time,accepted_at,assigned_at,cancelled_by";
    const ask = (select: string) => supabase.from("rides").select(select).eq("event_id", eventId);
    let { data, error } = await ask(`${cols},dispatch_mode`);
    // dispatch_mode arrives with 20261025; until then, the same poll without it.
    if (error) ({ data, error } = await ask(cols));
    // A project without the transport migrations, or a viewer without read
    // access, simply never produces an alert. Nothing to say on screen.
    if (error) return;
    setRides((data as unknown as AlertRide[]) || []);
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
    pollTasks();
    const rideTimer = setInterval(poll, RIDE_POLL_MS);
    const guestTimer = setInterval(pollGuests, GUEST_POLL_MS);
    const taskTimer = setInterval(pollTasks, TASK_POLL_MS);
    return () => {
      clearInterval(rideTimer);
      clearInterval(guestTimer);
      clearInterval(taskTimer);
    };
  }, [enabled, eventId, poll, pollGuests, pollTasks]);

  useChangeAlerts<AlertRide>({
    items: rides,
    enabled: enabled && !!eventId,
    keyOf: (r) => r.ride_id,
    // `accepted_at` is part of the signature or the acceptance below would
    // never be seen to change: a ride sits at SCHEDULED either way.
    signatureOf: (r) =>
      `${r.status}|${r.override_status || "NONE"}|${r.driver_id || ""}|${r.accepted_at ? "y" : "n"}`,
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
        if (r.status === "PENDING_DISPATCH" && r.dispatch_mode === "MANUAL") {
          return {
            id: `ride:${r.ride_id}:needs-car`,
            title: "A ride booked by hand needs a car",
            body: `${when} · its car was taken off. Choose another under Transport → Rides.`,
            tone: "alert",
          };
        }
        if (r.status === "PENDING_DISPATCH") {
          return {
            id: `ride:${r.ride_id}:undispatched`,
            title: "A cab has no driver",
            body: `${when} · nobody free was found. Check the roster or assign by hand.`,
            tone: "alert",
          };
        }
        if (r.status === "CANCELLED") {
          // A request the sweep gave up on after 24 hours in the queue. Worth
          // separating, and worth the louder tone: nobody chose this, and it
          // is a guest who now has no car and is expecting one.
          if (wasStatus === "PENDING_DISPATCH" && r.cancelled_by === "SYSTEM") {
            return {
              id: `ride:${r.ride_id}:cancelled`,
              title: "A cab request expired unserved",
              body: `${when} · no car ever came free. They've been told — ring them if you can help.`,
              tone: "alert",
            };
          }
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

  // ---- nobody has said they are coming -------------------------------------
  // Deliberately NOT part of the watcher above. That one is edge-triggered on
  // a signature, and nothing about an unaccepted ride *changes* as it sits
  // there — the alert has to fire because time passed, which no diff can see.
  // So this runs on every poll and leans on the feed's own de-duplication: the
  // notice id carries the driver, so it is said once per assignment, and
  // handing the ride to somebody else can legitimately raise it again.
  //
  // No automatic reassignment, by decision: this puts it in front of a person.
  useEffect(() => {
    if (!enabled || !rides) return;
    rides.forEach((r) => {
      if (r.status !== "SCHEDULED" || !r.driver_id || r.accepted_at) return;
      if (!overdueUnaccepted(r)) return;
      push({
        id: `ride:${r.ride_id}:unaccepted:${r.driver_id}`,
        title: "A driver hasn't accepted their trip",
        body: `${formatRideTime(r.scheduled_time)} · they have it but haven't confirmed. Transport → Rides.`,
        tone: "alert",
      });
    });
    // `push` is stable and the rides array is replaced on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rides, enabled]);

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

  // Your work: newly yours, due today, or late. Time moves a task between
  // buckets without anybody touching the row, so the bucket is part of the
  // signature; the notice ids match nothing twice, so a minute-by-minute
  // poll rings each change once.
  const bucket = (t: AlertTask) => (isOpen(t) ? dueState(t) : "done");
  useChangeAlerts<AlertTask>({
    items: tasks,
    enabled: enabled && !!eventId && !!userId,
    keyOf: (t) => t.id,
    signatureOf: (t) => `${t.assignee_id || ""}|${t.assignee_role || ""}|${t.status}|${bucket(t)}`,
    describe: (t, previous) => {
      if (!isOpen(t) || !isMine(t, userId, role)) return null;
      const [wasAssignee, wasRole, , wasBucket] = previous ? previous.split("|") : [null, null, null, null];
      const becameMine =
        previous === null ? t.created_by !== userId : (t.assignee_id || "") !== wasAssignee || (t.assignee_role || "") !== wasRole;
      if (becameMine) {
        return { id: `task:${t.id}:mine:${t.assignee_id || t.assignee_role}`, title: "New task for you", body: t.title, tone: "info" };
      }
      const now = bucket(t);
      if (now !== wasBucket && now === "overdue") {
        return { id: `task:${t.id}:overdue:${t.due_at}`, title: "Overdue", body: t.title, tone: "alert" };
      }
      if (now !== wasBucket && now === "today") {
        return { id: `task:${t.id}:today:${t.due_at}`, title: "Due today", body: t.title, tone: "info" };
      }
      return null;
    },
    onNotice: push,
  });

  const guestsSig = useMemo(
    () =>
      guests
        ? guests
            .map((g) => `${g.id}:${g.rsvp_status ?? ""}:${g.rsvp_submitted_at ?? ""}:${g.rsvp_attending_count ?? ""}`)
            .sort()
            .join("|")
        : null,
    [guests]
  );

  return { rides, guestsSig };
}
