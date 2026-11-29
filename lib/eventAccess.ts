// What a member of an event is allowed to do.
//
// The database is the real gate — every table is behind Row Level Security
// keyed on the caller's row in `event_members` (see the
// 20260911_events_auth_permissions migration). These helpers exist so the UI
// agrees with it: a viewer shouldn't be shown an "Add guest" button that the
// database is only going to refuse.

export type EventRole = "owner" | "admin" | "editor" | "coordinator" | "viewer";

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

/** Invite people, change their role, remove them. */
export function canAdmin(role: EventRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** See costs, payments, expenses and the files attached to them. Everyone
    but a coordinator, whose role is helping run the day, not the budget.
    The expenses and attachments tables enforce this in RLS
    (can_see_money, migration 20261011); the cost columns on vendors,
    bookings and cars are hidden by the deck. */
export function canSeeMoney(role: EventRole | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "editor" || role === "viewer";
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

/** Rename or delete the event itself, and hand it to someone else. */
export function isOwner(role: EventRole | null | undefined): boolean {
  return role === "owner";
}

export const ROLE_LABELS: Record<EventRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  coordinator: "Coordinator",
  viewer: "Viewer",
};

export const ROLE_HELP: Record<EventRole, string> = {
  owner: "Everything, plus renaming or deleting this event and handing it to someone else.",
  admin: "Everything in the deck, and can invite people and change what they're allowed to do.",
  editor: "Can add, edit and delete guests, vendors, rooms and ceremonies. Can't manage people.",
  coordinator: "Sees guests, rooms, ceremonies and transport to help coordinate. Can't change anything or see costs.",
  viewer: "Can see everything in this event, and change nothing.",
};

/** The roles someone can be invited as, or moved to. Owner is not one of them. */
export const ASSIGNABLE_ROLES: Exclude<EventRole, "owner">[] = ["admin", "editor", "coordinator", "viewer"];

/**
 * Postgres speaks in error codes and policy names; this turns the two the user
 * can actually cause into something they can act on.
 */
export function describeAccessError(message: string, role: EventRole | null): string {
  const m = (message || "").toLowerCase();
  if (m.includes("row-level security") || m.includes("row level security") || m.includes("violates policy")) {
    return role === "viewer" || role === "coordinator"
      ? "You have view-only access to this event — ask an admin to give you edit access."
      : "That change was refused by the event's permissions.";
  }
  if (m.includes("permission denied")) {
    return "Your account can't reach that. If you were just invited, sign out and back in.";
  }
  return message;
}
