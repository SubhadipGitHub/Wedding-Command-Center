// What a member of an event is allowed to do.
//
// The database is the real gate — every table is behind Row Level Security
// keyed on the caller's row in `event_members` (see the
// 20260911_events_auth_permissions migration). These helpers exist so the UI
// agrees with it: a viewer shouldn't be shown an "Add guest" button that the
// database is only going to refuse.

export type EventRole = "owner" | "admin" | "editor" | "viewer";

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

/** Rename or delete the event itself, and hand it to someone else. */
export function isOwner(role: EventRole | null | undefined): boolean {
  return role === "owner";
}

export const ROLE_LABELS: Record<EventRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

export const ROLE_HELP: Record<EventRole, string> = {
  owner: "Everything, plus renaming or deleting this event and handing it to someone else.",
  admin: "Everything in the deck, and can invite people and change what they're allowed to do.",
  editor: "Can add, edit and delete guests, vendors, rooms and ceremonies. Can't manage people.",
  viewer: "Can see everything in this event, and change nothing.",
};

/** The roles someone can be invited as, or moved to. Owner is not one of them. */
export const ASSIGNABLE_ROLES: Exclude<EventRole, "owner">[] = ["admin", "editor", "viewer"];

/**
 * Postgres speaks in error codes and policy names; this turns the two the user
 * can actually cause into something they can act on.
 */
export function describeAccessError(message: string, role: EventRole | null): string {
  const m = (message || "").toLowerCase();
  if (m.includes("row-level security") || m.includes("row level security") || m.includes("violates policy")) {
    return role === "viewer"
      ? "You have view-only access to this event — ask an admin to give you edit access."
      : "That change was refused by the event's permissions.";
  }
  if (m.includes("permission denied")) {
    return "Your account can't reach that. If you were just invited, sign out and back in.";
  }
  return message;
}
