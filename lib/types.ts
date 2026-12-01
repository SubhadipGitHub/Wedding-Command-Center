// The row shapes the deck loads out of Supabase, and the small vocabularies
// that come with them.
//
// These lived inside app/page.tsx until the Overview needed the same counting
// rules as the Guests tab. Splitting the counting into lib/guests.ts and
// lib/insights.ts meant the types had to sit somewhere both could import
// without pointing back at a component — so they moved here rather than being
// declared twice. Shapes are unchanged from the declarations they replace.
//
// Transport rows live in lib/transport.ts and the event/permission rows in
// lib/eventAccess.ts; this file is the core planning data only.

export type Hotel = {
  id: string;
  name: string;
  location: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  // Where the pin goes on Rooms → Map (migration 20261009). Both or neither.
  // Optional because a database without the migration doesn't return them.
  lat?: number | null;
  lng?: number | null;
};

export type Vendor = {
  id: string;
  name: string;
  category: "accommodation" | "food" | "venue" | "photography" | "decor" | "transport" | "other";
  platform: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  booking_link: string | null;
  notes: string | null;
  total_cost: number | null;
  amount_paid: number;
  // Who added the row (migration 20261010) — decides whether an editor may
  // delete it. Null on rows from before it was recorded, and absent on a
  // database without the migration.
  created_by?: string | null;
};

export type TimelineEvent = {
  event_id: string;
  name: string;
  event_date: string | null;
  notes: string | null;
  // Added by the event-details migration. A child event points at its umbrella
  // event; guests are only ever invited to children (the leaves).
  parent_event_id: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  start_time: string | null;
  end_time: string | null;
  dress_code: string | null;
  guest_note: string | null;
  sort_order: number | null;
  // A link to a hosted photo. Blank is fine — the guest page draws the
  // ceremony's own illustration instead.
  hero_image_url: string | null;  // Rituals (migration 20261017): which template a ceremony came from, whose
  // side it belongs to, and whether it is family-only. Optional because a
  // database without the migration doesn't return them.
  ritual_template_id?: string | null;
  side?: "bride" | "groom" | "both" | null;
  is_private?: boolean;
};

// One saved invite message. Several may exist; exactly one is active (a
// partial unique index in the database enforces that), and the active one is
// what the Guests tab sends.
export type MessageTemplate = {
  id: string;
  name: string;
  body: string;
  video_url: string | null;
  is_active: boolean;
};

export type RoomBooking = {
  id: string;
  hotel_id: string;
  vendor_id: string | null;
  start_date: string;
  end_date: string;
  rooms_booked: number;
  booking_confirmation: string | null;
  payment_status: "pending" | "partial" | "paid";
  notes: string | null;
  total_cost: number | null;
  amount_paid: number;
  room_capacity: number | null;
  // Kids (2 and under) a room takes by default; null = no limit
  // (migration 20261013). Shown against what's assigned, never refused.
  max_kids?: number | null;
  // Filled in by the deck from room_booking_nights / room_slot_capacity, not
  // columns of room_bookings. A night missing from night_rooms has every
  // room; a room with no room_caps entry has the booking's own capacity.
  night_rooms?: Record<string, number>;
  room_caps?: RoomCap[];
  // Who added the row (migration 20261010) — decides whether an editor may
  // delete it. Null on rows from before it was recorded, and absent on a
  // database without the migration.
  created_by?: string | null;
};

// One room of a booking with a capacity of its own, for the whole stay
// (night null) or one night. A night entry beats a whole-stay one, which
// beats the booking's room_capacity / max_kids.
export type RoomCap = {
  id?: string;
  slot_number: number;
  night: string | null;
  max_adults: number;
  max_kids: number | null;
};

// A booking's rooms on one night, where it differs from rooms_booked.
export type RoomNightRow = { id?: string; booking_id: string; night: string; rooms_available: number };
export type RoomCapRow = RoomCap & { booking_id: string };

