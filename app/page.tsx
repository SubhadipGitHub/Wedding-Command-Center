"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { card, input, btn, btnGhost, th, td } from "../lib/ui";
import {
  derivePaymentStatus,
  filterRows,
  formatINR,
  normalizePlate,
  PLATE_OPTIONS,
  paymentBg,
  paymentFg,
  toWhatsAppDigits,
  whatsappUrl,
} from "../lib/format";
import {
  DropdownMenu,
  Modal,
  NoMatches,
  Pager,
  SearchInput,
  SectionHeader,
  usePagedList,
} from "./components/ui";
import TransportTab from "./components/TransportTab";
import {
  NotificationBell,
  useAudioUnlock,
  useNotificationFeed,
  type PushBinding,
} from "./components/Notifications";
import { useDeckAlerts } from "./components/useDeckAlerts";
import { InstallPrompt } from "./components/InstallPrompt";
import { oneOf, useStickyState } from "../lib/sticky";
import { downloadCSV } from "../lib/csv";
import {
  insertPayloads,
  readChoice,
  readEventList,
  readMoney,
  readText,
  readWholeNumber,
  readYesNo,
  TEMPLATE_EXAMPLE_NAME,
  type ImportContext,
  type ImportField,
  type ImportPlan,
} from "../lib/bulkImport";
import { BulkUploadModal, type BulkUploadResult } from "./components/BulkUploadModal";
import { ContactImportModal } from "./components/ContactImportModal";
import AuthScreen from "./AuthScreen";
import PasswordField from "./PasswordField";
import ThemeToggle from "./ThemeToggle";
import CollapsibleSection from "./CollapsibleSection";
import EventPicker from "./EventPicker";
import MembersPanel from "./MembersPanel";
import {
  EventRole,
  EventSummary,
  ROLE_LABELS,
  canWrite,
  describeAccessError,
} from "../lib/eventAccess";
import {
  checkPassword,
  clearWeakPassword,
  describeWeakPassword,
  describeWeakPasswordInUse,
  takeWeakPassword,
  weakPasswordReasons,
} from "../lib/passwordPolicy";
import {
  LayoutDashboard,
  CalendarDays,
  BedDouble,
  Users,
  Store,
  LogOut,
  Pencil,
  UserPlus,
  X,
  Trash2,
  ExternalLink,
  Plus,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Info,
  Clock3,
  HeartHandshake,
  Mail,
  Sparkles,
  ListChecks,
  MessageCircle,
  Video,
  IndianRupee,
  Users2,
  MoreVertical,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DoorClosed,
  DoorOpen,
  Crown,
  MapPin,
  Map as MapIcon,
  Navigation,
  Grid3x3,
  List as ListIcon,
  Hotel as HotelIcon,
  Building2,
  Utensils,
  Camera,
  Truck,
  Landmark,
  Palette,
  Phone,
  Copy,
  Link2,
  Hash,
  CalendarRange,
  UserCircle,
  Save,
  Search,
  BadgeCheck,
  HelpCircle,
  Share2,
  ChevronsUpDown,
  Eye,
  Lock,
  ShieldAlert,
  Car,
  Smartphone,
  UploadCloud,
  Filter,
} from "lucide-react";

type Hotel = { id: string; name: string; location: string | null; contact_name: string | null; contact_phone: string | null };
type Vendor = {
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
};
type TimelineEvent = {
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
  hero_image_url: string | null;
};
// One saved invite message. Several may exist; exactly one is active (a
// partial unique index in the database enforces that), and the active one is
// what the Guests tab sends.
type MessageTemplate = {
  id: string;
  name: string;
  body: string;
  video_url: string | null;
  is_active: boolean;
};

type RoomBooking = {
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
};
type Guest = {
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
};
type Party = {
  id: string;
  name: string;
  head_of_party_guest_id: string | null;
  notes: string | null;
};
type Assignment = {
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
};

const EVENTS = ["sangeet", "haldi", "wedding", "reception"] as const;

// Beds per room when a booking doesn't say otherwise.
const DEFAULT_ROOM_CAPACITY = 3;
const VENDOR_CATEGORIES = ["accommodation", "food", "venue", "photography", "decor", "transport", "other"] as const;
// The four guest categories. The RSVP page draws a matching illustration for
// each, so this list and CategoryArt in app/rsvp/[token] move together.
const GUEST_CATEGORIES = ["family", "friends", "colleagues", "others"] as const;

