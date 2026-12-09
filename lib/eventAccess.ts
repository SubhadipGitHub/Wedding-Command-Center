// What a member of an event is allowed to do.
//
// The database is the real gate — every table is behind Row Level Security
// keyed on the caller's row in `event_members` (see the
// 20260911_events_auth_permissions migration). These helpers exist so the UI
// agrees with it: a viewer shouldn't be shown an "Add guest" button that the
// database is only going to refuse.

export type EventRole =
  | "owner"
  | "admin"
  | "editor"
  | "coordinator"
  | "guest_coordinator"
  | "fleet_coordinator"
  | "viewer";

/** The two halves of the deck a narrower coordinator is given. */
export type DeckArea = "stay" | "transport";

export type EventSummary = {
  id: string;
  name: string;
  slug: string | null;
  wedding_date: string | null;
  location: string | null;
  created_by: string | null;
  role: EventRole;
  member_count: number;
  created_at: string;
  /** The guest-facing cab-booking switch (`events.transport_booking_enabled`,
      migration 20260924). Optional because a database without that migration
      returns a row without it — and absent has to read as *on*, since booking
      worked before the switch existed. */
  transport_booking_enabled?: boolean;
};

export type EventMember = {
  user_id: string;
  email: string;
  display_name: string | null;
  role: EventRole;
  created_at: string;
  is_you: boolean;
};

export type EventInvitation = {
  id: string;
  event_id: string;
  email: string;
  role: Exclude<EventRole, "owner">;
  created_at: string;
  accepted_at: string | null;
};

/** Create, update and delete the wedding data. */
export function canWrite(role: EventRole | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

/** Add and edit cars, drivers, shifts and places, and plan and dispatch
    rides: everyone who may write, plus a fleet coordinator. Not deletes, and
    not the guest booking switch or window — those stay with canWrite.
    Mirrors can_write_transport() in migration 20261027. */
export function canWriteTransport(role: EventRole | null | undefined): boolean {
  return canWrite(role) || role === "fleet_coordinator";
}

/** Invite people, change their role, remove them. */
export function canAdmin(role: EventRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** See costs, payments, expenses and the files attached to them: the owner,
    admins and editors. Not the coordinators (all three kinds), whose role is
    helping run the day, and not a viewer (since 20261030).
    Mirrors can_see_money() in the database, which is the real gate: the money
    views, and the read policies on expenses, attachments and their files. */
export function canSeeMoney(role: EventRole | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

/** Delete one row. The owner and admins may delete anything; an editor only
    what they added themselves. A row from before creators were recorded has
    no `created_by`, so only the owner or an admin can delete it. Mirrors
    can_delete_row() in migration 20261010. */
export function canDeleteRow(
  role: EventRole | null | undefined,
  createdBy: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (canAdmin(role)) return true;
  return canWrite(role) && !!createdBy && !!userId && createdBy === userId;
}

/** Can see this half of the deck at all. A guests & rooms coordinator never
    sees transport, a fleet coordinator never sees hotels or rooms; everyone
    else sees both. Mirrors can_read_area() in migration 20261025, which keeps
    the other half's tables out of their reach in the database too. */
export function canSeeArea(role: EventRole | null | undefined, area: DeckArea): boolean {
  if (!role) return false;
  if (area === "transport") return role !== "guest_coordinator";
  return role !== "fleet_coordinator";
}

/** Read-only roles: they see, and change nothing anywhere. A fleet
    coordinator is not one — they run the Transport tab (20261027). */
export function isViewOnly(role: EventRole | null | undefined): boolean {
  return role === "viewer" || role === "coordinator" || role === "guest_coordinator";
}

/** The deck tabs a role is shown, or null for every tab. Only the two area
    coordinators are narrowed; the database keeps money and the other area
    from them, and this keeps the rest of the deck (vendors, tasks, the
    invitation, ceremonies) off their screen. Their first tab is where they
    land. */
export function tabsFor(role: EventRole | null | undefined): readonly string[] | null {
  if (role === "guest_coordinator") return ["guests", "rooms", "calendar", "profile", "help"];
  if (role === "fleet_coordinator") return ["transport", "profile", "help"];
  return null;
}

/** Rename or delete the event itself, and hand it to someone else. */
export function isOwner(role: EventRole | null | undefined): boolean {
  return role === "owner";
}

export const ROLE_LABELS: Record<EventRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  coordinator: "Coordinator",
  guest_coordinator: "Guests & rooms coordinator",
  fleet_coordinator: "Fleet coordinator",
  viewer: "Viewer",
};

export const ROLE_HELP: Record<EventRole, string> = {
  owner: "Everything, plus renaming or deleting this event and handing it to someone else.",
  admin: "Everything in the deck, and can invite people and change what they're allowed to do.",
  editor: "Can add, edit and delete guests, vendors, rooms and ceremonies. Can't manage people.",
  coordinator: "Sees the whole deck except money — guests, rooms, ceremonies, transport, tasks and vendors' contacts — to help run the day. Can tick off tasks given to them; can't change anything else or see costs.",
  guest_coordinator: "Sees guests, hotels and who's staying where. Nothing else in the deck, can't change anything, and sees no costs.",
  fleet_coordinator: "Adds and edits cars, drivers, shifts and places, and plans rides. Nothing else in the deck, can't delete anything, and sees no costs.",
  viewer: "Can see everything in this event except money, and change nothing.",
};

/** The roles someone can be invited as, or moved to. Owner is not one of them. */
export const ASSIGNABLE_ROLES: Exclude<EventRole, "owner">[] = [
  "admin",
  "editor",
  "coordinator",
  "guest_coordinator",
  "fleet_coordinator",
  "viewer",
];

/**
 * Postgres speaks in error codes and policy names; this turns the two the user
 * can actually cause into something they can act on.
 */
export function describeAccessError(message: string, role: EventRole | null): string {
  const m = (message || "").toLowerCase();
  if (m.includes("row-level security") || m.includes("row level security") || m.includes("violates policy")) {
    return isViewOnly(role)
      ? "You have view-only access to this event — ask an admin to give you edit access."
      : "That change was refused by the event's permissions.";
  }
  if (m.includes("permission denied")) {
    return "Your account can't reach that. If you were just invited, sign out and back in.";
  }
  return message;
}