// Where a guest is in the invitation cycle. `draft` is ours alone — it means
// nobody has sent them their link yet, and sending it is what ends it. The
// other three are the reply cycle, and rsvp_submit() in the database only ever
// writes the last two.
export const RSVP_STATUSES = ["draft", "pending", "confirmed", "declined"] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];
// A status the guest has already been carried past — sending their link again
// must not undo a reply, and must not restate a pending they're already in.
export const RSVP_SENT_STATUSES: readonly string[] = ["pending", "confirmed", "declined"];

export type Guest = {
  id: string;
  name: string;
  contact: string | null;
  invited_count: number | null;
  side: string | null;
  category: string | null;
  // Set by us when the guest is created: only out-of-station guests are
  // offered accommodation on their RSVP page.
  out_of_station: boolean | null;
  events_invited: string[] | null;
  rsvp_status: RsvpStatus | null;
  accommodation_needed: boolean | null;
  plate_preference: string | null;
  party_id: string | null;
  // Guest-facing RSVP portal (/rsvp/<rsvp_token>) — the guest fills these in
  // themselves; rsvp_token is their personal, unguessable link.
  rsvp_token: string | null;
  rsvp_attending_count: number | null;
  arrival_date: string | null;
  departure_date: string | null;
  rsvp_message: string | null;
  rsvp_submitted_at: string | null;
  // Chasing replies (migration 20260930). Optional because a database without
  // the migration simply doesn't return them. invite_sent_at is stamped the
  // first time the link goes out on WhatsApp; the other two by each reminder.
  invite_sent_at?: string | null;
  last_reminded_at?: string | null;
  reminder_count?: number | null;
  // Kids aged 2 and under in this invitation (migration 20261012). Recorded
  // and shown, never counted: invited_count is the adults, and it alone
  // drives seats, plates, beds and rooms.
  invited_kids?: number | null;
  // A different head count for one ceremony, keyed by its slug: fewer at
  // the haldi than at the wedding, say. A ceremony not in here uses
  // invited_count / invited_kids. adults never exceeds invited_count.
  event_counts?: Record<string, EventCount> | null;
  // Who added the row (migration 20261010) — decides whether an editor may
  // delete it. Null on rows from before it was recorded, and absent on a
  // database without the migration.
  created_by?: string | null;
};

export type EventCount = { adults: number; kids: number };

export type Party = {
  id: string;
  name: string;
  head_of_party_guest_id: string | null;
  notes: string | null;
};

export type Assignment = {
  id: string;
  room_booking_id: string;
  guest_id: string | null;
  party_id: string | null;
  slot_number: number | null;
  assignment_date: string | null; // null = every night in the booking's range ("whole stay")
  room_label: string | null;
  notes: string | null;
  // How many people of the party this room holds. A party larger than one
  // room's capacity spans several rooms, each with its own share. null on
  // rows written before rooms had a capacity — those held a whole party.
  headcount: number | null;
  // A room held for the bride or the groom (migration 20261003): no guest, no
  // party, one bed. Optional because a database without it doesn't return it.
  reserved_for?: "bride" | "groom" | null;
  // Kids aged 2 and under sleeping in this room on top of `headcount`
  // (migration 20261012). They take no bed; a room may still limit them.
  kids?: number | null;
};

export const EVENTS = ["sangeet", "haldi", "wedding", "reception"] as const;

// Beds per room when a booking doesn't say otherwise.
export const DEFAULT_ROOM_CAPACITY = 3;

export const VENDOR_CATEGORIES = ["accommodation", "food", "venue", "photography", "decor", "transport", "other"] as const;

// The four guest categories. The RSVP page draws a matching illustration for
// each, so this list and CategoryArt in app/rsvp/[token] move together.
export const GUEST_CATEGORIES = ["family", "friends", "colleagues", "others"] as const;

// ---- the invitation (migration 20260927) ---------------------------------
// What a guest reads before they reply. The wedding-level fields live on
// `events`; the gallery and quiz are their own event-scoped tables.

export type GuestCategory = (typeof GUEST_CATEGORIES)[number];

export type InvitationSettings = {
  couple_names: string | null;
  invite_date_line: string | null;
  invite_tagline: string | null;
  hero_image_url: string | null;
  // A different hero per guest category; any key left out uses the one above.
  hero_image_by_category: Partial<Record<GuestCategory, string>>;
  music_url: string | null;
  music_title: string | null;
  invite_gate_enabled: boolean;
};