// Where a guest is in the invitation cycle. `draft` is ours alone — it means
// nobody has sent them their link yet, and sending it is what ends it. The
// other three are the reply cycle, and rsvp_submit() in the database only ever
// writes the last two.
const RSVP_STATUSES = ["draft", "pending", "confirmed", "declined"] as const;
type RsvpStatus = (typeof RSVP_STATUSES)[number];
// A status the guest has already been carried past — sending their link again
// must not undo a reply, and must not restate a pending they're already in.
const RSVP_SENT_STATUSES: readonly string[] = ["pending", "confirmed", "declined"];
// One pill colour per status. Draft is the quiet one on purpose: it is the
// absence of an invitation, not the absence of a reply, so it shouldn't sit in
// the table looking as urgent as a guest who hasn't got back to us.
const RSVP_TONES: Record<string, { bg: string; fg: string }> = {
  draft: { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" },
  pending: { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" },
  confirmed: { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
  declined: { bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" },
};
// What one Guests tile narrows the table to when it's clicked. The four RSVP
// ones are the invitation funnel; the room-* ones are the accommodation
// funnel that hangs off the confirmed guests.
type GuestFocus =
  | "draft"
  | "pending"
  | "confirmed"
  | "declined"
  | "room-needed"
  | "room-placed"
  | "room-pending"
  | "room-unknown"
  | "room-forecast"
  | `meal-${string}`;

// The plate buckets the Guests tab counts, in the order they're shown. The
// four the RSVP page offers, plus the two a free-text field makes unavoidable:
// something nobody has a bucket for, and nobody having said at all.
const PLATE_BUCKETS: readonly string[] = [...PLATE_OPTIONS, "other", "not said"];
// What a row's plate_preference counts as. Anything outside the four known
// answers is "other" so the caterer's total still adds up; the tile's tooltip
// lists what those actually said.
function plateBucket(raw: string | null | undefined): string {
  const v = normalizePlate(raw);
  if (!v) return "not said";
  return (PLATE_OPTIONS as readonly string[]).includes(v) ? v : "other";
}

// What the line above the table says a focused list is showing.
const GUEST_FOCUS_LABELS: Record<string, string> = {
  draft: "invitation not sent yet",
  pending: "waiting on their reply",
  confirmed: "confirmed",
  declined: "declined",
  "room-needed": "confirmed and asked for a room",
  "room-placed": "confirmed, asked for a room, and has one",
  "room-pending": "confirmed, asked for a room, still without one",
  "room-unknown": "confirmed, travelling in, stay not answered",
  "room-forecast": "asked for a room but hasn't replied yet",
};
// The meal buckets share one label shape, so they're described rather than
// listed — GUEST_FOCUS_LABELS stays the place to look for the rest.
function guestFocusLabel(focus: GuestFocus): string {
  if (focus.startsWith("meal-")) {
    const bucket = focus.slice("meal-".length);
    return bucket === "not said" ? "confirmed, no meal preference recorded" : `confirmed, eating ${bucket}`;
  }
  return GUEST_FOCUS_LABELS[focus] || focus;
}

// A row written before this column had a vocabulary can still be null. The
// database backfilled those to draft; read them the same way here so a stale
// tab and a fresh one agree.
const rsvpStatus = (g: { rsvp_status: string | null }): string => g.rsvp_status || "draft";
// Guest rows counted as what they are: one invitation, however many people it
// brings. The tiles above the guest list read "84 people across 31 invitations".
const invitationsWord = (n: number): string => `${n} invitation${n === 1 ? "" : "s"}`;

const VENDOR_CATEGORY_LABELS: Record<string, string> = {
  accommodation: "Accommodation",
  food: "Catering",
  venue: "Wedding hall / venue",
  photography: "Photography",
  decor: "Decor",
  transport: "Transport",
  other: "Other",
};

// One icon per vendor category, so a row reads at a glance without parsing
// the label — reused in the vendors table, the vendor form, and the Overview
// payments breakdown.
const VENDOR_CATEGORY_ICONS: Record<string, React.ComponentType<{ size?: number; color?: string }>> = {
  accommodation: HotelIcon,
  food: Utensils,
  venue: Landmark,
  photography: Camera,
  decor: Palette,
  transport: Truck,
  other: Building2,
};

// ---- bulk upload: what a template column means ----
//
// One entry per column in the downloadable CSV. `header` is what the reader
// sees in their spreadsheet, `column` is where it lands, and `accepts` is the
// line shown under "What each column accepts" in the upload dialog — so the
// template, the guide and the validation can never drift apart.
//
// Name is the identifier in both templates: a name already on the list is an
// update of that row, a new one is added. A blank cell is left alone on an
// update and takes `insertDefault` on a new row, which is why a sheet with
// nothing but Name and Phone is a phone-number update rather than a wipe.

const GUEST_IMPORT_FIELDS: ImportField[] = [
  {
    header: "Name",
    column: "name",
    required: true,
    accepts: "Their name. This is what rows are matched on — a name already on the guest list is updated, not added again.",
    example: TEMPLATE_EXAMPLE_NAME,
    parse: readText,
  },
  {
    header: "Phone",
    column: "contact",
    aliases: ["contact"],
    accepts: "Phone number with the country code — it's what the WhatsApp shortcuts dial.",
    example: "+919836000000",
    parse: readText,
  },
  {
    header: "Side",
    column: "side",
    accepts: "bride or groom.",
    example: "bride",
    parse: readChoice(
      [
        { value: "bride", label: "bride's side" },
        { value: "groom", label: "groom's side" },
      ],
      "side"
    ),
  },
  {
    header: "Category",
    column: "category",
    accepts: `${GUEST_CATEGORIES.join(", ")} — it picks the illustration on their RSVP page.`,
    example: "family",
    parse: readChoice(
      GUEST_CATEGORIES.map((c) => ({ value: c as string, label: c as string })),
      "category"
    ),
  },
  {
    header: "Invited count",
    column: "invited_count",
    aliases: ["Invited"],
    accepts: "How many seats to set aside — 1 or more. Rooms and plate counts are sized from this. New guests default to 1.",
    example: "2",
    insertDefault: () => 1,
    parse: readWholeNumber("Invited count", 1),
  },
  {
    header: "RSVP status",
    column: "rsvp_status",
    aliases: ["RSVP"],
    accepts:
      "draft, pending, confirmed or declined. Draft means their link hasn't been sent yet, and is what a new guest starts as. Their own reply through the invitation link overwrites whatever you set here.",
    example: "draft",
    insertDefault: () => "draft",
    parse: readChoice(
      RSVP_STATUSES.map((s) => ({ value: s as string, label: s as string })),
      "RSVP status"
    ),
  },
  {
    header: "Events invited",
    column: "events_invited",
    aliases: ["Events"],
    accepts:
      "Ceremonies separated by semicolons — “haldi; wedding”. Write all for every ceremony, or none for a guest who isn't invited to any yet. New guests default to all.",
    example: "sangeet; wedding",
    insertDefault: (ctx) => ctx.eventOptions.map((o) => o.value),
    parse: readEventList,
  },
  {
    header: "Out of station",
    column: "out_of_station",
    accepts: "yes if they're travelling in. Only those guests are offered a room on their RSVP page. New guests default to no.",
    example: "yes",
    insertDefault: () => false,
    parse: readYesNo("Out of station"),
  },
  {
    header: "Accommodation needed",
    column: "accommodation_needed",
    accepts: "yes, no, or unknown until they tell you. Their own RSVP fills this in when they ask for a room.",
    example: "unknown",
    parse: readYesNo("Accommodation needed", true),
  },
  {
    header: "Plate preference",
    column: "plate_preference",
    accepts: "veg, non-veg, jain — whatever the caterer needs to know.",
    example: "veg",
    parse: readText,
  },
];

const VENDOR_IMPORT_FIELDS: ImportField[] = [
  {
    header: "Name",
    column: "name",
    required: true,
    accepts:
      "Name it the way you'd recognise it on a bank statement. This is what rows are matched on — a vendor already on the list is updated, not added again.",
    example: TEMPLATE_EXAMPLE_NAME,
    parse: readText,
  },
  {
    header: "Category",
    column: "category",
    accepts: `${VENDOR_CATEGORIES.join(", ")}. Only accommodation vendors can be linked to a room booking. New vendors default to other.`,
    example: "venue",
    insertDefault: () => "other",
    parse: readChoice(
      VENDOR_CATEGORIES.map((c) => ({ value: c as string, label: VENDOR_CATEGORY_LABELS[c] })),
      "category"
    ),
  },
  {
    header: "Platform",
    column: "platform",
    accepts: "Where the booking was made — Airbnb, Booking.com, or direct with the vendor.",
    example: "direct",
    parse: readText,
  },
  {
    header: "Contact name",
    column: "contact_name",
    accepts: "The person you deal with there.",
    example: "Mr. Sen",
    parse: readText,
  },
  {
    header: "Contact phone",
    column: "contact_phone",
    accepts: "Phone number with the country code.",
    example: "+919836000000",
    parse: readText,
  },
  {
    header: "Booking link",
    column: "booking_link",
    accepts: "The URL that shows this booking's live status. It's carried across to any room booking linked to this vendor.",
    example: "https://example.com/booking/123",
    parse: readText,
  },
  {
    header: "Total cost",
    column: "total_cost",
    accepts: "In ₹. A ₹ sign and commas are fine — “₹1,20,000” reads as 120000.",
    example: "120000",
    parse: readMoney("Total cost"),
  },
  {
    header: "Amount paid",
    column: "amount_paid",
    accepts: "In ₹, and only what has actually been paid — anything short of the total shows amber across the deck. New vendors default to 0.",
    example: "40000",
    insertDefault: () => 0,
    parse: readMoney("Amount paid"),
  },
  {
    header: "Notes",
    column: "notes",
    accepts: "Deposit terms, cancellation window, anything worth remembering.",
    example: "50% advance paid, balance on the day",
    parse: readText,
  },
];

// Matched rows are updated a few at a time — enough to keep a 200-row file
// quick without opening 200 connections at once.
const IMPORT_UPDATE_BATCH = 5;

const NAV_ITEMS = [
  {
    key: "overview" as const,
    label: "Overview",
    icon: LayoutDashboard,
    help: "Demand vs. supply at a glance — who needs a room, and whether you have one for them.",
  },
  {
    key: "calendar" as const,
    label: "Calendar",
    icon: CalendarDays,
    help: "Every booking's date range, laid out night by night across the wedding window.",
  },
  {
    key: "rooms" as const,
    label: "Rooms",
    icon: BedDouble,
    help: "A map of every booked room and who's staying in it. Costs, confirmations and hotel addresses live under Vendors.",
  },
  {
    key: "events" as const,
    label: "Events",
    icon: CalendarRange,
    help: "The ceremonies, their venues, dates and times. Everything here is what guests see on their invitation link, so an edit reaches them immediately.",
  },
  {
    key: "guests" as const,
    label: "Guests",
    icon: Users,
    help: "RSVP status, invited events, accommodation needs, and room assignments per guest.",
  },
  {
    key: "vendors" as const,
    label: "Vendors",
    icon: Store,
    help: "Vendors, accommodation bookings and their costs, plus every hotel address and map link.",
  },
  {
    key: "transport" as const,
    label: "Transport",
    icon: Car,
    help: "Cabs, drivers and the live map. Guests book their own airport or station pickup from their invitation, and the nearest free driver is assigned automatically.",
  },
  {
    key: "sharing" as const,
    label: "Sharing",
    icon: Share2,
    help: "Who else can open this event, and whether they can change it or only look. Everything in this event is shared with them; your other events are not.",
  },
  {
    key: "profile" as const,
    label: "Profile",
    icon: UserCircle,
    help: "Your account, your Gravatar, and what you're signed in as.",
  },
];

function addDaysISO(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function dateRangeISO(startISO: string, endISO: string) {
  const out: string[] = [];
  let cur = startISO;
  let guard = 0;
  while (cur <= endISO && guard < 60) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    guard++;
  }
  return out;
}





// Fills a saved template for one guest. A template written for a video is
// still usable without one: a line that holds nothing but {{video}} is dropped
// rather than left as a blank gap in the message.
function renderTemplate(body: string, vars: { name: string; rsvp_link: string; video: string }) {
  const lines = body.split("\n").filter((line) => !(line.trim() === "{{video}}" && !vars.video));
  return lines
    .join("\n")
    .replace(/\{\{name\}\}/g, vars.name)
    .replace(/\{\{rsvp_link\}\}/g, vars.rsvp_link)
    .replace(/\{\{video\}\}/g, vars.video);
}

// ---- tiny dependency-free MD5, used only to seed Gravatar's identicon
// service (avatars derived from name/phone, no email or npm package needed).
function md5(input: string): string {
  function rotl(x: number, c: number) {
    return (x << c) | (x >>> (32 - c));
  }
  function toHex(n: number) {
    let s = "";
    for (let i = 0; i < 4; i++) {
      s += ((n >> (i * 8)) & 0xff).toString(16).padStart(2, "0");
    }
    return s;
  }
  const K = new Array(64).fill(0).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const bytes: number[] = [];
  const utf8 = unescape(encodeURIComponent(input));
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i) & 0xff);
  const origLenBits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push((origLenBits / Math.pow(2, i * 8)) & 0xff);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let chunkStart = 0; chunkStart < bytes.length; chunkStart += 64) {
    const M = new Array(16).fill(0);
    for (let j = 0; j < 16; j++) {
      M[j] =
        (bytes[chunkStart + j * 4] |
          (bytes[chunkStart + j * 4 + 1] << 8) |
          (bytes[chunkStart + j * 4 + 2] << 16) |
          (bytes[chunkStart + j * 4 + 3] << 24)) >>>
        0;
    }
    let [A, B, C, D] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let F = 0, g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotl(F, S[i])) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  return [a0, b0, c0, d0]
    .map((n) => {
      // little-endian byte order per word
      let s = "";
      for (let i = 0; i < 4; i++) s += ((n >> (i * 8)) & 0xff).toString(16).padStart(2, "0");
      return s;
    })
    .join("");
}

// Gravatar identicon seeded by name+phone (no email needed) — d=identicon
// picks the abstract-geometric style, f=y forces it even if the hash happens
// to collide with a real Gravatar account.
function gravatarIdenticonUrl(seed: string, size = 40) {
  const hash = md5(seed.trim().toLowerCase() || "wedding-command-deck");
  return `https://www.gravatar.com/avatar/${hash}?d=identicon&f=y&s=${size * 2}`;
}

// Real Gravatar for a signed-in account's email address (d=retro gives a
// generated avatar when the address has no Gravatar of its own).
function gravatarEmailUrl(email: string, size = 96) {
  const hash = md5((email || "").trim().toLowerCase());
  return `https://www.gravatar.com/avatar/${hash}?d=retro&s=${size * 2}`;
}

// A hotel/vendor "location" is free text — sometimes already a map URL that
// someone pasted, more often an address. Either way this turns it into
// something clickable.
function mapsUrl(location: string) {
  const t = location.trim();
  if (/^https?:\/\//i.test(t)) return t;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t)}`;
}


function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Deterministic pastel-on-dark color per name, so the initials fallback (and
// the ring behind the Gravatar identicon) is always legible and distinct.
const AVATAR_PALETTE = ["#8c1c1c", "#6b1515", "#b8902e", "#1e6b1e", "#2e5c8a", "#7a3f8c", "#8a6100", "#4a5a8c"];
function avatarColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}

// Shared inline styles now live in lib/ui.ts so the sign-in screen and the
// sharing panel can use them too — see the import at the top of this file.

type BulkColumnConfig = {
  key: string;
  label: string;
  type: "select" | "text" | "multiselect";
  options?: { value: string; label: string }[];
};

function BulkEditBar({
  count,
  columns,
  column,
  setColumn,
  value,
  setValue,
  confirming,
  setConfirming,
  saving,
  onApply,
  onClear,
  enabled = true,
}: {
  count: number;
  columns: BulkColumnConfig[];
  column: string;
  setColumn: (c: string) => void;
  value: string;
  setValue: (v: string) => void;
  confirming: boolean;
  setConfirming: (b: boolean) => void;
  saving: boolean;
  onApply: () => void;
  onClear: () => void;
  /** False for a view-only member: the bar is the entry point to a write. */
  enabled?: boolean;
}) {
  if (count === 0 || !enabled) return null;
  const chosen = columns.find((c) => c.key === column);
  const selectedMultiValues = value.split(",").filter(Boolean);
  const valueLabel =
    chosen?.type === "multiselect"
      ? selectedMultiValues.map((v) => chosen.options?.find((o) => o.value === v)?.label ?? v).join(", ") || "none"
      : chosen?.options?.find((o) => o.value === value)?.label ?? value;
  return (
    <div
      className="fade-slide-down"
      style={{
        ...card,
        marginBottom: 14,
        borderColor: "var(--color-primary)",
        background: "var(--color-accent-light)",
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        alignItems: "center",
      }}
    >
      <span style={{ fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
        <ListChecks size={16} />
        {count} selected
      </span>
      {!confirming ? (
        <>
          <select
            style={input}
            value={column}
            onChange={(e) => {
              setColumn(e.target.value);
              setValue("");
            }}
          >
            <option value="">bulk-edit column…</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          {chosen?.type === "select" && (
            <select style={input} value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">new value…</option>
              {chosen.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
          {chosen?.type === "text" && (
            <input style={input} placeholder="new value" value={value} onChange={(e) => setValue(e.target.value)} />
          )}
          {chosen?.type === "multiselect" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {chosen.options?.map((o) => {
                const isSelected = selectedMultiValues.includes(o.value);
                return (
                  <label key={o.value} style={{ fontSize: 12.5, display: "flex", gap: 3, alignItems: "center" }}>
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {
                        const next = isSelected
                          ? selectedMultiValues.filter((v) => v !== o.value)
                          : [...selectedMultiValues, o.value];
                        setValue(next.join(","));
                      }}
                    />
                    {o.label}
                  </label>
                );
              })}
            </div>
          )}
          <button
            className="btn-anim"
            style={btn}
            disabled={!chosen || (chosen.type !== "multiselect" && value === "")}
            onClick={() => setConfirming(true)}
          >
            Apply
          </button>
          <button className="btn-anim" style={btnGhost} onClick={onClear}>
            Clear selection
          </button>
        </>
      ) : (
        <>
          <span style={{ fontSize: 13 }}>
            Set <strong>{chosen?.label}</strong> to <strong>{valueLabel || "—"}</strong> for {count} row(s)?
          </span>
          <button className="btn-anim" style={btn} disabled={saving} onClick={onApply}>
            {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
            {saving ? "Applying…" : "Confirm"}
          </button>
          <button className="btn-anim" style={btnGhost} disabled={saving} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </>
      )}
    </div>
  );
}




// ---- modal form building blocks ----
// Every add/edit dialog is built from these three, so the same rules read the
// same way everywhere: fields grouped into titled sections, each section
// labelled Required or Optional, a red asterisk on any field the form won't
// save without, and a ? icon carrying the explanation that used to be buried
// in placeholder text.
// Hover or focus to read it, tap to pin it open — a native `title` tooltip is
// too slow to appear and never shows on touch.
function FieldHelp({ text }: { text: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
      <button
        type="button"
        aria-label={text}
        onMouseEnter={() => setShown(true)}
        onMouseLeave={() => setShown(false)}
        onFocus={() => setShown(true)}
        onBlur={() => setShown(false)}
        onClick={(e) => {
          e.preventDefault();
          setShown((v) => !v);
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: 0,
          border: "none",
          background: "none",
          color: shown ? "var(--color-primary)" : "var(--color-text-faint)",
          cursor: "help",
        }}
      >
        <HelpCircle size={13} />
      </button>
      {shown && (
        <span
          role="tooltip"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: -8,
            zIndex: 10,
            width: 230,
            padding: "8px 10px",
            borderRadius: "var(--radius-sm)",
            background: "var(--color-text)",
            color: "var(--color-bg)",
            fontSize: 12,
            lineHeight: 1.45,
            fontWeight: 400,
            textTransform: "none",
            letterSpacing: 0,
            boxShadow: "var(--shadow-md)",
            pointerEvents: "none",
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

function FormSection({
  title,
  help,
  required,
  children,
}: {
  title: string;
  help?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
        <h3
          style={{
            margin: 0,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: 0.5,
            textTransform: "uppercase",
            color: "var(--color-text-muted)",
          }}
        >
          {title}
        </h3>
        <span
          style={{
            padding: "1px 7px",
            borderRadius: 10,
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: 0.3,
            textTransform: "uppercase",
            background: required ? "var(--color-danger-bg)" : "var(--color-surface-alt)",
            color: required ? "var(--color-danger-fg)" : "var(--color-text-faint)",
            border: required ? "none" : "1px solid var(--color-border)",
          }}
        >
          {required ? "Required" : "Optional"}
        </span>
        {help && <FieldHelp text={help} />}
      </div>
      <div style={{ height: 1, background: "var(--color-border)", margin: "7px 0 12px" }} />
      <div className="form-grid" style={{ alignItems: "start" }}>
        {children}
      </div>
    </section>
  );
}

// `group` renders a <div> instead of a <label> — for composite controls (a row
// of checkboxes, a picker) where wrapping everything in one label would make
// clicking the caption focus an arbitrary child.
function Field({
  label,
  help,
  required,
  full,
  group,
  children,
}: {
  label: string;
  help?: string;
  required?: boolean;
  full?: boolean;
  group?: boolean;
  children: React.ReactNode;
}) {
  const Tag: any = group ? "div" : "label";
  return (
    <Tag
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 5,
        minWidth: 0,
        gridColumn: full ? "1 / -1" : undefined,
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--color-text-muted)" }}>
        {label}
        {required && (
          <span title="Required" style={{ color: "var(--color-danger-fg)", fontWeight: 700 }}>
            *
          </span>
        )}
        {help && <FieldHelp text={help} />}
      </span>
      {children}
    </Tag>
  );
}

// Sits at the top of every add/edit dialog so the asterisk needs no guessing.
function FormLegend({ text }: { text?: string }) {
  return (
    <p style={{ fontSize: 12, color: "var(--color-text-muted)", margin: "0 0 16px" }}>
      <span style={{ color: "var(--color-danger-fg)", fontWeight: 700 }}>*</span> marks a required field
      {text ? ` — ${text}` : ". Hover any ? for more on what a field does."}
    </p>
  );
}

// Circular avatar: Gravatar identicon (seeded by name+contact, no email
// needed) layered over a deterministic-color initials fallback so a slow or
// blocked network never leaves a blank space.
function Avatar({ name, seed, size = 32, email, ring }: { name: string; seed: string; size?: number; email?: string; ring?: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  const color = avatarColor(email || seed || name);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        flexShrink: 0,
        position: "relative",
        overflow: "hidden",
        background: color,
        color: "var(--color-on-primary)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.38,
        fontWeight: 700,
        fontFamily: "var(--font-heading)",
        boxShadow: ring ? "0 0 0 3px var(--color-surface), 0 0 0 5px var(--color-accent)" : undefined,
      }}
      title={name}
    >
      {initials(name)}
      {!imgFailed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={email ? gravatarEmailUrl(email, size) : gravatarIdenticonUrl(seed || name, size)}
          alt=""
          width={size}
          height={size}
          onError={() => setImgFailed(true)}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      )}
    </div>
  );
}






export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // ---- which wedding are we looking at, and what may this account do to it ----
  // Every table below is scoped to `activeEventId`; the database enforces the
  // same scoping through Row Level Security, so these filters are for the
  // right rows, not for safety.
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [switchingEvent, setSwitchingEvent] = useState(false);

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [bookings, setBookings] = useState<RoomBooking[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<MessageTemplate[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingFeature, setSavingFeature] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);

  // booking form
  const [fHotelId, setFHotelId] = useState("");
  const [fNewHotel, setFNewHotel] = useState("");
  const [fNewHotelLocation, setFNewHotelLocation] = useState("");
  const [fVendorId, setFVendorId] = useState("");
  const [fStart, setFStart] = useState("");
  const [fEnd, setFEnd] = useState("");
  const [fRooms, setFRooms] = useState("");
  const [fCapacity, setFCapacity] = useState(String(DEFAULT_ROOM_CAPACITY));
  const [fNotes, setFNotes] = useState("");
  const [fEditingBookingId, setFEditingBookingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // hotel location edits (Rooms tab, per-hotel inline editor)
  const [hotelLocationEdits, setHotelLocationEdits] = useState<Record<string, string>>({});
  const [savingHotelId, setSavingHotelId] = useState<string | null>(null);

  // assignment panel (Guests tab, per guest)
  const [guestAssignOpenId, setGuestAssignOpenId] = useState<string | null>(null);
  const [gaBookingId, setGaBookingId] = useState("");
  const [gaAllNights, setGaAllNights] = useState(false);
  const [gaDates, setGaDates] = useState<string[]>([]);
  const [gaRoomLabel, setGaRoomLabel] = useState("");
  const [gaNotes, setGaNotes] = useState("");

  // tabs. Remembered per account (lib/sticky.ts) so a reload — or a laptop that
  // slept through the afternoon — comes back to the tab that was being worked
  // on rather than to Rooms. Scoped to the account rather than to the event:
  // the tabs are the same everywhere, and "where was I" is about the person.
  const [tab, setTab] = useStickyState<
    | "overview"
    | "calendar"
    | "rooms"
    | "events"
    | "guests"
    | "vendors"
    | "transport"
    | "sharing"
    | "profile"
  >(
    session?.user?.id ? `wcd.tab.${session.user.id}` : null,
    "rooms",
    oneOf("overview", "calendar", "rooms", "events", "guests", "vendors", "transport", "sharing", "profile")
  );

  // Rooms tab: floor-plan map (default) vs. compact occupancy list
  const [roomView, setRoomView] = useStickyState<"map" | "list">(
    session?.user?.id ? `wcd.rooms.view.${session.user.id}` : null,
    "map",
    oneOf("map", "list")
  );

  // Calendar tab: the booking grid (default) vs. beds wanted against beds
  // held, night by night.
  const [calendarView, setCalendarView] = useStickyState<"bookings" | "beds">(
    session?.user?.id ? `wcd.calendar.view.${session.user.id}` : null,
    "bookings",
    oneOf("bookings", "beds")
  );

  // search boxes (one per long table)
  const [roomQuery, setRoomQuery] = useState("");
  const [guestQuery, setGuestQuery] = useState("");
  // Which Guests tile is currently filtering the table, if any.
  const [guestFocus, setGuestFocus] = useState<GuestFocus | null>(null);
  // Which ceremonies the Guests tab is counting. Empty means all of them — a
  // guest invited to the sangeet but not the reception is two different
  // headcounts, and the venue only cares about one of them at a time.
  const [guestEventScope, setGuestEventScope] = useState<string[]>([]);
  // Whether the accommodation tiles count people or the rooms they take.
  const [guestRoomUnit, setGuestRoomUnit] = useState<"beds" | "rooms">("beds");
  const [vendorQuery, setVendorQuery] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");
  const [hotelQuery, setHotelQuery] = useState("");

  // invite message templates
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tName, setTName] = useState("");
  const [tBody, setTBody] = useState("");
  const [tVideo, setTVideo] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // profile
  const [profileName, setProfileName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Setting or changing the account password from inside the app, rather than
  // only through the emailed reset link.
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordOk, setNewPasswordOk] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // Set when the password just used to sign in no longer meets the project's
  // rules. Supabase reports that alongside a perfectly valid session, so it is
  // a nudge here rather than a failure on the sign-in screen.
  const [weakPassword, setWeakPassword] = useState<string[] | null>(null);

  // vendor form
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [vName, setVName] = useState("");
  const [vCategory, setVCategory] = useState<Vendor["category"]>("accommodation");
  const [vPlatform, setVPlatform] = useState("");
  const [vContactName, setVContactName] = useState("");
  const [vContactPhone, setVContactPhone] = useState("");
  const [vBookingLink, setVBookingLink] = useState("");
  const [vNotes, setVNotes] = useState("");
  const [vTotalCost, setVTotalCost] = useState("");
  const [vAmountPaid, setVAmountPaid] = useState("");
  const [savingVendor, setSavingVendor] = useState(false);

  // guest form
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [gName, setGName] = useState("");
  const [gSide, setGSide] = useState("");
  const [gCategory, setGCategory] = useState("");
  const [gOutOfStation, setGOutOfStation] = useState(false);
  const [gInvitedCount, setGInvitedCount] = useState("1");
  const [gRsvp, setGRsvp] = useState<RsvpStatus>("draft");
  const [gEvents, setGEvents] = useState<string[]>([...EVENTS]);
  const [gAccommodation, setGAccommodation] = useState(""); // "" unknown, "true", "false"
  const [gPlatePref, setGPlatePref] = useState("");
  const [gContact, setGContact] = useState("");
  const [savingGuest, setSavingGuest] = useState(false);

  // bulk edit — bookings
  const [selectedBookingIds, setSelectedBookingIds] = useState<Set<string>>(new Set());
  const [bulkBookingColumn, setBulkBookingColumn] = useState("");
  const [bulkBookingValue, setBulkBookingValue] = useState("");
  const [bulkBookingConfirming, setBulkBookingConfirming] = useState(false);
  const [bulkBookingSaving, setBulkBookingSaving] = useState(false);

  // bulk edit — guests
  const [selectedGuestIds, setSelectedGuestIds] = useState<Set<string>>(new Set());
  const [bulkGuestColumn, setBulkGuestColumn] = useState("");
  const [bulkGuestValue, setBulkGuestValue] = useState("");
  const [bulkGuestConfirming, setBulkGuestConfirming] = useState(false);
  const [bulkGuestSaving, setBulkGuestSaving] = useState(false);

  // bulk edit — vendors
  const [selectedVendorIds, setSelectedVendorIds] = useState<Set<string>>(new Set());
  const [bulkVendorColumn, setBulkVendorColumn] = useState("");
  const [bulkVendorValue, setBulkVendorValue] = useState("");
  const [bulkVendorConfirming, setBulkVendorConfirming] = useState(false);
  const [bulkVendorSaving, setBulkVendorSaving] = useState(false);

  // bulk upload — which list's CSV dialog is open, if any
  const [bulkUploadKind, setBulkUploadKind] = useState<"guests" | "vendors" | null>(null);
  const [contactImportOpen, setContactImportOpen] = useState(false);

  // ---- search filters. `matches` lowercases the haystack once per row and
  // requires every whitespace-separated term to appear somewhere in it, so
  // "lakeside dec" narrows further rather than widening.
  // The guest list the whole tab is about: everyone, or only the people
  // invited to the ceremonies picked above the tiles. A guest counts for a
  // ceremony filter if any of their invited events is in it, so a family
  // coming to the haldi and the wedding is one headcount for either.
  const scopedGuests = useMemo(
    () =>
      guestEventScope.length === 0
        ? guests
        : guests.filter((g) => (g.events_invited || []).some((ev) => guestEventScope.includes(ev))),
    [guests, guestEventScope]
  );

  const filteredGuests = useMemo(() => filterRows(scopedGuests, guestQuery, (g) => [
    g.name, g.contact, g.side, g.category, g.rsvp_status, g.plate_preference,
    g.out_of_station ? "out of station" : "local",
    g.party_id ? parties.find((p) => p.id === g.party_id)?.name : null,
    ...(g.events_invited || []),
  ]), [scopedGuests, guestQuery, parties]);

  const filteredVendors = useMemo(() => filterRows(vendors, vendorQuery, (v) => [
    v.name, VENDOR_CATEGORY_LABELS[v.category] || v.category, v.platform,
    v.contact_name, v.contact_phone, v.notes,
  ]), [vendors, vendorQuery]);

  const filteredBookings = useMemo(() => filterRows(bookings, bookingQuery, (b) => [
    hotels.find((h) => h.id === b.hotel_id)?.name,
    hotels.find((h) => h.id === b.hotel_id)?.location,
    vendors.find((v) => v.id === b.vendor_id)?.name,
    b.start_date, b.end_date, b.notes,
  ]), [bookings, bookingQuery, hotels, vendors]);

  const filteredHotels = useMemo(() => filterRows(hotels, hotelQuery, (h) => [
    h.name, h.location, h.contact_name, h.contact_phone,
  ]), [hotels, hotelQuery]);

  // pagination — Guests / Bookings / Vendors tables (25 rows/page; the
  // pager hides itself once a list already fits on one page). Each list is
  // filtered by its own search box first, so paging follows the search.
  const PAGE_SIZE = 25;
  // pagedGuests is declared with the tile filter it pages over, further down.
  const pagedBookings = usePagedList(filteredBookings, PAGE_SIZE);
  const pagedVendors = usePagedList(filteredVendors, PAGE_SIZE);

  // select-mode toggles (Actions menu) — checkboxes/bulk-edit bar only show once armed
  const [guestSelectMode, setGuestSelectMode] = useState(false);
  const [bookingSelectMode, setBookingSelectMode] = useState(false);

  // booking add/edit modal
  const [bookingModalOpen, setBookingModalOpen] = useState(false);

  // "create an accommodation vendor for this hotel and link it" — the id of
  // the booking currently being fixed, or "__all__" while backfilling.
  const [linkingVendorFor, setLinkingVendorFor] = useState<string | null>(null);

  // party management modal (create/rename a party, add/remove members, set head-of-party)
  const [partyModalId, setPartyModalId] = useState<string | null>(null); // "__new__" | party id | null
  const [pName, setPName] = useState("");
  const [pHeadGuestId, setPHeadGuestId] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pMemberIds, setPMemberIds] = useState<Set<string>>(new Set());
  const [savingParty, setSavingParty] = useState(false);
  const [creatingParties, setCreatingParties] = useState(false);
  // events form
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [eSlug, setESlug] = useState("");
  const [eName, setEName] = useState("");
  const [eParent, setEParent] = useState("");
  const [eDate, setEDate] = useState("");
  const [eStart, setEStart] = useState("");
  const [eEnd, setEEnd] = useState("");
  const [eVenueName, setEVenueName] = useState("");
  const [eVenueAddress, setEVenueAddress] = useState("");
  const [eVenueMapUrl, setEVenueMapUrl] = useState("");
  const [eDressCode, setEDressCode] = useState("");
  const [eGuestNote, setEGuestNote] = useState("");
  const [eHeroImage, setEHeroImage] = useState("");
  const [eNotes, setENotes] = useState("");
  const [eSortOrder, setESortOrder] = useState("");
  const [syncingInvited, setSyncingInvited] = useState(false);

  // room-slots modal (assign parties to numbered rooms within one booking)
  const [slotsModalBookingId, setSlotsModalBookingId] = useState<string | null>(null);
  const [slotPickerOpenFor, setSlotPickerOpenFor] = useState<number | null>(null); // slot_number currently choosing a party
  const [slotPickerPartyId, setSlotPickerPartyId] = useState("");
  const [savingSlot, setSavingSlot] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Signing in is also when an invitation turns into real access: anything
  // addressed to this email becomes a membership before the event list loads.
  useEffect(() => {
    if (!session) {
      setEvents([]);
      setActiveEventId(null);
      setEventsLoading(true);
      return;
    }
    let cancelled = false;
    (async () => {
      setEventsLoading(true);
      await supabase.rpc("claim_my_invitations");
      const { data, error } = await supabase.rpc("my_events");
      if (cancelled) return;
      if (error) {
        setLoadError(error.message);
        setEvents([]);
      } else {
        setEvents((data as EventSummary[]) || []);
      }
      setEventsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  // Remember the last event per account, so a reload doesn't ask again.
  const eventKey = session?.user?.id ? `wcd.activeEvent.${session.user.id}` : null;

  useEffect(() => {
    if (eventsLoading || events.length === 0) return;
    setActiveEventId((current) => {
      if (current && events.some((e) => e.id === current)) return current;
      let remembered: string | null = null;
      try {
        remembered = eventKey ? window.localStorage.getItem(eventKey) : null;
      } catch {
        remembered = null;
      }
      if (remembered && events.some((e) => e.id === remembered)) return remembered;
      return events.length === 1 ? events[0].id : null;
    });
  }, [events, eventsLoading, eventKey]);

  useEffect(() => {
    if (!eventKey || !activeEventId) return;
    try {
      window.localStorage.setItem(eventKey, activeEventId);
    } catch {
      /* private browsing — we just ask again next time */
    }
  }, [eventKey, activeEventId]);

  const activeEvent = useMemo(() => events.find((e) => e.id === activeEventId) || null, [events, activeEventId]);
  const role: EventRole | null = activeEvent?.role ?? null;
  const canEdit = canWrite(role);

  // ---- the bell ------------------------------------------------------------
  // Per account and per event: two weddings in one deck should not pool their
  // alerts, and a shared laptop should not hand one family the other's.
  // The family's proof is the signed-in account plus the event they are looking
  // at, so the subscription is stored per event: somebody helping with two
  // weddings hears about the one they are actually watching. Null until an
  // event is chosen, which is also when there is nothing to subscribe to.
  const pushBinding = useMemo<PushBinding | null>(
    () =>
      activeEventId
        ? {
            save: async (endpoint, p256dh, auth) => {
              await supabase.rpc("admin_save_push_subscription", {
                p_event: activeEventId,
                p_endpoint: endpoint,
                p_p256dh: p256dh,
                p_auth: auth,
              });
            },
            // Only the FAMILY row. A driver console open in the same browser
            // keeps its own.
            forget: async (endpoint) => {
              await supabase.rpc("push_forget", { p_endpoint: endpoint, p_audience: "FAMILY" });
            },
          }
        : null,
    [activeEventId]
  );

  const feed = useNotificationFeed(
    session?.user?.id && activeEventId ? `admin.${session.user.id}.${activeEventId}` : null,
    pushBinding
  );
  useAudioUnlock();
  // Watched from the shell rather than from the Transport tab, so a guest
  // booking a cab is heard while the family is in the middle of the guest list.
  useDeckAlerts({ eventId: activeEventId, enabled: !!session && !!activeEventId, push: feed.push });

  useEffect(() => {
    if (session && activeEventId) loadAll();
  }, [session, activeEventId]);

  async function refreshEvents() {
    const { data, error } = await supabase.rpc("my_events");
    if (error) {
      setLoadError(error.message);
      return;
    }
    setEvents((data as EventSummary[]) || []);
  }

  // ---- what guests can do --------------------------------------------------
  // Cab booking used to be governed by arithmetic nobody could see: a date
  // window derived from the ceremony dates, intersected with the days a hired
  // car and a rostered driver existed. It is one switch now. Absent — a
  // database without 20260924 — reads as on, because booking worked before the
  // switch existed and the wrong guess here would hide a tab that is working.
  const cabBookingOn = activeEvent?.transport_booking_enabled !== false;

  async function setCabBooking(enabled: boolean) {
    if (!activeEventId) return;
    setSavingFeature(true);
    setLoadError(null);
    const { error } = await supabase.rpc("admin_set_transport_booking", {
      p_event: activeEventId,
      p_enabled: enabled,
    });
    if (error) {
      // A flag the event row never carried means the migration behind it isn't
      // applied — which is a different problem from being refused, and the
      // only one of the two the reader can act on.
      setLoadError(
        activeEvent?.transport_booking_enabled === undefined
          ? "Cab booking can't be switched from here yet — apply supabase/migrations/20260924_transport_booking_switch.sql."
          : error.message
      );
    } else {
      // my_events carries the flag, so re-reading the event list is what makes
      // the switch stick rather than a second call asking for it back.
      await refreshEvents();
    }
    setSavingFeature(false);
  }

  // Display name lives in Supabase auth user_metadata, so it survives across
  // devices without needing a profiles table.
  useEffect(() => {
    if (session?.user) setProfileName(session.user.user_metadata?.display_name || "");
  }, [session]);

  // Read once per sign-in: the sign-in screen stashed this and then unmounted.
  useEffect(() => {
    if (session?.user) setWeakPassword(takeWeakPassword());
  }, [session?.user?.id]);

  async function loadAll() {
    setLoadError(null);
    const ev = activeEventId;
    if (!ev) return;
    // Row Level Security already hides other events' rows; these filters say
    // which event we're asking about when an account belongs to several.
    const [h, b, g, a, v, t, p] = await Promise.all([
      supabase.from("hotels").select("*").eq("event_id", ev).order("name"),
      supabase.from("room_bookings").select("*").eq("event_id", ev).order("start_date"),
      supabase.from("guests").select("*").eq("event_id", ev).order("name"),
      supabase.from("room_assignments").select("*").eq("event_id", ev),
      supabase.from("vendors").select("*").eq("event_id", ev).order("name"),
      supabase.from("timeline_events").select("*").eq("owner_event_id", ev).order("event_date"),
      supabase.from("parties").select("*").eq("event_id", ev).order("name"),
    ]);
    // Templates are loaded on their own: on a project that hasn't had the
    // message-templates migration this 404s, and an invite that falls back to
    // the built-in wording is much better than a deck that won't load at all.
    const tpl = await supabase.from("message_templates").select("*").eq("event_id", ev).order("name");
    if (tpl.error) console.warn("message_templates unavailable, using the built-in invite:", tpl.error.message);
    setMessageTemplates((tpl.data as MessageTemplate[]) || []);
    if (h.error || b.error || g.error || a.error || v.error || t.error || p.error) {
      setLoadError(
        h.error?.message ||
          b.error?.message ||
          g.error?.message ||
          a.error?.message ||
          v.error?.message ||
          t.error?.message ||
          p.error?.message ||
          "Failed to load data"
      );
      return;
    }
    setHotels(h.data || []);
    setBookings(b.data || []);
    setGuests(g.data || []);
    setAssignments(a.data || []);
    setVendors(v.data || []);
    setTimelineEvents(t.data || []);
    setParties(p.data || []);
    setDataLoaded(true);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setDataLoaded(false);
    setEvents([]);
    setActiveEventId(null);
    setHotels([]);
    setBookings([]);
    setGuests([]);
    setAssignments([]);
    setVendors([]);
    setParties([]);
    setTimelineEvents([]);
    setMessageTemplates([]);
  }

  const hotelById = useMemo(() => {
    const m: Record<string, Hotel> = {};
    hotels.forEach((h) => (m[h.id] = h));
    return m;
  }, [hotels]);

  const guestById = useMemo(() => {
    const m: Record<string, Guest> = {};
    guests.forEach((g) => (m[g.id] = g));
    return m;
  }, [guests]);

  const vendorById = useMemo(() => {
    const m: Record<string, Vendor> = {};
    vendors.forEach((v) => (m[v.id] = v));
    return m;
  }, [vendors]);

  const bookingById = useMemo(() => {
    const m: Record<string, RoomBooking> = {};
    bookings.forEach((b) => (m[b.id] = b));
    return m;
  }, [bookings]);

  const assignmentsByBooking = useMemo(() => {
    const m: Record<string, Assignment[]> = {};
    assignments.forEach((a) => {
      m[a.room_booking_id] = m[a.room_booking_id] || [];
      m[a.room_booking_id].push(a);
    });
    return m;
  }, [assignments]);

  const assignmentsByGuest = useMemo(() => {
    const m: Record<string, Assignment[]> = {};
    assignments.forEach((a) => {
      if (!a.guest_id) return;
      m[a.guest_id] = m[a.guest_id] || [];
      m[a.guest_id].push(a);
    });
    return m;
  }, [assignments]);

  const partyById = useMemo(() => {
    const m: Record<string, Party> = {};
    parties.forEach((p) => (m[p.id] = p));
    return m;
  }, [parties]);

  const membersByParty = useMemo(() => {
    const m: Record<string, Guest[]> = {};
    guests.forEach((g) => {
      if (!g.party_id) return;
      m[g.party_id] = m[g.party_id] || [];
      m[g.party_id].push(g);
    });
    return m;
  }, [guests]);

  // One slot assignment per room, keyed by slot_number — the numbered
  // "Room 1..N" grid a booking is managed through.
  const slotsByBooking = useMemo(() => {
    const m: Record<string, Record<number, Assignment>> = {};
    assignments.forEach((a) => {
      if (a.slot_number === null || a.slot_number === undefined) return;
      m[a.room_booking_id] = m[a.room_booking_id] || {};
      m[a.room_booking_id][a.slot_number] = a;
    });
    return m;
  }, [assignments]);

  const accommodationVendors = useMemo(() => vendors.filter((v) => v.category === "accommodation"), [vendors]);

  // Bookings created before a vendor link was required. Each one's cost is
  // invisible to the payments rollup until it's linked, so they're surfaced
  // for a one-click fix rather than left silently uncounted.
  const bookingsWithoutVendor = useMemo(() => bookings.filter((b) => !b.vendor_id), [bookings]);

  // A party's size in people — the sum of its members' invited_count, since
  // one guest row can stand for a couple or a family.
  function partyHeadcount(partyId: string | null | undefined): number {
    if (!partyId) return 0;
    return (membersByParty[partyId] || []).reduce((n, g) => n + (g.invited_count || 1), 0);
  }

  function bookingCapacity(b: RoomBooking | undefined): number {
    return Math.max(1, b?.room_capacity || DEFAULT_ROOM_CAPACITY);
  }

  // How many of a party's people this one room holds. Rows written before
  // capacity existed carried the whole party, so null falls back to that.
  function assignmentHeadcount(a: Assignment): number {
    if (a.headcount !== null && a.headcount !== undefined) return a.headcount;
    return partyHeadcount(a.party_id);
  }

  // People of a party already placed in a room, anywhere. `exceptId` skips the
  // assignment about to be overwritten so a re-assign doesn't count itself.
  function partyPlaced(partyId: string, exceptId?: string): number {
    return assignments
      .filter((a) => a.party_id === partyId && a.slot_number !== null && a.slot_number !== undefined && a.id !== exceptId)
      .reduce((n, a) => n + assignmentHeadcount(a), 0);
  }

  // Beds a party still owes, counted only against members who have confirmed
  // and asked for a room. A declined member, or one who never wanted a bed,
  // must not make their party read as under-housed. Members placed on their
  // own are left out here and counted separately, so neither path is double
  // counted against the other.
  function partyRoomDemand(partyId: string): number {
    return (membersByParty[partyId] || [])
      .filter(
        (m) =>
          rsvpStatus(m) === "confirmed" &&
          m.accommodation_needed === true &&
          (assignmentsByGuest[m.id] || []).length === 0
      )
      .reduce((n, m) => n + (m.invited_count || 1), 0);
  }

  // Where one guest stands on a bed. Their own assignment places them
  // outright — that path carries no headcount, which is how the Room column
  // reads it too. Everyone else gets a bed through their party, and "partial"
  // is a party whose rooms hold some of the people who asked but not all.
  function roomPlacementOf(g: Guest): "placed" | "partial" | "none" {
    if ((assignmentsByGuest[g.id] || []).length > 0) return "placed";
    if (!g.party_id) return "none";
    const placed = partyPlaced(g.party_id);
    if (placed <= 0) return "none";
    return placed >= partyRoomDemand(g.party_id) ? "placed" : "partial";
  }

  function slotsFilledCount(bookingId: string) {
    return Object.keys(slotsByBooking[bookingId] || {}).length;
  }

  // Rooms tab search: matches a hotel, its address, the booking dates, or the
  // name of any party staying in one of its rooms.
  const filteredRoomBookings = useMemo(
    () =>
      filterRows(bookings, roomQuery, (b) => [
        hotelById[b.hotel_id]?.name,
        hotelById[b.hotel_id]?.location,
        b.start_date,
        b.end_date,
        ...Object.values(slotsByBooking[b.id] || {}).map((a) => partyById[a.party_id || ""]?.name ?? null),
      ]),
    [bookings, roomQuery, hotelById, slotsByBooking, partyById]
  );
  const pagedRoomBookings = usePagedList(filteredRoomBookings, PAGE_SIZE);

  // A party's contact for WhatsApp: head-of-party if set, otherwise the first
  // member with a usable phone number.
  function partyContactGuest(party: Party | undefined): Guest | undefined {
    if (!party) return undefined;
    if (party.head_of_party_guest_id) {
      const head = guestById[party.head_of_party_guest_id];
      if (head && toWhatsAppDigits(head.contact)) return head;
    }
    return (membersByParty[party.id] || []).find((m) => toWhatsAppDigits(m.contact));
  }

  function partyWhatsAppMessage(a: Assignment): string | null {
    const party = partyById[a.party_id || ""];
    const booking = bookingById[a.room_booking_id];
    if (!party || !booking) return null;
    const hotel = hotelById[booking.hotel_id];
    const members = membersByParty[party.id] || [];
    const dateLabel = a.assignment_date || `${booking.start_date} → ${booking.end_date}`;
    const lines = [
      `Hi ${party.name}! Your room for the Dutta wedding (Dec 10–13, 2026):`,
      `${hotel?.name || "Hotel"}${hotel?.location ? " — " + hotel.location : ""}`,
      `Dates: ${dateLabel}`,
      `Room: ${a.room_label || "Room " + (a.slot_number ?? "")}`,
    ];
    if (members.length > 0) lines.push(`Sharing: ${members.map((m) => m.name).join(", ")}`);
    if (booking.total_cost) lines.push(`Cost: ${formatINR(booking.total_cost)}`);
    lines.push("See you there!");
    return lines.join("\n");
  }

  function partyWhatsAppUrl(a: Assignment): string | null {
    const party = partyById[a.party_id || ""];
    const contact = partyContactGuest(party);
    const digits = toWhatsAppDigits(contact?.contact);
    const message = partyWhatsAppMessage(a);
    if (!digits || !message) return null;
    return whatsappUrl(digits, message);
  }

  // General "message this guest on WhatsApp" — independent of any room
  // assignment, so it's available for RSVP follow-ups etc. from day one.
  function guestWhatsAppUrl(g: Guest): string | null {
    const digits = toWhatsAppDigits(g.contact);
    if (!digits) return null;
    const message = `Hi ${g.name}! This is regarding the Dutta wedding (Dec 10–13, 2026) — `;
    return whatsappUrl(digits, message);
  }

  // ---- guest-facing RSVP portal links ----
  // Each guest's rsvp_token is their private link. It only ever reaches the
  // rsvp_lookup / rsvp_submit database functions, which resolve exactly that
  // one guest row — no other guest, room, vendor or cost data is reachable
  // from it.
  function rsvpLink(g: Guest): string | null {
    if (!g.rsvp_token) return null;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/rsvp/${g.rsvp_token}`;
  }

  const activeTemplate = messageTemplates.find((t) => t.is_active) || null;

  // The message we'd send this guest. The active template wins; with no
  // template (or no migration) this is the wording the app has always used.
  function rsvpMessage(g: Guest): string | null {
    const link = rsvpLink(g);
    if (!link) return null;
    if (activeTemplate) {
      return renderTemplate(activeTemplate.body, {
        name: g.name,
        rsvp_link: link,
        video: activeTemplate.video_url?.trim() || "",
      });
    }
    return [
      `Hi ${g.name}! We're getting married on 10–13 December 2026 in Kolkata, and we'd love to have you there.`,
      "",
      "Please confirm your RSVP here (this link is just for you):",
      link,
      "",
      "— Subhadip & Sneha",
    ].join("\n");
  }

  function rsvpWhatsAppUrl(g: Guest): string | null {
    const message = rsvpMessage(g);
    const digits = toWhatsAppDigits(g.contact);
    if (!message || !digits) return null;
    return whatsappUrl(digits, message);
  }

  // Handing the invitation over is the moment it stops being a draft, so the
  // status follows the action rather than waiting for someone to remember.
  // Only a guest outside the reply cycle moves: confirmed and declined keep
  // their answer if the link is sent a second time, and pending is already
  // where this would put them.
  //
  // WhatsApp opens first and synchronously — a window opened after an `await`
  // is a pop-up as far as the browser is concerned — and the write is
  // best-effort after it. A viewer can send a link but can't write to the row,
  // so for them this is just the link.
  async function sendRsvpOnWhatsApp(g: Guest) {
    const url = rsvpWhatsAppUrl(g);
    if (!url) return;
    window.open(url, "_blank", "noreferrer");
    if (!canEdit || RSVP_SENT_STATUSES.includes(rsvpStatus(g))) return;
    const { error } = await supabase.from("guests").update({ rsvp_status: "pending" }).eq("id", g.id);
    if (error) {
      setLoadError(`Message opened, but ${g.name} couldn't be moved off draft: ${error.message}`);
      return;
    }
    setGuests((prev) => prev.map((x) => (x.id === g.id ? { ...x, rsvp_status: "pending" } : x)));
  }

  async function copyRsvpLink(g: Guest) {
    const link = rsvpLink(g);
    if (!link) {
      setLoadError(`No RSVP link for ${g.name} yet — run the RSVP portal migration so every guest gets a token.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setInfoMessage(`RSVP link for ${g.name} copied to the clipboard.`);
    } catch {
      setLoadError(`Couldn't copy automatically. The link is: ${link}`);
    }
  }

  // Builds the guest-facing WhatsApp message for one room assignment: hotel,
  // location, dates, room label, and cost when set. Returns null when the
  // booking/guest/hotel can't be resolved.
  function assignmentWhatsAppMessage(a: Assignment): string | null {
    const guest = guestById[a.guest_id || ""];
    const booking = bookingById[a.room_booking_id];
    if (!guest || !booking) return null;
    const hotel = hotelById[booking.hotel_id];
    const dateLabel = a.assignment_date || `${booking.start_date} → ${booking.end_date}`;
    const lines = [
      `Hi ${guest.name}! Your room for the Dutta wedding (Dec 10–13, 2026):`,
      `${hotel?.name || "Hotel"}${hotel?.location ? " — " + hotel.location : ""}`,
      `Dates: ${dateLabel}`,
    ];
    if (a.room_label) lines.push(`Room: ${a.room_label}`);
    if (booking.total_cost) lines.push(`Cost: ${formatINR(booking.total_cost)}`);
    lines.push("See you there!");
    return lines.join("\n");
  }

  // Full wa.me link for one assignment, or null when the guest's contact
  // field doesn't look like a usable phone number (share button hides then).
  function assignmentWhatsAppUrl(a: Assignment): string | null {
    const guest = guestById[a.guest_id || ""];
    const digits = toWhatsAppDigits(guest?.contact);
    const message = assignmentWhatsAppMessage(a);
    if (!digits || !message) return null;
    return whatsappUrl(digits, message);
  }

  function assignedCountForBookingOnDate(bookingId: string, date: string) {
    return (assignmentsByBooking[bookingId] || []).filter(
      (a) => a.assignment_date === date || a.assignment_date === null
    ).length;
  }

  const totals = useMemo(() => {
    const roomsBooked = bookings.reduce((s, b) => s + (b.rooms_booked || 0), 0);
    const assigned = assignments.length;
    const unassigned = bookings.reduce((s, b) => {
      const used = (assignmentsByBooking[b.id] || []).length;
      return s + Math.max((b.rooms_booked || 0) - used, 0);
    }, 0);
    return { roomsBooked, assigned, unassigned, bookings: bookings.length };
  }, [bookings, assignments, assignmentsByBooking]);

  // Money is tracked on vendors only. Every room booking is linked to an
  // accommodation vendor, so its cost is counted once there rather than on
  // both records (which used to double-count the same stay).
  const paymentTotals = useMemo(() => {
    const byCategory: Record<string, { cost: number; paid: number }> = {};
    vendors.forEach((v) => {
      const key = v.category;
      byCategory[key] = byCategory[key] || { cost: 0, paid: 0 };
      byCategory[key].cost += v.total_cost || 0;
      byCategory[key].paid += v.amount_paid || 0;
    });
    const totalCost = vendors.reduce((s, v) => s + (v.total_cost || 0), 0);
    const totalPaid = vendors.reduce((s, v) => s + (v.amount_paid || 0), 0);
    return { totalCost, totalPaid, remaining: totalCost - totalPaid, byCategory };
  }, [vendors]);

  // The room size the demand estimate divides by. Bookings carry their own
  // capacity, so the commonest one across them is a better guess than the
  // built-in default — which is what's used while there are no bookings yet.
  // This reads how big a room is, never how many are free: what's already
  // booked is the Rooms tab's question, not this tab's.
  const planningRoomCapacity = useMemo(() => {
    const tally: Record<number, number> = {};
    bookings.forEach((b) => {
      const cap = Math.max(1, b.room_capacity || DEFAULT_ROOM_CAPACITY);
      tally[cap] = (tally[cap] || 0) + Math.max(1, b.rooms_booked || 1);
    });
    const best = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    return best ? Number(best[0]) : DEFAULT_ROOM_CAPACITY;
  }, [bookings]);

  // Everything the Guests tab counts, in one pass.
  //
  // Two things make this more than a row count. A guest row stands for as many
  // people as its invited_count — rooms and plate counts are sized from that
  // number — so every tile counts people and keeps the row count underneath.
  // And the accommodation question only means something once someone has said
  // yes: a bed held for a guest who hasn't replied is a guess, so the room
  // funnel hangs off the confirmed people rather than off the whole list.
  const guestTotals = useMemo(() => {
    const seatsOf = (g: Guest) => g.invited_count || 1;
    // Parties never share a room with another party, so rooms are counted
    // group by group and rounded up each time. Adding every bed together and
    // dividing once would say three single guests fit in one triple.
    const roomsFor = (people: number) => (people > 0 ? Math.ceil(people / planningRoomCapacity) : 0);

    const byStatus: Record<string, { guests: number; seats: number }> = Object.fromEntries(
      RSVP_STATUSES.map((s) => [s, { guests: 0, seats: 0 }])
    );
    let totalInvited = 0;
    // What the confirmed guests actually replied with. rsvp_submit clamps this
    // to invited_count, so it is only ever the same or fewer — the gap is
    // seats we're holding that nobody is coming to sit in.
    let confirmedAttending = 0;
    scopedGuests.forEach((g) => {
      const st = rsvpStatus(g);
      byStatus[st] = byStatus[st] || { guests: 0, seats: 0 };
      byStatus[st].guests += 1;
      byStatus[st].seats += seatsOf(g);
      totalInvited += seatsOf(g);
      if (st === "confirmed") confirmedAttending += g.rsvp_attending_count ?? seatsOf(g);
    });

    // ---- the room funnel, out of the confirmed people ----
    const confirmed = scopedGuests.filter((g) => rsvpStatus(g) === "confirmed");
    const wantRoom = confirmed.filter((g) => g.accommodation_needed === true);
    const seatsNeeded = wantRoom.reduce((n, g) => n + seatsOf(g), 0);

    // Beds and rooms already found. Guests placed on their own count for their
    // whole row; everyone else is counted once per party rather than once per
    // member, since a party's rooms are booked for the party as a whole.
    let seatsPlaced = 0;
    let guestsPlaced = 0;
    let roomsNeeded = 0;
    let roomsPlaced = 0;
    let roomsPending = 0;
    const wantRoomByParty: Record<string, Guest[]> = {};
    wantRoom.forEach((g) => {
      if (roomPlacementOf(g) === "placed") guestsPlaced += 1;
      if ((assignmentsByGuest[g.id] || []).length > 0) {
        seatsPlaced += seatsOf(g);
        roomsNeeded += roomsFor(seatsOf(g));
        roomsPlaced += roomsFor(seatsOf(g));
        return;
      }
      if (!g.party_id) {
        roomsNeeded += roomsFor(seatsOf(g));
        roomsPending += roomsFor(seatsOf(g));
        return;
      }
      wantRoomByParty[g.party_id] = wantRoomByParty[g.party_id] || [];
      wantRoomByParty[g.party_id].push(g);
    });
    Object.entries(wantRoomByParty).forEach(([partyId, members]) => {
      const want = members.reduce((n, g) => n + seatsOf(g), 0);
      const placed = Math.min(partyPlaced(partyId), want);
      seatsPlaced += placed;
      roomsNeeded += roomsFor(want);
      // The rooms this party actually holds are countable rather than
      // estimated: each slot assignment is one room.
      roomsPlaced += assignments.filter((a) => a.party_id === partyId && a.slot_number !== null && a.slot_number !== undefined).length;
      roomsPending += roomsFor(want - placed);
    });

    // Confirmed, travelling in, and still hasn't said whether they want a
    // room — the question the RSVP page puts only to out-of-station guests.
    // Neither demand nor not: an answer we're still waiting on.
    const stayUnknown = confirmed.filter(
      (g) => g.out_of_station && (g.accommodation_needed === null || g.accommodation_needed === undefined)
    );
    // Rooms asked for by people who haven't replied yet — the demand that
    // lands on us if every outstanding invitation comes back a yes.
    const forecast = scopedGuests.filter(
      (g) => g.accommodation_needed === true && (rsvpStatus(g) === "pending" || rsvpStatus(g) === "draft")
    );

    // ---- plates, out of the confirmed people ----
    // The caterer counts heads, so this counts seats too. "other" keeps its
    // raw answers so the tile can show what they actually were.
    const meals: Record<string, { guests: number; seats: number }> = Object.fromEntries(
      PLATE_BUCKETS.map((b) => [b, { guests: 0, seats: 0 }])
    );
    const otherAnswers = new Set<string>();
    confirmed.forEach((g) => {
      const bucket = plateBucket(g.plate_preference);
      meals[bucket] = meals[bucket] || { guests: 0, seats: 0 };
      meals[bucket].guests += 1;
      meals[bucket].seats += seatsOf(g);
      if (bucket === "other") otherAnswers.add((g.plate_preference || "").trim());
    });

    return {
      count: scopedGuests.length,
      totalInvited,
      byStatus,
      confirmedAttending,
      room: {
        capacity: planningRoomCapacity,
        guestsNeeded: wantRoom.length,
        seatsNeeded,
        roomsNeeded,
        guestsPlaced,
        seatsPlaced,
        roomsPlaced,
        guestsPending: wantRoom.length - guestsPlaced,
        seatsPending: Math.max(seatsNeeded - seatsPlaced, 0),
        roomsPending,
        guestsUnknown: stayUnknown.length,
        seatsUnknown: stayUnknown.reduce((n, g) => n + seatsOf(g), 0),
        roomsUnknown: roomsFor(stayUnknown.reduce((n, g) => n + seatsOf(g), 0)),
        guestsForecast: forecast.length,
        seatsForecast: forecast.reduce((n, g) => n + seatsOf(g), 0),
        roomsForecast: roomsFor(forecast.reduce((n, g) => n + seatsOf(g), 0)),
      },
      meals,
      mealOtherAnswers: Array.from(otherAnswers).filter(Boolean).sort(),
      confirmedSeats: byStatus.confirmed.seats,
    };
    // roomPlacementOf and partyPlaced read assignments and the party index,
    // both of which are listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedGuests, assignments, assignmentsByGuest, membersByParty, planningRoomCapacity]);

  function matchesGuestFocus(g: Guest, focus: GuestFocus): boolean {
    const st = rsvpStatus(g);
    switch (focus) {
      case "draft":
      case "pending":
      case "confirmed":
      case "declined":
        return st === focus;
      case "room-needed":
        return st === "confirmed" && g.accommodation_needed === true;
      case "room-placed":
        return st === "confirmed" && g.accommodation_needed === true && roomPlacementOf(g) === "placed";
      case "room-pending":
        return st === "confirmed" && g.accommodation_needed === true && roomPlacementOf(g) !== "placed";
      case "room-unknown":
        return st === "confirmed" && !!g.out_of_station && (g.accommodation_needed === null || g.accommodation_needed === undefined);
      case "room-forecast":
        return g.accommodation_needed === true && (st === "pending" || st === "draft");
      default:
        // meal-<bucket>, counted out of the confirmed guests like the tile is.
        return st === "confirmed" && `meal-${plateBucket(g.plate_preference)}` === focus;
    }
  }

  // The accommodation tiles show one unit as their headline and the other
  // underneath, so switching the toggle never hides a reading — it only
  // decides which one is big.
  const roomsMode = guestRoomUnit === "rooms";
  const roomUnitSub = (seats: number, invitations: string) =>
    roomsMode ? `${seats} ${seats === 1 ? "person" : "people"} · ${invitations}` : invitations;

  // The tile you clicked, narrowing the table underneath: a tile that says
  // seven people are still without a bed is only useful if it can hand you
  // the seven rows. Search first, then the tile — both narrow, so a search
  // inside a focused list keeps working the way it reads.
  const focusedGuests = useMemo(
    () => (guestFocus ? filteredGuests.filter((g) => matchesGuestFocus(g, guestFocus)) : filteredGuests),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredGuests, guestFocus, assignments, assignmentsByGuest, membersByParty]
  );
  const pagedGuests = usePagedList(focusedGuests, PAGE_SIZE);

  // ---- events: an umbrella event with its ceremonies underneath ----
  // Parents are the events something else points at; leaves are everything
  // else, and a guest is only ever invited to a leaf.
  const parentEventIds = useMemo(
    () => new Set(timelineEvents.map((e) => e.parent_event_id).filter((x): x is string => !!x)),
    [timelineEvents]
  );
  const sortEvents = (a: TimelineEvent, b: TimelineEvent) =>
    (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
    (a.event_date || "9999").localeCompare(b.event_date || "9999") ||
    a.name.localeCompare(b.name);
  const parentEvents = useMemo(
    () => timelineEvents.filter((e) => parentEventIds.has(e.event_id)).sort(sortEvents),
    [timelineEvents, parentEventIds]
  );
  const leafEvents = useMemo(
    () => timelineEvents.filter((e) => !parentEventIds.has(e.event_id)).sort(sortEvents),
    [timelineEvents, parentEventIds]
  );
  const eventById = useMemo(() => Object.fromEntries(timelineEvents.map((e) => [e.event_id, e])), [timelineEvents]);
  // What the guest form and bulk-edit offer as invitable events. Falls back to
  // the original four slugs while timeline_events is still empty.
  const eventOptions = useMemo(
    () =>
      leafEvents.length > 0
        ? leafEvents.map((e) => ({ value: e.event_id, label: e.name }))
        : EVENTS.map((ev) => ({ value: ev as string, label: ev as string })),
    [leafEvents]
  );

  function startNewEvent(parentId?: string) {
    setEditingEventId("__new__");
    setESlug("");
    setEName("");
    setEParent(parentId || "");
    setEDate("");
    setEStart("");
    setEEnd("");
    setEVenueName("");
    setEVenueAddress("");
    setEVenueMapUrl("");
    setEDressCode("");
    setEGuestNote("");
    setEHeroImage("");
    setENotes("");
    setESortOrder("");
  }

  function startEditEvent(ev: TimelineEvent) {
    setEditingEventId(ev.event_id);
    setESlug(ev.event_id);
    setEName(ev.name);
    setEParent(ev.parent_event_id || "");
    setEDate(ev.event_date || "");
    setEStart((ev.start_time || "").slice(0, 5));
    setEEnd((ev.end_time || "").slice(0, 5));
    setEVenueName(ev.venue_name || "");
    setEVenueAddress(ev.venue_address || "");
    setEVenueMapUrl(ev.venue_map_url || "");
    setEDressCode(ev.dress_code || "");
    setEGuestNote(ev.guest_note || "");
    setEHeroImage(ev.hero_image_url || "");
    setENotes(ev.notes || "");
    setESortOrder(ev.sort_order == null ? "" : String(ev.sort_order));
  }

  function resetEventForm() {
    setEditingEventId(null);
  }

  // The slug is the key guests.events_invited stores, so it is set once at
  // creation and never edited afterwards.
  function slugify(v: string) {
    return v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  async function saveEvent(e: React.FormEvent) {
    e.preventDefault();
    setSavingEvent(true);
    setLoadError(null);
    try {
      const name = eName.trim();
      if (!name) throw new Error("Event name is required");
      const payload = {
        name,
        parent_event_id: eParent || null,
        event_date: eDate || null,
        start_time: eStart || null,
        end_time: eEnd || null,
        venue_name: eVenueName.trim() || null,
        venue_address: eVenueAddress.trim() || null,
        venue_map_url: eVenueMapUrl.trim() || null,
        dress_code: eDressCode.trim() || null,
        guest_note: eGuestNote.trim() || null,
        hero_image_url: eHeroImage.trim() || null,
        notes: eNotes.trim() || null,
        sort_order: eSortOrder === "" ? 0 : Number(eSortOrder),
      };
      if (editingEventId === "__new__") {
        const base = slugify(eSlug || name);
        if (!base) throw new Error("Give the event a name made of letters or numbers");
        if (eventById[base]) throw new Error(`A ceremony with the id "${base}" already exists in this event`);
        // The slug is this table's primary key and so is unique across every
        // wedding in the project, not just this one — and the other weddings'
        // rows are invisible here, so a clash only surfaces as a duplicate-key
        // error. Take the next free suffix rather than making the user guess.
        let slug = base;
        let inserted = false;
        for (let attempt = 1; attempt <= 25 && !inserted; attempt++) {
          const { error } = await supabase
            .from("timeline_events")
            .insert({ event_id: slug, owner_event_id: activeEventId, ...payload });
          if (!error) {
            inserted = true;
          } else if (error.code === "23505") {
            slug = `${base}-${attempt + 1}`;
          } else {
            throw error;
          }
        }
        if (!inserted) throw new Error(`Couldn't find a free id for "${base}" — try a different name.`);
        if (slug !== base) {
          setInfoMessage(`Saved as "${slug}" — the id "${base}" was already taken by another event in this workspace.`);
        }
      } else if (editingEventId) {
        const { error } = await supabase
          .from("timeline_events")
          .update(payload)
          .eq("event_id", editingEventId)
          .eq("owner_event_id", activeEventId);
        if (error) throw error;
      }
      resetEventForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSavingEvent(false);
    }
  }

  // Deleting an event also takes it out of every guest's invite list, so no
  // guest link is left pointing at an event that no longer exists.
  async function deleteEvent(eventId: string) {
    setLoadError(null);
    const affected = guests.filter((g) => (g.events_invited || []).includes(eventId));
    for (const g of affected) {
      const { error } = await supabase
        .from("guests")
        .update({ events_invited: (g.events_invited || []).filter((x) => x !== eventId) })
        .eq("id", g.id);
      if (error) {
        setLoadError(error.message);
        return;
      }
    }
    const { error } = await supabase
      .from("timeline_events")
      .delete()
      .eq("event_id", eventId)
      .eq("owner_event_id", activeEventId);
    if (error) {
      setLoadError(error.message);
      return;
    }
    setInfoMessage(
      `${eventById[eventId]?.name || "Event"} deleted${
        affected.length ? ` — removed from ${affected.length} guest invitation${affected.length === 1 ? "" : "s"}` : ""
      }.`
    );
    resetEventForm();
    await loadAll();
  }

  // Each event's date, from timeline_events (set once via the Sept 2026 clarifying round).
  const eventDateById = useMemo(() => {
    const m: Record<string, string> = {};
    timelineEvents.forEach((e) => {
      if (e.event_date) m[e.event_id] = e.event_date;
    });
    return m;
  }, [timelineEvents]);

  // Full contiguous span (earliest to latest invited event, inclusive) — the guest's
  // needed nights, per the "guests don't travel home and back mid-week" assumption
  // confirmed for this build. Informational regardless of RSVP/accommodation status;
  // callers decide whether to count it as real demand.
  function neededDatesForGuest(g: Guest): string[] {
    const evDates = (g.events_invited || [])
      .map((ev) => eventDateById[ev])
      .filter((d): d is string => !!d)
      .sort();
    if (evDates.length === 0) return [];
    return dateRangeISO(evDates[0], evDates[evDates.length - 1]);
  }

  const weddingDateAxis = useMemo(() => {
    const evDates = Object.values(eventDateById).filter(Boolean).sort();
    if (evDates.length === 0) return [] as string[];
    return dateRangeISO(evDates[0], evDates[evDates.length - 1]);
  }, [eventDateById]);

  // Union of every date that either has an event or falls inside a booking's range —
  // the axis the Calendar tab draws, so a booking outside the wedding window still shows.
  const calendarDates = useMemo(() => {
    const all = new Set<string>();
    weddingDateAxis.forEach((d) => all.add(d));
    bookings.forEach((b) => dateRangeISO(b.start_date, b.end_date).forEach((d) => all.add(d)));
    const arr = Array.from(all).sort();
    if (arr.length === 0) return [] as string[];
    return dateRangeISO(arr[0], arr[arr.length - 1]);
  }, [weddingDateAxis, bookings]);

  const nightsBooked = useMemo(() => {
    const s = new Set<string>();
    bookings.forEach((b) => dateRangeISO(b.start_date, b.end_date).forEach((d) => s.add(d)));
    return Array.from(s);
  }, [bookings]);

  // Beds wanted against beds actually held, night by night — the Calendar
  // tab's second view. Demand is a confirmed guest who asked for a room, on
  // every night their invited ceremonies span; supply here is what's already
  // assigned to somebody, not what's booked and empty (that's the booking
  // grid's job). A whole-stay assignment covers every night of its booking.
  const bedsByNight = useMemo(() => {
    return calendarDates.map((date) => {
      const needGuests = guests.filter(
        (g) =>
          rsvpStatus(g) === "confirmed" &&
          g.accommodation_needed === true &&
          neededDatesForGuest(g).includes(date)
      );
      const needed = needGuests.reduce((n, g) => n + (g.invited_count || 1), 0);
      let assigned = 0;
      assignments.forEach((a) => {
        const b = bookingById[a.room_booking_id];
        if (!b) return;
        const covers = a.assignment_date ? a.assignment_date === date : b.start_date <= date && date <= b.end_date;
        if (!covers) return;
        // A party holds its room through a numbered slot; the older per-guest
        // path carries no headcount, so that guest's own invited count is it.
        if (a.party_id) {
          if (a.slot_number === null || a.slot_number === undefined) return;
          assigned += assignmentHeadcount(a);
        } else if (a.guest_id) {
          assigned += guestById[a.guest_id]?.invited_count || 1;
        }
      });
      return {
        date,
        needed,
        assigned,
        short: Math.max(needed - assigned, 0),
        events: timelineEvents.filter((e) => e.event_date === date).map((e) => e.name),
      };
    });
    // neededDatesForGuest and assignmentHeadcount read the maps listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarDates, guests, assignments, bookingById, guestById, membersByParty, eventDateById, timelineEvents]);

  const demandSupply = useMemo(() => {
    return weddingDateAxis.map((date) => {
      const supply = bookings
        .filter((b) => b.start_date <= date && date <= b.end_date)
        .reduce((s, b) => s + (b.rooms_booked || 0), 0);
      const eventsToday = timelineEvents.filter((e) => e.event_date === date).map((e) => e.name);
      const demandGuests = guests.filter(
        (g) => g.rsvp_status === "confirmed" && g.accommodation_needed === true && neededDatesForGuest(g).includes(date)
      );
      const demandParties = demandGuests.length;
      const demandHeadcount = demandGuests.reduce((s, g) => s + (g.invited_count || 1), 0);
      return { date, supply, eventsToday, demandParties, demandHeadcount, gap: supply - demandParties };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weddingDateAxis, bookings, timelineEvents, guests, eventDateById]);

  const unknownAccommodationConfirmed = useMemo(
    () =>
      guests.filter(
        (g) => g.rsvp_status === "confirmed" && (g.accommodation_needed === null || g.accommodation_needed === undefined)
      ).length,
    [guests]
  );

  const countdown = useMemo(() => {
    if (weddingDateAxis.length === 0) return null;
    const today = new Date().toISOString().slice(0, 10);
    const start = weddingDateAxis[0];
    const end = weddingDateAxis[weddingDateAxis.length - 1];
    if (today < start) {
      const days = dateRangeISO(today, start).length - 1;
      return `${days} day${days === 1 ? "" : "s"} to go`;
    }
    if (today <= end) return "Happening now";
    return "Celebrated ✓";
  }, [weddingDateAxis]);

  async function saveVendor(e: React.FormEvent) {
    e.preventDefault();
    setSavingVendor(true);
    setLoadError(null);
    try {
      const payload = {
        name: vName.trim(),
        category: vCategory,
        platform: vPlatform || null,
        contact_name: vContactName || null,
        contact_phone: vContactPhone || null,
        booking_link: vBookingLink || null,
        notes: vNotes || null,
        total_cost: vTotalCost === "" ? null : Number(vTotalCost),
        amount_paid: vAmountPaid === "" ? 0 : Number(vAmountPaid),
      };
      if (!payload.name) throw new Error("Vendor name is required");
      if (editingVendorId === "__new__") {
        const { error } = await supabase.from("vendors").insert({ ...payload, event_id: activeEventId });
        if (error) throw error;
      } else if (editingVendorId) {
        const { error } = await supabase.from("vendors").update(payload).eq("id", editingVendorId);
        if (error) throw error;
      }
      resetVendorForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSavingVendor(false);
    }
  }

  function startEditVendor(v: Vendor) {
    setEditingVendorId(v.id);
    setVName(v.name);
    setVCategory(v.category);
    setVPlatform(v.platform || "");
    setVContactName(v.contact_name || "");
    setVContactPhone(v.contact_phone || "");
    setVBookingLink(v.booking_link || "");
    setVNotes(v.notes || "");
    setVTotalCost(v.total_cost === null || v.total_cost === undefined ? "" : String(v.total_cost));
    setVAmountPaid(String(v.amount_paid ?? 0));
  }

  function startNewVendor() {
    setEditingVendorId("__new__");
    setVName("");
    setVCategory("accommodation");
    setVPlatform("");
    setVContactName("");
    setVContactPhone("");
    setVBookingLink("");
    setVNotes("");
    setVTotalCost("");
    setVAmountPaid("");
  }

  function resetVendorForm() {
    setEditingVendorId(null);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileSaved(false);
    setLoadError(null);
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: profileName.trim() || null } });
    setProfileSaving(false);
    if (error) {
      setLoadError(error.message);
      return;
    }
    if (data?.user) setSession((prev: any) => (prev ? { ...prev, user: data.user } : prev));
    setProfileSaved(true);
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);
    const check = checkPassword(newPassword);
    if (!check.ok) {
      setPasswordError(`That password still needs ${check.missing}.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The two passwords don't match.");
      return;
    }
    setPasswordSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPasswordSaving(false);
    if (error) {
      const weak = weakPasswordReasons(error);
      setPasswordError(weak ? describeWeakPassword(weak) : error.message);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPasswordSaved(true);
    // Whatever was weak about the old password is no longer true.
    clearWeakPassword();
    setWeakPassword(null);
  }

  // ---- invite message templates ----
  function startNewTemplate() {
    setEditingTemplateId("__new__");
    setTName("");
    setTBody("Hi {{name}}!\n\n{{rsvp_link}}\n\n— Subhadip & Sneha");
    setTVideo("");
  }

  function startEditTemplate(t: MessageTemplate) {
    setEditingTemplateId(t.id);
    setTName(t.name);
    setTBody(t.body);
    setTVideo(t.video_url || "");
  }

  function resetTemplateForm() {
    setEditingTemplateId(null);
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingTemplate(true);
    setLoadError(null);
    try {
      const name = tName.trim();
      const body = tBody.trim();
      if (!name) throw new Error("Give the template a name");
      if (!body) throw new Error("The message can't be empty");
      const payload = { name, body, video_url: tVideo.trim() || null, updated_at: new Date().toISOString() };
      if (editingTemplateId === "__new__") {
        // The very first template becomes the active one, so a fresh project
        // never ends up with templates that nothing uses.
        const { error } = await supabase
          .from("message_templates")
          .insert({ ...payload, event_id: activeEventId, is_active: messageTemplates.length === 0 });
        if (error) throw error;
      } else if (editingTemplateId) {
        const { error } = await supabase.from("message_templates").update(payload).eq("id", editingTemplateId);
        if (error) throw error;
      }
      resetTemplateForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSavingTemplate(false);
    }
  }

  // Goes through the database function so the two writes happen together and
  // the "exactly one active" index is never tripped by ordering.
  async function activateTemplate(id: string) {
    setLoadError(null);
    const { error } = await supabase.rpc("set_active_message_template", { p_id: id });
    if (error) {
      setLoadError(error.message);
      return;
    }
    await loadAll();
  }

  async function deleteTemplate(id: string) {
    setLoadError(null);
    const { error } = await supabase.from("message_templates").delete().eq("id", id);
    if (error) {
      setLoadError(error.message);
      return;
    }
    await loadAll();
  }

  async function saveHotelLocation(hotelId: string) {
    const value = hotelLocationEdits[hotelId];
    if (value === undefined) return;
    setSavingHotelId(hotelId);
    const { error } = await supabase.from("hotels").update({ location: value.trim() || null }).eq("id", hotelId);
    setSavingHotelId(null);
    if (error) {
      setLoadError(error.message);
      return;
    }
    setHotelLocationEdits((prev) => {
      const next = { ...prev };
      delete next[hotelId];
      return next;
    });
    await loadAll();
  }

  // Guest ids used to be counted off what this browser had loaded ("g001",
  // "g002"). That was safe with one wedding and isn't with several — two events
  // would both reach for g001 and the second insert would collide on the
  // primary key. Ids are generated instead; nothing shows them to anyone.
  function nextGuestId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function startEditGuest(g: Guest) {
    setEditingGuestId(g.id);
    setGName(g.name);
    setGSide(g.side || "");
    setGCategory(g.category || "");
    setGOutOfStation(!!g.out_of_station);
    setGInvitedCount(String(g.invited_count ?? 1));
    setGRsvp(rsvpStatus(g) as RsvpStatus);
    setGEvents(g.events_invited || []);
    setGAccommodation(g.accommodation_needed === null || g.accommodation_needed === undefined ? "" : String(g.accommodation_needed));
    setGPlatePref(g.plate_preference || "");
    setGContact(g.contact || "");
  }

  function startNewGuest() {
    setEditingGuestId("__new__");
    setGName("");
    setGSide("");
    setGCategory("");
    setGOutOfStation(false);
    setGInvitedCount("1");
    setGRsvp("draft");
    setGEvents(eventOptions.length ? eventOptions.map((ev) => ev.value) : [...EVENTS]);
    setGAccommodation("");
    setGPlatePref("");
    setGContact("");
  }

  function resetGuestForm() {
    setEditingGuestId(null);
  }

  function toggleGEvent(ev: string) {
    setGEvents((prev) => (prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]));
  }

  async function saveGuest(e: React.FormEvent) {
    e.preventDefault();
    setSavingGuest(true);
    setLoadError(null);
    try {
      const payload = {
        name: gName.trim(),
        side: gSide || null,
        category: gCategory || null,
        out_of_station: gOutOfStation,
        invited_count: Number(gInvitedCount) || 1,
        rsvp_status: gRsvp,
        events_invited: gEvents,
        accommodation_needed: gAccommodation === "" ? null : gAccommodation === "true",
        plate_preference: gPlatePref || null,
        contact: gContact || null,
      };
      if (!payload.name) throw new Error("Guest name is required");

      if (editingGuestId === "__new__") {
        const { error } = await supabase.from("guests").insert({ id: nextGuestId(), event_id: activeEventId, ...payload });
        if (error) throw error;
      } else if (editingGuestId) {
        const { error } = await supabase.from("guests").update(payload).eq("id", editingGuestId);
        if (error) throw error;
      }
      resetGuestForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSavingGuest(false);
    }
  }

  // Guests whose invite covers more than one person but who aren't in a party
  // yet — each needs a party so their room can be sized to the headcount.
  const guestsNeedingParty = useMemo(
    () => guests.filter((g) => (g.invited_count || 1) > 1 && !g.party_id),
    [guests]
  );

  // Creates one party per such guest, named after them and headed by them.
  async function createPartiesForLargeInvites() {
    setCreatingParties(true);
    setLoadError(null);
    let made = 0;
    for (const g of guestsNeedingParty) {
      const { data, error } = await supabase
        .from("parties")
        .insert({ name: g.name, head_of_party_guest_id: g.id, notes: null, event_id: activeEventId })
        .select()
        .single();
      if (error) {
        setLoadError(error.message);
        break;
      }
      const { error: linkError } = await supabase.from("guests").update({ party_id: data.id }).eq("id", g.id);
      if (linkError) {
        setLoadError(linkError.message);
        break;
      }
      made++;
    }
    setCreatingParties(false);
    if (made > 0) setInfoMessage(`Created ${made} part${made === 1 ? "y" : "ies"} — each sized to that guest's invite count.`);
    await loadAll();
  }

  // The RSVP page no longer shows a guest their invite size, so what they tell
  // us can differ from the number we set aside. Positive = more people coming
  // than we planned for; negative = fewer. Null when there is nothing to
  // compare (no self-reply, no headcount given, or they declined).
  function invitedDelta(g: Guest): number | null {
    if (!g.rsvp_submitted_at || g.rsvp_status !== "confirmed") return null;
    if (g.rsvp_attending_count == null) return null;
    return g.rsvp_attending_count - (g.invited_count ?? 1);
  }

  // Only the over-count needs a decision from us — it's the one that breaks
  // room sizing and plate counts, both of which are driven by invited_count.
  const guestsOverInvited = useMemo(() => guests.filter((g) => (invitedDelta(g) ?? 0) > 0), [guests]);

  // Take the guest at their word: raise our planning number to the headcount
  // they replied with. Room and plate maths follow from invited_count.
  async function syncInvitedToReplies() {
    setSyncingInvited(true);
    setLoadError(null);
    let done = 0;
    for (const g of guestsOverInvited) {
      const { error } = await supabase
        .from("guests")
        .update({ invited_count: g.rsvp_attending_count })
        .eq("id", g.id);
      if (error) {
        setLoadError(error.message);
        break;
      }
      done++;
    }
    setSyncingInvited(false);
    if (done > 0) setInfoMessage(`Updated ${done} guest${done === 1 ? "" : "s"} to the headcount they replied with.`);
    await loadAll();
  }

  // Headcount of whoever is ticked in the open party modal, so the dialog can
  // show the size the party will actually be before it's saved.
  const pMemberHeadcount = useMemo(
    () => guests.filter((g) => pMemberIds.has(g.id)).reduce((n, g) => n + (g.invited_count || 1), 0),
    [guests, pMemberIds]
  );

  // ---- parties: group guests into a shared-room unit ----
  function startNewParty(prefillGuestIds?: string[]) {
    setPartyModalId("__new__");
    setPName("");
    setPHeadGuestId("");
    setPNotes("");
    setPMemberIds(new Set(prefillGuestIds || []));
  }

  function startEditParty(p: Party) {
    setPartyModalId(p.id);
    setPName(p.name);
    setPHeadGuestId(p.head_of_party_guest_id || "");
    setPNotes(p.notes || "");
    setPMemberIds(new Set((membersByParty[p.id] || []).map((g) => g.id)));
  }

  function resetPartyForm() {
    setPartyModalId(null);
  }

  function togglePartyMember(guestId: string) {
    setPMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(guestId)) next.delete(guestId);
      else next.add(guestId);
      return next;
    });
  }

  async function saveParty(e: React.FormEvent) {
    e.preventDefault();
    setSavingParty(true);
    setLoadError(null);
    try {
      const name = pName.trim();
      if (!name) throw new Error("Party name is required");
      const memberIds = Array.from(pMemberIds);
      const headId = pHeadGuestId && memberIds.includes(pHeadGuestId) ? pHeadGuestId : null;

      let partyId = partyModalId;
      if (partyModalId === "__new__") {
        const { data, error } = await supabase
          .from("parties")
          .insert({ name, head_of_party_guest_id: headId, notes: pNotes || null, event_id: activeEventId })
          .select()
          .single();
        if (error) throw error;
        partyId = data.id;
      } else if (partyModalId) {
        const { error } = await supabase
          .from("parties")
          .update({ name, head_of_party_guest_id: headId, notes: pNotes || null })
          .eq("id", partyModalId);
        if (error) throw error;
      }

      // Sync membership: anyone newly checked joins this party; anyone
      // previously in this party but now unchecked falls back to no party.
      const previousMembers = partyModalId && partyModalId !== "__new__" ? (membersByParty[partyModalId] || []).map((g) => g.id) : [];
      const toAdd = memberIds.filter((id) => !previousMembers.includes(id));
      const toRemove = previousMembers.filter((id) => !memberIds.includes(id));
      if (toAdd.length > 0) {
        const { error } = await supabase.from("guests").update({ party_id: partyId }).in("id", toAdd);
        if (error) throw error;
      }
      if (toRemove.length > 0) {
        const { error } = await supabase.from("guests").update({ party_id: null }).in("id", toRemove);
        if (error) throw error;
      }

      resetPartyForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSavingParty(false);
    }
  }

  async function deleteParty(partyId: string) {
    setLoadError(null);
    // Guests fall back to "no party" (guests.party_id is ON DELETE SET NULL);
    // any room-slot assignment for this party is removed (ON DELETE CASCADE).
    const { error } = await supabase.from("parties").delete().eq("id", partyId);
    if (error) {
      setLoadError(error.message);
      return;
    }
    setInfoMessage(`${partyById[partyId]?.name || "Party"} deleted — its guests are now unassigned to any party.`);
    await loadAll();
  }

  // ---- room slots: assign a party to one numbered room within a booking ----
  function openRoomSlots(bookingId: string) {
    setSlotsModalBookingId(bookingId);
    setSlotPickerOpenFor(null);
    setSlotPickerPartyId("");
  }

  // Places a party starting at one room and spilling into the next free rooms
  // of the same booking until everyone has a bed. A party of 5 against rooms
  // of 3 takes this room fully and 2 beds in the next free one.
  async function assignPartyToSlot(bookingId: string, slotNumber: number, partyId: string) {
    if (!partyId) return;
    const booking = bookingById[bookingId];
    if (!booking) return;
    setSavingSlot(true);
    setLoadError(null);

    const capacity = bookingCapacity(booking);
    const slotMap = slotsByBooking[bookingId] || {};
    const existing = slotMap[slotNumber];
    const total = partyHeadcount(partyId);
    let remaining = total - partyPlaced(partyId, existing?.id);

    if (remaining <= 0) {
      setSavingSlot(false);
      setLoadError(`${partyById[partyId]?.name || "That party"} already has a bed for everyone.`);
      return;
    }

    // this room first, then every other free room in ascending order
    const take = Math.min(capacity, remaining);
    remaining -= take;
    const inserts: any[] = [];
    if (existing) {
      const { error } = await supabase
        .from("room_assignments")
        .update({ party_id: partyId, headcount: take })
        .eq("id", existing.id);
      if (error) {
        setSavingSlot(false);
        setLoadError(error.message);
        return;
      }
    } else {
      inserts.push({
        room_booking_id: bookingId,
        party_id: partyId,
        slot_number: slotNumber,
        assignment_date: null,
        guest_id: null,
        room_label: `Room ${slotNumber}`,
        headcount: take,
      });
    }

    for (let n = 1; n <= booking.rooms_booked && remaining > 0; n++) {
      if (n === slotNumber || slotMap[n]) continue;
      const spill = Math.min(capacity, remaining);
      remaining -= spill;
      inserts.push({
        room_booking_id: bookingId,
        party_id: partyId,
        slot_number: n,
        assignment_date: null,
        guest_id: null,
        room_label: `Room ${n}`,
        headcount: spill,
      });
    }

    if (inserts.length > 0) {
      const { error } = await supabase.from("room_assignments").insert(inserts);
      if (error) {
        setSavingSlot(false);
        setLoadError(error.message);
        return;
      }
    }

    setSavingSlot(false);
    setSlotPickerOpenFor(null);
    setSlotPickerPartyId("");
    const name = partyById[partyId]?.name || "Party";
    const roomsUsed = inserts.length + (existing ? 1 : 0);
    if (remaining > 0) {
      setInfoMessage(
        `${name}: ${total - remaining} of ${total} placed across ${roomsUsed} room${roomsUsed === 1 ? "" : "s"} — ${remaining} still need a bed, and this booking has no free rooms left.`
      );
    } else if (roomsUsed > 1) {
      setInfoMessage(`${name} (${total} people) placed across ${roomsUsed} rooms.`);
    }
    await loadAll();
  }

  async function clearSlot(assignmentId: string) {
    setSavingSlot(true);
    const { error } = await supabase.from("room_assignments").delete().eq("id", assignmentId);
    setSavingSlot(false);
    if (error) setLoadError(error.message);
    else await loadAll();
  }

  // Creates an accommodation vendor named after the booking's hotel (reusing
  // one that already carries that name) and links the booking to it. Cost is
  // left blank for the user to fill in on the vendor row.
  //
  // `known` maps lowercased vendor name -> id and is carried across a backfill
  // run, so two bookings at the same hotel share one new vendor instead of
  // creating a duplicate each (React state can't update mid-loop).
  async function linkVendorForBooking(b: RoomBooking, known: Map<string, string>): Promise<string | null> {
    const hotel = hotelById[b.hotel_id];
    const name = hotel?.name?.trim() || "Accommodation booking";
    let vendorId = known.get(name.toLowerCase());
    if (!vendorId) {
      const { data, error } = await supabase
        .from("vendors")
        .insert({
          name,
          category: "accommodation",
          contact_name: hotel?.contact_name || null,
          contact_phone: hotel?.contact_phone || null,
          amount_paid: 0,
          event_id: activeEventId,
        })
        .select()
        .single();
      if (error) return error.message;
      vendorId = data.id as string;
      known.set(name.toLowerCase(), vendorId);
    }
    const { error } = await supabase.from("room_bookings").update({ vendor_id: vendorId }).eq("id", b.id);
    return error ? error.message : null;
  }

  // Accommodation vendors that already exist, by lowercased name — the seed
  // for the reuse map above.
  function knownAccommodationVendors() {
    return new Map(accommodationVendors.map((v) => [v.name.trim().toLowerCase(), v.id]));
  }

  async function linkVendor(b: RoomBooking) {
    setLinkingVendorFor(b.id);
    setLoadError(null);
    const err = await linkVendorForBooking(b, knownAccommodationVendors());
    setLinkingVendorFor(null);
    if (err) {
      setLoadError(err);
      return;
    }
    setInfoMessage(`${hotelById[b.hotel_id]?.name || "Booking"} is now linked to a vendor — add its cost in the Vendors table.`);
    await loadAll();
  }

  async function linkAllMissingVendors() {
    setLinkingVendorFor("__all__");
    setLoadError(null);
    const known = knownAccommodationVendors();
    let done = 0;
    for (const b of bookingsWithoutVendor) {
      const err = await linkVendorForBooking(b, known);
      if (err) {
        setLoadError(err);
        break;
      }
      done++;
    }
    setLinkingVendorFor(null);
    if (done > 0) setInfoMessage(`Linked ${done} booking(s) to a vendor — add their costs in the Vendors table.`);
    await loadAll();
  }

  function startEdit(b: RoomBooking) {
    setFEditingBookingId(b.id);
    setFHotelId(b.hotel_id);
    setFNewHotel("");
    setFNewHotelLocation("");
    setFVendorId(b.vendor_id || "");
    setFStart(b.start_date);
    setFEnd(b.end_date);
    setFRooms(String(b.rooms_booked));
    setFCapacity(String(b.room_capacity || DEFAULT_ROOM_CAPACITY));
    setFNotes(b.notes || "");
    setBookingModalOpen(true);
  }

  function startNewBooking() {
    resetForm();
    setBookingModalOpen(true);
  }

  function resetForm() {
    setFEditingBookingId(null);
    setFHotelId("");
    setFNewHotel("");
    setFNewHotelLocation("");
    setFVendorId("");
    setFStart("");
    setFEnd("");
    setFRooms("");
    setFCapacity(String(DEFAULT_ROOM_CAPACITY));
    setFNotes("");
    setBookingModalOpen(false);
  }

  async function saveBooking(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setLoadError(null);
    try {
      let hotelId = fHotelId;
      if (!hotelId && fNewHotel.trim()) {
        const { data, error } = await supabase
          .from("hotels")
          .insert({ name: fNewHotel.trim(), location: fNewHotelLocation.trim() || null, event_id: activeEventId })
          .select()
          .single();
        if (error) throw error;
        hotelId = data.id;
      }
      if (!hotelId) throw new Error("Pick a hotel or enter a new hotel name");
      if (!fVendorId) throw new Error("Pick the vendor this booking is under — its cost is tracked there.");
      if (!fStart || !fEnd) throw new Error("Pick a start and end date");
      if (fEnd < fStart) throw new Error("End date can't be before start date");

      const payload = {
        hotel_id: hotelId,
        vendor_id: fVendorId,
        start_date: fStart,
        end_date: fEnd,
        rooms_booked: Number(fRooms) || 0,
        room_capacity: Math.max(1, Number(fCapacity) || DEFAULT_ROOM_CAPACITY),
        notes: fNotes || null,
      };
      if (fEditingBookingId) {
        const { error } = await supabase.from("room_bookings").update(payload).eq("id", fEditingBookingId);
        if (error) throw error;
      } else {
        // payment_status is NOT NULL in the schema, so a new booking still
        // needs an explicit value even though the form no longer asks.
        const { error } = await supabase
          .from("room_bookings")
          .insert({ ...payload, event_id: activeEventId, payment_status: "pending", amount_paid: 0 });
        if (error) throw error;
      }
      resetForm();
      await loadAll();
    } catch (err: any) {
      setLoadError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  }

  function openGuestAssign(guestId: string) {
    setGuestAssignOpenId(guestAssignOpenId === guestId ? null : guestId);
    setGaBookingId("");
    setGaAllNights(false);
    setGaDates([]);
    setGaRoomLabel("");
    setGaNotes("");
  }

  function toggleGaDate(date: string) {
    setGaDates((prev) => (prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date]));
  }

  function selectGaNeededNights(guest: Guest, booking: RoomBooking) {
    const needed = neededDatesForGuest(guest);
    const bookingDates = dateRangeISO(booking.start_date, booking.end_date);
    const overlap = needed.filter((d) => bookingDates.includes(d));
    setGaDates(overlap);
    setGaAllNights(false);
  }

  async function submitGuestAssign(e: React.FormEvent, guestId: string) {
    e.preventDefault();
    if (!gaBookingId) return;
    if (!gaAllNights && gaDates.length === 0) {
      setLoadError('Pick "whole stay" or at least one specific night before assigning.');
      return;
    }
    const rows = gaAllNights
      ? [
          {
            room_booking_id: gaBookingId,
            guest_id: guestId,
            assignment_date: null,
            room_label: gaRoomLabel || null,
            notes: gaNotes || null,
          },
        ]
      : gaDates.map((d) => ({
          room_booking_id: gaBookingId,
          guest_id: guestId,
          assignment_date: d,
          room_label: gaRoomLabel || null,
          notes: gaNotes || null,
        }));
    const { error } = await supabase.from("room_assignments").insert(rows);
    if (error) {
      setLoadError(error.message);
      return;
    }
    setInfoMessage(`${guestById[guestId]?.name || "Guest"} assigned.`);
    setGuestAssignOpenId(null);
    await loadAll();
  }

  async function removeAssignment(id: string) {
    const { error } = await supabase.from("room_assignments").delete().eq("id", id);
    if (error) setLoadError(error.message);
    else await loadAll();
  }

  // ---- bulk edit: bookings ----
  function toggleBookingSelect(id: string) {
    setSelectedBookingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAllBookingsSelect() {
    setSelectedBookingIds((prev) =>
      prev.size === filteredBookings.length ? new Set() : new Set(filteredBookings.map((b) => b.id))
    );
  }
  function toggleBookingSelectMode() {
    setBookingSelectMode((prev) => {
      if (prev) setSelectedBookingIds(new Set());
      return !prev;
    });
  }
  function exportBookingsCSV() {
    const header = ["Hotel", "Location", "Start", "End", "Nights", "Rooms booked", "Rooms filled", "Vendor", "Parties assigned"];
    const rows = bookings.map((b) => {
      const hotel = hotelById[b.hotel_id];
      const filled = slotsFilledCount(b.id);
      const partyNames = Object.values(slotsByBooking[b.id] || {})
        .map((a) => partyById[a.party_id || ""]?.name)
        .filter(Boolean)
        .join("; ");
      return [
        hotel?.name || "",
        hotel?.location || "",
        b.start_date,
        b.end_date,
        dateRangeISO(b.start_date, b.end_date).length,
        b.rooms_booked,
        filled,
        vendorById[b.vendor_id || ""]?.name || "",
        partyNames,
      ];
    });
    downloadCSV("room-bookings.csv", [header, ...rows]);
  }
  const bookingBulkColumns: BulkColumnConfig[] = useMemo(
    () => [
      {
        key: "vendor_id",
        label: "Vendor",
        type: "select",
        options: [
          { value: "__none__", label: "— none —" },
          ...vendors.filter((v) => v.category === "accommodation").map((v) => ({ value: v.id, label: v.name })),
        ],
      },
    ],
    [vendors]
  );
  async function applyBulkBookings() {
    if (!bulkBookingColumn || selectedBookingIds.size === 0) return;
    setBulkBookingSaving(true);

    let value: any = bulkBookingValue;
    if (bulkBookingColumn === "vendor_id") value = bulkBookingValue === "__none__" ? null : bulkBookingValue;
    const { error } = await supabase
      .from("room_bookings")
      .update({ [bulkBookingColumn]: value })
      .in("id", Array.from(selectedBookingIds));
    if (error) {
      setLoadError(error.message);
      setBulkBookingSaving(false);
      return;
    }
    setInfoMessage(`Updated ${selectedBookingIds.size} booking(s).`);
    setSelectedBookingIds(new Set());
    setBulkBookingColumn("");
    setBulkBookingValue("");
    setBulkBookingConfirming(false);
    setBulkBookingSaving(false);
    await loadAll();
  }

  // ---- bulk edit: guests ----
  function toggleGuestSelect(id: string) {
    setSelectedGuestIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAllGuestsSelect() {
    setSelectedGuestIds((prev) =>
      prev.size === focusedGuests.length ? new Set() : new Set(focusedGuests.map((g) => g.id))
    );
  }
  // Clicking the tile that's already filtering clears it, so a tile is its own
  // off switch and there's no state to hunt for.
  function toggleGuestFocus(focus: GuestFocus) {
    setGuestFocus((prev) => (prev === focus ? null : focus));
  }
  // Ceremonies add up rather than replace each other: picking haldi and then
  // the wedding counts everyone invited to either. Unpicking the last one
  // goes back to the whole list.
  function toggleGuestEventScope(eventId: string) {
    setGuestEventScope((prev) => (prev.includes(eventId) ? prev.filter((e) => e !== eventId) : [...prev, eventId]));
  }
  function toggleGuestSelectMode() {
    setGuestSelectMode((prev) => {
      if (prev) setSelectedGuestIds(new Set());
      return !prev;
    });
  }
  // Exports what's on screen, not the whole table: filtering to the people
  // still without a bed and then exporting everyone would be the wrong file.
  // With no search, ceremony or tile filter on, this is still the whole list.
  function exportGuestsCSV() {
    const header = [
      "Name", "Party", "Side", "Category", "Out of station", "Invited", "Replied headcount", "Headcount vs invited", "RSVP", "Events", "Accommodation needed",
      "Needed nights", "Room assignment", "Plate preference", "Contact",
    ];
    const rows = focusedGuests.map((g) => {
      const needed = neededDatesForGuest(g);
      const party = g.party_id ? partyById[g.party_id] : undefined;
      const partySlot = party ? Object.values(slotsByBooking).flatMap((s) => Object.entries(s)).find(([, a]) => a.party_id === party.id) : undefined;
      const ownAssignments = assignmentsByGuest[g.id] || [];
      const roomLabel = partySlot
        ? `${hotelById[bookingById[partySlot[1].room_booking_id]?.hotel_id || ""]?.name || "?"} — Room ${partySlot[0]}`
        : ownAssignments.map((a) => `${hotelById[bookingById[a.room_booking_id]?.hotel_id || ""]?.name || "?"}${a.assignment_date ? " (" + a.assignment_date + ")" : ""}`).join("; ");
      return [
        g.name,
        party?.name || "",
        g.side || "",
        g.category || "",
        g.out_of_station ? "yes" : "no",
        g.invited_count ?? 1,
        g.rsvp_attending_count ?? "",
        (() => {
          const d = invitedDelta(g);
          return d === null || d === 0 ? "" : d > 0 ? `+${d} over invited` : `${-d} fewer than invited`;
        })(),
        rsvpStatus(g),
        (g.events_invited || []).join(", "),
        g.accommodation_needed === null || g.accommodation_needed === undefined ? "" : g.accommodation_needed ? "yes" : "no",
        needed.length ? `${needed[0]} → ${needed[needed.length - 1]}` : "",
        roomLabel,
        g.plate_preference || "",
        g.contact || "",
      ];
    });
    downloadCSV("guests.csv", [header, ...rows]);
  }
  const guestBulkColumns: BulkColumnConfig[] = [
    {
      key: "rsvp_status",
      label: "RSVP status",
      type: "select",
      options: RSVP_STATUSES.map((s) => ({ value: s as string, label: s[0].toUpperCase() + s.slice(1) })),
    },
    {
      key: "accommodation_needed",
      label: "Accommodation need",
      type: "select",
      options: [
        { value: "true", label: "Needed" },
        { value: "false", label: "Not needed" },
        { value: "unknown", label: "Unknown" },
      ],
    },
    {
      key: "side",
      label: "Side",
      type: "select",
      options: [
        { value: "bride", label: "Bride's side" },
        { value: "groom", label: "Groom's side" },
      ],
    },
    {
      key: "category",
      label: "Category",
      type: "select",
      options: GUEST_CATEGORIES.map((c) => ({ value: c, label: c })),
    },
    {
      key: "out_of_station",
      label: "Out of station",
      type: "select",
      options: [
        { value: "true", label: "Travelling in" },
        { value: "false", label: "Local" },
      ],
    },
    {
      key: "events_invited",
      label: "Events invited (replaces each guest's list)",
      type: "multiselect",
      options: eventOptions,
    },
    {
      key: "party_id",
      label: "Party (groups guests to share one room)",
      type: "select",
      options: [{ value: "__none__", label: "— no party —" }, ...parties.map((p) => ({ value: p.id, label: p.name }))],
    },
  ];
  async function applyBulkGuests() {
    if (!bulkGuestColumn || selectedGuestIds.size === 0) return;
    setBulkGuestSaving(true);
    let value: any = bulkGuestValue;
    if (bulkGuestColumn === "accommodation_needed") {
      value = bulkGuestValue === "true" ? true : bulkGuestValue === "false" ? false : null;
    }
    if (bulkGuestColumn === "out_of_station") {
      value = bulkGuestValue === "true";
    }
    if (bulkGuestColumn === "events_invited") {
      value = bulkGuestValue ? bulkGuestValue.split(",").filter(Boolean) : [];
    }
    if (bulkGuestColumn === "party_id") {
      value = bulkGuestValue === "__none__" ? null : bulkGuestValue;
    }
    const { error } = await supabase
      .from("guests")
      .update({ [bulkGuestColumn]: value })
      .in("id", Array.from(selectedGuestIds));
    if (error) {
      setLoadError(error.message);
      setBulkGuestSaving(false);
      return;
    }
    setInfoMessage(`Updated ${selectedGuestIds.size} guest(s).`);
    setSelectedGuestIds(new Set());
    setBulkGuestColumn("");
    setBulkGuestValue("");
    setBulkGuestConfirming(false);
    setBulkGuestSaving(false);
    await loadAll();
  }

  // ---- bulk edit: vendors ----
  function exportVendorsCSV() {
    const header = ["Name", "Category", "Platform", "Contact name", "Contact phone", "Booking link", "Total cost", "Amount paid", "Notes"];
    const rows = vendors.map((v) => [
      v.name,
      v.category,
      v.platform || "",
      v.contact_name || "",
      v.contact_phone || "",
      v.booking_link || "",
      v.total_cost ?? "",
      v.amount_paid ?? 0,
      v.notes || "",
    ]);
    downloadCSV("vendors.csv", [header, ...rows]);
  }
  function toggleVendorSelect(id: string) {
    setSelectedVendorIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAllVendorsSelect() {
    setSelectedVendorIds((prev) =>
      prev.size === filteredVendors.length ? new Set() : new Set(filteredVendors.map((v) => v.id))
    );
  }
  const vendorBulkColumns: BulkColumnConfig[] = [
    {
      key: "category",
      label: "Category",
      type: "select",
      options: VENDOR_CATEGORIES.map((c) => ({ value: c, label: VENDOR_CATEGORY_LABELS[c] })),
    },
    { key: "platform", label: "Platform", type: "text" },
    { key: "total_cost", label: "Total cost (₹)", type: "text" },
    { key: "amount_paid", label: "Amount paid (₹)", type: "text" },
  ];
  async function applyBulkVendors() {
    if (!bulkVendorColumn || selectedVendorIds.size === 0) return;
    setBulkVendorSaving(true);
    const value: any =
      bulkVendorColumn === "total_cost" || bulkVendorColumn === "amount_paid" ? Number(bulkVendorValue) || 0 : bulkVendorValue;
    const { error } = await supabase
      .from("vendors")
      .update({ [bulkVendorColumn]: value })
      .in("id", Array.from(selectedVendorIds));
    if (error) {
      setLoadError(error.message);
      setBulkVendorSaving(false);
      return;
    }
    setInfoMessage(`Updated ${selectedVendorIds.size} vendor(s).`);
    setSelectedVendorIds(new Set());
    setBulkVendorColumn("");
    setBulkVendorValue("");
    setBulkVendorConfirming(false);
    setBulkVendorSaving(false);
    await loadAll();
  }

  // ---- bulk upload: a filled-in CSV template ----
  //
  // The dialog has already read the file and shown, row by row, what it will
  // do; everything below is the writing. New rows go in as one bulk insert —
  // every object carrying the same set of columns, which is what `insertPayloads`
  // is for — and each matched row is updated on its own, because a bulk update
  // would need one statement per distinct set of values anyway.
  const importContext: ImportContext = useMemo(() => ({ eventOptions }), [eventOptions]);

  async function runImport(
    table: "guests" | "vendors",
    fields: ImportField[],
    plan: ImportPlan,
    onProgress: (done: number) => void
  ): Promise<BulkUploadResult> {
    if (!activeEventId) throw new Error("No wedding is open.");
    let done = 0;
    try {
      // Inserts first: a file that both adds and updates should leave the list
      // complete even if a later update fails.
      const toInsert = insertPayloads(fields, plan.creates, importContext).map((row) => ({
        ...row,
        event_id: activeEventId,
        // Vendor ids are generated by the database; guest ids never were.
        ...(table === "guests" ? { id: nextGuestId() } : {}),
      }));
      for (let i = 0; i < toInsert.length; i += 200) {
        const chunk = toInsert.slice(i, i + 200);
        const { error } = await supabase.from(table).insert(chunk);
        if (error) throw new Error(`${error.message} (stopped after writing ${done} row(s))`);
        done += chunk.length;
        onProgress(done);
      }

      for (let i = 0; i < plan.updates.length; i += IMPORT_UPDATE_BATCH) {
        const chunk = plan.updates.slice(i, i + IMPORT_UPDATE_BATCH);
        const results = await Promise.all(
          chunk.map((row) => supabase.from(table).update(row.payload).eq("id", row.targetId!))
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) throw new Error(`${failed.error.message} (stopped after writing ${done} row(s))`);
        done += chunk.length;
        onProgress(done);
      }
    } finally {
      // Whatever went in before a failure is already there, so the table has to
      // catch up either way — and re-uploading the same file then reads those
      // rows as updates rather than adding them twice.
      await loadAll();
    }
    return { created: plan.creates.length, updated: plan.updates.length };
  }

  function bulkUploadDone(noun: string, result: BulkUploadResult) {
    const parts: string[] = [];
    if (result.created) parts.push(`added ${result.created}`);
    if (result.updated) parts.push(`updated ${result.updated}`);
    if (parts.length) setInfoMessage(`Bulk upload: ${parts.join(", ")} ${noun}.`);
  }

  if (!authChecked) {
    return (
      <Centered>
        <Loader2 size={28} className="spin" color="var(--color-primary)" />
      </Centered>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  const accountEmail: string = session.user.email || "";
  const displayName: string = session.user.user_metadata?.display_name || accountEmail.split("@")[0] || "You";

  // No event chosen yet — either this account has none, has several, or asked
  // to switch. Nothing below this point renders without one.
  if (!activeEventId || switchingEvent) {
    return (
      <EventPicker
        events={events}
        loading={eventsLoading}
        accountEmail={accountEmail}
        onPick={(id) => {
          setActiveEventId(id);
          setSwitchingEvent(false);
          setDataLoaded(false);
          setTab("rooms");
        }}
        onCreated={async (id) => {
          await refreshEvents();
          setActiveEventId(id);
          setSwitchingEvent(false);
          setDataLoaded(false);
          setTab("events");
        }}
        onCancel={switchingEvent && activeEventId ? () => setSwitchingEvent(false) : undefined}
        onSignOut={signOut}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.key === tab)!;

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="sidebar-brand" style={{ padding: "22px 20px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HeartHandshake size={20} color="var(--color-primary)" />
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 17 }}>Command Deck</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginTop: 4 }}>
            {[activeEvent?.name, activeEvent?.wedding_date].filter(Boolean).join(" · ") || "Your event"}
          </div>
        </div>

        {/* Which event this deck is showing, and the way out to the others. */}
        <div className="sidebar-event" style={{ padding: "0 14px 10px" }}>
          <button
            type="button"
            className="btn-anim"
            onClick={() => setSwitchingEvent(true)}
            title="Switch to another event"
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 10px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              background: "var(--color-surface)",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <HeartHandshake size={14} color="var(--color-primary)" style={{ flexShrink: 0 }} />
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {activeEvent?.name || "Event"}
              </span>
              <span style={{ display: "block", fontSize: 10.5, color: "var(--color-text-faint)" }}>
                {role ? ROLE_LABELS[role] : ""}
                {events.length > 1 ? ` · ${events.length} events` : ""}
              </span>
            </span>
            <ChevronsUpDown size={13} color="var(--color-text-faint)" style={{ flexShrink: 0 }} />
          </button>
        </div>
        <nav className="sidebar-nav" style={{ display: "flex", flexDirection: "column", gap: 2, padding: "6px 10px", flex: 1 }}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                className="nav-item btn-anim"
                onClick={() => setTab(item.key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 12px",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  background: active ? "var(--gradient-primary)" : "transparent",
                  color: active ? "var(--color-on-primary)" : "var(--color-text)",
                  boxShadow: active ? "var(--shadow-sm)" : "none",
                  fontSize: 13.5,
                  fontWeight: active ? 600 : 500,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <Icon size={17} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-footer" style={{ padding: 14, borderTop: "1px solid var(--color-border)" }}>
          <button
            type="button"
            className="btn-anim account-chip"
            onClick={() => setTab("profile")}
            title="Open your profile"
          >
            <Avatar name={displayName} seed={session.user.email || ""} email={session.user.email || ""} size={30} />
            <span style={{ minWidth: 0, textAlign: "left" }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {displayName}
              </span>
              <span style={{ display: "block", fontSize: 10.5, color: "var(--color-text-faint)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {session.user.email}
              </span>
            </span>
          </button>
          <div className="sidebar-theme" style={{ display: "flex", justifyContent: "center", marginTop: 10 }}>
            <ThemeToggle />
          </div>
          <button
            className="btn-anim"
            style={{ ...btnGhost, width: "100%", justifyContent: "center", marginTop: 8 }}
            onClick={signOut}
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="app-main">
        {dataLoaded && (
          <div
            className="surface-hero fade-in page-hero"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              marginBottom: 22,
              flexWrap: "wrap",
              gap: 12,
              padding: "clamp(16px, 3vw, 22px) clamp(16px, 3vw, 24px)",
              borderRadius: "var(--radius-md)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <div>
              <h1
                style={{
                  fontSize: "clamp(20px, 4vw, 26px)",
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  color: "var(--color-on-primary)",
                }}
              >
                <activeNav.icon size={22} />
                {activeNav.label}
              </h1>
              <p style={{ color: "rgba(255, 250, 247, 0.8)", fontSize: 13, marginTop: 6, maxWidth: 540, lineHeight: 1.55 }}>
                {activeNav.help}
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {countdown && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 14px",
                    borderRadius: 999,
                    background: "rgba(255, 250, 247, 0.16)",
                    border: "1px solid rgba(232, 183, 58, 0.5)",
                    color: "var(--color-on-primary)",
                    fontSize: 12.5,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  <Clock3 size={14} /> {countdown}
                </div>
              )}
              <NotificationBell feed={feed} label="Alerts" />
            </div>
          </div>
        )}

        {loadError && (
          <div
            className="fade-slide-down"
            style={{ ...card, borderColor: "var(--color-danger-fg)", color: "var(--color-danger-fg)", marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start" }}
          >
            <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>{describeAccessError(loadError, role)}</span>
          </div>
        )}

        <InstallPrompt
          surface="deck"
          label="Install the deck"
          hint="Put it on the home screen and hear about new cab requests when it's closed."
        />

        {weakPassword && (
          <div
            className="fade-slide-down"
            style={{ ...card, marginBottom: 16, borderColor: "var(--color-warning-fg)", display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5 }}
          >
            <ShieldAlert size={16} color="var(--color-warning-fg)" style={{ marginTop: 1, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 200 }}>
              {describeWeakPasswordInUse(weakPassword)} You're signed in — change it under Profile when you get a moment.
            </span>
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
              onClick={() => setTab("profile")}
            >
              <Lock size={12} /> Change it
            </button>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => {
                clearWeakPassword();
                setWeakPassword(null);
              }}
              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-faint)", padding: 2 }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {!canEdit && (
          <div
            className="fade-slide-down"
            style={{ ...card, marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, color: "var(--color-text-muted)" }}
          >
            <Eye size={16} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>
              You have view-only access to <strong>{activeEvent?.name}</strong>. Ask an admin on the Sharing tab to give
              you edit access if you need to change something.
            </span>
          </div>
        )}

        {infoMessage && (
          <div
            className="fade-slide-down"
            style={{ ...card, borderColor: "var(--color-primary)", background: "var(--color-surface-alt)", marginBottom: 16, fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}
          >
            <CheckCircle2 size={15} color="var(--color-primary)" />
            {infoMessage}
            <button
              style={{ border: "none", background: "none", color: "var(--color-primary)", cursor: "pointer", fontSize: 13, marginLeft: "auto" }}
              onClick={() => setInfoMessage(null)}
            >
              dismiss
            </button>
          </div>
        )}

        {!dataLoaded && tab !== "profile" && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--color-text-muted)", padding: "40px 0" }}>
            <Loader2 size={18} className="spin" /> Loading your data…
          </div>
        )}

        {dataLoaded && tab === "rooms" && (
          <div key="rooms" className="fade-slide-up">
            <div className="stat-grid stat-grid-4">
              <Tile label="Bookings" value={totals.bookings} />
              <Tile label="Rooms booked" value={totals.roomsBooked} />
              <Tile label="Rooms assigned" value={totals.assigned} />
              <Tile label="Rooms unassigned" value={totals.unassigned} />
            </div>

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={MapIcon}
                  title="Room map"
                  help="Every booked room drawn as a tile, hotel by hotel. Filled tiles show the party staying there — click one to assign, change or clear it."
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={roomQuery} onChange={setRoomQuery} placeholder="Search hotel or party…" width={210} />
                  <div className="view-toggle">
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "map" ? " active" : "")}
                      onClick={() => setRoomView("map")}
                    >
                      <Grid3x3 size={13} /> Map
                    </button>
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "list" ? " active" : "")}
                      onClick={() => setRoomView("list")}
                    >
                      <ListIcon size={13} /> List
                    </button>
                  </div>
                </div>
              </div>

              {bookings.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  No bookings yet — add one under <strong style={{ margin: "0 4px" }}>Vendors → Accommodation bookings</strong>, then come back here to fill the rooms.
                </p>
              ) : filteredRoomBookings.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "center" }}>
                  <Search size={15} />
                  No hotel or party matches “{roomQuery}”.
                </p>
              ) : roomView === "map" ? (
                <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 16 }}>
                  {filteredRoomBookings.map((b) => {
                    const hotel = hotelById[b.hotel_id];
                    const slotMap = slotsByBooking[b.id] || {};
                    const filled = Object.keys(slotMap).length;
                    const isFull = b.rooms_booked > 0 && filled >= b.rooms_booked;
                    const slotNumbers = Array.from({ length: b.rooms_booked }, (_, i) => i + 1);
                    const cap = bookingCapacity(b);
                    const link = hotel?.location ? mapsUrl(hotel.location) : null;
                    return (
                      <div key={b.id} className="floor-panel">
                        <div className="floor-head">
                          <HotelIcon size={17} color="var(--color-primary)" style={{ flexShrink: 0 }} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, fontFamily: "var(--font-heading)" }}>{hotel?.name || "Hotel"}</div>
                            <div style={{ fontSize: 11.5, color: "var(--color-text-faint)", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", marginTop: 2 }}>
                              <CalendarRange size={11} />
                              {b.start_date} → {b.end_date}
                              <span>·</span>
                              <BedDouble size={11} />
                              {cap} per room
                              {hotel?.location && (
                                <>
                                  <span>·</span>
                                  <MapPin size={11} />
                                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{hotel.location}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span
                            style={{
                              padding: "3px 9px",
                              borderRadius: 12,
                              fontSize: 12,
                              fontWeight: isFull ? 700 : 500,
                              whiteSpace: "nowrap",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              background: isFull ? "var(--color-success-bg)" : b.rooms_booked > 0 ? "var(--color-warning-bg)" : "var(--color-surface-alt)",
                              color: isFull ? "var(--color-success-fg)" : b.rooms_booked > 0 ? "var(--color-warning-fg)" : "var(--color-text-faint)",
                            }}
                          >
                            {isFull ? <BadgeCheck size={12} /> : <BedDouble size={12} />}
                            {filled}/{b.rooms_booked}
                          </span>
                          {link && (
                            <a
                              href={link}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-anim"
                              style={{ ...btnGhost, padding: "5px 10px", fontSize: 12, textDecoration: "none" }}
                              title="Open this hotel on Google Maps"
                            >
                              <Navigation size={12} /> Map
                            </a>
                          )}
                          <button type="button" className="btn-anim" style={{ ...btn, padding: "5px 10px", fontSize: 12 }} onClick={() => openRoomSlots(b.id)}>
                            <DoorOpen size={12} /> Manage
                          </button>
                        </div>

                        {b.rooms_booked === 0 ? (
                          <p style={{ margin: "12px 0 0", fontSize: 12.5, color: "var(--color-text-faint)" }}>No rooms on this booking yet.</p>
                        ) : (
                          <div className="room-map-grid">
                            {slotNumbers.map((n) => {
                              const a = slotMap[n];
                              const party = a ? partyById[a.party_id || ""] : undefined;
                              const head = party ? partyContactGuest(party) : undefined;
                              const inRoom = a ? assignmentHeadcount(a) : 0;
                              return (
                                <button
                                  key={n}
                                  type="button"
                                  className={"room-map-tile btn-anim" + (party ? " filled" : "")}
                                  onClick={() => openRoomSlots(b.id)}
                                  title={party ? `Room ${n} — ${party.name}, ${inRoom} of ${cap} bed${cap === 1 ? "" : "s"} used` : `Room ${n} — empty, ${cap} bed${cap === 1 ? "" : "s"}, click to assign a party`}
                                >
                                  <span className="room-map-num">
                                    <Hash size={9} />
                                    {n}
                                  </span>
                                  {party ? (
                                    <>
                                      <Avatar name={party.name} seed={party.name + (head?.contact || "")} size={34} />
                                      <span className="room-map-name">{party.name}</span>
                                      <span className="room-map-sub">
                                        <Users2 size={10} /> {inRoom}/{cap}
                                        {head && <Crown size={10} />}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <DoorOpen size={26} color="var(--color-text-faint)" />
                                      <span className="room-map-sub">
                                        <BedDouble size={10} /> {cap} free
                                      </span>
                                    </>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="scroll-x" style={{ marginTop: 14 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 620 }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                          <th style={th}>Hotel</th>
                          <th style={th}>Where</th>
                          <th style={th}>Nights</th>
                          <th style={th}>Rooms</th>
                          <th style={th}>Rooms filled</th>
                          <th style={th}>Who&rsquo;s staying</th>
                          <th style={th}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedRoomBookings.pageItems.map((b) => {
                          const hotel = hotelById[b.hotel_id];
                          const slotMap = slotsByBooking[b.id] || {};
                          const filled = Object.keys(slotMap).length;
                          const isFull = b.rooms_booked > 0 && filled >= b.rooms_booked;
                          const nights = dateRangeISO(b.start_date, b.end_date);
                          const partyNames = Object.values(slotMap)
                            .map((a) => partyById[a.party_id || ""]?.name)
                            .filter(Boolean);
                          return (
                            <tr key={b.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                              <td style={td}>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  <HotelIcon size={14} color="var(--color-primary)" />
                                  {hotel?.name || "—"}
                                </span>
                              </td>
                              <td style={td}>
                                {hotel?.location ? (
                                  <a
                                    href={mapsUrl(hotel.location)}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 4 }}
                                  >
                                    <MapPin size={12} />
                                    {hotel.location}
                                  </a>
                                ) : (
                                  <span style={{ color: "var(--color-text-faint)" }}>no address set</span>
                                )}
                              </td>
                              <td style={td}>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                  <CalendarRange size={13} color="var(--color-text-faint)" />
                                  {b.start_date === b.end_date ? b.start_date : `${b.start_date} → ${b.end_date} (${nights.length})`}
                                </span>
                              </td>
                              <td style={td}>{b.rooms_booked}</td>
                              <td style={td}>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 12,
                                    fontSize: 12,
                                    fontWeight: isFull ? 700 : 400,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    background: isFull ? "var(--color-success-bg)" : b.rooms_booked > 0 ? "var(--color-warning-bg)" : "var(--color-surface-alt)",
                                    color: isFull ? "var(--color-success-fg)" : b.rooms_booked > 0 ? "var(--color-warning-fg)" : "var(--color-text-faint)",
                                  }}
                                >
                                  {isFull && <CheckCircle2 size={12} />}
                                  {filled}/{b.rooms_booked} {isFull ? "· Full" : ""}
                                </span>
                              </td>
                              <td style={td}>
                                {partyNames.length > 0 ? (
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                    <Users2 size={12} color="var(--color-text-faint)" />
                                    {partyNames.join(", ")}
                                  </span>
                                ) : (
                                  <span style={{ color: "var(--color-text-faint)" }}>nobody yet</span>
                                )}
                              </td>
                              <td style={td}>
                                <button className="btn-anim" style={btn} onClick={() => openRoomSlots(b.id)}>
                                  <DoorOpen size={13} /> Rooms
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pager page={pagedRoomBookings.page} totalPages={pagedRoomBookings.totalPages} totalItems={pagedRoomBookings.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedRoomBookings.setPage} />
                </>
              )}
            </div>

            {(() => {
              const slotsBooking = slotsModalBookingId ? bookingById[slotsModalBookingId] : undefined;
              if (!slotsBooking) return null;
              const hotel = hotelById[slotsBooking.hotel_id];
              const slotMap = slotsByBooking[slotsBooking.id] || {};
              const filled = Object.keys(slotMap).length;
              const isFull = slotsBooking.rooms_booked > 0 && filled >= slotsBooking.rooms_booked;
              const slotNumbers = Array.from({ length: slotsBooking.rooms_booked }, (_, i) => i + 1);
              const capacity = bookingCapacity(slotsBooking);
              return (
                <Modal
                  open={!!slotsModalBookingId}
                  onClose={() => setSlotsModalBookingId(null)}
                  title={`Rooms — ${hotel?.name || "Hotel"}`}
                  icon={DoorOpen}
                  maxWidth={720}
                >
                  <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {slotsBooking.start_date} → {slotsBooking.end_date} · {capacity} bed{capacity === 1 ? "" : "s"} per room, for the whole stay. A party bigger than one room spills into the next free rooms.
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 12,
                        fontSize: 12,
                        fontWeight: isFull ? 700 : 400,
                        background: isFull ? "var(--color-success-bg)" : "var(--color-warning-bg)",
                        color: isFull ? "var(--color-success-fg)" : "var(--color-warning-fg)",
                      }}
                    >
                      {filled}/{slotsBooking.rooms_booked} {isFull ? "· Full" : "filled"}
                    </span>
                  </p>
                  {parties.length === 0 && (
                    <div style={{ ...card, background: "var(--color-accent-light)", border: "none", fontSize: 13, marginBottom: 14 }}>
                      No parties yet — group guests into a party from the Guests tab first, then come back here to assign one to a room.
                    </div>
                  )}
                  <div className="room-slot-grid">
                    {slotNumbers.map((slotNumber) => {
                      const a = slotMap[slotNumber];
                      const party = a ? partyById[a.party_id || ""] : undefined;
                      const waUrl = a ? partyWhatsAppUrl(a) : null;
                      const picking = slotPickerOpenFor === slotNumber;
                      return (
                        <div key={slotNumber} className={"room-slot" + (party ? " filled" : " empty")}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            {party ? <DoorClosed size={15} /> : <DoorOpen size={15} />}
                            <strong style={{ fontSize: 13 }}>Room {slotNumber}</strong>
                          </div>
                          {party ? (
                            <>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                                <Avatar name={party.name} seed={party.name + (partyContactGuest(party)?.contact || "")} size={28} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis" }}>{party.name}</div>
                                  <div style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>
                                    {assignmentHeadcount(a!)} of {partyHeadcount(party.id)} in this room · {capacity} bed{capacity === 1 ? "" : "s"}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                                {waUrl && (
                                  <a href={waUrl} target="_blank" rel="noreferrer" className="btn-anim" style={{ ...btnGhost, padding: "4px 8px", fontSize: 12, color: "var(--color-success-fg)", borderColor: "var(--color-success-fg)" }} title="Share room details on WhatsApp">
                                    <MessageCircle size={12} /> WhatsApp
                                  </a>
                                )}
                                {canEdit && (
                                  <>
                                    <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 8px", fontSize: 12 }} onClick={() => { setSlotPickerOpenFor(slotNumber); setSlotPickerPartyId(a!.party_id || ""); }}>
                                      Change
                                    </button>
                                    <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 8px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }} onClick={() => clearSlot(a!.id)} disabled={savingSlot}>
                                      <Trash2 size={12} /> Clear
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          ) : (
                            <div style={{ marginTop: 8, fontSize: 12.5, color: "var(--color-text-faint)" }}>
                              Empty · {capacity} bed{capacity === 1 ? "" : "s"}
                            </div>
                          )}
                          {!canEdit ? null : picking ? (
                            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                              <select style={{ ...input, fontSize: 12, padding: "5px 8px" }} value={slotPickerPartyId} onChange={(e) => setSlotPickerPartyId(e.target.value)}>
                                <option value="">— choose party —</option>
                                {parties.map((p) => {
                                  const size = partyHeadcount(p.id);
                                  const placed = partyPlaced(p.id, a?.id);
                                  const left = size - placed;
                                  return (
                                    <option key={p.id} value={p.id} disabled={left <= 0}>
                                      {p.name} — {size} {size === 1 ? "person" : "people"}
                                      {placed > 0 ? (left > 0 ? ` · ${left} still need a bed` : " · fully placed") : ""}
                                    </option>
                                  );
                                })}
                              </select>
                              <button type="button" className="btn-anim" style={{ ...btn, padding: "5px 10px", fontSize: 12 }} disabled={!slotPickerPartyId || savingSlot} onClick={() => assignPartyToSlot(slotsBooking.id, slotNumber, slotPickerPartyId)}>
                                {savingSlot ? <Loader2 size={12} className="spin" /> : <CheckCircle2 size={12} />} Save
                              </button>
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 10px", fontSize: 12 }} onClick={() => setSlotPickerOpenFor(null)}>
                                Cancel
                              </button>
                            </div>
                          ) : (
                            !party && (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btn, marginTop: 10, padding: "5px 10px", fontSize: 12 }}
                                onClick={() => {
                                  setSlotPickerOpenFor(slotNumber);
                                  setSlotPickerPartyId("");
                                }}
                                disabled={parties.length === 0}
                              >
                                <UserPlus size={12} /> Assign a party
                              </button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {(assignmentsByBooking[slotsBooking.id] || []).filter((a) => a.slot_number === null || a.slot_number === undefined).length > 0 && (
                    <div style={{ marginTop: 18 }}>
                      <SectionHeader icon={UserPlus} title="Individual guest assignments (legacy)" help="Made per-guest from the Guests tab, before rooms had numbered slots — still honored, shown here for reference." />
                      <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 13 }}>
                        {(assignmentsByBooking[slotsBooking.id] || [])
                          .filter((a) => a.slot_number === null || a.slot_number === undefined)
                          .map((a) => (
                            <li key={a.id}>
                              {guestById[a.guest_id || ""]?.name || "unknown"} — {a.assignment_date || "whole stay"}
                              {a.room_label ? ` — ${a.room_label}` : ""}{" "}
                              <button style={{ border: "none", background: "none", color: "var(--color-danger-fg)", cursor: "pointer", fontSize: 12, display: canEdit ? undefined : "none" }} onClick={() => removeAssignment(a.id)}>
                                remove
                              </button>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                </Modal>
              );
            })()}
          </div>
        )}

        {dataLoaded && tab === "events" && (
          <div key="events" className="fade-slide-up">
            <Modal
              open={!!editingEventId}
              onClose={resetEventForm}
              title={editingEventId === "__new__" ? "Add event" : "Edit event"}
              icon={editingEventId === "__new__" ? Plus : Pencil}
            >
              <FormLegend />
              <form id="event-form" onSubmit={saveEvent}>
                <FormSection title="The event" required help="The name and where this event sits. Everything below this section can be filled in later.">
                  <Field label="Event name" required help="Shown to guests exactly as typed — e.g. Sangeet, Haldi, Wedding (Lagna).">
                    <input
                      style={{ ...input, width: "100%" }}
                      required
                      placeholder="e.g. Sangeet"
                      value={eName}
                      onChange={(e) => setEName(e.target.value)}
                    />
                  </Field>
                  <Field label="Sits inside" help="The umbrella event this ceremony belongs to. Leave as top-level for the celebration itself — guests are only ever invited to the events inside one.">
                    <select style={{ ...input, width: "100%" }} value={eParent} onChange={(e) => setEParent(e.target.value)}>
                      <option value="">no parent — this is a top-level event</option>
                      {timelineEvents
                        .filter((ev) => ev.event_id !== editingEventId)
                        .map((ev) => (
                          <option key={ev.event_id} value={ev.event_id}>
                            inside: {ev.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field
                    label="Event id"
                    help={
                      editingEventId === "__new__"
                        ? "The key stored on each guest's invitation. Leave blank to build it from the name."
                        : "Fixed once created — it is the key stored on every guest's invitation, so renaming it would orphan them. The event name above is free to change."
                    }
                  >
                    {editingEventId === "__new__" ? (
                      <input
                        style={{ ...input, width: "100%" }}
                        placeholder={slugify(eName) || "auto from the name"}
                        value={eSlug}
                        onChange={(e) => setESlug(e.target.value)}
                      />
                    ) : (
                      <input
                        style={{ ...input, width: "100%", color: "var(--color-text-faint)" }}
                        value={eSlug}
                        disabled
                        readOnly
                      />
                    )}
                  </Field>
                </FormSection>

                <FormSection title="When" help="Shown on the guest's invitation. Leave the times blank until they're settled — the date alone still shows.">
                  <Field label="Date">
                    <input style={{ ...input, width: "100%" }} type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} />
                  </Field>
                  <Field label="Starts">
                    <input style={{ ...input, width: "100%" }} type="time" value={eStart} onChange={(e) => setEStart(e.target.value)} />
                  </Field>
                  <Field label="Ends">
                    <input style={{ ...input, width: "100%" }} type="time" value={eEnd} onChange={(e) => setEEnd(e.target.value)} />
                  </Field>
                </FormSection>

                <FormSection title="Where">
                  <Field label="Venue name">
                    <input style={{ ...input, width: "100%" }} placeholder="e.g. Rajbari Bawali" value={eVenueName} onChange={(e) => setEVenueName(e.target.value)} />
                  </Field>
                  <Field label="Address" full>
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="street, area, city, PIN"
                      value={eVenueAddress}
                      onChange={(e) => setEVenueAddress(e.target.value)}
                    />
                  </Field>
                  <Field label="Map link" full help="A Google Maps URL. Guests get an “open map” link next to the address.">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="https://maps.google.com/…"
                      value={eVenueMapUrl}
                      onChange={(e) => setEVenueMapUrl(e.target.value)}
                    />
                  </Field>
                </FormSection>

                <FormSection title="What guests see" help="These appear on the invitation link of every guest invited to this event.">
                  <Field label="Dress code">
                    <input style={{ ...input, width: "100%" }} placeholder="e.g. Traditional" value={eDressCode} onChange={(e) => setEDressCode(e.target.value)} />
                  </Field>
                  <Field label="Order on the guest page" help="Lower numbers come first. Leave at 0 to fall back to date order.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      value={eSortOrder}
                      onChange={(e) => setESortOrder(e.target.value)}
                    />
                  </Field>
                  <Field label="Note for guests" full help="One line of context — arrival times, parking, anything they should know before they set off.">
                    <textarea
                      style={{ ...input, width: "100%", minHeight: 60, resize: "vertical" }}
                      placeholder="e.g. Dinner is served from 8:30pm."
                      value={eGuestNote}
                      onChange={(e) => setEGuestNote(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Photo"
                    full
                    help="A link to a hosted image — it becomes the banner for this ceremony on every invited guest's page. Leave it blank and we draw an illustration for the ceremony instead."
                  >
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <input
                        style={{ ...input, width: "100%" }}
                        placeholder="https://…/haldi.jpg"
                        value={eHeroImage}
                        onChange={(e) => setEHeroImage(e.target.value)}
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {/^https?:\/\//i.test(eHeroImage.trim()) && (
                        <img
                          src={eHeroImage.trim()}
                          alt=""
                          style={{
                            width: 56,
                            height: 40,
                            flexShrink: 0,
                            objectFit: "cover",
                            borderRadius: "var(--radius-sm)",
                            border: "1px solid var(--color-border)",
                          }}
                        />
                      )}
                    </div>
                  </Field>
                </FormSection>

                <FormSection title="For us only" help="Never leaves the Command Deck — no guest can read this, whatever their link.">
                  <Field label="Private note" full>
                    <textarea
                      style={{ ...input, width: "100%", minHeight: 60, resize: "vertical" }}
                      placeholder="vendor reminders, deposits, anything internal"
                      value={eNotes}
                      onChange={(e) => setENotes(e.target.value)}
                    />
                  </Field>
                </FormSection>
              </form>
              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="event-form" disabled={savingEvent}>
                  {savingEvent ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  {savingEvent ? "Saving…" : editingEventId === "__new__" ? "Add" : "Update"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetEventForm}>
                  Cancel
                </button>
                {editingEventId && editingEventId !== "__new__" && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, marginLeft: "auto", color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                    onClick={() => {
                      const invited = guests.filter((g) => (g.events_invited || []).includes(editingEventId)).length;
                      const children = timelineEvents.filter((ev) => ev.parent_event_id === editingEventId).length;
                      if (
                        window.confirm(
                          `Delete "${eName}"?` +
                            (invited ? ` It will be removed from ${invited} guest invitation${invited === 1 ? "" : "s"}.` : "") +
                            (children ? ` ${children} event${children === 1 ? "" : "s"} inside it will become top-level.` : "")
                        )
                      ) {
                        deleteEvent(editingEventId);
                      }
                    }}
                  >
                    <Trash2 size={14} /> Delete event
                  </button>
                )}
              </div>
            </Modal>

            {/* The switches a guest feels on their own invitation. One row per
                thing they can or cannot do — the list is meant to grow. */}
            <div style={{ ...card, marginBottom: 16 }}>
              <SectionHeader
                icon={Smartphone}
                title="What guests can do"
                help="Switches on the guest's own invitation page. Turning one off hides it from every guest at once — it deletes nothing, and it never stops you doing the same job by hand from the deck."
              />
              <div
                style={{
                  display: "flex",
                  gap: 14,
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  marginTop: 16,
                }}
              >
                <div style={{ display: "flex", gap: 10, flex: "1 1 320px", minWidth: 240 }}>
                  <Car size={17} style={{ marginTop: 2, flexShrink: 0, color: "var(--color-primary)" }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14.5 }}>Book a cab</div>
                    <p
                      style={{
                        margin: "3px 0 0",
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: "var(--color-text-muted)",
                        maxWidth: 580,
                      }}
                    >
                      {cabBookingOn
                        ? "Guests who have said they're coming get a Travel & cab tab and can ask for a car on any day. A slot with no driver on duty, or no car big enough for their party, is still refused — better they hear that from the form than at the airport."
                        : "The Travel & cab tab is hidden. A guest who already has a car coming keeps seeing that ride, their PIN and the live map — they simply can't book another. You can still raise rides by hand on the Transport tab."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cabBookingOn}
                  aria-label="Let guests book a cab"
                  title={cabBookingOn ? "Switch cab booking off" : "Switch cab booking on"}
                  className="feature-switch"
                  disabled={!canEdit || savingFeature}
                  onClick={() => setCabBooking(!cabBookingOn)}
                />
              </div>
            </div>

            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={CalendarRange}
                  title="Events"
                  help="A parent event holds the ceremonies inside it. Venue, date, time, dress code and the guest note are exactly what each invited guest sees on their RSVP link — edit here and their page shows it on its next load."
                />
                {canEdit && (
                  <button className="btn-anim" style={btn} onClick={() => startNewEvent()}>
                    <Plus size={14} /> Add event
                  </button>
                )}
              </div>

              {timelineEvents.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
                  No events yet. Add a parent event (the celebration as a whole), then add each ceremony inside it.
                </p>
              ) : (
                <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 16 }}>
                  {[...parentEvents, ...leafEvents.filter((e) => !e.parent_event_id)].map((parent) => {
                    const children = timelineEvents.filter((e) => e.parent_event_id === parent.event_id).sort(sortEvents);
                    return (
                      <div
                        key={parent.event_id}
                        style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", overflow: "hidden" }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                            padding: "12px 14px",
                            background: "var(--color-surface-alt)",
                            borderBottom: children.length ? "1px solid var(--color-border)" : "none",
                          }}
                        >
                          <CalendarRange size={16} color="var(--color-primary)" />
                          <span style={{ fontFamily: "var(--font-heading)", fontSize: 16 }}>{parent.name}</span>
                          <span style={{ fontSize: 12, color: "var(--color-text-faint)" }}>
                            {parent.event_id}
                            {children.length ? ` · ${children.length} inside` : " · nothing inside it yet"}
                          </span>
                          {parent.event_date && (
                            <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{parent.event_date}</span>
                          )}
                          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                            {canEdit && (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                onClick={() => startNewEvent(parent.event_id)}
                              >
                                <Plus size={12} /> Add inside
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                onClick={() => startEditEvent(parent)}
                              >
                                <Pencil size={12} /> Edit
                              </button>
                            )}
                          </div>
                        </div>
                        {children.length > 0 && (
                          <div className="scroll-x">
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 760 }}>
                              <thead>
                                <tr>
                                  <th style={{ ...th, width: 64 }}>Photo</th>
                                  <th style={th}>Event</th>
                                  <th style={th}>Date</th>
                                  <th style={th}>Time</th>
                                  <th style={th}>Venue</th>
                                  <th style={th}>Dress code</th>
                                  <th style={th}>Invited</th>
                                  <th style={th}></th>
                                </tr>
                              </thead>
                              <tbody>
                                {children.map((ev) => {
                                  const invited = guests.filter((g) => (g.events_invited || []).includes(ev.event_id)).length;
                                  return (
                                    <tr key={ev.event_id} className="row-hover">
                                      <td style={td}>
                                        {/* A blank cell here means the guest page falls back to the
                                            ceremony's illustration — fine, but visible at a glance. */}
                                        {ev.hero_image_url ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={ev.hero_image_url}
                                            alt=""
                                            style={{
                                              width: 52,
                                              height: 36,
                                              objectFit: "cover",
                                              borderRadius: "var(--radius-sm)",
                                              border: "1px solid var(--color-border)",
                                              display: "block",
                                            }}
                                          />
                                        ) : (
                                          <span
                                            title="No photo — guests see the illustration for this ceremony"
                                            style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}
                                          >
                                            drawn
                                          </span>
                                        )}
                                      </td>
                                      <td style={td}>
                                        <strong>{ev.name}</strong>
                                        <div style={{ fontSize: 11, color: "var(--color-text-faint)" }}>{ev.event_id}</div>
                                        {ev.guest_note && (
                                          <div style={{ fontSize: 11.5, color: "var(--color-text-muted)", marginTop: 3, maxWidth: 260 }}>
                                            {ev.guest_note}
                                          </div>
                                        )}
                                      </td>
                                      <td style={td}>{ev.event_date || "—"}</td>
                                      <td style={td}>
                                        {ev.start_time
                                          ? `${ev.start_time.slice(0, 5)}${ev.end_time ? `–${ev.end_time.slice(0, 5)}` : ""}`
                                          : "—"}
                                      </td>
                                      <td style={td}>
                                        {ev.venue_name || "—"}
                                        {ev.venue_address && (
                                          <div style={{ fontSize: 11.5, color: "var(--color-text-muted)", maxWidth: 240 }}>{ev.venue_address}</div>
                                        )}
                                        {ev.venue_map_url && (
                                          <a
                                            href={ev.venue_map_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            style={{ fontSize: 11.5, color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3 }}
                                          >
                                            <MapPin size={11} /> map
                                          </a>
                                        )}
                                      </td>
                                      <td style={td}>{ev.dress_code || "—"}</td>
                                      <td style={td}>{invited}</td>
                                      <td style={td}>
                                        {canEdit && (
                                          <button
                                            type="button"
                                            className="btn-anim"
                                            style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                            onClick={() => startEditEvent(ev)}
                                          >
                                            <Pencil size={12} /> Edit
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {dataLoaded && tab === "guests" && (
          <div key="guests" className="fade-slide-up">
            {eventOptions.length > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 14,
                  fontSize: 12.5,
                  color: "var(--color-text-muted)",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CalendarRange size={14} color="var(--color-primary)" /> Counting
                </span>
                <button
                  type="button"
                  className={"chip-toggle btn-anim" + (guestEventScope.length === 0 ? " active" : "")}
                  onClick={() => setGuestEventScope([])}
                >
                  every ceremony
                </button>
                {eventOptions.map((ev) => (
                  <button
                    key={ev.value}
                    type="button"
                    className={"chip-toggle btn-anim" + (guestEventScope.includes(ev.value) ? " active" : "")}
                    onClick={() => toggleGuestEventScope(ev.value)}
                  >
                    {ev.label}
                  </button>
                ))}
                {guestEventScope.length > 0 && (
                  <span style={{ color: "var(--color-text-faint)" }}>
                    — everything below counts only the {guestTotals.count} invited to {guestEventScope.length === 1 ? "it" : "any of these"}.
                  </span>
                )}
              </div>
            )}

            <StatBand
              title="Invitations"
              note="People, not rows — one invitation can stand for a whole family, and rooms and plates are sized from that number."
            />
            <div className="stat-grid stat-grid-5">
              <Tile
                label="Total invited"
                value={guestTotals.totalInvited}
                sub={`across ${invitationsWord(guestTotals.count)}`}
                title="Everyone on the list, whatever they've replied — the sum of every invitation's Invited count."
              />
              <Tile
                label="Not sent"
                value={guestTotals.byStatus.draft.seats}
                sub={invitationsWord(guestTotals.byStatus.draft.guests)}
                tone="muted"
                active={guestFocus === "draft"}
                onClick={() => toggleGuestFocus("draft")}
                title="Still draft: nobody has been handed their link yet. Sending it on WhatsApp is what ends that."
              />
              <Tile
                label="Awaiting reply"
                value={guestTotals.byStatus.pending.seats}
                sub={invitationsWord(guestTotals.byStatus.pending.guests)}
                tone="warning"
                active={guestFocus === "pending"}
                onClick={() => toggleGuestFocus("pending")}
                title="Their link has gone out and they haven't answered. These are the people to chase."
              />
              <Tile
                label="Confirmed"
                value={guestTotals.byStatus.confirmed.seats}
                sub={
                  guestTotals.confirmedAttending !== guestTotals.byStatus.confirmed.seats
                    ? `${guestTotals.confirmedAttending} actually coming`
                    : invitationsWord(guestTotals.byStatus.confirmed.guests)
                }
                tone="success"
                active={guestFocus === "confirmed"}
                onClick={() => toggleGuestFocus("confirmed")}
                title="Seats set aside for the guests who said yes. Where they replied with fewer people than we set aside, the smaller number is underneath — rooms and plates are still sized from the larger one."
              />
              <Tile
                label="Declined"
                value={guestTotals.byStatus.declined.seats}
                sub={invitationsWord(guestTotals.byStatus.declined.guests)}
                tone="muted"
                active={guestFocus === "declined"}
                onClick={() => toggleGuestFocus("declined")}
                title="Said no. Their seats are free again — worth a look before booking another room."
              />
            </div>

            <StatBand
              title="Accommodation"
              note={
                guestRoomUnit === "beds"
                  ? `Out of the ${guestTotals.confirmedSeats} confirmed. A bed held for someone who hasn't replied is a guess, so nothing below counts them.`
                  : `Out of the ${guestTotals.confirmedSeats} confirmed, at ${guestTotals.room.capacity} to a room. A party never shares with another party, so each is rounded up on its own.`
              }
              action={
                <div className="view-toggle">
                  <button
                    type="button"
                    className={"view-toggle-btn" + (guestRoomUnit === "beds" ? " active" : "")}
                    onClick={() => setGuestRoomUnit("beds")}
                  >
                    <Users size={13} /> Beds
                  </button>
                  <button
                    type="button"
                    className={"view-toggle-btn" + (guestRoomUnit === "rooms" ? " active" : "")}
                    onClick={() => setGuestRoomUnit("rooms")}
                  >
                    <DoorClosed size={13} /> Rooms
                  </button>
                </div>
              }
            />
            <div className="stat-grid stat-grid-5">
              <Tile
                label={roomsMode ? "Rooms needed" : "Beds needed"}
                value={roomsMode ? guestTotals.room.roomsNeeded : guestTotals.room.seatsNeeded}
                sub={roomUnitSub(guestTotals.room.seatsNeeded, invitationsWord(guestTotals.room.guestsNeeded))}
                active={guestFocus === "room-needed"}
                onClick={() => toggleGuestFocus("room-needed")}
                title="Confirmed guests who asked for a room — everyone who needs housing, whether or not they have it yet."
              />
              <Tile
                label={roomsMode ? "Rooms in use" : "Beds assigned"}
                value={roomsMode ? guestTotals.room.roomsPlaced : guestTotals.room.seatsPlaced}
                sub={
                  roomsMode
                    ? `${guestTotals.room.seatsPlaced} people · ${guestTotals.room.guestsPlaced} of ${guestTotals.room.guestsNeeded} sorted`
                    : `${guestTotals.room.guestsPlaced} of ${guestTotals.room.guestsNeeded} sorted`
                }
                tone="success"
                active={guestFocus === "room-placed"}
                onClick={() => toggleGuestFocus("room-placed")}
                title="Already in a room, either through their party's slot on the Rooms tab or assigned to a booking on their own. Rooms in use is counted from the slots actually held, not estimated."
              />
              <Tile
                label={roomsMode ? "Rooms still to find" : "Awaiting a room"}
                value={roomsMode ? guestTotals.room.roomsPending : guestTotals.room.seatsPending}
                sub={roomUnitSub(guestTotals.room.seatsPending, invitationsWord(guestTotals.room.guestsPending))}
                tone={guestTotals.room.seatsPending > 0 ? "warning" : "success"}
                active={guestFocus === "room-pending"}
                onClick={() => toggleGuestFocus("room-pending")}
                title="Confirmed, asked for a room, and still without one — including a party whose rooms only hold some of it. This is the number the Rooms tab has to close."
              />
              <Tile
                label="Stay not answered"
                value={roomsMode ? guestTotals.room.roomsUnknown : guestTotals.room.seatsUnknown}
                sub={roomUnitSub(guestTotals.room.seatsUnknown, `${guestTotals.room.guestsUnknown} travelling in`)}
                tone="muted"
                active={guestFocus === "room-unknown"}
                onClick={() => toggleGuestFocus("room-unknown")}
                title="Confirmed and coming from out of station, but hasn't said whether they want a room. Neither demand nor not — an answer still to get."
              />
              <Tile
                label="If the rest say yes"
                value={roomsMode ? guestTotals.room.roomsForecast : guestTotals.room.seatsForecast}
                sub={roomUnitSub(guestTotals.room.seatsForecast, `${guestTotals.room.guestsForecast} yet to reply`)}
                tone="muted"
                active={guestFocus === "room-forecast"}
                onClick={() => toggleGuestFocus("room-forecast")}
                title="Rooms already asked for by people who haven't replied yet. Not demand today, but what lands on top if every outstanding invitation comes back a yes."
              />
            </div>

            <StatBand
              title="Plates"
              note={`Out of the ${guestTotals.confirmedSeats} confirmed — the number the caterer asks for. A guest who hasn't said is counted apart rather than assumed.`}
            />
            <div className="stat-grid stat-grid-6">
              {PLATE_BUCKETS.map((bucket) => {
                const m = guestTotals.meals[bucket] || { guests: 0, seats: 0 };
                const focus = `meal-${bucket}` as GuestFocus;
                return (
                  <Tile
                    key={bucket}
                    label={bucket === "not said" ? "Not said" : bucket[0].toUpperCase() + bucket.slice(1)}
                    value={m.seats}
                    sub={invitationsWord(m.guests)}
                    tone={bucket === "not said" ? (m.seats > 0 ? "warning" : "muted") : bucket === "other" ? "muted" : "brand"}
                    active={guestFocus === focus}
                    onClick={() => toggleGuestFocus(focus)}
                    title={
                      bucket === "not said"
                        ? "Confirmed, but no meal preference on their row — neither theirs nor one you set. The caterer needs these settled."
                        : bucket === "other"
                        ? guestTotals.mealOtherAnswers.length > 0
                          ? `Answers outside the four the RSVP page offers: ${guestTotals.mealOtherAnswers.join(", ")}.`
                          : "Anything typed in that isn't one of the four the RSVP page offers."
                        : `Confirmed guests eating ${bucket}. Spelling is folded together, so "Veg" and "vegetarian" land here too.`
                    }
                  />
                );
              })}
            </div>

            {guestFocus && (
              <div
                className="fade-slide-down"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: -8,
                  marginBottom: 20,
                  fontSize: 13,
                  color: "var(--color-text-muted)",
                }}
              >
                <Filter size={14} color="var(--color-primary)" />
                Showing {focusedGuests.length} of {filteredGuests.length} — {guestFocusLabel(guestFocus)}.
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 10px", fontSize: 12 }} onClick={() => setGuestFocus(null)}>
                  <X size={12} /> Clear
                </button>
              </div>
            )}

            <Modal
              open={!!editingGuestId}
              onClose={resetGuestForm}
              title={editingGuestId === "__new__" ? "Add guest" : "Edit guest"}
              icon={editingGuestId === "__new__" ? Plus : Pencil}
            >
              <FormLegend />
              <form id="guest-form" onSubmit={saveGuest}>
                <FormSection title="Who they are" required>
                  <Field label="Name" required help="As you'd address them on the invitation — this is the name they see on their RSVP page.">
                    <input style={{ ...input, width: "100%" }} required placeholder="e.g. Arun Sen" value={gName} onChange={(e) => setGName(e.target.value)} />
                  </Field>
                  <Field label="Contact" help="Phone number, used for the WhatsApp shortcuts in the guests table. Include the country code.">
                    <input style={{ ...input, width: "100%" }} placeholder="+91…" value={gContact} onChange={(e) => setGContact(e.target.value)} />
                  </Field>
                  <Field label="Side">
                    <select style={{ ...input, width: "100%" }} value={gSide} onChange={(e) => setGSide(e.target.value)}>
                      <option value="">— not set —</option>
                      <option value="bride">bride&apos;s side</option>
                      <option value="groom">groom&apos;s side</option>
                    </select>
                  </Field>
                  <Field label="Category" help="Picks the illustration on their RSVP page — family, friends, colleagues or others.">
                    <select style={{ ...input, width: "100%" }} value={gCategory} onChange={(e) => setGCategory(e.target.value)}>
                      <option value="">— not set —</option>
                      {GUEST_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                </FormSection>

                <FormSection title="Their invitation">
                  <Field label="Invited count" help="How many seats we're setting aside. Guests never see this number — rooms and plate counts are sized from it.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={1}
                      placeholder="1"
                      value={gInvitedCount}
                      onChange={(e) => setGInvitedCount(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="RSVP status"
                    help="Draft until their link goes out — sending it on WhatsApp moves them to pending on its own. Set confirmed or declined yourself for a reply that came by phone or in person; their own reply through the link overwrites it."
                  >
                    <select style={{ ...input, width: "100%" }} value={gRsvp} onChange={(e) => setGRsvp(e.target.value as RsvpStatus)}>
                      {RSVP_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Events invited to" full group help="Only these appear on their invitation link, with the venue and timing of each. Manage the events themselves on the Events tab.">
                    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      {eventOptions.map((ev) => (
                        <label key={ev.value} style={{ fontSize: 13, display: "flex", gap: 4, alignItems: "center" }}>
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            checked={gEvents.includes(ev.value)}
                            onChange={() => toggleGEvent(ev.value)}
                          />
                          {ev.label}
                        </label>
                      ))}
                      <button type="button" className="btn-anim" style={btnGhost} onClick={() => setGEvents(eventOptions.map((ev) => ev.value))}>
                        all
                      </button>
                      <button type="button" className="btn-anim" style={btnGhost} onClick={() => setGEvents([])}>
                        none
                      </button>
                    </div>
                  </Field>
                </FormSection>

                <FormSection title="Stay & catering">
                  <Field label="Travelling in" full group help="Only guests marked here are offered accommodation on their RSVP page — local guests never see the question.">
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                      <input
                        className="checkbox-input"
                        type="checkbox"
                        checked={gOutOfStation}
                        onChange={(e) => setGOutOfStation(e.target.checked)}
                      />
                      coming from out of station
                    </label>
                  </Field>
                  <Field label="Accommodation" help="Leave unknown until they tell us. Their own RSVP fills this in when they ask for a room.">
                    <select style={{ ...input, width: "100%" }} value={gAccommodation} onChange={(e) => setGAccommodation(e.target.value)}>
                      <option value="">unknown</option>
                      <option value="true">needed</option>
                      <option value="false">not needed</option>
                    </select>
                  </Field>
                  <Field
                    label="Plate preference"
                    help="veg, non-veg, jain — whatever the caterer needs to know. The four the guest's own RSVP page offers are suggested; anything else you type is kept as it is and counted under Other."
                  >
                    <input
                      style={{ ...input, width: "100%" }}
                      list="plate-options"
                      placeholder="e.g. veg"
                      value={gPlatePref}
                      onChange={(e) => setGPlatePref(e.target.value)}
                    />
                    {/* Suggestions, not a vocabulary: a caterer's question is
                        not always one of four, and the plate tiles bucket
                        whatever else gets typed rather than losing it. */}
                    <datalist id="plate-options">
                      {PLATE_OPTIONS.map((pOpt) => (
                        <option key={pOpt} value={pOpt} />
                      ))}
                    </datalist>
                  </Field>
                </FormSection>
              </form>
              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="guest-form" disabled={savingGuest}>
                  {savingGuest ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  {savingGuest ? "Saving…" : editingGuestId === "__new__" ? "Add" : "Update"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetGuestForm}>
                  Cancel
                </button>
              </div>
            </Modal>

            <Modal
              open={!!partyModalId}
              onClose={resetPartyForm}
              title={partyModalId === "__new__" ? "New party" : "Edit party"}
              icon={Users2}
              maxWidth={560}
            >
              <FormLegend />
              <form id="party-form" onSubmit={saveParty}>
                <FormSection title="The party" required help="A party is a group who share one room allocation — usually a family travelling together.">
                  <Field label="Party name" required help="How this group appears on the Rooms map — e.g. Sharma family.">
                    <input style={{ ...input, width: "100%" }} required placeholder="e.g. Sharma family" value={pName} onChange={(e) => setPName(e.target.value)} />
                  </Field>
                  <Field label="Head of party" help="The one person we message about this group's rooms. Only members of the party can be picked.">
                    <select style={{ ...input, width: "100%" }} value={pHeadGuestId} onChange={(e) => setPHeadGuestId(e.target.value)}>
                      <option value="">— none —</option>
                      {guests
                        .filter((g) => pMemberIds.has(g.id))
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Notes" full>
                    <input style={{ ...input, width: "100%" }} placeholder="anything worth remembering about this group" value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
                  </Field>
                </FormSection>

                <FormSection title="Members" required help="Rooms are sized against the total headcount, not the number of invitations.">
                <Field label="Guests in this party" full group>
                  <div style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginBottom: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Users2 size={13} />
                    Members: {pMemberIds.size} invite{pMemberIds.size === 1 ? "" : "s"} ·{" "}
                    <strong>{pMemberHeadcount} {pMemberHeadcount === 1 ? "person" : "people"}</strong>
                    <span style={{ color: "var(--color-text-faint)" }}>
                      — this is what rooms are sized against
                    </span>
                  </div>
                  <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: 8 }}>
                    {guests.map((g) => {
                      const inOtherParty = g.party_id && g.party_id !== partyModalId;
                      return (
                        <label
                          key={g.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "5px 4px",
                            fontSize: 13,
                            opacity: inOtherParty && !pMemberIds.has(g.id) ? 0.5 : 1,
                          }}
                        >
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            checked={pMemberIds.has(g.id)}
                            onChange={() => togglePartyMember(g.id)}
                          />
                          <Avatar name={g.name} seed={g.name + (g.contact || "")} size={22} />
                          {g.name}
                          {(g.invited_count || 1) > 1 && (
                            <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>+{(g.invited_count || 1) - 1}</span>
                          )}
                          {inOtherParty && (
                            <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>
                              (currently in {partyById[g.party_id!]?.name || "another party"})
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </Field>
                </FormSection>
              </form>
              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="party-form" disabled={savingParty}>
                  {savingParty ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  {savingParty ? "Saving…" : partyModalId === "__new__" ? "Create party" : "Save changes"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetPartyForm}>
                  Cancel
                </button>
                {partyModalId && partyModalId !== "__new__" && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, marginLeft: "auto", color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                    onClick={() => {
                      if (window.confirm(`Delete "${pName}"? Its guests won't be deleted, just unassigned from this party, and its room slot (if any) will be freed.`)) {
                        deleteParty(partyModalId);
                      }
                    }}
                  >
                    <Trash2 size={14} /> Delete party
                  </button>
                )}
              </div>
            </Modal>

            <BulkUploadModal
              open={bulkUploadKind === "guests"}
              onClose={() => setBulkUploadKind(null)}
              title="Bulk upload guests"
              noun="guest"
              nounPlural="guests"
              templateFilename="guest-upload-template.csv"
              fields={GUEST_IMPORT_FIELDS}
              existing={guests}
              ctx={importContext}
              onApply={async (plan, onProgress) => {
                const result = await runImport("guests", GUEST_IMPORT_FIELDS, plan, onProgress);
                bulkUploadDone("guests", result);
                return result;
              }}
            />

            <ContactImportModal
              open={contactImportOpen}
              onClose={() => setContactImportOpen(false)}
              guests={guests}
              fields={GUEST_IMPORT_FIELDS}
              ctx={importContext}
              onApply={async (plan, onProgress) => {
                const result = await runImport("guests", GUEST_IMPORT_FIELDS, plan, onProgress);
                bulkUploadDone("guests", result);
                return result;
              }}
            />

            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader icon={Users} title="Guests" help="Select rows (via Actions) to bulk-edit RSVP, accommodation, side, category, out-of-station or Party. Actions → Bulk upload takes a filled-in CSV and adds or updates the whole list in one go." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={guestQuery} onChange={setGuestQuery} placeholder="Search guests, party, phone…" width={240} />
                  {canEdit && (
                    <button className="btn-anim" style={btn} onClick={startNewGuest}>
                      <Plus size={14} /> Add guest
                    </button>
                  )}
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      ...(canEdit
                        ? [{ label: guestSelectMode ? "Hide select boxes" : "Select rows", icon: ListChecks, active: guestSelectMode, onClick: toggleGuestSelectMode }]
                        : []),
                      { label: "Export guests (CSV)", icon: Download, onClick: exportGuestsCSV },
                      ...(canEdit
                        ? [
                            { label: "Bulk upload (CSV)", icon: UploadCloud, onClick: () => setBulkUploadKind("guests") },
                            { label: "Import from phone (vCard)", icon: Smartphone, onClick: () => setContactImportOpen(true) },
                          ]
                        : []),
                    ]}
                  />
                </div>
              </div>
              {guestsNeedingParty.length > 0 && (
                <div
                  className="fade-slide-down"
                  style={{
                    ...card,
                    marginTop: 14,
                    marginBottom: 0,
                    borderColor: "var(--color-primary)",
                    background: "var(--color-accent-light)",
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <Users2 size={16} color="var(--color-primary)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, flex: 1, minWidth: 240 }}>
                    {guestsNeedingParty.length} guest{guestsNeedingParty.length === 1 ? " is" : "s are"} invited with more than one person
                    but {guestsNeedingParty.length === 1 ? "isn't" : "aren't"} in a party yet, so
                    {guestsNeedingParty.length === 1 ? " their room" : " their rooms"} can't be sized to the headcount.
                  </span>
                  {canEdit && (
                    <button className="btn-anim" style={btn} disabled={creatingParties} onClick={createPartiesForLargeInvites}>
                      {creatingParties ? <Loader2 size={14} className="spin" /> : <Users2 size={14} />}
                      {creatingParties ? "Creating…" : `Create ${guestsNeedingParty.length} part${guestsNeedingParty.length === 1 ? "y" : "ies"}`}
                    </button>
                  )}
                </div>
              )}
              {guestsOverInvited.length > 0 && (
                <div
                  className="fade-slide-down"
                  style={{
                    ...card,
                    marginTop: 14,
                    marginBottom: 0,
                    borderColor: "var(--color-warning-fg)",
                    background: "var(--color-warning-bg)",
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <AlertCircle size={16} color="var(--color-warning-fg)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, flex: 1, minWidth: 240 }}>
                    {guestsOverInvited.length} guest{guestsOverInvited.length === 1 ? " has" : "s have"} replied with more people
                    than we set aside ({guestsOverInvited.map((g) => `${g.name} ${g.rsvp_attending_count}/${g.invited_count ?? 1}`).join(", ")}).
                    Rooms and plate counts are sized from Invited, so they&apos;ll be short until this is settled.
                  </span>
                  {canEdit && (
                    <button className="btn-anim" style={btn} disabled={syncingInvited} onClick={syncInvitedToReplies}>
                      {syncingInvited ? <Loader2 size={14} className="spin" /> : <Users2 size={14} />}
                      {syncingInvited ? "Updating…" : "Raise Invited to match"}
                    </button>
                  )}
                </div>
              )}
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
                  enabled={canEdit}
                  count={selectedGuestIds.size}
                  columns={guestBulkColumns}
                  column={bulkGuestColumn}
                  setColumn={setBulkGuestColumn}
                  value={bulkGuestValue}
                  setValue={setBulkGuestValue}
                  confirming={bulkGuestConfirming}
                  setConfirming={setBulkGuestConfirming}
                  saving={bulkGuestSaving}
                  onApply={applyBulkGuests}
                  onClear={() => setSelectedGuestIds(new Set())}
                />
              </div>
              <div className="scroll-x">
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 1080 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                      {guestSelectMode && (
                        <th style={th}>
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            checked={focusedGuests.length > 0 && selectedGuestIds.size === focusedGuests.length}
                            onChange={toggleAllGuestsSelect}
                          />
                        </th>
                      )}
                      <th style={th}>Guest</th>
                      <th style={th}>Party</th>
                      <th style={th}>Side</th>
                      <th style={th}>Category</th>
                      <th style={th}>Out of station</th>
                      <th style={th}>Invited</th>
                      <th style={th}>RSVP</th>
                      <th style={th}>Events</th>
                      <th style={th}>Accommodation need</th>
                      <th style={th}>Needed nights</th>
                      <th style={th}>Room</th>
                      <th style={th}>Plate</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedGuests.pageItems.map((g) => {
                      const needed = neededDatesForGuest(g);
                      const guestAssignments = assignmentsByGuest[g.id] || [];
                      const chosenBooking = gaBookingId ? bookingById[gaBookingId] : undefined;
                      const party = g.party_id ? partyById[g.party_id] : undefined;
                      const partySlotAssignment = party ? assignments.find((a) => a.party_id === party.id && a.slot_number != null) : undefined;
                      const partySlotBooking = partySlotAssignment ? bookingById[partySlotAssignment.room_booking_id] : undefined;
                      const waUrl = guestWhatsAppUrl(g);
                      return (
                        <React.Fragment key={g.id}>
                          <tr className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                            {guestSelectMode && (
                              <td style={td}>
                                <input
                                  className="checkbox-input"
                                  type="checkbox"
                                  checked={selectedGuestIds.has(g.id)}
                                  onChange={() => toggleGuestSelect(g.id)}
                                />
                              </td>
                            )}
                            <td style={td}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <Avatar name={g.name} seed={g.name + (g.contact || "")} size={30} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600 }}>{g.name}</div>
                                  <div style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>{g.contact || "no contact"}</div>
                                </div>
                                {waUrl ? (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="Message on WhatsApp"
                                    style={{ color: "var(--color-success-fg)", display: "inline-flex", flexShrink: 0 }}
                                  >
                                    <MessageCircle size={15} />
                                  </a>
                                ) : (
                                  <span title="No usable phone number in Contact" style={{ color: "var(--color-text-faint)", flexShrink: 0 }}>
                                    <MessageCircle size={15} opacity={0.3} />
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={td}>
                              {party ? (
                                (() => {
                                  const size = partyHeadcount(party.id);
                                  const placed = partyPlaced(party.id);
                                  return (
                                    <button type="button" className="party-chip btn-anim" style={{ fontSize: 11.5 }} onClick={() => canEdit && startEditParty(party)}>
                                      <Users2 size={11} /> {party.name}
                                      <span style={{ color: "var(--color-text-faint)" }}>· {size}</span>
                                      {placed > 0 && placed < size && (
                                        <span style={{ color: "var(--color-warning-fg)" }} title={`${placed} of ${size} have a bed`}>
                                          {placed}/{size}
                                        </span>
                                      )}
                                      {size > 0 && placed >= size && (
                                        <CheckCircle2 size={11} color="var(--color-success-fg)" />
                                      )}
                                    </button>
                                  );
                                })()
                              ) : (
                                canEdit ? (
                                  <button
                                    type="button"
                                    className="btn-anim"
                                    style={{ ...btnGhost, padding: "3px 8px", fontSize: 11.5 }}
                                    onClick={() => startNewParty([g.id])}
                                  >
                                    <Plus size={11} /> Add to party
                                  </button>
                                ) : (
                                  <span style={{ color: "var(--color-text-faint)" }}>—</span>
                                )
                              )}
                            </td>
                            <td style={td}>{g.side || "—"}</td>
                            <td style={td}>{g.category || "—"}</td>
                            <td style={td}>{g.out_of_station ? "yes" : "no"}</td>
                            <td style={td}>{g.invited_count ?? 1}</td>
                            <td style={td}>
                              <span
                                title={rsvpStatus(g) === "draft" ? "Their invitation hasn't been sent yet" : undefined}
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 12,
                                  fontSize: 12,
                                  background: (RSVP_TONES[rsvpStatus(g)] || RSVP_TONES.pending).bg,
                                  color: (RSVP_TONES[rsvpStatus(g)] || RSVP_TONES.pending).fg,
                                }}
                              >
                                {rsvpStatus(g)}
                              </span>
                              {g.rsvp_submitted_at && (
                                <div style={{ fontSize: 11, color: "var(--color-text-faint)", marginTop: 3 }} title={g.rsvp_message || undefined}>
                                  self-replied {new Date(g.rsvp_submitted_at).toLocaleDateString()}
                                  {g.rsvp_attending_count != null ? ` · ${g.rsvp_attending_count} coming` : ""}
                                  {g.arrival_date ? ` · ${g.arrival_date}→${g.departure_date || "?"}` : ""}
                                </div>
                              )}
                              {(() => {
                                const delta = invitedDelta(g);
                                if (delta === null || delta === 0) return null;
                                const over = delta > 0;
                                return (
                                  <div
                                    title={
                                      over
                                        ? `They replied with ${g.rsvp_attending_count}, but only ${g.invited_count ?? 1} ${
                                            (g.invited_count ?? 1) === 1 ? "seat is" : "seats are"
                                          } set aside. Rooms and plates are sized from Invited, so raise it if you're happy to host them.`
                                        : `They replied with ${g.rsvp_attending_count} of the ${g.invited_count ?? 1} seats set aside — ${-delta} spare.`
                                    }
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                      marginTop: 4,
                                      padding: "1px 7px",
                                      borderRadius: 12,
                                      fontSize: 11,
                                      background: over ? "var(--color-warning-bg)" : "var(--color-surface-alt)",
                                      color: over ? "var(--color-warning-fg)" : "var(--color-text-muted)",
                                      border: over ? "none" : "1px solid var(--color-border)",
                                    }}
                                  >
                                    {over && <AlertCircle size={11} />}
                                    {over ? `+${delta} over invited` : `${-delta} fewer than invited`}
                                  </div>
                                );
                              })()}
                            </td>
                            <td style={td}>
                              {(g.events_invited || []).map((ev) => eventById[ev]?.name || ev).join(", ") || "—"}
                            </td>
                            <td style={td}>
                              {g.accommodation_needed === null || g.accommodation_needed === undefined
                                ? "—"
                                : g.accommodation_needed
                                ? "yes"
                                : "no"}
                            </td>
                            <td style={td}>
                              {needed.length === 0
                                ? "—"
                                : needed.length === 1
                                ? needed[0]
                                : `${needed[0]} → ${needed[needed.length - 1]} (${needed.length} nights)`}
                            </td>
                            <td style={td}>
                              {partySlotAssignment && partySlotBooking && (
                                <div style={{ fontSize: 12, marginBottom: guestAssignments.length ? 4 : 0 }}>
                                  {hotelById[partySlotBooking.hotel_id]?.name} — Room {partySlotAssignment.slot_number}
                                  {(() => {
                                    const pWaUrl = partyWhatsAppUrl(partySlotAssignment);
                                    return pWaUrl ? (
                                      <a href={pWaUrl} target="_blank" rel="noreferrer" title="Share room details on WhatsApp" style={{ color: "var(--color-success-fg)", marginLeft: 6, display: "inline-flex", verticalAlign: "middle" }}>
                                        <MessageCircle size={12} />
                                      </a>
                                    ) : null;
                                  })()}
                                </div>
                              )}
                              {guestAssignments.length > 0 && (
                                <ul style={{ margin: 0, paddingLeft: 14, fontSize: 12 }}>
                                  {guestAssignments.map((a) => {
                                    const b = bookingById[a.room_booking_id];
                                    const hotelName = b ? hotelById[b.hotel_id]?.name || "?" : "?";
                                    const legacyWaUrl = assignmentWhatsAppUrl(a);
                                    return (
                                      <li key={a.id}>
                                        {hotelName} — {a.assignment_date || "whole stay"}{" "}
                                        {legacyWaUrl && (
                                          <a
                                            href={legacyWaUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            title="Share room details on WhatsApp"
                                            style={{ color: "var(--color-success-fg)", marginRight: 6, display: "inline-flex", verticalAlign: "middle" }}
                                          >
                                            <MessageCircle size={12} />
                                          </a>
                                        )}
                                        {canEdit && (
                                          <button
                                            style={{ border: "none", background: "none", color: "var(--color-danger-fg)", cursor: "pointer", fontSize: 11 }}
                                            onClick={() => removeAssignment(a.id)}
                                          >
                                            remove
                                          </button>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                              {!partySlotAssignment && guestAssignments.length === 0 && <span style={{ color: "var(--color-text-faint)" }}>—</span>}
                            </td>
                            <td style={td}>{g.plate_preference || "—"}</td>
                            <td style={td}>
                              <DropdownMenu
                                align="right"
                                trigger={(_open, toggle) => (
                                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 6 }} onClick={toggle} aria-label="Row actions">
                                    <MoreVertical size={15} />
                                  </button>
                                )}
                                items={[
                                  // Sharing an RSVP link is a read; everything that
                                  // changes a row is behind edit access.
                                  ...(canEdit
                                    ? [
                                        { label: "Edit guest", icon: Pencil, onClick: () => startEditGuest(g) },
                                        {
                                          label: party ? "Manage party" : "Add to a party",
                                          icon: Users2,
                                          onClick: () => (party ? startEditParty(party) : startNewParty([g.id])),
                                        },
                                        {
                                          label: guestAssignOpenId === g.id ? "Cancel assignment" : "Assign to a booking (individual)",
                                          icon: UserPlus,
                                          onClick: () => openGuestAssign(g.id),
                                        },
                                      ]
                                    : []),
                                  { label: "Copy RSVP link", icon: Copy, onClick: () => copyRsvpLink(g) },
                                  ...(rsvpWhatsAppUrl(g)
                                    ? [
                                        {
                                          // Sending it is also what takes them off draft.
                                          label: "Send RSVP link on WhatsApp",
                                          icon: MessageCircle,
                                          onClick: () => sendRsvpOnWhatsApp(g),
                                        },
                                      ]
                                    : []),
                                  ...(rsvpLink(g)
                                    ? [
                                        {
                                          label: "Preview their RSVP page",
                                          icon: Link2,
                                          onClick: () => window.open(rsvpLink(g)!, "_blank", "noreferrer"),
                                        },
                                      ]
                                    : []),
                                ]}
                              />
                            </td>
                          </tr>
                          {guestAssignOpenId === g.id && (
                            <tr>
                              <td colSpan={guestSelectMode ? 12 : 11} className="fade-slide-down" style={{ background: "var(--color-surface-alt)", padding: 12 }}>
                                <form
                                  onSubmit={(e) => submitGuestAssign(e, g.id)}
                                  style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
                                >
                                  <select
                                    style={input}
                                    required
                                    value={gaBookingId}
                                    onChange={(e) => {
                                      setGaBookingId(e.target.value);
                                      setGaDates([]);
                                      setGaAllNights(false);
                                    }}
                                  >
                                    <option value="">— choose booking —</option>
                                    {bookings.map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {hotelById[b.hotel_id]?.name} · {b.start_date} → {b.end_date} ({b.rooms_booked} rooms)
                                      </option>
                                    ))}
                                  </select>
                                  {chosenBooking && (
                                    <>
                                      <label style={{ fontSize: 13, display: "flex", gap: 4, alignItems: "center" }}>
                                        <input
                                          className="checkbox-input"
                                          type="checkbox"
                                          checked={gaAllNights}
                                          onChange={(e) => {
                                            setGaAllNights(e.target.checked);
                                            if (e.target.checked) setGaDates([]);
                                          }}
                                        />
                                        whole stay
                                      </label>
                                      {!gaAllNights && (
                                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                          {dateRangeISO(chosenBooking.start_date, chosenBooking.end_date).map((d) => (
                                            <label key={d} style={{ fontSize: 12, display: "flex", gap: 3, alignItems: "center" }}>
                                              <input
                                                className="checkbox-input"
                                                type="checkbox"
                                                checked={gaDates.includes(d)}
                                                onChange={() => toggleGaDate(d)}
                                              />
                                              {d}
                                            </label>
                                          ))}
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        className="btn-anim"
                                        style={btnGhost}
                                        onClick={() => selectGaNeededNights(g, chosenBooking)}
                                      >
                                        select needed nights
                                      </button>
                                    </>
                                  )}
                                  <input
                                    style={{ ...input, width: 110 }}
                                    placeholder="room label"
                                    value={gaRoomLabel}
                                    onChange={(e) => setGaRoomLabel(e.target.value)}
                                  />
                                  <input
                                    style={input}
                                    placeholder="notes"
                                    value={gaNotes}
                                    onChange={(e) => setGaNotes(e.target.value)}
                                  />
                                  <button className="btn-anim" style={btn} type="submit">
                                    <UserPlus size={13} /> Assign
                                  </button>
                                </form>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {guests.length > 0 && filteredGuests.length === 0 && (
                      <NoMatches colSpan={guestSelectMode ? 12 : 11} query={guestQuery} />
                    )}
                    {guestFocus && filteredGuests.length > 0 && focusedGuests.length === 0 && (
                      <tr>
                        <td style={{ ...td, color: "var(--color-text-muted)" }} colSpan={guestSelectMode ? 12 : 11}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Filter size={14} />
                            Nobody matches that tile — clear it to see the rest.
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <Pager page={pagedGuests.page} totalPages={pagedGuests.totalPages} totalItems={pagedGuests.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedGuests.setPage} />
            </div>
          </div>
        )}

        {dataLoaded && tab === "vendors" && (
          <div key="vendors" className="fade-slide-up">
            <Modal
              open={!!editingVendorId}
              onClose={resetVendorForm}
              title={editingVendorId === "__new__" ? "Add vendor" : "Edit vendor"}
              icon={editingVendorId === "__new__" ? Plus : Pencil}
            >
              <FormLegend />
              <form id="vendor-form" onSubmit={saveVendor}>
                <FormSection title="The vendor" required>
                  <Field label="Name" required help="Name it the way you'd recognise it on a bank statement — e.g. “Airbnb — host Rina”.">
                    <input
                      style={{ ...input, width: "100%" }}
                      required
                      placeholder="e.g. Airbnb — host Rina"
                      value={vName}
                      onChange={(e) => setVName(e.target.value)}
                    />
                  </Field>
                  <Field label="Category" required help="Accommodation vendors are the ones a room booking can be linked to.">
                    <select style={{ ...input, width: "100%" }} value={vCategory} onChange={(e) => setVCategory(e.target.value as any)}>
                      {VENDOR_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {VENDOR_CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Platform" help="Where the booking was made — Airbnb, Booking.com, or direct with the vendor.">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="e.g. Airbnb"
                      value={vPlatform}
                      onChange={(e) => setVPlatform(e.target.value)}
                    />
                  </Field>
                </FormSection>

                <FormSection title="Who to reach">
                  <Field label="Contact name">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="person we deal with"
                      value={vContactName}
                      onChange={(e) => setVContactName(e.target.value)}
                    />
                  </Field>
                  <Field label="Contact phone">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="+91…"
                      value={vContactPhone}
                      onChange={(e) => setVContactPhone(e.target.value)}
                    />
                  </Field>
                  <Field label="Booking link" full help="The URL that shows this booking's live status. It's carried across to any room booking linked to this vendor.">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="https://…"
                      value={vBookingLink}
                      onChange={(e) => setVBookingLink(e.target.value)}
                    />
                  </Field>
                </FormSection>

                <FormSection title="Money" help="Payment status across the whole build is worked out from these two numbers.">
                  <Field label="Total cost (₹)">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={0}
                      placeholder="0"
                      value={vTotalCost}
                      onChange={(e) => setVTotalCost(e.target.value)}
                    />
                  </Field>
                  <Field label="Amount paid (₹)" help="Leave at 0 until something is actually paid — partial payments show as amber.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={0}
                      placeholder="0"
                      value={vAmountPaid}
                      onChange={(e) => setVAmountPaid(e.target.value)}
                    />
                  </Field>
                  <Field label="Notes" full>
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="deposit terms, cancellation window, anything to remember"
                      value={vNotes}
                      onChange={(e) => setVNotes(e.target.value)}
                    />
                  </Field>
                </FormSection>
              </form>
              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="vendor-form" disabled={savingVendor}>
                  {savingVendor ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  {savingVendor ? "Saving…" : editingVendorId === "__new__" ? "Add" : "Update"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetVendorForm}>
                  Cancel
                </button>
              </div>
            </Modal>

            <BulkUploadModal
              open={bulkUploadKind === "vendors"}
              onClose={() => setBulkUploadKind(null)}
              title="Bulk upload vendors"
              noun="vendor"
              nounPlural="vendors"
              templateFilename="vendor-upload-template.csv"
              fields={VENDOR_IMPORT_FIELDS}
              existing={vendors}
              ctx={importContext}
              onApply={async (plan, onProgress) => {
                const result = await runImport("vendors", VENDOR_IMPORT_FIELDS, plan, onProgress);
                bulkUploadDone("vendors", result);
                return result;
              }}
            />

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader icon={Store} title="Vendors" help="Wedding hall, catering, photography and the rest — with what each costs and what's been paid. Link an accommodation vendor to a booking below to carry its “check status” link across. Tick rows to bulk-edit category, platform, total cost or amount paid, or use Actions → Bulk upload to add and update the whole list from a CSV." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={vendorQuery} onChange={setVendorQuery} placeholder="Search vendors, category…" width={230} />
                  {canEdit && (
                    <button className="btn-anim" style={btn} onClick={startNewVendor}>
                      <Plus size={14} /> Add vendor
                    </button>
                  )}
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      { label: "Export vendors (CSV)", icon: Download, onClick: exportVendorsCSV },
                      ...(canEdit
                        ? [{ label: "Bulk upload (CSV)", icon: UploadCloud, onClick: () => setBulkUploadKind("vendors") }]
                        : []),
                    ]}
                  />
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
                  enabled={canEdit}
                  count={selectedVendorIds.size}
                  columns={vendorBulkColumns}
                  column={bulkVendorColumn}
                  setColumn={setBulkVendorColumn}
                  value={bulkVendorValue}
                  setValue={setBulkVendorValue}
                  confirming={bulkVendorConfirming}
                  setConfirming={setBulkVendorConfirming}
                  saving={bulkVendorSaving}
                  onApply={applyBulkVendors}
                  onClear={() => setSelectedVendorIds(new Set())}
                />
              </div>
              <div className="scroll-x">
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 760 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                      <th style={th}>
                        <input
                          className="checkbox-input"
                          type="checkbox"
                          checked={filteredVendors.length > 0 && selectedVendorIds.size === filteredVendors.length}
                          onChange={toggleAllVendorsSelect}
                        />
                      </th>
                      <th style={th}>Name</th>
                      <th style={th}>Category</th>
                      <th style={th}>Platform</th>
                      <th style={th}>Contact</th>
                      <th style={th}>Booking link</th>
                      <th style={th}>Cost / paid / remaining</th>
                      <th style={th}>Notes</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedVendors.pageItems.map((v) => {
                      const vRemaining = (v.total_cost || 0) - (v.amount_paid || 0);
                      const vStatus = derivePaymentStatus(v.total_cost, v.amount_paid || 0);
                      return (
                        <tr key={v.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                          <td style={td}>
                            <input
                              className="checkbox-input"
                              type="checkbox"
                              checked={selectedVendorIds.has(v.id)}
                              onChange={() => toggleVendorSelect(v.id)}
                            />
                          </td>
                          <td style={td}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                              <Avatar name={v.name} seed={"vendor:" + v.name} size={26} />
                              {v.name}
                            </span>
                          </td>
                          <td style={td}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              {(() => {
                                const CatIcon = VENDOR_CATEGORY_ICONS[v.category] || Store;
                                return <CatIcon size={14} color="var(--color-primary)" />;
                              })()}
                              {VENDOR_CATEGORY_LABELS[v.category] || v.category}
                            </span>
                          </td>
                          <td style={td}>
                            {v.platform ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                <Link2 size={12} color="var(--color-text-faint)" />
                                {v.platform}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={td}>
                            {v.contact_name || v.contact_phone ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                <Phone size={12} color="var(--color-text-faint)" />
                                {[v.contact_name, v.contact_phone].filter(Boolean).join(" · ")}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={td}>
                            {v.booking_link ? (
                              <a
                                href={v.booking_link}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3 }}
                              >
                                link <ExternalLink size={11} />
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={td}>
                            {v.total_cost ? (
                              <>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 12,
                                    fontSize: 11,
                                    background: paymentBg(vStatus),
                                    color: paymentFg(vStatus),
                                  }}
                                >
                                  {vStatus}
                                </span>
                                <div style={{ fontSize: 11.5, color: "var(--color-text-faint)", marginTop: 2 }}>
                                  {formatINR(v.total_cost)} total · {formatINR(v.amount_paid || 0)} paid · {formatINR(Math.max(vRemaining, 0))} left
                                </div>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={td}>{v.notes || "—"}</td>
                          <td style={td}>
                            <button className="btn-anim" style={{ ...btnGhost, display: canEdit ? undefined : "none" }} onClick={() => startEditVendor(v)}>
                              <Pencil size={13} /> Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {vendors.length === 0 && (
                      <tr>
                        <td style={td} colSpan={9}>
                          No vendors yet — add your first Airbnb host, wedding hall, or caterer above.
                        </td>
                      </tr>
                    )}
                    {vendors.length > 0 && filteredVendors.length === 0 && <NoMatches colSpan={9} query={vendorQuery} />}
                  </tbody>
                </table>
              </div>
              <Pager page={pagedVendors.page} totalPages={pagedVendors.totalPages} totalItems={pagedVendors.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedVendors.setPage} />
            </div>

            <Modal
              open={bookingModalOpen}
              onClose={resetForm}
              title={fEditingBookingId ? "Edit booking" : "Add a booking"}
              icon={fEditingBookingId ? Pencil : Plus}
            >
              <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0 }}>
                One row per accommodation booking, spanning a start–end date range. A hotel can have more than one booking (e.g. extra rooms added later).
              </p>
              <FormLegend />
              <form id="booking-form" onSubmit={saveBooking}>
                <FormSection title="Hotel & vendor" required help="Pick an existing hotel or name a new one — one of the two, plus the vendor the booking is with.">
                  <Field label="Hotel" help="Leave blank if you're naming a new hotel in the next field.">
                    <select
                      style={{ ...input, width: "100%" }}
                      value={fHotelId}
                      onChange={(e) => {
                        setFHotelId(e.target.value);
                        if (e.target.value) setFNewHotel("");
                      }}
                    >
                      <option value="">— choose hotel —</option>
                      {hotels.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="…or a new hotel" help="Typing here creates the hotel and clears the picker above.">
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="new hotel name"
                      value={fNewHotel}
                      onChange={(e) => {
                        setFNewHotel(e.target.value);
                        if (e.target.value) setFHotelId("");
                      }}
                    />
                  </Field>
                  {fNewHotel.trim() && (
                    <Field label="New hotel location">
                      <input
                        style={{ ...input, width: "100%" }}
                        placeholder="area or address"
                        value={fNewHotelLocation}
                        onChange={(e) => setFNewHotelLocation(e.target.value)}
                      />
                    </Field>
                  )}
                  <Field label="Vendor" required help="Costs and payment live on the vendor, not the booking — add an accommodation vendor first if the list is empty.">
                    <select style={{ ...input, width: "100%" }} required value={fVendorId} onChange={(e) => setFVendorId(e.target.value)}>
                      <option value="">— choose vendor —</option>
                      {accommodationVendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </FormSection>

                <FormSection title="Dates & rooms" required help="These drive the Calendar and the Rooms map, so every field here has to be filled in.">
                  <Field label="From" required>
                    <input style={{ ...input, width: "100%" }} type="date" required value={fStart} onChange={(e) => setFStart(e.target.value)} />
                  </Field>
                  <Field label="To" required help="The last night covered by the booking.">
                    <input style={{ ...input, width: "100%" }} type="date" required value={fEnd} onChange={(e) => setFEnd(e.target.value)} />
                  </Field>
                  <Field label="Rooms booked" required help="How many rooms this booking covers. Each becomes a numbered slot on the Rooms map.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={0}
                      required
                      placeholder="0"
                      value={fRooms}
                      onChange={(e) => setFRooms(e.target.value)}
                    />
                  </Field>
                  <Field label="Beds per room" required help="Used to work out how many rooms a party needs — a party of 5 against rooms of 3 spills into a second room.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={1}
                      required
                      value={fCapacity}
                      onChange={(e) => setFCapacity(e.target.value)}
                    />
                  </Field>
                </FormSection>

                <FormSection title="Notes">
                  <Field label="Notes" full>
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="confirmation number, check-in details, anything to remember"
                      value={fNotes}
                      onChange={(e) => setFNotes(e.target.value)}
                    />
                  </Field>
                </FormSection>
              </form>
              <p style={{ fontSize: 12, color: "var(--color-text-muted)", margin: "12px 0 0", display: "flex", gap: 7, alignItems: "flex-start" }}>
                <Info size={14} style={{ marginTop: 1, flexShrink: 0 }} />
                {accommodationVendors.length === 0
                  ? "There are no accommodation vendors yet — add one in the Vendors table above first, then link this booking to it."
                  : "Every booking is linked to a vendor, and costs and payment live on that vendor — edit them in the Vendors table above."}
              </p>
              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="booking-form" disabled={saving}>
                  {saving ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  {saving ? "Saving…" : fEditingBookingId ? "Update" : "Add"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetForm}>
                  Cancel
                </button>
              </div>
            </Modal>

            <CollapsibleSection
              icon={CalendarRange}
              title="Accommodation bookings"
              subtitle="Confirmations, costs and payment status. Who sleeps where is on the Rooms tab."
              badge={<SectionCount n={bookings.length} />}
            >
              <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={bookingQuery} onChange={setBookingQuery} placeholder="Search hotel, vendor, date…" width={230} />
                  {canEdit && (
                    <button className="btn-anim" style={btn} onClick={startNewBooking}>
                      <Plus size={14} /> Add booking
                    </button>
                  )}
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      ...(canEdit
                        ? [{ label: bookingSelectMode ? "Hide select boxes" : "Select rows", icon: ListChecks, active: bookingSelectMode, onClick: toggleBookingSelectMode }]
                        : []),
                      { label: "Export bookings (CSV)", icon: Download, onClick: exportBookingsCSV },
                    ]}
                  />
                </div>
              </div>
              {bookingsWithoutVendor.length > 0 && (
                <div
                  className="fade-slide-down"
                  style={{
                    ...card,
                    marginTop: 14,
                    marginBottom: 0,
                    borderColor: "var(--color-warning-fg)",
                    background: "var(--color-warning-bg)",
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <AlertCircle size={16} color="var(--color-warning-fg)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, color: "var(--color-warning-fg)", flex: 1, minWidth: 220 }}>
                    {bookingsWithoutVendor.length} booking{bookingsWithoutVendor.length === 1 ? " isn't" : "s aren't"} linked to a vendor,
                    so {bookingsWithoutVendor.length === 1 ? "its" : "their"} cost isn't counted in the Overview totals.
                  </span>
                  <button
                    className="btn-anim"
                    style={btn}
                    disabled={linkingVendorFor !== null}
                    onClick={linkAllMissingVendors}
                  >
                    {linkingVendorFor === "__all__" ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />}
                    {linkingVendorFor === "__all__" ? "Linking…" : "Link all from hotel names"}
                  </button>
                </div>
              )}
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
                  enabled={canEdit}
                  count={selectedBookingIds.size}
                  columns={bookingBulkColumns}
                  column={bulkBookingColumn}
                  setColumn={setBulkBookingColumn}
                  value={bulkBookingValue}
                  setValue={setBulkBookingValue}
                  confirming={bulkBookingConfirming}
                  setConfirming={setBulkBookingConfirming}
                  saving={bulkBookingSaving}
                  onApply={applyBulkBookings}
                  onClear={() => setSelectedBookingIds(new Set())}
                />
              </div>
              <div className="scroll-x">
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 760 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                      {bookingSelectMode && (
                        <th style={th}>
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            checked={filteredBookings.length > 0 && selectedBookingIds.size === filteredBookings.length}
                            onChange={toggleAllBookingsSelect}
                          />
                        </th>
                      )}
                      <th style={th}>Hotel</th>
                      <th style={th}>Dates</th>
                      <th style={th}>Rooms</th>
                      <th style={th}>Vendor / booking</th>
                      <th style={th}>Rooms filled</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedBookings.pageItems.map((b) => {
                      const bAssignments = assignmentsByBooking[b.id] || [];
                      const legacyGuestAssignments = bAssignments.filter((a) => a.slot_number === null || a.slot_number === undefined);
                      const vendor = vendorById[b.vendor_id || ""];
                      const nights = dateRangeISO(b.start_date, b.end_date);
                      const hotel = hotelById[b.hotel_id];
                      const filled = slotsFilledCount(b.id);
                      const isFull = b.rooms_booked > 0 && filled >= b.rooms_booked;
                      return (
                        <tr key={b.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                          {bookingSelectMode && (
                            <td style={td}>
                              <input
                                className="checkbox-input"
                                type="checkbox"
                                checked={selectedBookingIds.has(b.id)}
                                onChange={() => toggleBookingSelect(b.id)}
                              />
                            </td>
                          )}
                          <td style={td}>
                            {hotel?.name || "—"}
                            {hotel?.location && (
                              <div style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>{hotel.location}</div>
                            )}
                          </td>
                          <td style={td}>
                            {b.start_date === b.end_date
                              ? b.start_date
                              : `${b.start_date} → ${b.end_date} (${nights.length} nights)`}
                          </td>
                          <td style={td}>
                            {b.rooms_booked}
                            <div style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>
                              {bookingCapacity(b)} bed{bookingCapacity(b) === 1 ? "" : "s"} each
                            </div>
                          </td>
                          <td style={td}>
                            {vendor ? (
                              <>
                                <div>
                                  {vendor.name}
                                  {vendor.platform ? ` (${vendor.platform})` : ""}
                                </div>
                                {vendor.booking_link && (
                                  <a
                                    href={vendor.booking_link}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3 }}
                                  >
                                    check status <ExternalLink size={11} />
                                  </a>
                                )}
                                {(vendor.contact_name || vendor.contact_phone) && (
                                  <div style={{ color: "var(--color-text-faint)" }}>
                                    {[vendor.contact_name, vendor.contact_phone].filter(Boolean).join(" · ")}
                                  </div>
                                )}
                              </>
                            ) : (
                              <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 12,
                                    fontSize: 11.5,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    background: "var(--color-warning-bg)",
                                    color: "var(--color-warning-fg)",
                                  }}
                                >
                                  <AlertCircle size={11} /> vendor needed
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    className="btn-anim"
                                    style={{ ...btnGhost, padding: "4px 8px", fontSize: 11.5 }}
                                    disabled={linkingVendorFor !== null}
                                    onClick={() => linkVendor(b)}
                                    title="Create an accommodation vendor from this hotel's name and link it"
                                  >
                                    {linkingVendorFor === b.id ? <Loader2 size={11} className="spin" /> : <Link2 size={11} />}
                                    Link vendor
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            <span
                              style={{
                                padding: "2px 8px",
                                borderRadius: 12,
                                fontSize: 12,
                                fontWeight: isFull ? 700 : 400,
                                background: isFull ? "var(--color-success-bg)" : b.rooms_booked > 0 ? "var(--color-warning-bg)" : "var(--color-surface-alt)",
                                color: isFull ? "var(--color-success-fg)" : b.rooms_booked > 0 ? "var(--color-warning-fg)" : "var(--color-text-faint)",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              {isFull && <CheckCircle2 size={12} />}
                              {filled}/{b.rooms_booked} {isFull ? "· Full" : ""}
                            </span>
                            {legacyGuestAssignments.length > 0 && (
                              <div style={{ fontSize: 11, color: "var(--color-text-faint)", marginTop: 4 }}>
                                +{legacyGuestAssignments.length} individual guest assignment{legacyGuestAssignments.length === 1 ? "" : "s"}
                              </div>
                            )}
                          </td>
                          <td style={td}>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {canEdit && (
                                <button className="btn-anim" style={btnGhost} onClick={() => startEdit(b)} title="Edit booking">
                                  <Pencil size={13} />
                                </button>
                              )}
                              <button
                                className="btn-anim"
                                style={btn}
                                onClick={() => {
                                  setTab("rooms");
                                  openRoomSlots(b.id);
                                }}
                                title="Open this booking's room map"
                              >
                                <DoorOpen size={13} /> Rooms
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {bookings.length === 0 && (
                      <tr>
                        <td style={td} colSpan={bookingSelectMode ? 7 : 6}>
                          No bookings yet — add your first hotel booking above.
                        </td>
                      </tr>
                    )}
                    {bookings.length > 0 && filteredBookings.length === 0 && (
                      <NoMatches colSpan={bookingSelectMode ? 7 : 6} query={bookingQuery} />
                    )}
                  </tbody>
                </table>
              </div>
              <Pager page={pagedBookings.page} totalPages={pagedBookings.totalPages} totalItems={pagedBookings.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedBookings.setPage} />
            </CollapsibleSection>

            <CollapsibleSection
              icon={MapPin}
              title="Hotels, addresses & maps"
              subtitle="What guests get in their WhatsApp room message, and what the Map link opens."
              badge={<SectionCount n={hotels.length} />}
            >
              <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 10 }}>
                <SearchInput value={hotelQuery} onChange={setHotelQuery} placeholder="Search hotels…" width={200} />
              </div>
              <div className="scroll-x" style={{ marginTop: 14 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 560 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                      <th style={th}>Hotel</th>
                      <th style={th}>Location / address</th>
                      <th style={th}>Map</th>
                      <th style={th}>Contact</th>
                      <th style={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHotels.map((h) => {
                      const draft = hotelLocationEdits[h.id];
                      const value = draft === undefined ? h.location || "" : draft;
                      const dirty = draft !== undefined && draft !== (h.location || "");
                      return (
                        <tr key={h.id} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                          <td style={td}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                              <Avatar name={h.name} seed={"hotel:" + h.name} size={26} />
                              {h.name}
                            </span>
                          </td>
                          <td style={td}>
                            {canEdit ? (
                              <input
                                style={{ ...input, minWidth: 260 }}
                                placeholder="address / area / map link"
                                value={value}
                                onChange={(e) => setHotelLocationEdits((prev) => ({ ...prev, [h.id]: e.target.value }))}
                              />
                            ) : (
                              <span>{value || "—"}</span>
                            )}
                          </td>
                          <td style={td}>
                            {value.trim() ? (
                              <a
                                href={mapsUrl(value)}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-anim"
                                style={{ ...btnGhost, padding: "5px 10px", fontSize: 12, textDecoration: "none" }}
                                title="Open on Google Maps"
                              >
                                <Navigation size={12} /> Open
                              </a>
                            ) : (
                              <span style={{ color: "var(--color-text-faint)" }}>—</span>
                            )}
                          </td>
                          <td style={td}>
                            {h.contact_name || h.contact_phone ? (
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                <Phone size={12} color="var(--color-text-faint)" />
                                {[h.contact_name, h.contact_phone].filter(Boolean).join(" · ")}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={td}>
                            {dirty && (
                              <button
                                className="btn-anim"
                                style={btn}
                                disabled={savingHotelId === h.id}
                                onClick={() => saveHotelLocation(h.id)}
                              >
                                {savingHotelId === h.id ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                                Save
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {hotels.length === 0 && (
                      <tr>
                        <td style={td} colSpan={5}>
                          No hotels yet — a hotel is created the first time you add a booking above.
                        </td>
                      </tr>
                    )}
                    {hotels.length > 0 && filteredHotels.length === 0 && <NoMatches colSpan={5} query={hotelQuery} />}
                  </tbody>
                </table>
              </div>
            </CollapsibleSection>
          </div>
        )}

        {dataLoaded && tab === "transport" && activeEventId && (
          <TransportTab
            eventId={activeEventId}
            eventName={activeEvent?.name || "wedding"}
            canEdit={canEdit}
            bookingEnabled={cabBookingOn}
            vendors={vendors}
            guests={guests}
          />
        )}

        {tab === "sharing" && activeEvent && role && (
          <MembersPanel
            event={activeEvent}
            role={role}
            currentUserId={session.user.id}
            renderAvatar={(name, email) => <Avatar name={name} seed={email} email={email} size={34} />}
            onChanged={refreshEvents}
            onLeft={async () => {
              setActiveEventId(null);
              setDataLoaded(false);
              await refreshEvents();
            }}
            onDeleted={async () => {
              setActiveEventId(null);
              setDataLoaded(false);
              await refreshEvents();
            }}
          />
        )}

        {tab === "profile" && (
          <div key="profile" className="fade-slide-up">
            <Modal
              open={!!editingTemplateId}
              onClose={resetTemplateForm}
              title={editingTemplateId === "__new__" ? "New invite message" : "Edit invite message"}
              icon={editingTemplateId === "__new__" ? Plus : Pencil}
            >
              <form id="template-form" onSubmit={saveTemplate}>
                <FormSection title="The message" required>
                  <Field label="Name" required help="Just for you — how this version shows up in the list.">
                    <input
                      style={{ ...input, width: "100%" }}
                      required
                      placeholder="e.g. Invite — close family"
                      value={tName}
                      onChange={(e) => setTName(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Message"
                    full
                    required
                    help="Use {{name}} for the guest's name, {{rsvp_link}} for their personal link, and {{video}} for the video below. A line holding only {{video}} disappears when there's no video."
                  >
                    <textarea
                      style={{ ...input, width: "100%", minHeight: 170, resize: "vertical", lineHeight: 1.55 }}
                      required
                      value={tBody}
                      onChange={(e) => setTBody(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Video link"
                    full
                    help="Optional. It travels as a link, so pick one that previews well in WhatsApp — a YouTube or Drive link shows a thumbnail the guest can tap."
                  >
                    <input
                      style={{ ...input, width: "100%" }}
                      placeholder="https://youtu.be/…"
                      value={tVideo}
                      onChange={(e) => setTVideo(e.target.value)}
                    />
                  </Field>
                </FormSection>
              </form>

              <div style={{ marginTop: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--color-text-muted)" }}>
                  What {guests[0]?.name || "a guest"} will get
                </span>
                <pre
                  style={{
                    marginTop: 8,
                    background: "var(--color-accent-light)",
                    borderRadius: "var(--radius-md)",
                    padding: "12px 14px",
                    fontFamily: "var(--font-body)",
                    fontSize: 13.5,
                    lineHeight: 1.55,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    color: "var(--color-text)",
                  }}
                >
                  {renderTemplate(tBody, {
                    name: guests[0]?.name || "Arnab",
                    rsvp_link: `${typeof window !== "undefined" ? window.location.origin : ""}/rsvp/…`,
                    video: tVideo.trim(),
                  })}
                </pre>
              </div>

              <div className="modal-actions-row">
                <button className="btn-anim" style={btn} type="submit" form="template-form" disabled={savingTemplate}>
                  {savingTemplate ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                  {savingTemplate ? "Saving…" : editingTemplateId === "__new__" ? "Add" : "Update"}
                </button>
                <button type="button" className="btn-anim" style={btnGhost} onClick={resetTemplateForm}>
                  Cancel
                </button>
                {editingTemplateId && editingTemplateId !== "__new__" && (
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...btnGhost, marginLeft: "auto", color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                    onClick={() => {
                      const t = messageTemplates.find((x) => x.id === editingTemplateId);
                      if (t?.is_active) {
                        setLoadError("That's the active message. Make another one active first, then delete this.");
                        return;
                      }
                      if (window.confirm(`Delete "${t?.name}"?`)) {
                        deleteTemplate(editingTemplateId);
                        resetTemplateForm();
                      }
                    }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>
            </Modal>

            <div style={{ ...card, marginBottom: 20, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
              <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={84} ring />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 20, fontFamily: "var(--font-heading)", fontWeight: 700 }}>{displayName}</div>
                <div style={{ fontSize: 13, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 4, wordBreak: "break-all" }}>
                  <Mail size={13} /> {accountEmail}
                </div>
                <div style={{ fontSize: 12.5, color: canEdit ? "var(--color-success-fg)" : "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                  {canEdit ? <BadgeCheck size={14} /> : <Eye size={14} />}
                  {role ? ROLE_LABELS[role] : "Signed in"} on {activeEvent?.name}
                </div>
              </div>
            </div>

            <div style={{ ...card, marginBottom: 20 }}>
              <SectionHeader
                icon={UserCircle}
                title="Display name"
                help="Shown in the sidebar and anywhere this deck needs to name you. Stored on your account, so it follows you across devices."
              />
              <form onSubmit={saveProfile} style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  style={{ ...input, minWidth: 240, flex: 1 }}
                  placeholder="e.g. Subhadip Dutta"
                  value={profileName}
                  onChange={(e) => {
                    setProfileName(e.target.value);
                    setProfileSaved(false);
                  }}
                />
                <button className="btn-anim" style={btn} type="submit" disabled={profileSaving}>
                  {profileSaving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                  {profileSaving ? "Saving…" : "Save"}
                </button>
                {profileSaved && (
                  <span style={{ fontSize: 12.5, color: "var(--color-success-fg)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <CheckCircle2 size={14} /> Saved
                  </span>
                )}
              </form>
            </div>

            <div style={{ ...card, marginBottom: 20, borderColor: weakPassword ? "var(--color-warning-fg)" : undefined }}>
              <SectionHeader
                icon={Lock}
                title="Password"
                help="Sets the password for signing in with your email. Google sign-in and the emailed link keep working either way — an account can use all three."
              />
              {weakPassword && (
                <div style={{ marginTop: 12, fontSize: 13, color: "var(--color-warning-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                  <ShieldAlert size={14} style={{ marginTop: 1, flexShrink: 0 }} />
                  {describeWeakPasswordInUse(weakPassword)}
                </div>
              )}
              <form onSubmit={savePassword} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14, maxWidth: 380 }}>
                <PasswordField
                  label="New password"
                  value={newPassword}
                  onChange={(v) => {
                    setNewPassword(v);
                    setPasswordSaved(false);
                    setPasswordError(null);
                  }}
                  onValidityChange={setNewPasswordOk}
                />
                <PasswordField
                  label="Confirm"
                  value={confirmPassword}
                  onChange={(v) => {
                    setConfirmPassword(v);
                    setPasswordSaved(false);
                    setPasswordError(null);
                  }}
                  showRules={false}
                />
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="btn-anim" style={btn} type="submit" disabled={passwordSaving || !newPasswordOk}>
                    {passwordSaving ? <Loader2 size={14} className="spin" /> : <Lock size={14} />}
                    {passwordSaving ? "Saving…" : "Set password"}
                  </button>
                  {passwordSaved && (
                    <span style={{ fontSize: 12.5, color: "var(--color-success-fg)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <CheckCircle2 size={14} /> Password updated
                    </span>
                  )}
                </div>
                {passwordError && (
                  <div style={{ fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {passwordError}
                  </div>
                )}
              </form>
            </div>

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={MessageCircle}
                  title="Invite messages"
                  help="What the Guests tab sends when you share someone's RSVP link on WhatsApp. Keep as many versions as you like — the active one is the one that goes out."
                />
                {canEdit && (
                  <button className="btn-anim" style={btn} onClick={startNewTemplate}>
                    <Plus size={14} /> New message
                  </button>
                )}
              </div>

              {messageTemplates.length === 0 ? (
                <div style={{ marginTop: 14, fontSize: 13.5, color: "var(--color-text-muted)", lineHeight: 1.6 }}>
                  No saved messages yet, so invites use the wording built into the app. Add one to take over.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
                  {messageTemplates.map((t) => {
                    const preview = renderTemplate(t.body, {
                      name: guests[0]?.name || "Arnab",
                      rsvp_link: "https://…/rsvp/…",
                      video: t.video_url?.trim() || "",
                    });
                    return (
                      <div
                        key={t.id}
                        style={{
                          border: `1px solid ${t.is_active ? "var(--color-primary)" : "var(--color-border)"}`,
                          background: t.is_active ? "var(--color-accent-light)" : "var(--color-surface)",
                          borderRadius: "var(--radius-md)",
                          padding: "12px 14px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600, fontSize: 14.5 }}>{t.name}</span>
                          {t.is_active && (
                            <span style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4, background: "var(--gradient-primary)", color: "var(--color-on-primary)", borderRadius: 999, padding: "2px 9px" }}>
                              Active
                            </span>
                          )}
                          {t.video_url && (
                            <span style={{ fontSize: 12, color: "var(--color-text-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <Video size={13} /> video
                            </span>
                          )}
                          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                            {canEdit && !t.is_active && (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }} onClick={() => activateTemplate(t.id)}>
                                <CheckCircle2 size={12} /> Make active
                              </button>
                            )}
                            {canEdit && (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }} onClick={() => startEditTemplate(t)}>
                                <Pencil size={12} /> Edit
                              </button>
                            )}
                          </div>
                        </div>
                        <pre
                          style={{
                            margin: "8px 0 0",
                            fontFamily: "var(--font-body)",
                            fontSize: 13,
                            color: "var(--color-text-muted)",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            lineHeight: 1.5,
                          }}
                        >
                          {preview}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ marginTop: 14, fontSize: 12.5, color: "var(--color-text-faint)", lineHeight: 1.6 }}>
                A WhatsApp link can only carry text, so a video travels as a link in the message — WhatsApp shows it as a
                preview card the guest can tap. Point it at something that previews well: a YouTube or Drive link is fine
                here, and better than a bare file.
              </div>
            </div>

            <CollapsibleSection
              icon={Sparkles}
              title="Your Gravatar"
              subtitle="Where the picture above comes from"
            >
              <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={56} />
                <div style={{ fontSize: 13, color: "var(--color-text-muted)", maxWidth: 460 }}>
                  Set or change the photo at{" "}
                  <a
                    href="https://gravatar.com"
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3 }}
                  >
                    gravatar.com <ExternalLink size={11} />
                  </a>{" "}
                  using <strong>{accountEmail}</strong>, then reload this page.
                </div>
              </div>
              <p style={{ fontSize: 12.5, color: "var(--color-text-faint)", margin: "12px 0 0", lineHeight: 1.6 }}>
                Guests and parties elsewhere in the deck use generated identicons instead — no email needed.
              </p>
            </CollapsibleSection>

            {dataLoaded && (
              <CollapsibleSection
                icon={ListChecks}
                title="What you're looking after"
                subtitle="A quick count of everything currently in the deck"
              >
                <div className="stat-grid stat-grid-5" style={{ marginBottom: 0 }}>
                  <Tile label="Guests" value={guests.length} />
                  <Tile label="Parties" value={parties.length} />
                  <Tile label="Bookings" value={bookings.length} />
                  <Tile label="Rooms booked" value={totals.roomsBooked} />
                  <Tile label="Vendors" value={vendors.length} />
                </div>
              </CollapsibleSection>
            )}
          </div>
        )}

        {dataLoaded && tab === "calendar" && (
          <div key="calendar" className="fade-slide-up" style={card}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
              <SectionHeader
                icon={CalendarDays}
                title={calendarView === "bookings" ? "Calendar — room bookings" : "Calendar — beds by night"}
                help={
                  calendarView === "bookings"
                    ? "Each row is a booking; shaded cells are the nights it covers. Cell text is rooms assigned / rooms booked. Color follows payment status (green = paid, amber = partial, red = pending)."
                    : "Beds wanted against beds already held, one column per night. Wanted counts confirmed guests who asked for a room, on every night their invited ceremonies span. Held counts the people actually assigned to a room that night — a whole-stay assignment covers every night of its booking."
                }
              />
              <div className="view-toggle">
                <button
                  type="button"
                  className={"view-toggle-btn" + (calendarView === "bookings" ? " active" : "")}
                  onClick={() => setCalendarView("bookings")}
                >
                  <Grid3x3 size={13} /> Bookings
                </button>
                <button
                  type="button"
                  className={"view-toggle-btn" + (calendarView === "beds" ? " active" : "")}
                  onClick={() => setCalendarView("beds")}
                >
                  <BedDouble size={13} /> Beds by night
                </button>
              </div>
            </div>
            {calendarView === "beds" ? (
              calendarDates.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
                  No event dates or bookings yet — nothing to lay a night against.
                </p>
              ) : (
                <div className="scroll-x" style={{ marginTop: 14 }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: `200px repeat(${calendarDates.length}, 84px)`,
                      gap: 3,
                      minWidth: 200 + calendarDates.length * 87,
                    }}
                  >
                    <div />
                    {bedsByNight.map((d) => (
                      <div key={d.date} style={{ fontSize: 11, color: "var(--color-text-muted)", textAlign: "center", padding: "4px 0" }}>
                        {d.date.slice(5)}
                        {d.events.length > 0 && <div style={{ fontSize: 10, color: "var(--color-primary)" }}>{d.events.join(", ")}</div>}
                      </div>
                    ))}

                    <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                      <strong>Beds wanted</strong>
                      <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>confirmed, asked for a room</span>
                    </div>
                    {bedsByNight.map((d) => (
                      <div
                        key={d.date}
                        style={{
                          background: d.needed > 0 ? "var(--color-surface-alt)" : "transparent",
                          color: d.needed > 0 ? "var(--color-text)" : "var(--color-text-faint)",
                          borderRadius: 4,
                          fontSize: 12,
                          textAlign: "center",
                          padding: "8px 0",
                        }}
                      >
                        {d.needed || "—"}
                      </div>
                    ))}

                    <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                      <strong>Beds held</strong>
                      <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>already assigned a room</span>
                    </div>
                    {bedsByNight.map((d) => (
                      <div
                        key={d.date}
                        style={{
                          background: d.assigned > 0 ? "var(--color-success-bg)" : "transparent",
                          color: d.assigned > 0 ? "var(--color-success-fg)" : "var(--color-text-faint)",
                          borderRadius: 4,
                          fontSize: 12,
                          textAlign: "center",
                          padding: "8px 0",
                        }}
                      >
                        {d.assigned || "—"}
                      </div>
                    ))}

                    <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                      <strong>Short</strong>
                      <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>still to place</span>
                    </div>
                    {bedsByNight.map((d) => (
                      <div
                        key={d.date}
                        style={{
                          background: d.short > 0 ? "var(--color-danger-bg)" : d.needed > 0 ? "var(--color-success-bg)" : "transparent",
                          color: d.short > 0 ? "var(--color-danger-fg)" : d.needed > 0 ? "var(--color-success-fg)" : "var(--color-text-faint)",
                          borderRadius: 4,
                          fontSize: 12,
                          fontWeight: 600,
                          textAlign: "center",
                          padding: "8px 0",
                        }}
                      >
                        {d.needed === 0 ? "—" : d.short > 0 ? d.short : "0"}
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : calendarDates.length === 0 || bookings.length === 0 ? (
              <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>No bookings yet.</p>
            ) : (
              <div className="scroll-x" style={{ marginTop: 14 }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `200px repeat(${calendarDates.length}, 84px)`,
                    gap: 3,
                    minWidth: 200 + calendarDates.length * 87,
                  }}
                >
                  <div />
                  {calendarDates.map((d) => {
                    const evNames = Object.entries(eventDateById)
                      .filter(([, v]) => v === d)
                      .map(([k]) => k);
                    return (
                      <div key={d} style={{ fontSize: 11, color: "var(--color-text-muted)", textAlign: "center", padding: "4px 0" }}>
                        {d.slice(5)}
                        {evNames.length > 0 && <div style={{ fontSize: 10, color: "var(--color-primary)" }}>{evNames.join(", ")}</div>}
                      </div>
                    );
                  })}
                  {bookings.map((b) => (
                    <React.Fragment key={b.id}>
                      <div style={{ fontSize: 13, padding: "6px 4px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                        <strong>{hotelById[b.hotel_id]?.name || "—"}</strong>
                        <span style={{ fontSize: 11, color: "var(--color-text-faint)" }}>{b.rooms_booked} rooms</span>
                      </div>
                      {calendarDates.map((d) => {
                        const inRange = d >= b.start_date && d <= b.end_date;
                        const assignedCount = inRange ? assignedCountForBookingOnDate(b.id, d) : 0;
                        return (
                          <div
                            key={d}
                            style={{
                              background: inRange ? paymentBg(b.payment_status) : "transparent",
                              color: inRange ? paymentFg(b.payment_status) : "var(--color-text-faint)",
                              borderRadius: 4,
                              fontSize: 11,
                              textAlign: "center",
                              padding: "8px 0",
                              transition: "background var(--transition-fast)",
                            }}
                          >
                            {inRange ? `${assignedCount}/${b.rooms_booked}` : ""}
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {dataLoaded && tab === "overview" && (
          <div key="overview" className="fade-slide-up">
            <div className="stat-grid stat-grid-4">
              <Tile label="Nights booked" value={nightsBooked.length} />
              <Tile label="Total rooms booked" value={totals.roomsBooked} />
              <Tile
                label="Confirmed needing rooms"
                value={guests.filter((g) => g.rsvp_status === "confirmed" && g.accommodation_needed === true).length}
              />
              <Tile label="Confirmed, accommodation TBD" value={unknownAccommodationConfirmed} />
            </div>

            <div style={{ ...card, marginBottom: 20 }}>
              <SectionHeader
                icon={IndianRupee}
                title="Payments — everything booked, paid, and left"
                help="Every cost is tracked on its vendor (Vendors tab) — accommodation, wedding hall, catering, photography, decor, transport, other. Room bookings inherit their cost from the vendor they're linked to, so nothing is counted twice."
              />
              <div className="stat-grid stat-grid-3" style={{ marginTop: 14, marginBottom: 16 }}>
                <Tile label="Total cost" value={formatINR(paymentTotals.totalCost)} />
                <Tile label="Paid so far" value={formatINR(paymentTotals.totalPaid)} />
                <Tile label="Remaining" value={formatINR(Math.max(paymentTotals.remaining, 0))} />
              </div>
              {paymentTotals.totalCost === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  No costs entered yet — add total cost / amount paid on a vendor in the Vendors tab.
                </p>
              ) : (
                <div className="scroll-x">
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 520 }}>
                    <thead>
                      <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                        <th style={th}>Category</th>
                        <th style={th}>Cost</th>
                        <th style={th}>Paid</th>
                        <th style={th}>Remaining</th>
                        <th style={th}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(paymentTotals.byCategory)
                        .filter(([, v]) => v.cost > 0 || v.paid > 0)
                        .map(([key, v]) => {
                          const label = VENDOR_CATEGORY_LABELS[key] || key;
                          const status = derivePaymentStatus(v.cost, v.paid);
                          const catRemaining = v.cost - v.paid;
                          return (
                            <tr key={key} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                              <td style={td}>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                  {(() => {
                                    const CatIcon = VENDOR_CATEGORY_ICONS[key] || Store;
                                    return <CatIcon size={14} color="var(--color-primary)" />;
                                  })()}
                                  {label}
                                </span>
                              </td>
                              <td style={td}>{formatINR(v.cost)}</td>
                              <td style={td}>{formatINR(v.paid)}</td>
                              <td style={td}>{formatINR(Math.max(catRemaining, 0))}</td>
                              <td style={td}>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 12,
                                    fontSize: 12,
                                    background: paymentBg(status),
                                    color: paymentFg(status),
                                  }}
                                >
                                  {status}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {weddingDateAxis.length === 0 ? (
              <div style={card}>
                <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  No event dates set yet in the Timeline — nothing to compute demand against.
                </p>
              </div>
            ) : (
              <div style={card}>
                <SectionHeader
                  icon={LayoutDashboard}
                  title="Demand vs supply, by night"
                  help='Demand = confirmed guests marked "accommodation needed" whose invited events span that night (earliest to latest invited event, inclusive). One guest record ≈ one room (a party), not one room per person. Supply = rooms booked that night across every booking whose date range covers it.'
                />
                <div className="scroll-x" style={{ marginTop: 14 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 620 }}>
                    <thead>
                      <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                        <th style={th}>Date</th>
                        <th style={th}>Events</th>
                        <th style={th}>Supply (rooms)</th>
                        <th style={th}>Demand (parties)</th>
                        <th style={th}>Demand (people)</th>
                        <th style={th}>Gap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {demandSupply.map((d) => (
                        <tr key={d.date} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                          <td style={td}>{d.date}</td>
                          <td style={td}>{d.eventsToday.join(", ") || "—"}</td>
                          <td style={td}>{d.supply}</td>
                          <td style={td}>{d.demandParties}</td>
                          <td style={td}>{d.demandHeadcount}</td>
                          <td style={td}>
                            <span
                              style={{
                                padding: "2px 8px",
                                borderRadius: 12,
                                fontSize: 12,
                                background: d.gap >= 0 ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                                color: d.gap >= 0 ? "var(--color-success-fg)" : "var(--color-danger-fg)",
                              }}
                            >
                              {d.gap >= 0 ? `+${d.gap} spare` : `${d.gap} short`}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {unknownAccommodationConfirmed > 0 && (
                  <p style={{ fontSize: 12, color: "var(--color-warning-fg)", marginTop: 12, marginBottom: 0, display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <Info size={13} style={{ marginTop: 1, flexShrink: 0 }} />
                    {unknownAccommodationConfirmed} confirmed guest(s) haven't had their accommodation preference
                    set yet — not counted in demand above until you mark it in the Guests tab.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--color-bg)" }}>
      {children}
    </div>
  );
}

// Sits in a collapsible's summary: folding a section away shouldn't also hide
// how much is inside it.
function SectionCount({ n }: { n: number }) {
  return (
    <span
      style={{
        fontSize: 11.5,
        fontWeight: 600,
        color: "var(--color-text-muted)",
        background: "var(--color-surface-alt)",
        border: "1px solid var(--color-border)",
        borderRadius: 999,
        padding: "1px 9px",
        flexShrink: 0,
      }}
    >
      {n}
    </span>
  );
}

// The heading over a row of tiles: what this row counts, the one caveat that
// stops the numbers being read wrong, and whatever switches how they're
// counted.
function StatBand({ title, note, action }: { title: string; note: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: 0.4,
          textTransform: "uppercase",
          color: "var(--color-text-muted)",
        }}
      >
        {title}
      </span>
      <span style={{ fontSize: 12, color: "var(--color-text-faint)", flex: 1, minWidth: 220 }}>{note}</span>
      {action}
    </div>
  );
}

const TILE_TONES: Record<string, string> = {
  brand: "var(--color-primary)",
  muted: "var(--color-text-muted)",
  success: "var(--color-success-fg)",
  warning: "var(--color-warning-fg)",
  danger: "var(--color-danger-fg)",
};

// A number with its label. `sub` is the second reading of the same figure —
// people against rows, say — and a tile with an `onClick` becomes the way
// into the list it is counting, so the number is never a dead end.
function Tile({
  label,
  value,
  sub,
  tone = "brand",
  title,
  onClick,
  active,
}: {
  label: string;
  value: number | string;
  sub?: string;
  tone?: keyof typeof TILE_TONES;
  title?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const body = (
    <>
      <div style={{ fontSize: 26, fontWeight: 700, color: TILE_TONES[tone] || TILE_TONES.brand, fontFamily: "var(--font-heading)" }}>
        {value}
      </div>
      <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{label}</div>
      {sub && <div style={{ fontSize: 11.5, color: "var(--color-text-faint)", marginTop: 2 }}>{sub}</div>}
    </>
  );
  if (!onClick) {
    return (
      <div className="fade-in" style={card} title={title}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="fade-in btn-anim"
      title={title}
      aria-pressed={!!active}
      onClick={onClick}
      style={{
        ...card,
        cursor: "pointer",
        textAlign: "left",
        font: "inherit",
        color: "inherit",
        borderColor: active ? "var(--color-primary)" : "var(--color-border)",
        background: active ? "var(--color-accent-light)" : "var(--color-surface)",
      }}
    >
      {body}
    </button>
  );
}