// One person a guest can ring from their invitation (migration 20261005).
// `cabs` marks who the Travel & cab tab offers.
export type InviteContact = {
  name: string;
  phone: string;
  whatsapp: boolean;
  cabs: boolean;
};

// What a guest can do from their invitation (migrations 20261004–20261006): who to call, whether replies are still open, and the cab
// call-out's wording. The cab switch itself is `transport_booking_enabled`,
// read from my_events.
export type GuestCallOutSettings = {
  invite_contacts: InviteContact[];
  transport_guest_note: string | null;
  rsvp_open: boolean;
  rsvp_reply_by: string | null;
  // Migration 20261006: the headcount ceiling, and when guests may stay
  // (either end null means no limit that side).
  rsvp_max_party: number;
  stay_window_start: string | null;
  stay_window_end: string | null;
  // Migration 20261024: the line a guest who declined sees on the locked
  // invitation, above their ceremonies. Null wording = DEFAULT_DECLINED_NOTE.
  declined_note_enabled: boolean;
  declined_note: string | null;
};

/** What a guest who declined reads on the locked invitation, unless the family wrote their own. */
export const DEFAULT_DECLINED_NOTE =
  "We're sorry you can't make it, and we'll miss you. These details are here in case your plans change — if they do, just give us a call.";
export const DECLINED_NOTE_MAX = 300;

export type GalleryItem = {
  id: string;
  event_id: string;
  image_url: string;
  caption: string | null;
  sort_order: number;
};

export type QuizKind = "trivia" | "poll";

export type QuizQuestion = {
  id: string;
  event_id: string;
  kind: QuizKind;
  prompt: string;
  options: string[];
  // The right option for trivia; always null for a poll.
  correct_index: number | null;
  sort_order: number;
  active: boolean;
};

export type QuizAnswerRow = {
  guest_id: string;
  question_id: string;
  choice: number;
  answered_at: string;
};

// ---- rituals and tasks (migrations 20261017 / 20261018) --------------------

export const RELIGIONS = ["hindu", "muslim", "christian", "sikh", "other"] as const;
export type Religion = (typeof RELIGIONS)[number];

export type RitualTradition = {
  id: string;
  religion: Religion;
  region: string | null;
  name: string;
  description: string | null;
  sort_order: number;
  active: boolean;
};

export type RitualTemplate = {
  id: string;
  tradition_id: string;
  slug: string;
  name: string;
  description: string | null;
  day_offset: number;
  default_start: string | null;
  duration_min: number | null;
  side: "bride" | "groom" | "both";
  is_private: boolean;
  dress_code_hint: string | null;
  sort_order: number;
  active: boolean;
  /** Other names families use ("Haldi" for Gaye Holud); migration 20261021. */
  aliases?: string[];
};

export type TaskRole = "owner" | "admin" | "editor" | "coordinator";
export const TASK_ROLES: TaskRole[] = ["owner", "admin", "editor", "coordinator"];
export type TaskStatus = "todo" | "doing" | "done" | "skipped";
export type TaskPriority = "low" | "normal" | "high" | "urgent";
export const TASK_PRIORITIES: TaskPriority[] = ["low", "normal", "high", "urgent"];

export type TaskTemplate = {
  id: string;
  tradition_id: string;
  ritual_template_id: string | null;
  title: string;
  description: string | null;
  category: string;
  due_offset_days: number;
  default_role: TaskRole;
  priority: TaskPriority;
  checklist: (string | { text: string })[];
  sort_order: number;
  active: boolean;
};

export type ChecklistItem = { text: string; done: boolean };

export type Task = {
  id: string;
  event_id: string;
  ceremony_id: string | null;
  template_id: string | null;
  auto_key: string | null;
  title: string;
  notes: string | null;
  category: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_at: string | null;
  assignee_id: string | null;
  assignee_role: TaskRole | null;
  checklist: ChecklistItem[];
  vendor_id: string | null;
  auto: boolean;
  done_at: string | null;
  done_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
