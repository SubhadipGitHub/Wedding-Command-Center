"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { card, input, btn, btnGhost, th, td } from "../lib/ui";
import {
  derivePaymentStatus,
  filterRows,
  formatINR,
  formatShortDate,
  PLATE_OPTIONS,
  paymentBg,
  paymentFg,
  siteOrigin,
  toWhatsAppDigits,
  mapsUrl,
  whatsappUrl,
} from "../lib/format";
import {
  DropdownMenu,
  Modal,
  NoMatches,
  Pager,
  SearchInput,
  SectionCount,
  KpiGroup,
  KpiGroups,
  ColumnsMenu,
  DataTable,
  stickyColStyle,
  SectionHeader,
  Tile,
  usePagedList,
  RecordSheet,
  type MenuItem,
} from "./components/ui";
import { AboutPanel } from "./components/AboutPanel";
import { useColumnWidths, type ColumnSpec } from "../lib/useColumnWidths";
import {
  ErrorState,
  FormError,
  OfflineBanner,
  SectionSkeleton,
  SlowHint,
  ToastStack,
  useToasts,
} from "./components/StateViews";
import { useOnline } from "../lib/useOnline";
import { describeNetworkError, slowAfter, withTimeout } from "../lib/request";
import TransportTab from "./components/TransportTab";
import OverviewTab from "./components/OverviewTab";
import CalendarTab from "./components/CalendarTab";
import { DisplayNameCard, PasswordCard } from "./components/ProfileCards";
import { Field, FormLegend, FormSection } from "./components/forms";
import VendorEditor, { type VendorPayload } from "./components/VendorEditor";
import TemplateEditor, { type TemplatePayload } from "./components/TemplateEditor";
import ReminderQueue from "./components/ReminderQueue";
import EventDetailsDialog from "./components/EventDetailsDialog";
import EventDetailsTemplateCard from "./components/EventDetailsTemplateCard";
import ArrivalsPanel from "./components/ArrivalsPanel";
import RoomBoard, { RoomDialog, type NeedingBed, type OccupantOption } from "./components/RoomBoard";
import RoomTimeline from "./components/RoomTimeline";
import HotelMap from "./components/HotelMap";
import type { LatLng } from "../lib/geo";
import {
  RESERVED_FOR,
  RESERVED_LABEL,
  assignmentCovers,
  availabilityByNight,
  bedsTaken,
  bookingCovers,
  buildOccupancy,
  describeNights,
  withRoomOverrides,
  roomsOn,
  roomsEver,
  capOn,
  hasVariations,
  nightsHeld,
  occupantKey,
  occupantOf,
  placedOnNight,
  rowsInRoom,
  roomNightTotals,
  weekdayNight,
  type AvailabilityUnit,
  type OccupantRef,
} from "../lib/rooms";
import { describeReminders, reminderMessage, reminderState } from "../lib/reminders";
import { eventDetailsMessage, guestEvents, guestStays } from "../lib/eventDetails";
import {
  NotificationBell,
  useAudioUnlock,
  useNotificationFeed,
  type PushBinding,
} from "./components/Notifications";
import { useDeckAlerts } from "./components/useDeckAlerts";
import { InstallPrompt } from "./components/InstallPrompt";
import { oneOf, useStickyState, useUrlState } from "../lib/sticky";
import {
  Assignment,
  DEFAULT_ROOM_CAPACITY,
  EVENTS,
  Guest,
  EventCount,
  GUEST_CATEGORIES,
  Hotel,
  MessageTemplate,
  Party,
  RoomBooking,
  RoomNightRow,
  RoomCapRow,
  RSVP_SENT_STATUSES,
  RSVP_STATUSES,
  RsvpStatus,
  TimelineEvent,
  Vendor,
  VENDOR_CATEGORIES,
} from "../lib/types";
import {
  bookingCapacity,
  computeGuestTotals,
  GuestFocus,
  guestFocusLabel,
  invitationsWord,
  makeRoomPlacement,
  matchesGuestFocus,
  pickRoomCapacity,
  PLATE_BUCKETS,
  roomsFor,
  rsvpStatus,
  seatsOf,
  kidsOf,
  eventSeats,
  hasCustomEventCounts,
} from "../lib/guests";
import { VENDOR_CATEGORY_ICONS, VENDOR_CATEGORY_LABELS } from "../lib/vendors";
import { dateRangeISO, daysBetweenISO, todayISO } from "../lib/dates";
import {
  buildInsights,
  ceremonyMatrix,
  moneyDerived,
  readinessScore,
  rsvpVelocity,
  type NightDemand,
  type Insight,
} from "../lib/insights";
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
import { BookingVariations, NO_VARIATION, variationHasDupes, type BookingVariation } from "./components/BookingVariations";
import { ExpensesPanel } from "./components/ExpensesPanel";
import { FilesPanel } from "./components/FilesPanel";
import { AttachmentsPanel, FileCount } from "./components/AttachmentsPanel";
import type { Attachment, Expense } from "../lib/attachments";
import { selectWithMoney } from "../lib/money";
import {
  MONEY_FOCUS_LABELS,
  matchesMoneyFocus,
  paymentTotals as computePaymentTotals,
  unlinkedFleetCost,
  vendorMoneyById,
  type FleetMoneyRow,
  type MoneyFocus,
} from "../lib/vendorMoney";
import TasksTab from "./components/TasksTab";
import CateringTab from "./components/CateringTab";
import RecapTab from "./components/RecapTab";
import { useCateringData } from "./components/useCateringData";
import { weddingIsOver } from "../lib/recap";
import MyDay from "./components/MyDay";
import NotificationPrefs from "./components/NotificationPrefs";
import { GettingStarted, RoleWelcome, TabTip, useWhatsNew } from "./components/Onboarding";
import { useSync } from "./components/useSync";
import { idbDel, idbGet, idbSet, isNetworkError } from "../lib/offlineStore";
import { RitualWizard } from "./components/RitualWizard";
import type { Task } from "../lib/types";
import { progressByCeremony } from "../lib/tasks";
import { ContactImportModal } from "./components/ContactImportModal";
import AuthScreen from "./AuthScreen";
import ThemeToggle from "./ThemeToggle";
import CommandPalette, { type PaletteItem } from "./components/CommandPalette";
import CollapsibleSection from "./CollapsibleSection";
import EventPicker from "./EventPicker";
import MembersPanel from "./MembersPanel";
import InvitationPanel from "./InvitationPanel";
import HelpContent from "./help/HelpContent";
import {
  EventRole,
  EventSummary,
  ROLE_LABELS,
  canWrite,
  canWriteTransport,
  canAdmin,
  canSeeMoney,
  canSeeArea,
  canDeleteRow,
  tabsFor,
  describeAccessError,
} from "../lib/eventAccess";
import {
  clearWeakPassword,
  describeWeakPasswordInUse,
  takeWeakPassword,
} from "../lib/passwordPolicy";
import {
  LayoutDashboard,
  ListTodo,
  CalendarDays,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Users,
  Store,
  LogOut,
  Pencil,
  UserPlus,
  X,
  Trash2,
  Paperclip,
  Receipt,
  FolderOpen,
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
  ScrollText,
  ListChecks,
  MessageCircle,
  BellRing,
  Video,
  Users2,
  Columns3,
  MoreVertical,
  Download,
  ChevronDown,
  DoorClosed,
  DoorOpen,
  MapPin,
  Map as MapIcon,
  Navigation,
  Grid3x3,
  GanttChart,
  MapPinned,
  List as ListIcon,
  Hotel as HotelIcon,
  Phone,
  Copy,
  Link2,
  CalendarRange,
  UserCircle,
  LifeBuoy,
  Save,
  Search,
  BadgeCheck,
  HelpCircle,
  Share2,
  ChevronsUpDown,
  Eye,
  Lock,
  CalendarHeart,
  WifiOff,
  RefreshCw,
  ShieldAlert,
  Car,
  Smartphone,
  UploadCloud,
  Filter,
  AlertTriangle,
  Drumstick,
  Hourglass,
  Leaf,
  MailCheck,
  Salad,
  Send,
  TrendingUp,
  Utensils,
  UtensilsCrossed,
  XCircle,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  Wallet,
  UserCheck,
  IndianRupee,
} from "lucide-react";

// One pill colour per RSVP status. Draft is the quiet one on purpose: it is
// the absence of an invitation, not the absence of a reply, so it shouldn't
// sit in the table looking as urgent as a guest who hasn't got back to us.
const RSVP_TONES: Record<string, { bg: string; fg: string }> = {
  draft: { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" },
  pending: { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" },
  confirmed: { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
  declined: { bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" },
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
    aliases: ["Invited", "Adults", "Adults (invited)"],
    accepts: "Adults (over 2): how many seats to set aside, 1 or more. Rooms and plate counts are sized from this. New guests default to 1.",
    example: "2",
    insertDefault: () => 1,
    parse: readWholeNumber("Invited count", 1),
  },
  {
    // Needs migration 20261012 (guests.invited_kids).
    header: "Kids",
    column: "invited_kids",
    aliases: ["Kids (2 and under)", "Children"],
    accepts: "Kids aged 2 and under, 0 to 20. Recorded but not counted: no seat, plate or bed. New guests default to 0.",
    example: "1",
    insertDefault: () => 0,
    parse: (raw) => {
      const r = readWholeNumber("Kids", 0)(raw);
      return "value" in r && typeof r.value === "number" && r.value > 20 ? { error: "Kids can't be more than 20." } : r;
    },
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

// Every tab the deck can show: its title, icon and the line under the title.
// The sidebar does not list these one by one — it lists NAV_GROUPS below, and
// a group with more than one tab shows the rest as sub-tabs under its title.
// Keys never change: they are in links, in stored "where was I" state and in
// the Overview's insight buttons.
const TAB_META = [
  {
    key: "overview" as const,
    label: "Overview",
    icon: LayoutDashboard,
    help: "Demand vs. supply at a glance — who needs a room, and whether you have one for them.",
  },
  {
    key: "recap" as const,
    label: "Recap",
    icon: Sparkles,
    help: "The wedding looked back on: who was asked and who came, plates against what the caterer was told, the stay, the cars, the work and the money. Save it once it's over so the figures stay put.",
  },
  {
    key: "tasks" as const,
    label: "Tasks",
    icon: ListTodo,
    help: "Everything that needs doing, ritual by ritual: who has it and when it's due. The deck adds the work for each ritual, opens and closes tasks on its own, and reminds whoever a task is for.",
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
    key: "invitation" as const,
    label: "Invitation",
    icon: ScrollText,
    help: "What guests see before they reply: the scroll that opens their invitation, the couple's names and photo, the music, a gallery and a quiz. Every change reaches every guest's link on its next load.",
  },
  {
    key: "messages" as const,
    label: "Messages",
    icon: MessageCircle,
    help: "The WhatsApp message that goes out with each guest's RSVP link. Keep as many versions as you like; the active one is the one that's sent.",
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
    key: "catering" as const,
    label: "Catering",
    icon: UtensilsCrossed,
    help: "What each ceremony serves and how many plates: the estimate from RSVPs, the count given to the caterer, and what was actually served.",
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
  {
    key: "help" as const,
    label: "Help",
    icon: LifeBuoy,
    help: "Guides for the deck, what a guest and a driver see, and answers to the things that go wrong. The same page lives at /help, which can be sent to anyone.",
  },
];

type TabKey = (typeof TAB_META)[number]["key"];

// The sidebar, the phone's tab bar and its "More" sheet. A group lands on its
// first tab and is lit for any of its tabs. Profile and Help are not here:
// Profile is the account block at the foot of the sidebar (and the avatar in
// the top bar), Help sits in the sidebar's footer.
const NAV_GROUPS: { key: string; label: string; icon: React.ComponentType<{ size?: number }>; tabs: TabKey[] }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard, tabs: ["overview", "recap"] },
  { key: "tasks", label: "Tasks", icon: ListTodo, tabs: ["tasks"] },
  { key: "rooms", label: "Rooms", icon: BedDouble, tabs: ["rooms", "calendar"] },
  { key: "invitation", label: "Invitation", icon: ScrollText, tabs: ["events", "invitation", "messages"] },
  { key: "guests", label: "Guests", icon: Users, tabs: ["guests"] },
  { key: "vendors", label: "Vendors", icon: Store, tabs: ["vendors"] },
  { key: "catering", label: "Catering", icon: UtensilsCrossed, tabs: ["catering"] },
  { key: "transport", label: "Transport", icon: Car, tabs: ["transport"] },
  { key: "sharing", label: "Sharing", icon: Share2, tabs: ["sharing"] },
];

// One line on a tab's first visit (Onboarding.tsx → TabTip), then never again.
const TAB_TIPS: Partial<Record<TabKey, string>> = {
  tasks: "Tick a task off with the circle, and Undo if you slipped. Mine shows what's yours by name or by role; reminders reach you two hours before anything is due.",
  rooms: "Each tile is a room. Pick a night above to see who sleeps where, then click a room to put someone in it.",
  guests: "Every tile above the list is a filter: click Awaiting a room to see exactly who still needs a bed.",
  transport: "Guests book their own cabs from their invitation; the nearest free driver is assigned on its own. You step in only when something's stuck.",
  vendors: "Costs, bookings, expenses and every quote or receipt live here. Attach files from a vendor's row menu.",
  catering: "Plan a meal for each ceremony, then use Plate counts: Fill guarantee from estimate turns the RSVPs into a number for the caterer, and after the meal you record what was served.",
  events: "Set up rituals adds every ritual of your traditions, with the work each needs. Moving a ritual's date moves its tasks too.",
};

// What a sub-tab is called in the row under its group's title, where the
// group's name is already on screen.
const SUBTAB_LABELS: Partial<Record<TabKey, string>> = {
  overview: "Overview",
  recap: "Recap",
  rooms: "Room map",
  calendar: "Calendar",
  events: "Events",
  invitation: "Invitation page",
  messages: "Messages",
};

// The groups a phone is opened for, on its tab bar; the rest are under "More".
const PHONE_GROUPS = ["overview", "guests", "rooms", "transport"];

// One glyph per plate bucket, for the tiles above the guest list. Two tiles
// fit across a phone and six buckets is a wall of numbers otherwise — the
// icon is what tells veg from non-veg before the label is read.
const PLATE_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  veg: Salad,
  "non-veg": Drumstick,
  jain: Leaf,
  "no preference": Utensils,
  other: UtensilsCrossed,
  "not said": HelpCircle,
};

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

// ---- tiny dependency-free MD5, used only to hash a signed-in organiser's
// email for Gravatar (no npm package needed).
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

// Real Gravatar for a signed-in account's email address (d=retro gives a
// generated avatar when the address has no Gravatar of its own). Organisers
// only: guests, parties, vendors and hotels never reach Gravatar — an MD5 of
// a name plus a ten-digit phone number is trivially reversible, so they get
// the initials drawn underneath instead.
function gravatarEmailUrl(email: string, size = 96) {
  const hash = md5((email || "").trim().toLowerCase());
  return `https://www.gravatar.com/avatar/${hash}?d=retro&s=${size * 2}`;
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
  onDelete,
  deletable,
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
  /** Offered only where rows can be deleted; asks for its own confirmation. */
  onDelete?: () => void;
  /** How many of the selected rows this member may delete. */
  deletable?: number;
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
          {onDelete && (
            <button
              className="btn-anim"
              style={{ ...btnGhost, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
              disabled={!deletable}
              title={deletable ? undefined : "You can delete only rows you added yourself"}
              onClick={onDelete}
            >
              <Trash2 size={14} />
              {deletable === count ? "Delete selected" : `Delete ${deletable ?? 0} of ${count}`}
            </button>
          )}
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




// Circular avatar: initials on a deterministic colour, with a signed-in
// organiser's Gravatar layered over them when there's an email to look up —
// so a slow or blocked network never leaves a blank space. Nobody else's
// details go to Gravatar.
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
        color: "var(--color-on-hero)",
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
      {email && !imgFailed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={gravatarEmailUrl(email, size)}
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

// The columns of the deck's big tables. Declared once, so the header,
// the <colgroup> and every full-width row's colSpan come from the same list
// and can't drift apart. They had: the Guests table's assign row spanned 11
// of its 13 columns. Widths are the defaults, before anyone drags them (see
// useColumnWidths).
const SELECT_COL: ColumnSpec = { key: "select", label: "Select", width: 40, min: 40, resizable: false };
const ACTIONS_COL: ColumnSpec = { key: "actions", label: "Actions", width: 52, min: 52, resizable: false };
const GUEST_COLUMNS: ColumnSpec[] = [
  { key: "name", label: "Guest", width: 210, min: 140, hideable: false },
  { key: "party", label: "Party", width: 150 },
  { key: "side", label: "Side", width: 76 },
  { key: "category", label: "Category", width: 100 },
  { key: "oos", label: "Out of station", width: 84 },
  { key: "invited", label: "Invited", width: 70 },
  { key: "rsvp", label: "RSVP", width: 200, min: 96 },
  { key: "events", label: "Events", width: 170 },
  { key: "accommodation", label: "Accommodation need", width: 100 },
  { key: "nights", label: "Needed nights", width: 170 },
  { key: "room", label: "Room", width: 200 },
  { key: "plate", label: "Plate", width: 90 },
];
const BOOKING_COLUMNS: ColumnSpec[] = [
  { key: "hotel", label: "Hotel", width: 210, min: 120, hideable: false },
  { key: "dates", label: "Dates", width: 220 },
  { key: "rooms", label: "Rooms", width: 120 },
  { key: "vendor", label: "Vendor / booking", width: 250 },
  { key: "filled", label: "Rooms filled", width: 150 },
  { key: "actions", label: "Actions", width: 186, min: 186, resizable: false },
];
const ROOM_LIST_COLUMNS: ColumnSpec[] = [
  { key: "hotel", label: "Hotel", width: 200, min: 120, hideable: false },
  { key: "where", label: "Where", width: 190 },
  { key: "nights", label: "Nights", width: 210 },
  { key: "rooms", label: "Rooms", width: 120 },
  { key: "filled", label: "Room-nights filled", width: 150 },
  { key: "who", label: "Who’s staying", width: 300, min: 120 },
  { key: "actions", label: "Actions", width: 104, min: 104, resizable: false },
];
const EVENT_COLUMNS: ColumnSpec[] = [
  { key: "photo", label: "Photo", width: 64, min: 64, resizable: false, hideable: true },
  { key: "event", label: "Event", width: 210, min: 120, hideable: false },
  { key: "date", label: "Date", width: 110 },
  { key: "time", label: "Time", width: 120 },
  { key: "venue", label: "Venue", width: 240, min: 110 },
  { key: "dress", label: "Dress code", width: 130 },
  { key: "invited", label: "Invited", width: 80 },
  { key: "actions", label: "Actions", width: 156, min: 156, resizable: false },
];
const HOTEL_COLUMNS: ColumnSpec[] = [
  { key: "hotel", label: "Hotel", width: 210, min: 120, hideable: false },
  { key: "location", label: "Location / address", width: 320, min: 160 },
  { key: "map", label: "Map", width: 96 },
  { key: "contact", label: "Contact", width: 200 },
  { key: "actions", label: "Save", width: 92, min: 92, resizable: false },
];
// The select box is added only in select mode, as on Guests and Bookings (see
// vendorColumns below); it used to be on every row, view-only roles included.
const VENDOR_COLUMNS: ColumnSpec[] = [
  { key: "name", label: "Name", width: 200, min: 120, hideable: false },
  { key: "category", label: "Category", width: 130 },
  { key: "platform", label: "Platform", width: 110 },
  { key: "contact", label: "Contact", width: 150 },
  { key: "link", label: "Booking link", width: 120 },
  { key: "money", label: "Cost / paid / remaining", width: 230, min: 140 },
  { key: "notes", label: "Notes", width: 220 },
  { key: "files", label: "Files", width: 76 },
  ACTIONS_COL,
];

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  // Why the sign-in screen is being shown, when it is not simply "you aren't
  // signed in yet". Null on a first visit and after a deliberate sign-out.
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  // Set for the moment between pressing Sign out and Supabase saying so, which
  // is how the listener above tells a chosen sign-out from an expired one. A
  // ref rather than state: the listener needs the value in the same tick, and a
  // re-render is neither needed nor wanted here.
  const signingOutRef = useRef(false);

  // ---- which wedding are we looking at, and what may this account do to it ----
  // Every table below is scoped to `activeEventId`; the database enforces the
  // same scoping through Row Level Security, so these filters are for the
  // right rows, not for safety.
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const activeEvent = useMemo(() => events.find((e) => e.id === activeEventId) || null, [events, activeEventId]);
  const role: EventRole | null = activeEvent?.role ?? null;
  const canEdit = canWrite(role);
  // Online as well as allowed: everything except adding and editing guests
  // and tasks (which queue offline, through useSync) needs the network, so
  // with no signal those controls aren't offered rather than failing with
  // "you're offline" after the tap. The offline banner says which still work.
  const online = useOnline();
  const canEditOnline = canEdit && online;
  // Coordinators help run the day, and viewers only look (20261030); neither
  // sees costs, payments or the files attached to them (migration 20261011).
  const showMoney = canSeeMoney(role);
  const userId: string | null = session?.user?.id ?? null;
  // Owner and admins may delete anything; an editor only what they added
  // (created_by, migration 20261010). The database enforces the same rule.
  // Deleting needs the network (it isn't queued offline), so with no signal
  // the action isn't offered rather than failing.
  const canDelete = (row: { created_by?: string | null } | null | undefined) =>
    online && canDeleteRow(role, row?.created_by ?? null, userId);
  // A coordinator never sees a money column; nothing else is forced off.
  const moneyCols = showMoney ? undefined : ["money", "rate", "files"];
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
  // Where the event's data has got to. Four states rather than a boolean,
  // because "not loaded" was hiding two very different situations: still
  // coming, and never coming. The second used to render as the first forever.
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  // Set once a load has been running long enough to be worth mentioning.
  const [loadSlow, setLoadSlow] = useState(false);
  // Keeping the deck current while it sits open (see refreshQuietly below).
  // `loadSeq` numbers every load so that only the newest one lands: a quiet
  // refresh that started before a save, or before switching events, must not
  // overwrite what came after it. `pendingDeleteIds` are rows deleted but still
  // inside their Undo window — a refresh in those six seconds would otherwise
  // bring them back.
  const [refreshing, setRefreshing] = useState(false);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(null);
  const loadSeq = useRef(0);
  const pendingDeleteIds = useRef<Set<string>>(new Set());
  const loadStateRef = useRef(loadState);
  loadStateRef.current = loadState;
  const dataLoaded = loadState === "ready";
  // A dialog's own failure, shown inside that dialog. The page-level
  // `loadError` banner cannot do this job: it renders in `.app-main`, which
  // sits under `.modal-overlay`, so a save that failed while a dialog was open
  // looked exactly like a save that did nothing at all.
  const [formError, setFormError] = useState<string | null>(null);
  // Miscellaneous expenses and every file attached to a vendor or an expense
  // (migration 20261014). Empty for a coordinator: the database returns them
  // only to members who may see money.
  const [expenses, setExpenses] = useState<Expense[]>([]);
  // Each car's hire cost and its vendor, so a transport vendor whose bill is
  // entered car by car counts in the Money totals (lib/vendorMoney). Costs
  // read as blank for a coordinator, through selectWithMoney.
  const [fleetMoney, setFleetMoney] = useState<FleetMoneyRow[]>([]);
  // The to-do list and the wedding's chosen traditions (migration 20261017).
  const [tasks, setTasks] = useState<Task[]>([]);
  const [traditionIds, setTraditionIds] = useState<string[]>([]);
  const [ritualWizardOpen, setRitualWizardOpen] = useState(false);
  // Set while the deck is showing its saved copy because there's no network.
  const [offlineAt, setOfflineAt] = useState<string | null>(null);
  // App administrator (manages the ritual templates). Asked once per sign-in;
  // a database without 20261017 simply answers no.
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  useEffect(() => {
    if (!session?.user?.id) return setIsAppAdmin(false);
    supabase.rpc("is_app_admin").then(({ data, error }) => setIsAppAdmin(!error && data === true));
  }, [session?.user?.id]);
  const [tasksView, setTasksView] = useState<"mine" | "ritual" | "overdue" | null>(null);
  const ceremonyProgress = useMemo(() => progressByCeremony(tasks), [tasks]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [vendorFilesId, setVendorFilesId] = useState<string | null>(null);
  const { toasts, toast, dismiss: dismissToast } = useToasts();

  // booking form
  const [fHotelId, setFHotelId] = useState("");
  const [fNewHotel, setFNewHotel] = useState("");
  const [fNewHotelLocation, setFNewHotelLocation] = useState("");
  const [fVendorId, setFVendorId] = useState("");
  const [fStart, setFStart] = useState("");
  const [fEnd, setFEnd] = useState("");
  const [fRooms, setFRooms] = useState("");
  const [fCapacity, setFCapacity] = useState(String(DEFAULT_ROOM_CAPACITY));
  // Kids per room by default ("" = no limit), and the booking's per-night /
  // per-room differences (migration 20261013).
  const [fMaxKids, setFMaxKids] = useState("");
  const [fVariation, setFVariation] = useState<BookingVariation>(NO_VARIATION);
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
  const [tab, setTab] = useUrlState<
    | "overview"
    | "tasks"
    | "calendar"
    | "rooms"
    | "events"
    | "invitation"
    | "messages"
    | "guests"
    | "vendors"
    | "catering"
    | "recap"
    | "transport"
    | "sharing"
    | "profile"
    | "help"
  >(
    "tab",
    session?.user?.id ? `wcd.tab.${session.user.id}` : null,
    "overview",
    oneOf("overview", "recap", "tasks", "calendar", "rooms", "events", "invitation", "messages", "guests", "vendors", "catering", "transport", "sharing", "profile", "help")
  );

  // An area coordinator is shown only their half of the deck (tabsFor,
  // lib/eventAccess.ts); everyone else every tab. A remembered tab or a
  // pasted link that falls outside it lands on their first tab instead.
  const roleTabs = tabsFor(role);
  const tabAllowed = (k: TabKey) => !roleTabs || roleTabs.includes(k);
  const navGroups = roleTabs
    ? NAV_GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter((k) => roleTabs.includes(k)) })).filter((g) => g.tabs.length > 0)
    : NAV_GROUPS;
  const phoneGroups = PHONE_GROUPS.filter((k) => navGroups.some((g) => g.key === k));
  useEffect(() => {
    if (roleTabs && !roleTabs.includes(tab)) setTab(roleTabs[0] as TabKey, "replace");
  }, [roleTabs, tab, setTab]);

  // The About panel: what this tab is for and how its numbers are counted.
  // It replaced the paragraph under every title. Closed on every tab change,
  // so it never opens over a tab it isn't about.
  const [aboutOpen, setAboutOpen] = useState(false);
  useEffect(() => {
    setAboutOpen(false);
  }, [tab]);

  // The shell. On a laptop the sidebar can fold down to its icon rail, and
  // that is remembered per account; between a phone and a laptop it is always
  // the rail, and on a phone it is the tab bar along the bottom, whose "More"
  // opens a sheet with the rest. `paletteOpen` is the "Jump to…" box (⌘K).
  const [railCollapsed, setRailCollapsed] = useStickyState<"open" | "rail">(
    session?.user?.id ? `wcd.rail.${session.user.id}` : null,
    "open",
    oneOf("open", "rail")
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // The shortcut as this keyboard spells it: ⌘K on Apple devices, Ctrl K
  // elsewhere (the hint used to say ⌘K on Windows too).
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl K");
  useEffect(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)) setShortcutLabel("⌘K");
  }, []);
  useEffect(() => {
    setMoreOpen(false);
  }, [tab]);
  // ⌘K on a Mac, Ctrl+K elsewhere — the shortcut every dashboard has trained
  // people to try. Only while the deck itself is on screen.
  const deckOnScreen = !!session && !!activeEventId && !switchingEvent;
  useEffect(() => {
    if (!deckOnScreen) return;
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deckOnScreen]);

  // Rooms tab: floor-plan map (default) vs. compact occupancy list
  // "map" is the room-by-room grid (its stored name predates the hotel map,
  // and changing it would forget everyone's choice); "geo" is the hotel map.
  const [roomView, setRoomView] = useStickyState<"map" | "list" | "timeline" | "geo">(
    session?.user?.id ? `wcd.rooms.view.${session.user.id}` : null,
    "map",
    oneOf("map", "list", "timeline", "geo")
  );
  // Timeline, hotel map and the Vendors strip: free rooms, or free beds.
  const [roomUnit, setRoomUnit] = useStickyState<AvailabilityUnit>(
    session?.user?.id ? `wcd.rooms.unit.${session.user.id}` : null,
    "rooms",
    oneOf("rooms", "beds")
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
  // The guest sheet: everything about one guest, and what can be done to them.
  const [guestDetailId, setGuestDetailId] = useState<string | null>(null);
  // The same, for a vendor.
  const [vendorDetailId, setVendorDetailId] = useState<string | null>(null);
  // Which Money tile on the Vendors tab is filtering its vendors and expenses.
  const [moneyFocus, setMoneyFocus] = useState<MoneyFocus | null>(null);
  // Which ceremonies the Guests tab is counting. Empty means all of them — a
  // guest invited to the sangeet but not the reception is two different
  // headcounts, and the venue only cares about one of them at a time.
  const [guestEventScope, setGuestEventScope] = useState<string[]>([]);
  // Whether the accommodation tiles count people or the rooms they take.
  const [guestRoomUnit, setGuestRoomUnit] = useState<"beds" | "rooms">("beds");
  // The Guests tab's three tile groups fill a phone's first screen two or
  // three times over, and push the list below the fold on a 768px-tall laptop.
  // On those screens they start folded into one summary line; each person's
  // own Show/Hide is remembered and wins from then on.
  const [guestTilesPref, setGuestTilesPref] = useStickyState<"auto" | "open" | "closed">(
    session?.user?.id ? `wcd.guests.tiles.${session.user.id}` : null,
    "auto",
    oneOf("auto", "open", "closed")
  );
  const [compactScreen, setCompactScreen] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 640px), (max-height: 820px)");
    const on = () => setCompactScreen(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const guestTilesOpen = guestTilesPref === "open" || (guestTilesPref === "auto" && !compactScreen);
  // The "what you can do here" note for a role that can't edit. It sat on every
  // tab for good, about 90px of a phone each time; now it can be put away, per
  // event, once read.
  const [viewOnlyNoteSeen, setViewOnlyNoteSeen] = useStickyState<boolean>(
    session?.user?.id && activeEventId ? `wcd.viewonly.${session.user.id}.${activeEventId}` : null,
    false,
    (v): v is boolean => typeof v === "boolean"
  );
  const [vendorQuery, setVendorQuery] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");
  const [hotelQuery, setHotelQuery] = useState("");

  // invite message templates
  // Which template the editor dialog has open; its fields live in
  // components/TemplateEditor.tsx.
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);

  // The display-name and password forms keep their own state, in
  // components/ProfileCards.tsx.
  //
  // Set when the password just used to sign in no longer meets the project's
  // rules. Supabase reports that alongside a perfectly valid session, so it is
  // a nudge here rather than a failure on the sign-in screen.
  const [weakPassword, setWeakPassword] = useState<string[] | null>(null);

  // Which vendor the editor dialog has open ("__new__" for a new one). The
  // fields themselves live in components/VendorEditor.tsx.
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);

  // guest form
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [gName, setGName] = useState("");
  const [gSide, setGSide] = useState("");
  const [gCategory, setGCategory] = useState("");
  const [gOutOfStation, setGOutOfStation] = useState(false);
  const [gInvitedCount, setGInvitedCount] = useState("1");
  // Kids aged 2 and under: recorded, never counted (migration 20261012).
  const [gKids, setGKids] = useState("0");
  // Ceremonies whose count differs from the invitation's; absent = same.
  const [gEventCounts, setGEventCounts] = useState<Record<string, EventCount>>({});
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
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);
  // The date reminders ask guests to reply by, per wedding and per browser —
  // it's a choice about the next few messages, not a fact about the wedding.
  const [reminderReplyBy, setReminderReplyBy] = useStickyState<string>(
    activeEventId ? `wcd.remind.replyBy.${activeEventId}` : null,
    "",
    (v: unknown): v is string => typeof v === "string" && (v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v))
  );
  // The couple's names and date line from the Invitation tab, so a reminder
  // is signed the way the invitation is. Missing on a database without
  // 20260927, in which case the reminder simply leaves them out.
  const [inviteWording, setInviteWording] = useState<{ coupleNames: string | null; dateLine: string | null }>({
    coupleNames: null,
    dateLine: null,
  });
  // The family's own wording for the "where and when" message (20261023).
  // Null boxes mean the built-in wording; `missing` is a database without
  // the migration, where the editor explains rather than offering to save.
  const [detailsTemplate, setDetailsTemplate] = useState<{ message: string | null; item: string | null; missing: boolean }>({
    message: null,
    item: null,
    missing: false,
  });
  useEffect(() => {
    if (!activeEventId) return;
    let cancelled = false;
    (async () => {
      const base = "couple_names, invite_date_line";
      let { data, error } = await supabase
        .from("events")
        .select(`${base}, details_message, details_item`)
        .eq("id", activeEventId)
        .maybeSingle();
      let missing = false;
      if (error && /does not exist|could not find|schema cache/i.test(error.message)) {
        missing = true;
        ({ data, error } = await supabase.from("events").select(base).eq("id", activeEventId).maybeSingle());
      }
      if (cancelled) return;
      const row = (error ? null : data) as Record<string, string | null> | null;
      setInviteWording({ coupleNames: row?.couple_names ?? null, dateLine: row?.invite_date_line ?? null });
      setDetailsTemplate({ message: row?.details_message ?? null, item: row?.details_item ?? null, missing });
    })();
    return () => {
      cancelled = true;
    };
  }, [activeEventId]);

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
  // Each vendor's money with its cars folded in (lib/vendorMoney), and the
  // list narrowed to the Money tile that's selected, if any.
  const vendorMoney = useMemo(() => vendorMoneyById(vendors, fleetMoney), [vendors, fleetMoney]);
  const focusedVendors = useMemo(
    () =>
      moneyFocus
        ? filteredVendors.filter((v) => matchesMoneyFocus(vendorMoney[v.id]?.cost || 0, vendorMoney[v.id]?.paid || 0, moneyFocus))
        : filteredVendors,
    [filteredVendors, vendorMoney, moneyFocus]
  );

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
  const pagedVendors = usePagedList(focusedVendors, PAGE_SIZE);
  const [vendorSelectMode, setVendorSelectMode] = useState(false);
  const vendorColumns = useMemo(() => (vendorSelectMode ? [SELECT_COL, ...VENDOR_COLUMNS] : VENDOR_COLUMNS), [vendorSelectMode]);
  const vendorCols = useColumnWidths("vendors", vendorColumns, { userId, forced: moneyCols });
  const hotelCols = useColumnWidths("hotels", HOTEL_COLUMNS, { userId });

  // select-mode toggles (Actions menu) — checkboxes/bulk-edit bar only show once armed
  const [guestSelectMode, setGuestSelectMode] = useState(false);
  const [bookingSelectMode, setBookingSelectMode] = useState(false);
  const bookingColumns = useMemo(() => (bookingSelectMode ? [SELECT_COL, ...BOOKING_COLUMNS] : BOOKING_COLUMNS), [bookingSelectMode]);
  const bookingCols = useColumnWidths("bookings", bookingColumns, { userId });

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
  // The ceremony whose "where and when" is being sent to its guests.
  const [detailsEvent, setDetailsEvent] = useState<TimelineEvent | null>(null);
  const eventCols = useColumnWidths("events", EVENT_COLUMNS, { userId });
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

  // One room open in RoomDialog: which booking and room, the night it was
  // opened for (null = all nights), and who to preselect in its form.
  const [roomDialog, setRoomDialog] = useState<{ bookingId: string; slot: number; night: string | null; preselect?: string } | null>(null);
  // Rooms tab: which night the room map shows (null = every night).
  const [roomNight, setRoomNight] = useState<string | null>(null);
  // Calendar tab: the night clicked open below the grid.
  const [calendarNight, setCalendarNight] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Losing a session and choosing to leave one look identical from here —
      // both arrive as SIGNED_OUT with a null session — and they are very
      // different to the reader. Supabase fires SIGNED_OUT when a refresh token
      // is rejected too, which is what happens to a laptop left open overnight
      // or to an account signed out on another device. That used to drop
      // someone on the sign-in screen mid-sentence with no explanation, which
      // reads as the app having lost their work.
      //
      // `signOut()` sets the flag below immediately before calling Supabase, so
      // a SIGNED_OUT that arrives *without* it was not asked for.
      if (event === "SIGNED_OUT" && !signingOutRef.current) {
        setAuthNotice("Your session expired, so we signed you out. Sign in again to pick up where you left off — nothing was lost.");
      }
      if (event === "SIGNED_IN") setAuthNotice(null);
      signingOutRef.current = false;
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
      const uid = session?.user?.id;
      if (error) {
        // No network: the weddings this account had last time.
        const cached = uid && (!navigator.onLine || isNetworkError(error)) ? await idbGet<EventSummary[]>(`events:${uid}`) : undefined;
        if (cached && cached.length) {
          setEvents(cached);
        } else {
          setLoadError(describeSaveError(error));
          setEvents([]);
        }
      } else {
        setEvents((data as EventSummary[]) || []);
        if (uid) void idbSet(`events:${uid}`, data || []);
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
  useWhatsNew(session?.user?.id ?? null, loadState === "ready", toast, () => setTab("tasks"));
  // Edits made without signal, and their sync (useSync / lib/outbox.ts).
  const sync = useSync({
    userId: session?.user?.id ?? null,
    online,
    onSynced: () => loadAll(),
    toast,
  });
  // Back online while showing the saved copy: fetch the real thing.
  useEffect(() => {
    if (online && offlineAt && activeEventId) void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  const { rides, guestsSig } = useDeckAlerts({
    eventId: activeEventId,
    enabled: !!session && !!activeEventId,
    push: feed.push,
    userId: session?.user?.id ?? null,
    role,
  });

  useEffect(() => {
    if (session && activeEventId) loadAll();
  }, [session, activeEventId]);

  // An action's failure (a refused delete, a bulk edit that hit a constraint)
  // goes in the banner at the top of the page — which on a phone, deep in a
  // table, is off-screen, so the tap looked like it did nothing. Said in a
  // toast as well, where the reader is. Load failures have their own full
  // ErrorState and aren't repeated here.
  useEffect(() => {
    if (loadError && loadStateRef.current === "ready") toast(describeAccessError(loadError, role), "error", { key: "action-error" });
    // Only when the message itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadError]);

  // ---- keeping an open deck current ------------------------------------------
  // The deck used to load an event once and then never again: a guest's reply
  // rang the bell but left the list, the tiles and the Overview as they were,
  // and two organisers on two devices worked from two different room maps. Now
  // it reloads quietly (no skeleton, nothing on screen moves):
  //   - when it comes back into view, if what it shows is over 30s old;
  //   - every 3 minutes while it is on screen;
  //   - as soon as the bell's RSVP poll sees a reply change;
  //   - and on the Refresh button by the bell.
  // Not while offline (the saved copy is what there is), not while edits wait
  // in the outbox (a reload would hide them until they sync), and not while
  // the first load or an event switch is still under way.
  const lastLoadedAtRef = useRef<number | null>(null);
  lastLoadedAtRef.current = lastLoadedAt;
  const syncPendingRef = useRef(0);
  syncPendingRef.current = sync.pending;
  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;
  const refreshQuietly = useCallback((minAgeMs: number) => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (!navigator.onLine || loadStateRef.current !== "ready" || syncPendingRef.current > 0) return;
    const last = lastLoadedAtRef.current;
    if (last !== null && Date.now() - last < minAgeMs) return;
    void loadAllRef.current({ quiet: true });
  }, []);

  useEffect(() => {
    if (!session || !activeEventId) return;
    const onBack = () => {
      if (!document.hidden) refreshQuietly(30_000);
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    // A little under the interval, so a timer that fires early still refreshes.
    const timer = setInterval(() => refreshQuietly(170_000), 180_000);
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
      clearInterval(timer);
    };
  }, [session, activeEventId, refreshQuietly]);

  // A reply came in (or changed) since the bell last looked: reload now rather
  // than at the next tick. The first fingerprint after an event opens is the
  // baseline, not a change.
  const lastGuestsSig = useRef<string | null>(null);
  useEffect(() => {
    lastGuestsSig.current = null;
  }, [activeEventId]);
  useEffect(() => {
    if (guestsSig === null) return;
    const before = lastGuestsSig.current;
    lastGuestsSig.current = guestsSig;
    // 15s, not 0: the deck's own save also changes the fingerprint, and has
    // just reloaded anyway.
    if (before !== null && before !== guestsSig) refreshQuietly(15_000);
  }, [guestsSig, refreshQuietly]);

  async function refreshEvents() {
    const { data, error } = await supabase.rpc("my_events");
    if (error) {
      setLoadError(describeSaveError(error));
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

  // Read once per sign-in: the sign-in screen stashed this and then unmounted.
  useEffect(() => {
    if (session?.user) setWeakPassword(takeWeakPassword());
  }, [session?.user?.id]);

  /**
   * Fetch everything this event owns.
   *
   * The outcome is recorded in `loadState`, and every path out of here sets it.
   * That is the whole point of the rewrite: this used to `return` early on a
   * failed query without touching `dataLoaded`, so the deck showed the error
   * banner *and* a "Loading your data…" spinner that turned forever, with no
   * way to try again. An error is a place you can leave from; this now always
   * lands in one of `ready` or `error`.
   */
  async function loadAll(opts: { quiet?: boolean } = {}) {
    const ev = activeEventId;
    if (!ev) return;
    // Quiet: any reload of a deck that is already on screen — after a save, or
    // the background refresh. The tab stays as it is: no skeleton, no lost
    // scroll, no remounted Transport tab. It used to blank to a skeleton after
    // every save. Only the first load, an event switch and Retry after an error
    // (none of which start from "ready") show the skeleton now.
    // `quiet: true` is the background refresh, which fails silently: the data
    // on screen is still the last good copy. Anything else is a reload after a
    // save, whose failure is worth a word, or someone may add the same thing
    // twice.
    const quiet = opts.quiet !== false && loadStateRef.current === "ready";
    const silent = opts.quiet === true;
    const seq = ++loadSeq.current;
    const isLatest = () => seq === loadSeq.current;
    const notPendingDelete = <T extends { id: string }>(rows: T[]) =>
      pendingDeleteIds.current.size ? rows.filter((r) => !pendingDeleteIds.current.has(r.id)) : rows;
    let stopSlowTimer = () => {};
    if (quiet) {
      setRefreshing(true);
      if (!silent) setLoadError(null);
    } else {
      setLoadError(null);
      setLoadState("loading");
      // Reassure rather than alarm: past SLOW_MS we say the network is slow and
      // keep waiting, because most slow requests do arrive.
      setLoadSlow(false);
      stopSlowTimer = slowAfter(() => setLoadSlow(true));
    }
    try {
      // Row Level Security already hides other events' rows; these filters say
      // which event we're asking about when an account belongs to several.
      const [h, b, g, a, v, t, p] = await withTimeout(
        Promise.all([
          supabase.from("hotels").select("*").eq("event_id", ev).order("name"),
          // Money comes from its own view (migration 20261015): a
          // coordinator gets the rows without their costs.
          selectWithMoney<RoomBooking>("room_bookings", ev, "start_date"),
          supabase.from("guests").select("*").eq("event_id", ev).order("name"),
          supabase.from("room_assignments").select("*").eq("event_id", ev),
          selectWithMoney<Vendor>("vendors", ev, "name"),
          supabase.from("timeline_events").select("*").eq("owner_event_id", ev).order("event_date"),
          supabase.from("parties").select("*").eq("event_id", ev).order("name"),
        ])
      );
      // Templates are loaded on their own: on a project that hasn't had the
      // message-templates migration this 404s, and an invite that falls back to
      // the built-in wording is much better than a deck that won't load at all.
      const tpl = await supabase.from("message_templates").select("*").eq("event_id", ev).order("name");
      if (tpl.error) console.warn("message_templates unavailable, using the built-in invite:", tpl.error.message);
      // A newer load, or another event, has taken over: drop this one.
      if (!isLatest()) return;
      setMessageTemplates((tpl.data as MessageTemplate[]) || []);
      const failure = h.error || b.error || g.error || a.error || v.error || t.error || p.error;
      if (failure) throw failure;
      // A booking's rooms per night and per-room capacity (migration
      // 20261013), folded onto the booking itself so every count reads them
      // through lib/rooms. Missing tables just mean "the same every night".
      const [rn, rc] = await Promise.all([
        supabase.from("room_booking_nights").select("id, booking_id, night, rooms_available").eq("event_id", ev),
        supabase.from("room_slot_capacity").select("id, booking_id, slot_number, night, max_adults, max_kids").eq("event_id", ev),
      ]);
      if (rn.error || rc.error) console.warn("Per-night room overrides unavailable:", (rn.error || rc.error)?.message);
      if (!isLatest()) return;
      setBookings(notPendingDelete(withRoomOverrides((b.data as RoomBooking[]) || [], (rn.data as RoomNightRow[]) || [], (rc.data as RoomCapRow[]) || [])));
      await loadMoneyFiles(ev);
      const tk = await loadTasks(ev);
      if (!isLatest()) return;
      setHotels(h.data || []);
      setGuests(notPendingDelete((g.data as Guest[]) || []));
      setAssignments(a.data || []);
      setVendors(notPendingDelete((v.data as Vendor[]) || []));
      setTimelineEvents(t.data || []);
      setParties(p.data || []);
      setLoadState("ready");
      setLastLoadedAt(Date.now());
      setOfflineAt(null);
      // What the deck shows with no signal next time (lib/offlineStore).
      // Money-only tables stay out of it: a phone left with a coordinator
      // shouldn't carry what the coordinator can't see.
      if (userId) {
        void idbSet(`snapshot:${userId}:${ev}`, {
          at: new Date().toISOString(),
          hotels: h.data || [],
          bookings: withRoomOverrides((b.data as RoomBooking[]) || [], (rn.data as RoomNightRow[]) || [], (rc.data as RoomCapRow[]) || []),
          guests: g.data || [],
          assignments: a.data || [],
          vendors: v.data || [],
          timelineEvents: t.data || [],
          parties: p.data || [],
          messageTemplates: (tpl.data as MessageTemplate[]) || [],
          tasks: tk?.tasks || [],
          traditionIds: tk?.traditionIds || [],
        });
      }
    } catch (err: any) {
      if (!isLatest()) return;
      // A background refresh that failed changes nothing: the deck keeps
      // showing the last good load, and the next refresh tries again.
      if (quiet) {
        console.warn("Background refresh failed:", err?.message || err);
        if (!silent) toast("Saved, but the list couldn't be refreshed. Tap Refresh by the bell to see it.", "warning");
        return;
      }
      // No network: open the last good copy instead, clearly marked.
      if ((!navigator.onLine || isNetworkError(err)) && userId && (await openSnapshot(ev))) return;
      // Two translations, in order: `describeNetworkError` turns a timeout or an
      // unreachable host into something a reader can act on, and
      // `describeAccessError` does the same for a permissions refusal. Anything
      // else falls through as its own message.
      setLoadError(describeAccessError(describeNetworkError(err, navigator.onLine), role));
      setLoadState("error");
    } finally {
      stopSlowTimer();
      if (quiet) setRefreshing(false);
      else setLoadSlow(false);
    }
  }

  /** The last good load of this wedding, for when there's no network. */
  async function openSnapshot(ev: string): Promise<boolean> {
    const snap = await idbGet<any>(`snapshot:${userId}:${ev}`);
    if (!snap) return false;
    setHotels(snap.hotels || []);
    setBookings(snap.bookings || []);
    setGuests(snap.guests || []);
    setAssignments(snap.assignments || []);
    setVendors(snap.vendors || []);
    setTimelineEvents(snap.timelineEvents || []);
    setParties(snap.parties || []);
    setMessageTemplates(snap.messageTemplates || []);
    setTasks(snap.tasks || []);
    setTraditionIds(snap.traditionIds || []);
    setOfflineAt(snap.at || null);
    setLoadError(null);
    setLoadState("ready");
    return true;
  }

  /** Expenses and attachments: their own load, so a project without
      20261014 still opens, and so a file upload refreshes only these. */
  /** A suggestion from What needs you, put on the task list. Made once per
      suggestion (auto_key), so pressing it twice says so instead of
      doubling the list. */
  async function makeTaskFromInsight(i: Insight) {
    if (!activeEventId) return;
    const { error } = await supabase.from("tasks").insert({
      event_id: activeEventId,
      auto_key: `insight:${i.id}`,
      title: i.title,
      notes: i.body,
      priority: i.severity === "critical" ? "urgent" : i.severity === "warning" ? "high" : "normal",
      due_at: new Date(Date.now() + (i.severity === "critical" ? 1 : 3) * 86400000).toISOString(),
      assignee_role: "editor",
    });
    if (error) {
      if (error.code === "23505") toast("That's already on the task list.", "info");
      else toast(describeSaveError(error), "error");
      return;
    }
    toast(`Added to Tasks: ${i.title}`, "success", {
      action: { label: "View", onClick: () => setTab("tasks") },
    });
    await loadTasks();
  }

  /** Tasks and the chosen traditions: their own load, so a project without
      20261017 still opens, and so ticking a task refreshes only these. */
  async function loadTasks(ev: string | null = activeEventId) {
    if (!ev) return;
    const [tk, tr] = await Promise.all([
      supabase.from("tasks").select("*").eq("event_id", ev).order("due_at", { ascending: true, nullsFirst: false }),
      supabase.from("events").select("tradition_ids").eq("id", ev).maybeSingle(),
    ]);
    if (tk.error) {
      console.warn("Tasks unavailable:", tk.error.message);
      // No network: keep what's on screen (and any edits waiting to sync).
      if (!navigator.onLine || isNetworkError(tk.error)) return null;
    }
    const rows = ((tk.data as Task[]) || []).map((t) => ({ ...t, checklist: Array.isArray(t.checklist) ? t.checklist : [] }));
    const trad = ((tr.data as { tradition_ids?: string[] } | null)?.tradition_ids as string[]) || [];
    setTasks(rows);
    setTraditionIds(trad);
    return { tasks: rows, traditionIds: trad };
  }

  /** Expenses and files. False when either read failed: the panels use that
      to say "saved, but the list didn't refresh" instead of a file that
      silently never appears. A failed read keeps what's on screen rather
      than emptying it. */
  async function loadMoneyFiles(ev: string | null = activeEventId): Promise<boolean> {
    if (!ev) return false;
    const [ex, at] = await Promise.all([
      supabase.from("expenses").select("*").eq("event_id", ev).order("spent_on", { ascending: false }),
      supabase.from("attachments").select("*").eq("event_id", ev).order("created_at", { ascending: false }),
    ]);
    if (ex.error || at.error) console.warn("Expenses / attachments unavailable:", (ex.error || at.error)?.message);
    // On a failed read keep only this wedding's rows, so switching weddings
    // never leaves the last one's files on screen.
    if (ex.error) setExpenses((prev) => prev.filter((e) => e.event_id === ev));
    else setExpenses(((ex.data as Expense[]) || []).map((e) => ({ ...e, amount: Number(e.amount) || 0, amount_paid: Number(e.amount_paid) || 0 })));
    if (at.error) setAttachments((prev) => prev.filter((a) => a.event_id === ev));
    else setAttachments((at.data as Attachment[]) || []);
    await loadFleetMoney(ev);
    return !ex.error && !at.error;
  }

  // Cars are added and priced on the Transport tab, which keeps its own copy;
  // this one is read again whenever Vendors or the Overview opens, so the
  // totals there follow the fleet without a full reload.
  async function loadFleetMoney(ev: string | null = activeEventId) {
    if (!ev) return;
    const fl = await selectWithMoney<FleetMoneyRow & { id: string }>("fleet_vehicles", ev, "vehicle_name");
    if (fl.error) {
      console.warn("Fleet costs unavailable:", fl.error.message);
      return;
    }
    setFleetMoney(
      (fl.data || []).map((f) => ({ vendor_id: f.vendor_id, total_cost: f.total_cost === null ? null : Number(f.total_cost), amount_paid: Number(f.amount_paid) || 0 }))
    );
  }

  /**
   * What went wrong saving a dialog, in the reader's terms.
   *
   * Two translations in order, the same pair `loadAll` uses:
   * `describeNetworkError` handles a timeout or a host we can't reach,
   * `describeAccessError` handles a Row Level Security refusal and knows the
   * reader's role. Anything else keeps its own message, which at least names
   * the column that was rejected.
   */
  // Which dialog is open, as one value. A dialog opening or closing clears
  // whatever the last one was complaining about — otherwise "Guest name is
  // required" greets you inside the vendor dialog you opened next.
  const openDialog =
    (editingEventId && `event:${editingEventId}`) ||
    (editingGuestId && `guest:${editingGuestId}`) ||
    (editingVendorId && `vendor:${editingVendorId}`) ||
    (partyModalId && `party:${partyModalId}`) ||
    (editingTemplateId && `template:${editingTemplateId}`) ||
    (roomDialog && `room:${roomDialog.bookingId}:${roomDialog.slot}`) ||
    (bookingModalOpen ? "booking" : "") ||
    "";

  useEffect(() => {
    setFormError(null);
  }, [openDialog]);

  function describeSaveError(err: any): string {
    return describeAccessError(describeNetworkError(err, navigator.onLine), role);
  }

  /**
   * Refuse a write while there is no network, rather than letting it fail as a
   * "Failed to fetch" nobody can act on. Returns true when the caller should
   * stop. Not a substitute for handling the error — a connection can drop
   * between this check and the request — just a better first answer.
   */
  function blockedOffline(): boolean {
    if (online) return false;
    setFormError("You're offline, so this can't be saved yet. It'll work again as soon as you're back on the network.");
    return true;
  }

  async function signOut() {
    // Edits made offline that haven't reached the database yet: signing out
    // would strand them (they only send while this account is signed in here).
    if (
      sync.pending > 0 &&
      !window.confirm(
        `${sync.pending} change${sync.pending === 1 ? " hasn't" : "s haven't"} been sent yet — they will be once you're back online and signed in. Sign out anyway and lose ${sync.pending === 1 ? "it" : "them"}?`
      )
    )
      return;
    const uid = session?.user?.id as string | undefined;
    const eventIds = events.map((e) => e.id);
    signingOutRef.current = true;
    setAuthNotice(null);
    await supabase.auth.signOut();
    // A deliberate sign-out leaves nothing of the weddings on this device: the
    // copy kept for opening offline holds every guest's name and number, and
    // this may be a borrowed phone or the venue's iPad. (An expired session is
    // not a sign-out and keeps it, so the deck can still open without signal.)
    if (uid) {
      await Promise.all([
        ...eventIds.map((ev) => idbDel(`snapshot:${uid}:${ev}`)),
        idbDel(`events:${uid}`),
        idbDel(`outbox:${uid}`),
      ]).catch(() => {});
    }
    setLoadState("idle");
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

  // Who is in each numbered room on each night — lib/rooms.ts. A room may
  // hold several rows on one night (a shared room), and a row may hold one
  // night or the whole booking.
  const occupancy = useMemo(() => buildOccupancy(bookings, assignments), [bookings, assignments]);

  const accommodationVendors = useMemo(() => vendors.filter((v) => v.category === "accommodation"), [vendors]);

  // Bookings created before a vendor link was required. Each one's cost is
  // invisible to the payments rollup until it's linked, so they're surfaced
  // for a one-click fix rather than left silently uncounted.
  const bookingsWithoutVendor = useMemo(() => bookings.filter((b) => !b.vendor_id), [bookings]);

  // Where people stand on beds. One closure over the three maps above, shared
  // with the tile counts and the insight rules in lib/guests.ts, so the
  // assign dialog, the tiles and the Overview can never disagree about who
  // already has a room.
  const placement = useMemo(
    () => makeRoomPlacement({ assignments, membersByParty, assignmentsByGuest, bookingById }),
    [assignments, membersByParty, assignmentsByGuest, bookingById]
  );
  const { partyHeadcount, assignmentHeadcount, partyPlaced } = placement;

  // Beds one row takes. The per-guest path wrote no headcount, so that guest's
  // own invited count is it; a party row from before capacity held the party.
  function headcountOf(a: Assignment): number {
    if (a.headcount !== null && a.headcount !== undefined) return a.headcount;
    if (a.reserved_for) return 1;
    if (a.party_id) return assignmentHeadcount(a);
    if (a.guest_id) return seatsOf(guestById[a.guest_id] || ({ invited_count: 1 } as Guest));
    return 1;
  }

  // What a room tile and the room dialog call an occupant.
  function occupantName(a: Assignment): string {
    const who = occupantOf(a);
    if (!who) return "Removed guest";
    if (who.kind === "reserved") return `${RESERVED_LABEL[who.id]}'s room`;
    if (who.kind === "party") return partyById[who.id]?.name || "Party";
    return guestById[who.id]?.name || "Guest";
  }

  // Rooms one booking has someone in, on any night — its "filled" count.
  function roomsInUse(bookingId: string): number {
    return Object.values(occupancy[bookingId] || {}).filter((byNight) => Object.values(byNight).some((rows) => rows.length > 0)).length;
  }

  // Rooms tab search: matches a hotel, its address, the booking dates, or the
  // name of anyone staying in one of its rooms.
  const filteredRoomBookings = useMemo(
    () =>
      filterRows(bookings, roomQuery, (b) => [
        hotelById[b.hotel_id]?.name,
        hotelById[b.hotel_id]?.location,
        b.start_date,
        b.end_date,
        ...(assignmentsByBooking[b.id] || []).map((a) => occupantName(a)),
      ]),
    // occupantName reads the party and guest maps listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, roomQuery, hotelById, assignmentsByBooking, partyById, guestById]
  );
  // The List view pages only the bookings that cover the night picked. It used
  // to page first and filter the page, so a night came up with short or empty
  // pages and a "1–25 of N" that counted bookings not on that night.
  const listRoomBookings = useMemo(
    () => (roomNight ? filteredRoomBookings.filter((b) => bookingCovers(b, roomNight)) : filteredRoomBookings),
    [filteredRoomBookings, roomNight]
  );
  const pagedRoomBookings = usePagedList(listRoomBookings, PAGE_SIZE);

  // Free rooms (or beds) night by night, for the hotel map. headcountOf reads
  // the placement and guest maps listed here.
  const roomAvailability = useMemo(
    () => availabilityByNight(filteredRoomBookings, occupancy, headcountOf, roomUnit),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredRoomBookings, occupancy, roomUnit, placement, guestById]
  );
  // The hotels the map pins: every one with a booking in view.
  const mappedHotels = useMemo(() => {
    const ids = new Set(filteredRoomBookings.map((b) => b.hotel_id));
    return hotels.filter((h) => ids.has(h.id));
  }, [filteredRoomBookings, hotels]);
  // What happens on a night, for the timeline's date headers.
  const eventsOnNight = (n: string) => timelineEvents.filter((e) => e.event_date === n).map((e) => e.name);
  const roomListCols = useColumnWidths("rooms.list", ROOM_LIST_COLUMNS, { userId });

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

  // "the wedding (12–15 February 2027 · Kolkata)", from this event's own
  // invitation wording, the same phrase the reminders use (lib/reminders.ts).
  function occasion(): string {
    const when = inviteWording.dateLine?.trim();
    return when ? `the wedding (${when})` : "the wedding";
  }

  function partyWhatsAppMessage(a: Assignment): string | null {
    const party = partyById[a.party_id || ""];
    const booking = bookingById[a.room_booking_id];
    if (!party || !booking) return null;
    const hotel = hotelById[booking.hotel_id];
    const members = membersByParty[party.id] || [];
    const dateLabel = a.assignment_date || `${booking.start_date} → ${booking.end_date}`;
    const lines = [
      `Hi ${party.name}! Your room for ${occasion()}:`,
      `${hotel?.name || "Hotel"}${hotel?.location ? " — " + hotel.location : ""}`,
      `Dates: ${dateLabel}`,
      `Room: ${a.room_label || "Room " + (a.slot_number ?? "")}`,
    ];
    if (members.length > 0) lines.push(`Sharing: ${members.map((m) => m.name).join(", ")}`);
    if (showMoney && booking.total_cost) lines.push(`Cost: ${formatINR(booking.total_cost)}`);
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
    const message = `Hi ${g.name}! This is regarding ${occasion()} — `;
    return whatsappUrl(digits, message);
  }

  // ---- guest-facing RSVP portal links ----
  // Each guest's rsvp_token is their private link. It only ever reaches the
  // rsvp_lookup / rsvp_submit database functions, which resolve exactly that
  // one guest row — no other guest, room, vendor or cost data is reachable
  // from it.
  //
  // siteOrigin() rather than the page's own origin: a link sent while the deck
  // is open on localhost or a Vercel preview (which sits behind Vercel's login)
  // would otherwise land the guest on a page they can't open.
  function rsvpLink(g: Guest): string | null {
    if (!g.rsvp_token) return null;
    return `${siteOrigin()}/rsvp/${g.rsvp_token}`;
  }

  const activeTemplate = messageTemplates.find((t) => t.is_active) || null;

  // The hotels that have anyone to expect, and a value that changes whenever
  // the rooms, bookings or guests reload — the Arrivals panel refetches on it.
  const hotelIdsWithBookings = useMemo(() => new Set(bookings.map((b) => b.hotel_id)), [bookings]);
  const arrivalsVersion = useMemo(() => ({}), [assignments, bookings, guests]);

  // How many guests a reminder could go to right now — the count on Chase replies.
  const remindersDue = useMemo(() => guests.filter((g) => reminderState(g).kind === "due").length, [guests]);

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
    const when = inviteWording.dateLine?.trim();
    const lines = [
      `Hi ${g.name}! We're getting married${when ? ` (${when})` : ""}, and we'd love to have you there.`,
      "",
      "Please confirm your RSVP here (this link is just for you):",
      link,
    ];
    const signOff = inviteWording.coupleNames?.trim();
    if (signOff) lines.push("", `— ${signOff}`);
    return lines.join("\n");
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
    // The first send also starts the reminder clock (20260930). Kept if a
    // draft somehow already has one, so re-sending never resets it.
    const change = { rsvp_status: "pending" as const, invite_sent_at: g.invite_sent_at || new Date().toISOString() };
    const { error } = await supabase.from("guests").update(change).eq("id", g.id);
    if (error) {
      setLoadError(`Message opened, but ${g.name} couldn't be moved off draft: ${describeSaveError(error)}`);
      return;
    }
    setGuests((prev) => prev.map((x) => (x.id === g.id ? { ...x, ...change } : x)));
  }

  function reminderWhatsAppUrl(g: Guest): string | null {
    const link = rsvpLink(g);
    const digits = toWhatsAppDigits(g.contact);
    if (!link || !digits) return null;
    return whatsappUrl(
      digits,
      reminderMessage({
        name: g.name,
        link,
        dateLine: inviteWording.dateLine,
        replyBy: reminderReplyBy || null,
        signOff: inviteWording.coupleNames,
      })
    );
  }

  // Same shape as sending the link: WhatsApp opens first (a window opened after
  // an await is a blocked pop-up), then the reminder is recorded, best-effort.
  // Whether a guest may be reminded at all (pending, under two, rested) is
  // decided by lib/reminders before the action is offered.
  async function sendReminder(g: Guest) {
    const url = reminderWhatsAppUrl(g);
    if (!url) return;
    window.open(url, "_blank", "noreferrer");
    if (!canEdit) return;
    const change = { last_reminded_at: new Date().toISOString(), reminder_count: (g.reminder_count || 0) + 1 };
    const { error } = await supabase.from("guests").update(change).eq("id", g.id);
    if (error) {
      setLoadError(`Reminder opened, but it couldn't be recorded for ${g.name}: ${describeSaveError(error)}`);
      return;
    }
    setGuests((prev) => prev.map((x) => (x.id === g.id ? { ...x, ...change } : x)));
  }

  // Everything that can be done to one guest: the row's ⋮ menu and the guest
  // sheet (tap a name) offer the same list, so they can never disagree.
  function guestMenuItems(g: Guest): MenuItem[] {
    const party = g.party_id ? partyById[g.party_id] : undefined;
    return [
      // Sharing an RSVP link is a read; everything that
      // changes a row is behind edit access.
      // Editing a guest queues offline; parties and rooms need the network.
      ...(canEdit ? [{ label: "Edit guest", icon: Pencil, onClick: () => startEditGuest(g) }] : []),
      ...(canEditOnline
        ? [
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
      ...(guestEvents(g, leafEvents).length > 0
        ? [
            {
              label: "Send event details on WhatsApp",
              icon: MapPin,
              onClick: () => {
                const url = eventDetailsWhatsAppUrl(g);
                if (url) window.open(url, "_blank", "noreferrer");
              },
            },
          ]
        : []),
      ...(reminderState(g).kind === "due" && reminderWhatsAppUrl(g)
        ? [
            {
              label: g.reminder_count ? "Send a second reminder on WhatsApp" : "Send a reminder on WhatsApp",
              icon: BellRing,
              onClick: () => sendReminder(g),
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
      ...(canDelete(g)
        ? [
            {
              label: "Delete guest",
              icon: Trash2,
              danger: true,
              onClick: () => {
                if (
                  window.confirm(
                    `Delete ${g.name}? Their RSVP link stops working, and any room they hold on their own or seat on a ride goes too. You'll have a few seconds to undo it.`
                  )
                )
                  void deleteRows("guests", [g.id], "guests");
              },
            },
          ]
        : []),
    ];
  }

  // A vendor's ⋮ menu and its sheet (tap the name) offer the same list.
  function vendorMenuItems(v: Vendor): MenuItem[] {
    return [
      ...(canEditOnline ? [{ label: "Edit vendor", icon: Pencil, onClick: () => startEditVendor(v) }] : []),
      ...(showMoney ? [{ label: "Files…", icon: Paperclip, onClick: () => setVendorFilesId(v.id) }] : []),
      ...(canDelete(v)
        ? [
            {
              label: "Delete vendor",
              icon: Trash2,
              danger: true,
              onClick: () => {
                const linked = bookings.filter((b) => b.vendor_id === v.id).length;
                const tail = linked > 0 ? ` ${linked} booking${linked === 1 ? "" : "s"} stay${linked === 1 ? "s" : ""}, just without a vendor.` : "";
                if (window.confirm(`Delete ${v.name}?${tail} You'll have a few seconds to undo it.`)) void deleteRows("vendors", [v.id], "vendors");
              },
            },
          ]
        : []),
    ];
  }

  // Where a guest is staying, for the event details message: their own rooms
  // and their party's, grouped by hotel and run of nights.
  const staysFor = useMemo(
    () => (g: Guest) => guestStays(g, assignments, bookings, hotels),
    [assignments, bookings, hotels]
  );

  // Date, time, venue and map link for every ceremony this guest is invited
  // to, plus their stay if they have a room, in one message
  // (lib/eventDetails). Null when they're invited to none. A missing number
  // still opens WhatsApp, on its contact picker.
  function eventDetailsWhatsAppUrl(g: Guest): string | null {
    const message = eventDetailsMessage({
      name: g.name,
      events: guestEvents(g, leafEvents),
      signOff: inviteWording.coupleNames,
      template: detailsTemplate,
      stays: staysFor(g),
    });
    return message ? whatsappUrl(toWhatsAppDigits(g.contact), message) : null;
  }

  async function copyRsvpLink(g: Guest) {
    const link = rsvpLink(g);
    if (!link) {
      setLoadError(`No RSVP link for ${g.name} yet — run the RSVP portal migration so every guest gets a token.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      toast(`RSVP link for ${g.name} copied to the clipboard.`);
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
      `Hi ${guest.name}! Your room for ${occasion()}:`,
      `${hotel?.name || "Hotel"}${hotel?.location ? " — " + hotel.location : ""}`,
      `Dates: ${dateLabel}`,
    ];
    if (a.room_label) lines.push(`Room: ${a.room_label}`);
    if (showMoney && booking.total_cost) lines.push(`Cost: ${formatINR(booking.total_cost)}`);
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

  // "Hotel — Room 2 (10–12 Dec)": one row of a guest's or party's stay.
  function roomStayLabel(a: Assignment): string {
    const b = bookingById[a.room_booking_id];
    const hotel = hotelById[b?.hotel_id || ""]?.name || "?";
    const room = a.slot_number != null ? ` — Room ${a.slot_number}` : a.room_label ? ` — ${a.room_label}` : "";
    return `${hotel}${room} (${describeNights(nightsHeld(a, b))})`;
  }

  function roomWhatsAppUrl(a: Assignment): string | null {
    if (a.party_id) return partyWhatsAppUrl(a);
    if (a.guest_id) return assignmentWhatsAppUrl(a);
    return null;
  }

  // Rooms in use on one night of one booking: numbered rooms with anyone in
  // them, plus any older per-guest row (no room number) covering the night.
  function assignedCountForBookingOnDate(bookingId: string, date: string) {
    const b = bookingById[bookingId];
    if (!b) return 0;
    let n = 0;
    for (let s = 1; s <= roomsOn(b, date); s++) if (bedsTaken(occupancy, bookingId, s, date, headcountOf) > 0) n++;
    n += (assignmentsByBooking[bookingId] || []).filter(
      (a) => (a.slot_number === null || a.slot_number === undefined) && assignmentCovers(a, b, date)
    ).length;
    return n;
  }

  // ---- who can go in a room, and how many beds they still need ----

  // Beds an occupant takes in all: a party's members who haven't declined, a
  // guest's own seats, one for the bride or the groom.
  function bedsWanted(ref: OccupantRef): number {
    if (ref.kind === "reserved") return 1;
    if (ref.kind === "guest") return seatsOf(guestById[ref.id] || ({ invited_count: 1 } as Guest));
    return (membersByParty[ref.id] || []).filter((m) => rsvpStatus(m) !== "declined").reduce((n, m) => n + seatsOf(m), 0);
  }

  // Beds an occupant still needs on one night, wherever they already are. A
  // party's members housed on their own count against the party, and a guest
  // whose party is housed that night needs nothing more.
  function needOn(ref: OccupantRef, night: string): number {
    const placed = placedOnNight(assignments, bookingById, ref, night, headcountOf);
    if (ref.kind === "party") {
      const ownBeds = (membersByParty[ref.id] || []).reduce(
        (n, m) => n + placedOnNight(assignments, bookingById, { kind: "guest", id: m.id }, night, headcountOf),
        0
      );
      return Math.max(bedsWanted(ref) - placed - ownBeds, 0);
    }
    if (ref.kind === "guest") {
      const g = guestById[ref.id];
      if (g?.party_id) {
        const partyRef: OccupantRef = { kind: "party", id: g.party_id };
        if (placedOnNight(assignments, bookingById, partyRef, night, headcountOf) >= bedsWanted(partyRef)) return 0;
      }
    }
    return Math.max(bedsWanted(ref) - placed, 0);
  }

  // Everyone the room dialog offers: the couple, every party, every guest who
  // hasn't declined.
  const occupantOptions = useMemo<OccupantOption[]>(() => {
    const out: OccupantOption[] = RESERVED_FOR.map((r) => ({
      key: occupantKey({ kind: "reserved", id: r }),
      ref: { kind: "reserved", id: r } as OccupantRef,
      label: RESERVED_LABEL[r],
      detail: "hold a room for the " + r,
      group: "The couple" as const,
    }));
    [...parties]
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((p) => {
        const ref: OccupantRef = { kind: "party", id: p.id };
        const n = bedsWanted(ref);
        out.push({ key: occupantKey(ref), ref, label: p.name, detail: `${n} ${n === 1 ? "person" : "people"}`, group: "Parties" });
      });
    [...guests]
      .filter((g) => rsvpStatus(g) !== "declined")
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((g) => {
        const ref: OccupantRef = { kind: "guest", id: g.id };
        const party = g.party_id ? partyById[g.party_id] : undefined;
        const n = seatsOf(g);
        out.push({
          key: occupantKey(ref),
          ref,
          label: g.name,
          detail: [`${n} ${n === 1 ? "person" : "people"}`, g.side ? `${g.side}'s side` : null, party ? `in ${party.name}` : null]
            .filter(Boolean)
            .join(" · "),
          group: "Guests",
        });
      });
    return out;
    // bedsWanted reads membersByParty and guestById.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parties, guests, partyById, membersByParty, guestById]);

  // Who asked for a room and is still without a bed on one night — confirmed,
  // wants a room, and the night falls inside their ceremonies. A party is
  // listed once, for the members who want that night.
  function needingOnNight(night: string): NeedingBed[] {
    const out: NeedingBed[] = [];
    const wantByParty: Record<string, number> = {};
    guests.forEach((g) => {
      if (rsvpStatus(g) !== "confirmed" || g.accommodation_needed !== true || !neededDatesForGuest(g).includes(night)) return;
      const own = placedOnNight(assignments, bookingById, { kind: "guest", id: g.id }, night, headcountOf);
      const short = Math.max(seatsOf(g) - own, 0);
      if (short === 0) return;
      if (g.party_id) wantByParty[g.party_id] = (wantByParty[g.party_id] || 0) + short;
      else out.push({ key: occupantKey({ kind: "guest", id: g.id }), label: g.name, people: short });
    });
    Object.entries(wantByParty).forEach(([partyId, want]) => {
      const placed = placedOnNight(assignments, bookingById, { kind: "party", id: partyId }, night, headcountOf);
      const short = Math.max(want - placed, 0);
      if (short > 0) out.push({ key: occupantKey({ kind: "party", id: partyId }), label: partyById[partyId]?.name || "Party", people: short });
    });
    return out.sort((a, b) => b.people - a.people || a.label.localeCompare(b.label));
  }

  // Every night any booking covers, for the Rooms tab's night filter.
  const bookedNights = useMemo(() => {
    const s = new Set<string>();
    bookings.forEach((b) => dateRangeISO(b.start_date, b.end_date).forEach((d) => s.add(d)));
    return Array.from(s).sort();
  }, [bookings]);

  // Counted in room-nights: a room booked for three nights is three things to
  // fill, and a room with someone in it on one of them is not a full room.
  const roomTotals = useMemo(
    () => roomNightTotals(bookings, occupancy, headcountOf, roomNight),
    // headcountOf reads the party and guest maps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, occupancy, roomNight, membersByParty, guestById]
  );

  const totals = useMemo(() => {
    const roomsBooked = bookings.reduce((s, b) => s + (b.rooms_booked || 0), 0);
    const all = roomNightTotals(bookings, occupancy, headcountOf);
    // "Unassigned" for the Overview and its insight: rooms with nobody in them
    // on any night of their booking.
    return { roomsBooked, assigned: all.filled, unassigned: all.emptyRooms, bookings: bookings.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, occupancy, membersByParty, guestById]);

  // Money is tracked on vendors only. Every room booking is linked to an
  // accommodation vendor, so its cost is counted once there rather than on
  // both records (which used to double-count the same stay).
  //
  // A vendor with no total of its own takes its cars' hire costs from the
  // Transport tab's fleet (lib/vendorMoney), so a car-hire firm priced car by
  // car is counted under Transport instead of not at all.
  // (`vendorMoney` itself is worked out beside the vendor search, above.)
  const fleetUnlinked = useMemo(() => unlinkedFleetCost(fleetMoney), [fleetMoney]);
  // Vendors as the money checks should read them: the cars' figures in place
  // of a blank total. Only for counting; edits always start from `vendors`.
  const pricedVendors = useMemo(
    () =>
      vendors.map((v) => {
        const m = vendorMoney[v.id];
        return m && m.fromCars > 0 ? { ...v, total_cost: m.cost, amount_paid: m.paid } : v;
      }),
    [vendors, vendorMoney]
  );
  useEffect(() => {
    if (dataLoaded && (tab === "vendors" || tab === "overview")) void loadFleetMoney();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, dataLoaded, activeEventId]);

  // By category, plus unlinked expenses as `misc` (lib/vendorMoney; the
  // Recap counts with the same function).
  const paymentTotals = useMemo(() => computePaymentTotals(pricedVendors, expenses), [pricedVendors, expenses]);

  // Rows under each Money tile on the Vendors tab: vendors, then expenses.
  // Vendors are counted on their effective money, cars included.
  const moneyCounts = useMemo(() => {
    const focuses: MoneyFocus[] = ["priced", "paid", "due", "unpriced"];
    const out = {} as Record<MoneyFocus, { vendors: number; expenses: number }>;
    focuses.forEach((f) => {
      out[f] = {
        vendors: vendors.filter((v) => matchesMoneyFocus(vendorMoney[v.id]?.cost || 0, vendorMoney[v.id]?.paid || 0, f)).length,
        expenses: expenses.filter((e) => matchesMoneyFocus(Number(e.amount) || 0, Number(e.amount_paid) || 0, f)).length,
      };
    });
    return out;
  }, [vendors, vendorMoney, expenses]);

  // Each vendor's files: its own, plus those on expenses tied to it, so a
  // vendor is the one place its quotes and receipts are found.
  const vendorFiles = useMemo(() => {
    const vendorOfExpense: Record<string, string> = {};
    expenses.forEach((e) => e.vendor_id && (vendorOfExpense[e.id] = e.vendor_id));
    const m: Record<string, Attachment[]> = {};
    attachments.forEach((a) => {
      const vid = a.vendor_id || (a.expense_id ? vendorOfExpense[a.expense_id] : undefined);
      if (vid) (m[vid] ||= []).push(a);
    });
    return m;
  }, [attachments, expenses]);

  // The room size a demand estimate divides by — the commonest capacity across
  // the bookings, or the built-in default while there are none.
  const planningRoomCapacity = useMemo(() => pickRoomCapacity(bookings), [bookings]);

  // What every count needs: how big a room is, and who already has one.
  const totalsContext = useMemo(
    () => ({ capacity: planningRoomCapacity, assignments, assignmentsByGuest, placement }),
    [planningRoomCapacity, assignments, assignmentsByGuest, placement]
  );

  // Everything the Guests tab counts, in one pass — over the guests invited to
  // the ceremonies the chips above the tiles are counting.
  const guestTotals = useMemo(
    // Each guest counts what they bring to the ceremonies picked, which can
    // be fewer than their whole invitation (guests.event_counts).
    () => computeGuestTotals(scopedGuests, { ...totalsContext, ceremonies: guestEventScope }),
    [scopedGuests, totalsContext, guestEventScope]
  );

  // The same counts over the whole guest list, whatever those chips are set to.
  // The Overview is the whole-wedding view: a ceremony picked on another tab
  // must not silently shrink its numbers, and the per-ceremony breakdown there
  // is a table of its own. Identical to the above when nothing is scoped, so
  // the common case does one pass rather than two.
  const guestTotalsAll = useMemo(
    () => (guestEventScope.length === 0 ? guestTotals : computeGuestTotals(guests, totalsContext)),
    [guests, guestEventScope, guestTotals, totalsContext]
  );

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
    () => (guestFocus ? filteredGuests.filter((g) => matchesGuestFocus(g, guestFocus, placement)) : filteredGuests),
    [filteredGuests, guestFocus, placement]
  );
  const pagedGuests = usePagedList(focusedGuests, PAGE_SIZE);
  const guestColumns = useMemo(
    () => (guestSelectMode ? [SELECT_COL, ...GUEST_COLUMNS, ACTIONS_COL] : [...GUEST_COLUMNS, ACTIONS_COL]),
    [guestSelectMode]
  );
  const guestCols = useColumnWidths("guests", guestColumns, { userId });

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
    setFormError(null);
    if (blockedOffline()) return;
    setSavingEvent(true);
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
          toast(`Saved as "${slug}" — the id "${base}" was already taken by another event in this workspace.`);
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
      toast(editingEventId === "__new__" ? `${name} added.` : `${name} saved.`);
      await loadAll();
    } catch (err: any) {
      setFormError(describeSaveError(err));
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
        setLoadError(describeSaveError(error));
        return;
      }
    }
    const { error } = await supabase
      .from("timeline_events")
      .delete()
      .eq("event_id", eventId)
      .eq("owner_event_id", activeEventId);
    if (error) {
      setLoadError(describeSaveError(error));
      return;
    }
    toast(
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
          assigned += headcountOf(a);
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

  // Supply is rooms; demand has to be rooms too or the gap is nonsense. It
  // used to subtract *parties* from rooms, which read "+1 spare" on a night
  // with four rooms and three parties of five — a night that is two rooms
  // short. Each party is rounded up on its own, at the same capacity every
  // other room count uses, because a party never shares with another party.
  const demandSupply = useMemo<NightDemand[]>(() => {
    return weddingDateAxis.map((date) => {
      const supply = bookings
        .filter((b) => b.start_date <= date && date <= b.end_date)
        // Rooms actually booked that night (a booking may have fewer on some).
        .reduce((s, b) => s + roomsOn(b, date), 0);
      const eventsToday = timelineEvents.filter((e) => e.event_date === date).map((e) => e.name);
      const demandGuests = guests.filter(
        (g) => rsvpStatus(g) === "confirmed" && g.accommodation_needed === true && neededDatesForGuest(g).includes(date)
      );
      const demandParties = demandGuests.length;
      const demandHeadcount = demandGuests.reduce((s, g) => s + seatsOf(g), 0);
      const demandRooms = demandGuests.reduce((s, g) => s + roomsFor(seatsOf(g), planningRoomCapacity), 0);
      return { date, supply, eventsToday, demandParties, demandHeadcount, demandRooms, gap: supply - demandRooms };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weddingDateAxis, bookings, timelineEvents, guests, eventDateById, planningRoomCapacity]);

  const unknownAccommodationConfirmed = useMemo(
    () =>
      guests.filter(
        (g) => g.rsvp_status === "confirmed" && (g.accommodation_needed === null || g.accommodation_needed === undefined)
      ).length,
    [guests]
  );

  // The header pill's wording, and the same fact as a number — the insight
  // rules ask "how close is this" and a sentence can't answer that.
  // daysToGo is null once the first ceremony has started: nothing is "in
  // N days" any more, and a rule that escalates on closeness must not fire.
  const countdown = useMemo(() => {
    if (weddingDateAxis.length === 0) return null;
    const today = todayISO();
    const start = weddingDateAxis[0];
    const end = weddingDateAxis[weddingDateAxis.length - 1];
    if (today < start) {
      const days = daysBetweenISO(today, start);
      return { label: `${days} day${days === 1 ? "" : "s"} to go`, daysToGo: days, start };
    }
    if (today <= end) return { label: "Happening now", daysToGo: null as number | null, start };
    return { label: "Celebrated ✓", daysToGo: null as number | null, start, over: true };
  }, [weddingDateAxis]);

  async function saveVendor(payload: VendorPayload) {
    setFormError(null);
    if (blockedOffline()) return;
    try {
      if (!payload.name) throw new Error("Vendor name is required");
      if (editingVendorId === "__new__") {
        const { error } = await supabase.from("vendors").insert({ ...payload, event_id: activeEventId });
        if (error) throw error;
      } else if (editingVendorId) {
        const { error } = await supabase.from("vendors").update(payload).eq("id", editingVendorId);
        if (error) throw error;
      }
      resetVendorForm();
      toast(`${payload.name} saved.`);
      await loadAll();
    } catch (err: any) {
      setFormError(describeSaveError(err));
    }
  }

  function startEditVendor(v: Vendor) {
    setEditingVendorId(v.id);
  }

  function startNewVendor() {
    setEditingVendorId("__new__");
  }

  function resetVendorForm() {
    setEditingVendorId(null);
  }

  // ---- invite message templates ----
  function startNewTemplate() {
    setEditingTemplateId("__new__");
  }

  function startEditTemplate(t: MessageTemplate) {
    setEditingTemplateId(t.id);
  }

  function confirmDeleteTemplate(t: MessageTemplate) {
    if (t.is_active) {
      setLoadError("That's the active message. Make another one active first, then delete this.");
      return;
    }
    if (window.confirm(`Delete "${t.name}"?`)) {
      deleteTemplate(t.id);
      resetTemplateForm();
    }
  }

  function resetTemplateForm() {
    setEditingTemplateId(null);
  }

  async function saveTemplate(fields: TemplatePayload) {
    setFormError(null);
    if (blockedOffline()) return;
    try {
      if (!fields.name) throw new Error("Give the template a name");
      if (!fields.body) throw new Error("The message can't be empty");
      const payload = { ...fields, updated_at: new Date().toISOString() };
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
      toast(`Template "${payload.name}" saved.`);
      await loadAll();
    } catch (err: any) {
      setFormError(describeSaveError(err));
    }
  }

  // Goes through the database function so the two writes happen together and
  // the "exactly one active" index is never tripped by ordering.
  async function activateTemplate(id: string) {
    setLoadError(null);
    const { error } = await supabase.rpc("set_active_message_template", { p_id: id });
    if (error) {
      setLoadError(describeSaveError(error));
      return;
    }
    await loadAll();
  }

  async function deleteTemplate(id: string) {
    setLoadError(null);
    const { error } = await supabase.from("message_templates").delete().eq("id", id);
    if (error) {
      setLoadError(describeSaveError(error));
      return;
    }
    await loadAll();
  }

  // Rooms → Map: pin a hotel (or take its pin off). Says why when the
  // database is missing the columns, rather than a bare column error.
  async function saveHotelPin(hotelId: string, p: LatLng | null): Promise<boolean> {
    const { error } = await supabase
      .from("hotels")
      .update({ lat: p ? Number(p.lat.toFixed(6)) : null, lng: p ? Number(p.lng.toFixed(6)) : null })
      .eq("id", hotelId);
    if (error) {
      setLoadError(
        /column .*(lat|lng)/i.test(error.message)
          ? "Hotels can't be pinned yet: the database needs migration 20261009_hotel_coordinates.sql."
          : error.message
      );
      return false;
    }
    setHotels((prev) => prev.map((h) => (h.id === hotelId ? { ...h, lat: p?.lat ?? null, lng: p?.lng ?? null } : h)));
    toast(p ? "Hotel pinned on the map" : "Pin removed");
    return true;
  }

  async function saveHotelLocation(hotelId: string) {
    const value = hotelLocationEdits[hotelId];
    if (value === undefined) return;
    setSavingHotelId(hotelId);
    const { error } = await supabase.from("hotels").update({ location: value.trim() || null }).eq("id", hotelId);
    setSavingHotelId(null);
    if (error) {
      setLoadError(describeSaveError(error));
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
    setGKids(String(g.invited_kids ?? 0));
    setGEventCounts({ ...(g.event_counts || {}) });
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
    setGKids("0");
    setGEventCounts({});
    setGRsvp("draft");
    // Family-only rituals (Dodhi Mangal, a private Roka) aren't offered by default.
    setGEvents(eventOptions.length ? eventOptions.filter((ev) => !eventById[ev.value]?.is_private).map((ev) => ev.value) : [...EVENTS]);
    setGAccommodation("");
    setGPlatePref("");
    setGContact("");
  }

  function resetGuestForm() {
    setEditingGuestId(null);
  }

  // Whether the database has the kids / per-ceremony columns yet: a row
  // read from it carries the key when it does.
  const guestsHaveKidColumns = useMemo(() => guests.some((g) => "invited_kids" in g), [guests]);

  /** Give one ceremony a count of its own, or (null) put it back to the invitation's. */
  function setGEventCount(slug: string, next: EventCount | null) {
    setGEventCounts((prev) => {
      const out = { ...prev };
      if (next === null) delete out[slug];
      else out[slug] = next;
      return out;
    });
  }

  function toggleGEvent(ev: string) {
    setGEvents((prev) => (prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]));
  }

  async function saveGuest(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    // No early return offline: the save is queued and synced later (useSync).
    setSavingGuest(true);
    try {
      const payload = {
        name: gName.trim(),
        side: gSide || null,
        category: gCategory || null,
        out_of_station: gOutOfStation,
        invited_count: Number(gInvitedCount) || 1,
        // Only sent where the columns exist (or where they'd carry
        // something), so a project that hasn't run 20261012 can still save.
        ...(guestsHaveKidColumns || Number(gKids) > 0 ? { invited_kids: Math.max(0, Math.floor(Number(gKids) || 0)) } : {}),
        ...(guestsHaveKidColumns || Object.keys(gEventCounts).length > 0
          ? {
              event_counts: Object.fromEntries(
                Object.entries(gEventCounts).filter(([slug]) => gEvents.includes(slug))
              ),
            }
          : {}),
        rsvp_status: gRsvp,
        events_invited: gEvents,
        accommodation_needed: gAccommodation === "" ? null : gAccommodation === "true",
        plate_preference: gPlatePref || null,
        contact: gContact || null,
      };
      if (!payload.name) throw new Error("Guest name is required");

      let queued = false;
      if (editingGuestId === "__new__") {
        const row = { id: nextGuestId(), event_id: activeEventId, ...payload };
        const res = await sync.run({ kind: "insert", table: "guests", payload: row as any, label: `Added ${payload.name}` });
        if (res.ok === false) throw new Error((res as { message: string }).message);
        queued = res.queued;
        if (queued) setGuests((l) => [...l, row as unknown as Guest]);
      } else if (editingGuestId) {
        const before = guests.find((g) => g.id === editingGuestId) as (Guest & { updated_at?: string }) | undefined;
        const res = await sync.run({
          kind: "update",
          table: "guests",
          rowId: editingGuestId,
          payload,
          baseUpdatedAt: before?.updated_at ?? null,
          label: `Edited ${payload.name}`,
        });
        if (res.ok === false) throw new Error((res as { message: string }).message);
        queued = res.queued;
        if (queued) setGuests((l) => l.map((g) => (g.id === editingGuestId ? ({ ...g, ...payload } as Guest) : g)));
      }
      resetGuestForm();
      if (!queued) {
        toast(`${payload.name} saved.`);
        await loadAll();
      }
    } catch (err: any) {
      setFormError(describeSaveError(err));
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
        setLoadError(describeSaveError(error));
        break;
      }
      const { error: linkError } = await supabase.from("guests").update({ party_id: data.id }).eq("id", g.id);
      if (linkError) {
        setLoadError(describeSaveError(linkError));
        break;
      }
      made++;
    }
    setCreatingParties(false);
    if (made > 0) toast(`Created ${made} part${made === 1 ? "y" : "ies"} — each sized to that guest's invite count.`);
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

  // ---- what the Overview reads ----
  //
  // All of it derived from rows already loaded, and none of it scoped by the
  // Guests tab's ceremony chips: the Overview answers for the whole wedding,
  // and the per-ceremony split is a table of its own down the page.

  const overviewMoney = useMemo(
    () =>
      moneyDerived({
        totalCost: paymentTotals.totalCost,
        totalPaid: paymentTotals.totalPaid,
        confirmedAttending: guestTotalsAll.confirmedAttending,
        bookings,
        vendors: pricedVendors,
      }),
    [paymentTotals, guestTotalsAll, bookings, pricedVendors]
  );

  // Every standing check, passed or not. The readiness score is this same set
  // weighed up rather than a second sum, so the number on the tile and the
  // list underneath it cannot disagree.
  const insights = useMemo(
    () =>
      buildInsights({
        guests,
        totals: guestTotalsAll,
        bookings,
        // A car-hire firm priced car by car isn't a vendor "without a cost".
        vendors: pricedVendors,
        leafEvents,
        nights: demandSupply,
        roomsUnassigned: totals.unassigned,
        bookingsWithoutVendor: bookingsWithoutVendor.length,
        guestsNeedingParty: guestsNeedingParty.length,
        guestsOverInvited: guestsOverInvited.length,
        payments: { totalCost: paymentTotals.totalCost, totalPaid: paymentTotals.totalPaid },
        daysToGo: countdown?.daysToGo ?? null,
        rides,
      }),
    [
      guests,
      guestTotalsAll,
      bookings,
      pricedVendors,
      leafEvents,
      demandSupply,
      totals.unassigned,
      bookingsWithoutVendor,
      guestsNeedingParty,
      guestsOverInvited,
      paymentTotals,
      countdown,
      rides,
    ]
  );
  const readiness = useMemo(() => readinessScore(insights), [insights]);
  // The two money checks name amounts; a coordinator isn't shown them. The
  // score above still counts them — the plan is as complete as it is.
  const shownInsights = useMemo(
    () => (showMoney ? insights : insights.filter((i) => i.id !== "payment-pace" && i.id !== "vendors-costless")),
    [insights, showMoney]
  );

  const ceremonyRows = useMemo(
    () => ceremonyMatrix(guests, leafEvents, planningRoomCapacity),
    [guests, leafEvents, planningRoomCapacity]
  );

  // Catering and the Recap (migration 20261031): their rows load the first
  // time either tab is opened, and rates only for a member who sees money.
  const catering = useCateringData(activeEventId, showMoney, dataLoaded && (tab === "catering" || tab === "recap"));
  const recapInput = useMemo(
    () => ({
      wedding: { name: activeEvent?.name || "Our wedding", date: activeEvent?.wedding_date ?? null },
      guests,
      totals: guestTotalsAll,
      ceremonies: ceremonyRows,
      stay: { hotels: hotels.length, bookings: bookings.length, roomsBooked: totals.roomsBooked, roomNights: overviewMoney.roomNights },
      tasks,
      money: showMoney ? { totals: paymentTotals, perHead: overviewMoney.perHead } : null,
    }),
    [activeEvent, guests, guestTotalsAll, ceremonyRows, hotels, bookings, totals.roomsBooked, overviewMoney, tasks, showMoney, paymentTotals]
  );
  const weddingOver = useMemo(
    () => weddingIsOver(leafEvents.map((e) => e.event_date), activeEvent?.wedding_date ?? null, todayISO()),
    [leafEvents, activeEvent]
  );

  const velocity = useMemo(
    () => rsvpVelocity(guests, { weddingStart: countdown?.start ?? null }),
    [guests, countdown]
  );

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
        setLoadError(describeSaveError(error));
        break;
      }
      done++;
    }
    setSyncingInvited(false);
    if (done > 0) toast(`Updated ${done} guest${done === 1 ? "" : "s"} to the headcount they replied with.`);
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
    setFormError(null);
    if (blockedOffline()) return;
    setSavingParty(true);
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
      toast(`${name} saved.`);
      await loadAll();
    } catch (err: any) {
      setFormError(describeSaveError(err));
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
      setLoadError(describeSaveError(error));
      return;
    }
    toast(`${partyById[partyId]?.name || "Party"} deleted — its guests are now unassigned to any party.`);
    await loadAll();
  }

  // ---- rooms: one room open in RoomDialog ----
  function openRoom(bookingId: string, slot: number, night: string | null, preselect?: string) {
    setRoomDialog({ bookingId, slot, night, preselect });
  }

  // Who a room_assignments row is actually holding a bed for, for the
  // confirmation prompts below. A row points at either a guest or a whole party.
  function occupantLabelOf(assignmentId: string): string {
    const a = assignments.find((row) => row.id === assignmentId);
    if (!a) return "this booking";
    const guest = a.guest_id ? guestById[a.guest_id] : null;
    if (guest) return guest.name;
    const party = a.party_id ? parties.find((p) => p.id === a.party_id) : null;
    return party ? `the ${party.name}` : "this booking";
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
        // Only the id: the cost columns aren't readable back (20261015).
        .select("id")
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
    toast(`${hotelById[b.hotel_id]?.name || "Booking"} is now linked to a vendor — add its cost in the Vendors table.`);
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
    if (done > 0) toast(`Linked ${done} booking(s) to a vendor — add their costs in the Vendors table.`);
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
    setFMaxKids(b.max_kids === null || b.max_kids === undefined ? "" : String(b.max_kids));
    setFVariation({ nightRooms: { ...(b.night_rooms || {}) }, caps: (b.room_caps || []).map((c) => ({ ...c })) });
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
    setFMaxKids("");
    setFVariation(NO_VARIATION);
    setFNotes("");
    setBookingModalOpen(false);
  }

  async function saveBooking(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (blockedOffline()) return;
    setSaving(true);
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

      if (variationHasDupes(fVariation)) throw new Error("Two settings name the same room and night — remove one of them.");
      const maxKids = fMaxKids.trim() === "" ? null : Math.max(0, Math.floor(Number(fMaxKids) || 0));
      const payload = {
        hotel_id: hotelId,
        vendor_id: fVendorId,
        start_date: fStart,
        end_date: fEnd,
        rooms_booked: Number(fRooms) || 0,
        room_capacity: Math.max(1, Number(fCapacity) || DEFAULT_ROOM_CAPACITY),
        // Only sent where the column exists, or where it would carry a value,
        // so a project that hasn't run 20261013 can still save bookings.
        ...(bookingsHaveKidColumn || maxKids !== null ? { max_kids: maxKids } : {}),
        notes: fNotes || null,
      };
      let bookingId = fEditingBookingId;
      if (fEditingBookingId) {
        const { error } = await supabase.from("room_bookings").update(payload).eq("id", fEditingBookingId);
        if (error) throw error;
      } else {
        // payment_status is NOT NULL in the schema, so a new booking still
        // needs an explicit value even though the form no longer asks.
        const { data, error } = await supabase
          .from("room_bookings")
          .insert({ ...payload, event_id: activeEventId, payment_status: "pending", amount_paid: 0 })
          .select("id")
          .single();
        if (error) throw error;
        bookingId = data.id;
      }
      if (bookingId) await saveBookingVariation(bookingId, Number(fRooms) || 0);
      resetForm();
      toast(fEditingBookingId ? "Booking saved." : "Booking added.");
      await loadAll();
    } catch (err: any) {
      setFormError(describeSaveError(err));
    } finally {
      setSaving(false);
    }
  }

  const bookingsHaveKidColumn = useMemo(() => bookings.some((b) => "max_kids" in b), [bookings]);

  /**
   * Replace a booking's per-night and per-room rows with what the form says.
   * Few rows per booking, so delete-then-insert is simpler than a diff and
   * leaves nothing stale. A booking that never varied, on a database without
   * the tables, does nothing at all.
   */
  async function saveBookingVariation(bookingId: string, rooms: number) {
    const before = bookingById[bookingId];
    const hadAny = !!before && hasVariations(before);
    const nightRows = Object.entries(fVariation.nightRooms)
      .filter(([night, n]) => night >= fStart && night <= fEnd && n !== rooms)
      .map(([night, n]) => ({ booking_id: bookingId, event_id: activeEventId, night, rooms_available: Math.max(0, Math.min(rooms, n)) }));
    const capRows = fVariation.caps
      .filter((c) => c.slot_number >= 1 && c.slot_number <= rooms && (!c.night || (c.night >= fStart && c.night <= fEnd)))
      .map((c) => ({ booking_id: bookingId, event_id: activeEventId, slot_number: c.slot_number, night: c.night, max_adults: c.max_adults, max_kids: c.max_kids }));
    if (!hadAny && nightRows.length === 0 && capRows.length === 0) return;
    const needsMigration = (m: string) =>
      /room_booking_nights|room_slot_capacity|does not exist|schema cache/i.test(m)
        ? "Varying a booking by night or room needs the database update in supabase/migrations/20261013_room_nights_and_capacity.sql. The booking itself was saved."
        : m;
    const d1 = await supabase.from("room_booking_nights").delete().eq("booking_id", bookingId);
    if (d1.error) throw new Error(needsMigration(d1.error.message));
    const d2 = await supabase.from("room_slot_capacity").delete().eq("booking_id", bookingId);
    if (d2.error) throw new Error(needsMigration(d2.error.message));
    if (nightRows.length > 0) {
      const { error } = await supabase.from("room_booking_nights").insert(nightRows);
      if (error) throw new Error(needsMigration(error.message));
    }
    if (capRows.length > 0) {
      const { error } = await supabase.from("room_slot_capacity").insert(capRows);
      if (error) throw new Error(needsMigration(error.message));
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
      setLoadError(describeSaveError(error));
      return;
    }
    toast(`${guestById[guestId]?.name || "Guest"} assigned.`);
    setGuestAssignOpenId(null);
    await loadAll();
  }

  async function removeAssignment(id: string) {
    if (!window.confirm(`Remove ${occupantLabelOf(id)} from this room? The bed is freed and they go back to needing one.`)) return;
    const { error } = await supabase.from("room_assignments").delete().eq("id", id);
    if (error) setLoadError(describeSaveError(error));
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
    const header = ["Hotel", "Location", "Start", "End", "Nights", "Rooms booked", "Rooms with someone in", "Vendor", "Who's staying"];
    const rows = bookings.map((b) => {
      const hotel = hotelById[b.hotel_id];
      const filled = roomsInUse(b.id);
      const partyNames = Array.from(new Set((assignmentsByBooking[b.id] || []).map(occupantName))).join("; ");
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

  /**
   * Delete rows the caller is allowed to delete, and say what happened.
   * RLS silently skips a row the delete policy refuses, so `.select("id")`
   * is how we learn how many actually went.
   */
  /**
   * Delete rows, with a few seconds to take it back. The rows leave the
   * screen at once and a toast offers Undo; only when that runs out does the
   * delete reach the database. A tab closed inside the window simply keeps
   * the rows, which is the safe way round. RLS still decides: a row this
   * member may not delete comes back with a word about why.
   */
  async function deleteRows(table: "guests" | "vendors" | "room_bookings", ids: string[], noun: string): Promise<number> {
    if (ids.length === 0) return 0;
    const gone = new Set(ids);
    const one = noun.replace(/s$/, "");
    let undone = false;
    // Kept out of any background refresh until the delete lands or is undone.
    ids.forEach((id) => pendingDeleteIds.current.add(id));
    const settle = () => ids.forEach((id) => pendingDeleteIds.current.delete(id));
    if (table === "guests") setGuests((l) => l.filter((r) => !gone.has(r.id)));
    else if (table === "vendors") setVendors((l) => l.filter((r) => !gone.has(r.id)));
    else setBookings((l) => l.filter((r) => !gone.has(r.id)));

    // The delete is sent once the Undo window closes — or as soon as the page is
    // hidden or closed, whichever comes first. Switching to WhatsApp or locking
    // the phone inside those six seconds used to suspend the timer, so the
    // delete silently never happened and the rows came back on the next load.
    let committed = false;
    const onHide = () => {
      if (document.visibilityState === "hidden") void commit();
    };
    const stopWatching = () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
    const commit = async () => {
      if (undone || committed) return;
      committed = true;
      clearTimeout(timer);
      stopWatching();
      const { data, error } = await supabase.from(table).delete().in("id", ids).select("id");
      settle();
      if (error) {
        toast(describeAccessError(error.message, role), "error");
      } else {
        const n = data?.length ?? 0;
        if (n < ids.length) toast(`${ids.length - n} of those ${noun} were added by someone else, so they stay.`, "warning");
      }
      await loadAll();
    };
    const timer = setTimeout(commit, 6000);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    toast(ids.length === 1 ? `Deleted 1 ${one}.` : `Deleted ${ids.length} ${noun}.`, "success", {
      duration: 6000,
      action: {
        label: "Undo",
        onClick: () => {
          // Already sent, because the page was hidden in the meantime: the
          // toast can outlive that, so say so rather than claim it was kept.
          if (committed) {
            toast(ids.length === 1 ? `Too late to undo: the ${one} was deleted when you left the page.` : `Too late to undo: they were deleted when you left the page.`, "warning");
            return;
          }
          undone = true;
          clearTimeout(timer);
          stopWatching();
          settle();
          toast(ids.length === 1 ? `Kept the ${one}.` : `Kept all ${ids.length} ${noun}.`, "info");
          void loadAll();
        },
      },
    });
    return ids.length;
  }

  async function deleteSelected(
    table: "guests" | "vendors" | "room_bookings",
    rows: { id: string; created_by?: string | null }[],
    selected: Set<string>,
    clear: () => void,
    noun: string,
  ) {
    const chosen = rows.filter((r) => selected.has(r.id));
    const allowed = chosen.filter((r) => canDelete(r));
    if (allowed.length === 0) {
      toast(`You can delete only ${noun} you added yourself.`);
      return;
    }
    const skip = chosen.length - allowed.length;
    const extra =
      table === "room_bookings"
        ? " Their room assignments go with them."
        : table === "vendors"
          ? " Bookings and cars linked to them stay, just without a vendor."
          : " Their own room rows and ride seats go with them.";
    const msg =
      skip > 0
        ? `Delete ${allowed.length} of the ${chosen.length} selected ${noun}? The other ${skip} were added by someone else, so they stay.${extra} You'll have a few seconds to undo it.`
        : `Delete ${allowed.length} ${noun}?${extra} You'll have a few seconds to undo it.`;
    if (!window.confirm(msg)) return;
    const n = await deleteRows(table, allowed.map((r) => r.id), noun);
    if (n > 0) clear();
  }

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
      setLoadError(describeSaveError(error));
      setBulkBookingSaving(false);
      return;
    }
    toast(`Updated ${selectedBookingIds.size} booking(s).`);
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
      "Name", "Party", "Side", "Category", "Out of station", "Adults (invited)", "Kids (2 and under)", "Replied headcount", "Headcount vs invited", "RSVP", "Events", "Accommodation needed",
      "Needed nights", "Room assignment", "Plate preference", "Contact",
      // One pair per ceremony: who comes to each, after any per-ceremony count.
      ...leafEvents.flatMap((ev) => [`${ev.event_id} adults`, `${ev.event_id} kids`]),
    ];
    const rows = focusedGuests.map((g) => {
      const needed = neededDatesForGuest(g);
      const party = g.party_id ? partyById[g.party_id] : undefined;
      const partyRows = party ? assignments.filter((a) => a.party_id === party.id && a.slot_number != null) : [];
      const roomLabel = [...partyRows, ...(assignmentsByGuest[g.id] || [])].map(roomStayLabel).join("; ");
      return [
        g.name,
        party?.name || "",
        g.side || "",
        g.category || "",
        g.out_of_station ? "yes" : "no",
        g.invited_count ?? 1,
        kidsOf(g),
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
        ...leafEvents.flatMap((ev): (string | number)[] => {
          if (!(g.events_invited || []).includes(ev.event_id)) return ["", ""];
          const c = eventSeats(g, ev.event_id);
          return [c.adults, c.kids];
        }),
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
      setLoadError(describeSaveError(error));
      setBulkGuestSaving(false);
      return;
    }
    toast(`Updated ${selectedGuestIds.size} guest(s).`);
    setSelectedGuestIds(new Set());
    setBulkGuestColumn("");
    setBulkGuestValue("");
    setBulkGuestConfirming(false);
    setBulkGuestSaving(false);
    await loadAll();
  }

  // ---- bulk edit: vendors ----
  function exportVendorsCSV() {
    // A coordinator's copy carries no money.
    const header = [
      "Name", "Category", "Platform", "Contact name", "Contact phone", "Booking link",
      ...(showMoney ? ["Total cost", "Amount paid"] : []),
      "Notes",
    ];
    const rows = vendors.map((v) => [
      v.name,
      v.category,
      v.platform || "",
      v.contact_name || "",
      v.contact_phone || "",
      v.booking_link || "",
      ...(showMoney ? [v.total_cost ?? "", v.amount_paid ?? 0] : []),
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
      prev.size === focusedVendors.length ? new Set() : new Set(focusedVendors.map((v) => v.id))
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
      setLoadError(describeSaveError(error));
      setBulkVendorSaving(false);
      return;
    }
    toast(`Updated ${selectedVendorIds.size} vendor(s).`);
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
    if (parts.length) toast(`Bulk upload: ${parts.join(", ")} ${noun}.`);
  }

  // On a short laptop screen the sidebar's tab list scrolls inside itself, so
  // landing on Profile or Help (a reload, ⌘K, the tab bar) could leave the
  // active tab out of sight. Nudge the list, not the window: scrollIntoView
  // would scroll the page too. Above the early returns below: a hook after
  // them runs on some renders and not others, and React throws.
  const railNavRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = railNavRef.current;
    const active = nav?.querySelector<HTMLElement>(".is-active");
    if (!nav || !active) return;
    const top = active.offsetTop - nav.offsetTop;
    const bottom = top + active.offsetHeight;
    if (top < nav.scrollTop) nav.scrollTop = top;
    else if (bottom > nav.scrollTop + nav.clientHeight) nav.scrollTop = bottom - nav.clientHeight;
  }, [tab, railCollapsed, authChecked, session, activeEventId, switchingEvent]);

  if (!authChecked) {
    return (
      <Centered>
        <Loader2 size={28} className="spin" color="var(--color-primary)" />
      </Centered>
    );
  }

  if (!session) {
    return <AuthScreen signedOutReason={authNotice} />;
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
          setLoadState("idle");
          // An area coordinator lands on their own first tab, rather than on
          // Rooms and then being redirected.
          // Overview first: "Your day" is what someone opening a wedding needs.
          setTab((tabsFor(events.find((e) => e.id === id)?.role)?.[0] ?? "overview") as TabKey);
        }}
        onCreated={async (id) => {
          await refreshEvents();
          setActiveEventId(id);
          setSwitchingEvent(false);
          setLoadState("idle");
          setTab("events");
        }}
        onCancel={switchingEvent && activeEventId ? () => setSwitchingEvent(false) : undefined}
        onSignOut={signOut}
      />
    );
  }

  const activeNav = TAB_META.find((n) => n.key === tab)!;
  const activeGroup = navGroups.find((g) => g.tabs.includes(tab));
  const inPhoneBar = !!activeGroup && phoneGroups.includes(activeGroup.key);

  // The top bar's chips: what someone opens the deck to check, each one a way
  // into the tab that counts it. Whole-wedding numbers (`guestTotalsAll`), so a
  // ceremony picked on the Guests tab never shrinks them.
  const kpisAll: {
    key: string;
    icon: React.ComponentType<{ size?: number }>;
    label: string;
    value: string;
    sub?: string;
    tab: TabKey;
  }[] = dataLoaded
    ? [
        { key: "invited", icon: Users, label: "Invited", value: String(guestTotalsAll.totalInvited), tab: "guests" },
        { key: "attending", icon: UserCheck, label: "Attending", value: String(guestTotalsAll.confirmedAttending), tab: "guests" },
        { key: "awaiting", icon: Hourglass, label: "Awaiting reply", value: String(guestTotalsAll.byStatus.pending?.guests ?? 0), tab: "guests" },
        {
          key: "rooms",
          icon: BedDouble,
          label: "Rooms",
          value: String(totals.roomsBooked),
          sub: totals.unassigned ? `${totals.unassigned} empty` : undefined,
          tab: "rooms",
        },
        ...(showMoney
          ? [{ key: "due", icon: Wallet, label: "Balance due", value: formatINR(paymentTotals.remaining), tab: "vendors" as const }]
          : []),
      ]
    : [];
  const kpis = kpisAll.filter((k) => tabAllowed(k.tab));

  // Everything "Jump to…" can reach. Built only while it is open: a few hundred
  // guests is nothing to filter, but nothing at all to build on every render.
  function paletteItems(): PaletteItem[] {
    return [
      ...TAB_META.filter((n) => tabAllowed(n.key)).map((n) => ({
        id: `tab-${n.key}`,
        group: "Go to",
        label: n.label,
        icon: n.icon,
        run: () => setTab(n.key),
      })),
      ...(tabAllowed("guests") ? guests : []).map((g) => ({
        id: `guest-${g.id}`,
        group: "Guests",
        label: g.name,
        hint: [g.side, g.contact].filter(Boolean).join(" · ") || undefined,
        icon: Users,
        run: () => {
          // Clear whatever would hide them, then search for them by name.
          setGuestEventScope([]);
          setGuestFocus(null);
          setGuestQuery(g.name);
          setTab("guests");
        },
      })),
      ...(tabAllowed("vendors") ? vendors : []).map((v) => ({
        id: `vendor-${v.id}`,
        group: "Vendors",
        label: v.name,
        hint: VENDOR_CATEGORY_LABELS[v.category] || v.category,
        icon: Store,
        run: () => {
          setMoneyFocus(null);
          setVendorQuery(v.name);
          setTab("vendors");
        },
      })),
    ];
  }

  return (
    <div className={"app-shell deck-scope" + (railCollapsed === "rail" ? " rail-collapsed" : "")}>
      {/* First stop for anyone driving this by keyboard. The rail and the
          top bar between here and the table are ~20 tab stops that get walked
          again on every single page. Hidden until focused — see .skip-link. */}
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      {/* The sidebar on a laptop, the icon rail on a tablet; gone on a phone,
          where the tab bar at the bottom takes over. One element, restyled —
          see "The shell" in globals.css. */}
      <aside className="app-rail">
        <div className="rail-brand">
          <span className="rail-brand-mark" aria-hidden="true">
            <HeartHandshake size={18} />
          </span>
          <span className="rail-label rail-brand-name">Command Deck</span>
        </div>

        {/* Which event this deck is showing, and the way out to the others. */}
        <button
          type="button"
          className="rail-event btn-anim"
          onClick={() => setSwitchingEvent(true)}
          aria-label={`${activeEvent?.name || "Event"} — switch to another event`}
          data-tip="Switch event"
        >
          <span className="rail-event-icon" aria-hidden="true">
            <ChevronsUpDown size={15} />
          </span>
          <span className="rail-label rail-event-text" aria-hidden="true">
            <span className="rail-event-name">{activeEvent?.name || "Event"}</span>
            <span className="rail-event-meta">
              {role ? ROLE_LABELS[role] : ""}
              {events.length > 1 ? ` · ${events.length} events` : ""}
            </span>
          </span>
        </button>

        <nav className="rail-nav" aria-label="Deck" ref={railNavRef}>
          {navGroups.map((item) => {
            const Icon = item.icon;
            const active = item.tabs.includes(tab);
            return (
              <button
                key={item.key}
                type="button"
                className={"rail-item" + (active ? " is-active" : "")}
                aria-current={active ? "page" : undefined}
                data-tip={item.label}
                onClick={() => {
                  if (!active) setTab(item.tabs[0]);
                }}
              >
                <span className="rail-item-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="rail-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="rail-footer">
          <div className="rail-theme-full">
            <ThemeToggle />
          </div>
          <div className="rail-theme-cycle" data-tip="Colour theme">
            <ThemeToggle cycle />
          </div>
          <button
            type="button"
            className="rail-account btn-anim"
            onClick={() => setTab("profile")}
            aria-label={`${displayName} — open your profile`}
            aria-current={tab === "profile" ? "page" : undefined}
            data-tip="Your profile"
          >
            <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={30} />
            <span className="rail-label rail-account-text" aria-hidden="true">
              <span className="rail-account-name">{displayName}</span>
              <span className="rail-account-email">{accountEmail}</span>
            </span>
          </button>
          <button
            type="button"
            className={"rail-item rail-help" + (tab === "help" ? " is-active" : "")}
            aria-current={tab === "help" ? "page" : undefined}
            onClick={() => setTab("help")}
            data-tip="Help"
          >
            <span className="rail-item-icon" aria-hidden="true">
              <LifeBuoy size={17} />
            </span>
            <span className="rail-label">Help</span>
          </button>
          <button type="button" className="rail-item rail-signout" onClick={signOut} data-tip="Sign out">
            <span className="rail-item-icon" aria-hidden="true">
              <LogOut size={17} />
            </span>
            <span className="rail-label">Sign out</span>
          </button>
          <button
            type="button"
            className="rail-item rail-collapse"
            onClick={() => setRailCollapsed(railCollapsed === "rail" ? "open" : "rail")}
            aria-expanded={railCollapsed !== "rail"}
            data-tip={railCollapsed === "rail" ? "Expand sidebar" : "Collapse sidebar"}
          >
            <span className="rail-item-icon" aria-hidden="true">
              {railCollapsed === "rail" ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </span>
            <span className="rail-label">{railCollapsed === "rail" ? "Expand sidebar" : "Collapse sidebar"}</span>
          </button>
        </div>
      </aside>

      <div className="app-column">
        {/* The top bar: on a laptop the numbers people open the deck to check,
            each a way into its tab, then "Jump to…", the bell and the account.
            On a phone, the event switcher in their place. */}
        <header className="app-topbar">
          <button
            type="button"
            className="topbar-event btn-anim"
            onClick={() => setSwitchingEvent(true)}
            aria-label={`${activeEvent?.name || "Event"} — switch to another event`}
          >
            <span className="rail-brand-mark" aria-hidden="true">
              <HeartHandshake size={16} />
            </span>
            <span className="topbar-event-text" aria-hidden="true">
              <span className="topbar-event-name">{activeEvent?.name || "Event"}</span>
              <span className="topbar-event-meta">{role ? ROLE_LABELS[role] : ""}</span>
            </span>
            <ChevronsUpDown size={14} aria-hidden="true" />
          </button>

          <div className="kpi-strip" aria-label="At a glance" role="group">
            {kpis.map((k) => {
              const Icon = k.icon;
              return (
                <button
                  key={k.key}
                  type="button"
                  className={`kpi-chip kpi-chip--${k.key}` + (tab === k.tab ? " is-here" : "")}
                  onClick={() => {
                    // "Balance due" lands on the list of what's still owed.
                    if (k.key === "due") {
                      setVendorQuery("");
                      setMoneyFocus("due");
                    }
                    setTab(k.tab);
                  }}
                  title={`${k.label}: ${k.value}${k.sub ? ` (${k.sub})` : ""} — open ${TAB_META.find((n) => n.key === k.tab)?.label}`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="kpi-chip-label">{k.label}</span>
                  <span className="kpi-chip-value">{k.value}</span>
                  {k.sub && <span className="kpi-chip-sub">{k.sub}</span>}
                </button>
              );
            })}
          </div>

          <div className="topbar-actions">
            <button type="button" className="topbar-search btn-anim" onClick={() => setPaletteOpen(true)} aria-label="Jump to a tab, a guest or a vendor">
              <Search size={15} aria-hidden="true" />
              <span className="topbar-search-text" aria-hidden="true">Jump to…</span>
              <kbd className="topbar-kbd" aria-hidden="true">{shortcutLabel}</kbd>
            </button>
            {(!online || sync.pending > 0 || sync.syncing || offlineAt) && (
              <button
                type="button"
                className={"sync-chip btn-anim" + (!online ? " is-offline" : sync.pending ? " is-waiting" : "")}
                onClick={() => online && void sync.flush()}
                title={
                  offlineAt
                    ? `Showing what this device saved at ${new Date(offlineAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                    : undefined
                }
                aria-live="polite"
              >
                {sync.syncing ? (
                  <>
                    <Loader2 size={13} className="spin" /> Syncing…
                  </>
                ) : !online ? (
                  <>
                    <WifiOff size={13} /> Offline{sync.pending ? ` · ${sync.pending} waiting` : ""}
                  </>
                ) : sync.pending ? (
                  <>
                    <RefreshCw size={13} /> {sync.pending} to sync
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={13} /> All saved
                  </>
                )}
              </button>
            )}
            {/* Reloads the event in place. The deck also does this on its own
                (refreshQuietly); this is for "did that just change?", and the
                only reload an installed iPhone app has. */}
            {(() => {
              const mins = lastLoadedAt === null ? null : Math.floor((Date.now() - lastLoadedAt) / 60000);
              const when = mins === null ? "" : mins < 1 ? "updated just now" : `updated ${mins} min ago`;
              return (
                <button
                  type="button"
                  className="topbar-refresh btn-anim"
                  onClick={() => void loadAll({ quiet: true })}
                  disabled={!online || refreshing || !dataLoaded}
                  aria-label={refreshing ? "Refreshing" : `Refresh${when ? ` — ${when}` : ""}`}
                  title={refreshing ? "Refreshing…" : `Refresh${when ? ` (${when})` : ""}`}
                >
                  <RefreshCw size={15} className={refreshing ? "spin" : undefined} aria-hidden="true" />
                </button>
              );
            })()}
            <NotificationBell feed={feed} label="Alerts" />
            <button
              type="button"
              className="topbar-account btn-anim"
              onClick={() => setTab("profile")}
              aria-label={`${displayName} — open your profile`}
            >
              <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={30} />
              <span className="topbar-account-text" aria-hidden="true">
                <span className="topbar-account-name">{displayName}</span>
                <span className="topbar-account-role">{role ? ROLE_LABELS[role] : ""}</span>
              </span>
            </button>
          </div>
        </header>

      <main id="main" tabIndex={-1} className="app-main">
        {/* Sticky, and above the hero: losing the network is the first thing
            worth knowing on a screen full of buttons that are about to fail. */}
        <OfflineBanner
          online={online}
          detail="You're offline, so this is the last thing we loaded. Adding or editing guests and tasks still works: it's kept on this device and sent when you're back. Everything else (rooms, vendors, cabs, deleting) needs a connection."
        />

        {dataLoaded && (
          <div className="page-head fade-in">
            <div className="page-head-text">
              <h1 className="page-title">{activeGroup && activeGroup.tabs.length > 1 ? activeGroup.label : activeNav.label}</h1>
              <p className="page-sub">
                {activeEvent?.name && <span className="page-sub-event">{activeEvent.name}</span>}
                {activeEvent?.wedding_date && <span>{formatShortDate(activeEvent.wedding_date)}</span>}
                {countdown && (
                  <span className="page-countdown">
                    <Clock3 size={12} aria-hidden="true" /> {countdown.label}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              className="page-about-btn btn-anim"
              aria-expanded={aboutOpen}
              aria-haspopup="dialog"
              aria-label={`About ${activeNav.label}: what it is for and how its numbers are counted`}
              onClick={() => setAboutOpen(true)}
            >
              <Info size={15} aria-hidden="true" />
              <span className="page-about-label">About</span>
            </button>
            <AboutPanel
              open={aboutOpen}
              onClose={() => setAboutOpen(false)}
              tabKey={activeNav.key}
              label={activeNav.label}
              intro={activeNav.help}
            />
          </div>
        )}

        {/* A group's other tabs — Rooms: map and calendar; Invitation: events,
            the page guests open, and the WhatsApp message that sends it. */}
        {dataLoaded && activeGroup && activeGroup.tabs.length > 1 && (
          <nav className="subtab-row page-subtabs" aria-label={`${activeGroup.label} sections`}>
            {activeGroup.tabs.map((key) => (
              <button
                key={key}
                type="button"
                className={"subtab-btn" + (tab === key ? " active" : "")}
                aria-current={tab === key ? "page" : undefined}
                onClick={() => setTab(key)}
              >
                {SUBTAB_LABELS[key] ?? TAB_META.find((n) => n.key === key)?.label}
              </button>
            ))}
          </nav>
        )}

        {/* Failures from an action rather than from the load — a refused delete,
            a bulk edit that hit a constraint. A failed *load* is not shown here:
            it gets the full `ErrorState` below, which carries the Retry that a
            banner has never had. Showing both would say the same thing twice. */}
        {loadError && loadState !== "error" && (
          <div
            role="alert"
            className="fade-slide-down"
            style={{ ...card, borderColor: "var(--color-danger-fg)", color: "var(--color-danger-fg)", marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start" }}
          >
            <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>{describeAccessError(loadError, role)}</span>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setLoadError(null)}
              style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", padding: 2, opacity: 0.75 }}
            >
              <X size={14} />
            </button>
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

        {!canEdit && !canWriteTransport(role) && !viewOnlyNoteSeen && (
          <div
            className="fade-slide-down"
            style={{ ...card, marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13.5, color: "var(--color-text-muted)" }}
          >
            <Eye size={16} style={{ marginTop: 1, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {/* Said per role: a coordinator can tick off their own tasks, and
                  a guests & rooms coordinator has no Sharing tab to look in. */}
              {role === "coordinator" ? (
                <>
                  You can see everything in <strong>{activeEvent?.name}</strong> except money, and tick off tasks given to
                  you. Ask the owner or an admin if something needs changing.
                </>
              ) : role === "guest_coordinator" ? (
                <>
                  You can see the guests, hotels and who&apos;s staying where in <strong>{activeEvent?.name}</strong>. Ask
                  the owner or an admin if something needs changing.
                </>
              ) : (
                <>
                  You have view-only access to <strong>{activeEvent?.name}</strong>. Ask an admin on the Sharing tab to
                  give you edit access if you need to change something.
                </>
              )}
            </span>
            <button
              type="button"
              className="btn-anim"
              onClick={() => setViewOnlyNoteSeen(true)}
              style={{ ...btnGhost, padding: "4px 10px", fontSize: 12.5, flexShrink: 0 }}
            >
              Got it
            </button>
          </div>
        )}

        {loadState === "error" && tab !== "profile" && tab !== "help" && (
          <ErrorState
            message={loadError || "Something went wrong loading this event."}
            onRetry={loadAll}
            title="We couldn't load this event"
          />
        )}

        {loadState !== "ready" && loadState !== "error" && tab !== "profile" && tab !== "help" && (
          <div key={`loading-${tab}`}>
            {loadSlow && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <Loader2 size={14} className="spin" color="var(--color-text-faint)" />
                <SlowHint show />
              </div>
            )}
            {/* Shaped like the tab it is standing in for, so nothing jumps when
                the rows land. The tile counts match each tab's stat band. */}
            <SectionSkeleton
              groups={
                tab === "overview"
                  ? [5, 5, 4, 4]
                  : tab === "guests"
                    ? [5, 5, 6]
                    : tab === "sharing" || tab === "vendors" || tab === "events" || tab === "invitation" || tab === "messages"
                      ? []
                      : [4]
              }
              rows={tab === "sharing" ? 4 : 7}
              cols={tab === "guests" ? 6 : 5}
            />
          </div>
        )}

        {dataLoaded && tab === "rooms" && (
          <div key="rooms" className="fade-slide-up">
            <KpiGroup icon={BedDouble} title={roomNight ? `Rooms on ${weekdayNight(roomNight)}` : "Rooms, every night"}>
              <Tile
                label={roomNight ? `Rooms booked, ${weekdayNight(roomNight)}` : "Room-nights booked"}
                value={roomTotals.roomNights}
                icon={BedDouble}
                title="Every room × every night it's booked for"
              />
              <Tile label="With someone in" value={roomTotals.filled} tone="success" icon={Users2} />
              <Tile label="Empty" value={roomTotals.empty} tone={roomTotals.empty > 0 ? "warning" : "muted"} icon={DoorOpen} />
              <Tile
                label="Spare beds"
                value={roomTotals.spareBeds}
                tone="muted"
                icon={UserPlus}
                title="Free beds in rooms that already have someone — space to share"
              />
            </KpiGroup>

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                {roomView === "timeline" ? (
                  <SectionHeader
                    icon={GanttChart}
                    title="Free rooms, night by night"
                    help="Each bar is one booking, running across the nights it covers. The shading in each night is how much of it is in use; the number is what is still free. The row along the bottom adds up every hotel. Switch Rooms/Beds to count free beds instead — a room with one person in it still has beds to share. Click a night of a bar to open that hotel's rooms on that night."
                  />
                ) : roomView === "geo" ? (
                  <SectionHeader
                    icon={MapPinned}
                    title="Hotels on the map"
                    help="Every hotel with a booking, coloured by how much room it has left on the night picked below — green for plenty, amber for a few, red for full. With All nights, each hotel shows its tightest night. Venues from the Transport tab are on it too. A hotel that isn't on the map yet can be pinned from its Transport stop, a Google Maps link, or a click on the map."
                  />
                ) : (
                  <SectionHeader
                    icon={MapIcon}
                    title="Room map"
                    help="Every booked room, hotel by hotel. Pick a night to see exactly who sleeps where that night, or All nights for the whole picture — the bar under each room is its nights, filled or not. Click a room to put a party, a guest, or the bride or groom in it, for that night or the whole booking. A room with beds to spare can be shared."
                  />
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={roomQuery} onChange={setRoomQuery} placeholder="Search hotel or guest…" width={210} />
                  {(roomView === "timeline" || roomView === "geo") && (
                    <div className="view-toggle" role="group" aria-label="Count free">
                      <button
                        type="button"
                        className={"view-toggle-btn" + (roomUnit === "rooms" ? " active" : "")}
                        aria-pressed={roomUnit === "rooms"}
                        onClick={() => setRoomUnit("rooms")}
                      >
                        Rooms
                      </button>
                      <button
                        type="button"
                        className={"view-toggle-btn" + (roomUnit === "beds" ? " active" : "")}
                        aria-pressed={roomUnit === "beds"}
                        onClick={() => setRoomUnit("beds")}
                      >
                        Beds
                      </button>
                    </div>
                  )}
                  <div className="view-toggle" role="group" aria-label="Show rooms as">
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "map" ? " active" : "")}
                      aria-pressed={roomView === "map"}
                      onClick={() => setRoomView("map")}
                    >
                      <Grid3x3 size={13} /> Rooms
                    </button>
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "list" ? " active" : "")}
                      aria-pressed={roomView === "list"}
                      onClick={() => setRoomView("list")}
                    >
                      <ListIcon size={13} /> List
                    </button>
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "timeline" ? " active" : "")}
                      aria-pressed={roomView === "timeline"}
                      onClick={() => setRoomView("timeline")}
                    >
                      <GanttChart size={13} /> Timeline
                    </button>
                    <button
                      type="button"
                      className={"view-toggle-btn" + (roomView === "geo" ? " active" : "")}
                      aria-pressed={roomView === "geo"}
                      onClick={() => setRoomView("geo")}
                    >
                      <MapPinned size={13} /> Map
                    </button>
                  </div>
                  {roomView === "list" && <ColumnsMenu cols={roomListCols} />}
                </div>
              </div>

              {bookedNights.length > 0 && (
                <div className="night-chips" role="group" aria-label="Show rooms for">
                  <button type="button" className={"chip-toggle" + (roomNight === null ? " active" : "")} aria-pressed={roomNight === null} onClick={() => setRoomNight(null)}>
                    All nights
                  </button>
                  {bookedNights.map((n) => {
                    const evs = timelineEvents.filter((e) => e.event_date === n).map((e) => e.name);
                    return (
                      <button
                        key={n}
                        type="button"
                        className={"chip-toggle" + (roomNight === n ? " active" : "")}
                        aria-pressed={roomNight === n}
                        onClick={() => setRoomNight(n)}
                        title={evs.length ? evs.join(", ") : undefined}
                      >
                        {weekdayNight(n)}
                      </button>
                    );
                  })}
                </div>
              )}

              {bookings.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
                  No bookings yet — add one under <strong style={{ margin: "0 4px" }}>Vendors → Accommodation bookings</strong>, then come back here to fill the rooms.
                </p>
              ) : filteredRoomBookings.length === 0 ? (
                <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "center" }}>
                  <Search size={15} />
                  No hotel or guest matches “{roomQuery}”.
                </p>
              ) : roomView === "timeline" ? (
                <div style={{ marginTop: 16 }}>
                  <RoomTimeline
                    bookings={filteredRoomBookings}
                    hotelById={hotelById}
                    occ={occupancy}
                    headcountOf={headcountOf}
                    unit={roomUnit}
                    night={roomNight}
                    eventsOn={eventsOnNight}
                    onPick={(n, hotelId) => {
                      setRoomNight(n);
                      setRoomQuery(hotelById[hotelId]?.name || "");
                      setRoomView("map");
                    }}
                  />
                </div>
              ) : roomView === "geo" ? (
                <div style={{ marginTop: 16 }}>
                  <HotelMap
                    eventId={activeEventId as string}
                    hotels={mappedHotels}
                    avail={roomAvailability}
                    unit={roomUnit}
                    night={roomNight}
                    canEdit={canEdit}
                    online={online}
                    onSavePin={saveHotelPin}
                  />
                </div>
              ) : roomView === "map" ? (
                <div style={{ marginTop: 16 }}>
                  <RoomBoard
                    bookings={filteredRoomBookings}
                    hotelById={hotelById}
                    occ={occupancy}
                    headcountOf={headcountOf}
                    night={roomNight}
                    occupantName={occupantName}
                    onOpenRoom={(bookingId, slot, preselect) => openRoom(bookingId, slot, roomNight, preselect)}
                    needing={roomNight ? needingOnNight(roomNight) : undefined}
                    canEdit={canEditOnline}
                  />
                </div>
              ) : (
                <>
                  <DataTable
                    label="Booked rooms"
                    columns={ROOM_LIST_COLUMNS}
                    cols={roomListCols}
                    pinned={{ hotel: 0 }}
                    heads={{ filled: roomNight ? "In use that night" : "Room-nights filled" }}
                  >
                    {pagedRoomBookings.pageItems.map((b) => {
                        const hotel = hotelById[b.hotel_id];
                        const nights = dateRangeISO(b.start_date, b.end_date);
                        const t = roomNightTotals([b], occupancy, headcountOf, roomNight);
                        const isFull = t.roomNights > 0 && t.empty === 0;
                        const names = Array.from(
                          new Set(
                            Array.from({ length: b.rooms_booked }, (_, i) => i + 1).flatMap((slot) =>
                              rowsInRoom(occupancy, b.id, slot)
                                .filter((a) => !roomNight || assignmentCovers(a, b, roomNight))
                                .map(occupantName)
                            )
                          )
                        );
                        return (
                          <tr key={b.id} className="table-row">
                            <td className="sticky-col" style={stickyColStyle(0)} title={hotel?.name || undefined}>
                              <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                                <HotelIcon size={14} color="var(--color-primary)" />
                                <span className="cell-clip" style={{ fontWeight: 600 }}>{hotel?.name || "—"}</span>
                              </span>
                            </td>
                            {roomListCols.show("where") && (
                            <td title={hotel?.location || undefined}>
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
                            )}
                            {roomListCols.show("nights") && (
                            <td title={`${describeNights(nights)} (${nights.length})`}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                <CalendarRange size={13} color="var(--color-text-faint)" />
                                {describeNights(nights)} ({nights.length})
                              </span>
                            </td>
                            )}
                            {roomListCols.show("rooms") && (
                            <td>
                              {b.rooms_booked} × {bookingCapacity(b)} beds
                            </td>
                            )}
                            {roomListCols.show("filled") && (
                            <td>
                              <span className="room-fill-badge" data-state={isFull ? "full" : t.filled > 0 ? "part" : "empty"}>
                                {isFull && <CheckCircle2 size={12} />}
                                {t.filled}/{t.roomNights}
                              </span>
                            </td>
                            )}
                            {roomListCols.show("who") && (
                            <td title={names.join(", ") || undefined}>
                              {names.length > 0 ? (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                                  <Users2 size={12} color="var(--color-text-faint)" />
                                  {names.join(", ")}
                                </span>
                              ) : (
                                <span style={{ color: "var(--color-text-faint)" }}>nobody yet</span>
                              )}
                            </td>
                            )}
                            <td>
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btn, padding: "5px 10px", fontSize: 12.5 }}
                                onClick={() => {
                                  setRoomView("map");
                                  setRoomQuery(hotel?.name || "");
                                }}
                              >
                                <DoorOpen size={13} /> Rooms
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </DataTable>
                  <Pager page={pagedRoomBookings.page} totalPages={pagedRoomBookings.totalPages} totalItems={pagedRoomBookings.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedRoomBookings.setPage} />
                </>
              )}
            </div>

            <ArrivalsPanel
              hotels={hotels}
              hotelIdsWithBookings={hotelIdsWithBookings}
              version={arrivalsVersion}
              wedding={inviteWording.coupleNames || activeEvent?.name || "the wedding"}
              canEdit={canEditOnline}
              onError={setLoadError}
              onToast={toast}
            />
          </div>
        )}

        {dataLoaded && tab === "events" && (
          <div key="events" className="fade-slide-up">
            <EventDetailsDialog
              ceremony={detailsEvent}
              guests={guests}
              ceremonies={leafEvents}
              signOff={inviteWording.coupleNames}
              template={detailsTemplate}
              staysFor={staysFor}
              onClose={() => setDetailsEvent(null)}
            />
            <Modal
              open={!!editingEventId}
              onClose={resetEventForm}
              title={editingEventId === "__new__" ? "Add event" : "Edit event"}
              icon={editingEventId === "__new__" ? Plus : Pencil}
            >
              <FormError message={formError} />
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
                          width={56}
                          height={40}
                          loading="lazy"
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
                      // Its unfinished template tasks go with it (20261021).
                      const openTasks = tasks.filter(
                        (t) => t.ceremony_id === editingEventId && t.auto && t.template_id && (t.status === "todo" || t.status === "doing")
                      ).length;
                      if (
                        window.confirm(
                          `Delete "${eName}"?` +
                            (invited ? ` It will be removed from ${invited} guest invitation${invited === 1 ? "" : "s"}.` : "") +
                            (children ? ` ${children} event${children === 1 ? "" : "s"} inside it will become top-level.` : "") +
                            (openTasks ? ` Its ${openTasks} unfinished ritual task${openTasks === 1 ? "" : "s"} will be removed too.` : "")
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
                  disabled={!canEditOnline || savingFeature}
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
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {canEditOnline && (
                    <button className="btn-anim" style={btnGhost} onClick={() => setRitualWizardOpen(true)} title="Add the rituals of your traditions, with the work each needs">
                      <CalendarHeart size={14} /> Set up rituals
                    </button>
                  )}
                  {canEditOnline && (
                    <button className="btn-anim" style={btn} onClick={() => startNewEvent()}>
                      <Plus size={14} /> Add event
                    </button>
                  )}
                  <ColumnsMenu cols={eventCols} />
                </div>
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
                            <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{weekdayNight(parent.event_date)}</span>
                          )}
                          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                            {canEditOnline && (
                              <button
                                type="button"
                                className="btn-anim"
                                style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                onClick={() => startNewEvent(parent.event_id)}
                              >
                                <Plus size={12} /> Add inside
                              </button>
                            )}
                            {canEditOnline && (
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
                          <DataTable label="Ceremonies" columns={EVENT_COLUMNS} cols={eventCols} pinned={{ photo: 0, event: eventCols.show("photo") ? 64 : 0 }} special={{ photo: "Photo" }}>
                            {children.map((ev) => {
                              const invitedRows = guests.filter((g) => (g.events_invited || []).includes(ev.event_id));
                              const invited = invitedRows.length;
                              // People at this ceremony, after any per-ceremony count.
                              const people = invitedRows.reduce((n, g) => n + eventSeats(g, ev.event_id).adults, 0);
                              const kids = invitedRows.reduce((n, g) => n + eventSeats(g, ev.event_id).kids, 0);
                              return (
                                <tr key={ev.event_id} className="table-row">
                                  {eventCols.show("photo") && (
                                  <td className="sticky-col" style={stickyColStyle(0)}>
                                    {/* A blank cell here means the guest page falls back to the
                                        ceremony's illustration — fine, but visible at a glance. */}
                                    {ev.hero_image_url ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={ev.hero_image_url}
                                        alt=""
                                        width={44}
                                        height={30}
                                        loading="lazy"
                                        style={{
                                          width: 44,
                                          height: 30,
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
                                  )}
                                  <td
                                    className="sticky-col"
                                    style={stickyColStyle(eventCols.show("photo") ? 64 : 0)}
                                    title={[ev.name, ev.event_id, ev.guest_note ? `Note to guests: ${ev.guest_note}` : null].filter(Boolean).join("\n")}
                                  >
                                    <span className="cell-clip" style={{ fontWeight: 600 }}>
                                      {ev.name}
                                      {ev.is_private && (
                                        <span title="Family only: not offered to guests by default" style={{ marginLeft: 5, color: "var(--color-text-faint)" }}>
                                          <Lock size={11} aria-label="Family only" />
                                        </span>
                                      )}
                                    </span>
                                    {(() => {
                                      const p = ceremonyProgress[ev.event_id];
                                      if (!p || p.total === 0) return <span className="cell-sub">{ev.guest_note || ev.event_id}</span>;
                                      return (
                                        <button
                                          type="button"
                                          className="link-button cell-sub"
                                          style={{ color: p.overdue ? "var(--color-danger-fg)" : undefined }}
                                          onClick={() => {
                                            setTasksView("ritual");
                                            setTab("tasks");
                                          }}
                                          title={p.next ? `Next: ${p.next.title}` : "All done"}
                                        >
                                          {p.done}/{p.total} tasks done{p.overdue ? ` · ${p.overdue} overdue` : ""}
                                        </button>
                                      );
                                    })()}
                                  </td>
                                  {eventCols.show("date") && (
                                  <td>{ev.event_date ? weekdayNight(ev.event_date) : "—"}</td>
                                  )}
                                  {eventCols.show("time") && (
                                  <td>
                                    {ev.start_time
                                      ? `${ev.start_time.slice(0, 5)}${ev.end_time ? `–${ev.end_time.slice(0, 5)}` : ""}`
                                      : "—"}
                                  </td>
                                  )}
                                  {eventCols.show("venue") && (
                                  <td title={[ev.venue_name, ev.venue_address].filter(Boolean).join("\n") || undefined}>
                                    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                                      <span className="cell-clip">{ev.venue_name || "—"}</span>
                                      {ev.venue_map_url && (
                                        <a
                                          href={ev.venue_map_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          style={{ fontSize: 11.5, color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0 }}
                                        >
                                          <MapPin size={11} /> map
                                        </a>
                                      )}
                                    </span>
                                    {ev.venue_address && <span className="cell-sub">{ev.venue_address}</span>}
                                  </td>
                                  )}
                                  {eventCols.show("dress") && (
                                  <td title={ev.dress_code || undefined}>{ev.dress_code || "—"}</td>
                                  )}
                                  {eventCols.show("invited") && (
                                  <td title={`${invited} invitation${invited === 1 ? "" : "s"} · ${people} adult${people === 1 ? "" : "s"}${kids ? ` · ${kids} kid${kids === 1 ? "" : "s"} (not counted)` : ""}`}>
                                    {people}
                                    <div className="cell-sub">
                                      {invited} inv.{kids ? ` · +${kids} kid${kids === 1 ? "" : "s"}` : ""}
                                    </div>
                                  </td>
                                  )}
                                  <td>
                                    <span style={{ display: "inline-flex", gap: 6 }}>
                                      {/* Sending the details is a read, so it isn't behind edit access. */}
                                      {invited > 0 && (
                                        <button
                                          type="button"
                                          className="btn-anim"
                                          style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                          onClick={() => setDetailsEvent(ev)}
                                          aria-label={`Send ${ev.name} details to guests on WhatsApp`}
                                          title="Send the date, time, venue and map link to the guests invited to this, on WhatsApp"
                                        >
                                          <MessageCircle size={12} /> Send
                                        </button>
                                      )}
                                      {canEditOnline && (
                                        <button
                                          type="button"
                                          className="btn-anim"
                                          style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }}
                                          onClick={() => startEditEvent(ev)}
                                          aria-label={`Edit ${ev.name}`}
                                        >
                                          <Pencil size={12} /> Edit
                                        </button>
                                      )}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </DataTable>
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
                  <CalendarRange size={14} color="var(--color-primary)" aria-hidden="true" />
                  <span className="hide-phone">Counting</span>
                </span>
                <button
                  type="button"
                  className={"chip-toggle btn-anim" + (guestEventScope.length === 0 ? " active" : "")}
                  aria-pressed={guestEventScope.length === 0}
                  aria-label="Count every ceremony"
                  onClick={() => setGuestEventScope([])}
                >
                  <span className="hide-phone">every ceremony</span>
                  <span className="phone-only">All</span>
                </button>
                {eventOptions.map((ev) => (
                  <button
                    key={ev.value}
                    type="button"
                    className={"chip-toggle btn-anim" + (guestEventScope.includes(ev.value) ? " active" : "")}
                    aria-pressed={guestEventScope.includes(ev.value)}
                    onClick={() => toggleGuestEventScope(ev.value)}
                  >
                    {ev.label}
                  </button>
                ))}
                {guestEventScope.length > 0 && (
                  <span style={{ color: "var(--color-text-faint)" }}>
                    <span className="hide-phone">
                      — everything below counts only the {guestTotals.count} invited to{" "}
                      {guestEventScope.length === 1 ? "it" : "any of these"}.
                    </span>
                    <span className="phone-only">— {guestTotals.count} invited</span>
                  </span>
                )}
              </div>
            )}

            {!guestTilesOpen && (
              <div className="guest-tiles-summary" role="group" aria-label="Guest numbers">
                {(
                  [
                    { key: "all", label: "invited", value: guestTotals.totalInvited, focus: null },
                    { key: "confirmed", label: "confirmed", value: guestTotals.byStatus.confirmed.seats, focus: "confirmed" },
                    { key: "pending", label: "awaiting reply", value: guestTotals.byStatus.pending.seats, focus: "pending" },
                    { key: "room", label: "need a bed", value: guestTotals.room.seatsPending, focus: "room-pending" },
                  ] as { key: string; label: string; value: number; focus: GuestFocus | null }[]
                ).map((c) =>
                  c.focus ? (
                    <button
                      key={c.key}
                      type="button"
                      className={"guest-tiles-chip btn-anim" + (guestFocus === c.focus ? " active" : "")}
                      aria-pressed={guestFocus === c.focus}
                      onClick={() => toggleGuestFocus(c.focus as GuestFocus)}
                    >
                      <strong>{c.value}</strong> {c.label}
                    </button>
                  ) : (
                    <span key={c.key} className="guest-tiles-chip is-static">
                      <strong>{c.value}</strong> {c.label}
                    </span>
                  )
                )}
                <button
                  type="button"
                  className="guest-tiles-toggle btn-anim"
                  aria-expanded={false}
                  onClick={() => setGuestTilesPref("open")}
                >
                  <ChevronDown size={14} aria-hidden="true" /> Show all numbers
                </button>
              </div>
            )}

            {guestTilesOpen && (
            <>
            <div className="guest-tiles-hide">
              <button
                type="button"
                className="guest-tiles-toggle btn-anim"
                aria-expanded={true}
                onClick={() => setGuestTilesPref("closed")}
              >
                <ChevronDown size={14} aria-hidden="true" style={{ transform: "rotate(180deg)" }} /> Hide numbers
              </button>
            </div>
            <KpiGroups>
            <KpiGroup
              icon={MailCheck}
              title="Invitations"
              note="People, not rows — one invitation can stand for a whole family, and rooms and plates are sized from that number."
            >
              <Tile
                icon={Users}
                label="Total invited"
                value={guestTotals.totalInvited}
                sub={`across ${invitationsWord(guestTotals.count)}${guestTotals.totalKids ? ` · +${guestTotals.totalKids} kid${guestTotals.totalKids === 1 ? "" : "s"}` : ""}`}
                title="Every adult on the list, whatever they've replied. Kids aged 2 and under are shown underneath but not counted."
              />
              <Tile
                icon={Send}
                label="Not sent"
                value={guestTotals.byStatus.draft.seats}
                sub={invitationsWord(guestTotals.byStatus.draft.guests)}
                tone="muted"
                active={guestFocus === "draft"}
                onClick={() => toggleGuestFocus("draft")}
                title="Still draft: nobody has been handed their link yet. Sending it on WhatsApp is what ends that."
              />
              <Tile
                icon={Hourglass}
                label="Awaiting reply"
                value={guestTotals.byStatus.pending.seats}
                sub={invitationsWord(guestTotals.byStatus.pending.guests)}
                tone="warning"
                active={guestFocus === "pending"}
                onClick={() => toggleGuestFocus("pending")}
                title="Their link has gone out and they haven't answered. These are the people to chase."
              />
              <Tile
                icon={CheckCircle2}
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
                icon={XCircle}
                label="Declined"
                value={guestTotals.byStatus.declined.seats}
                sub={invitationsWord(guestTotals.byStatus.declined.guests)}
                tone="muted"
                active={guestFocus === "declined"}
                onClick={() => toggleGuestFocus("declined")}
                title="Said no. Their seats are free again — worth a look before booking another room."
              />
            </KpiGroup>

            <KpiGroup
              icon={BedDouble}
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
            >
              <Tile
                icon={roomsMode ? DoorClosed : BedDouble}
                label={roomsMode ? "Rooms needed" : "Beds needed"}
                value={roomsMode ? guestTotals.room.roomsNeeded : guestTotals.room.seatsNeeded}
                sub={roomUnitSub(guestTotals.room.seatsNeeded, invitationsWord(guestTotals.room.guestsNeeded))}
                active={guestFocus === "room-needed"}
                onClick={() => toggleGuestFocus("room-needed")}
                title="Confirmed guests who asked for a room — everyone who needs housing, whether or not they have it yet."
              />
              <Tile
                icon={CheckCircle2}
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
                icon={AlertTriangle}
                label={roomsMode ? "Rooms still to find" : "Awaiting a room"}
                value={roomsMode ? guestTotals.room.roomsPending : guestTotals.room.seatsPending}
                sub={roomUnitSub(guestTotals.room.seatsPending, invitationsWord(guestTotals.room.guestsPending))}
                tone={guestTotals.room.seatsPending > 0 ? "warning" : "success"}
                active={guestFocus === "room-pending"}
                onClick={() => toggleGuestFocus("room-pending")}
                title="Confirmed, asked for a room, and still without one — including a party whose rooms only hold some of it. This is the number the Rooms tab has to close."
              />
              <Tile
                icon={HelpCircle}
                label="Stay not answered"
                value={roomsMode ? guestTotals.room.roomsUnknown : guestTotals.room.seatsUnknown}
                sub={roomUnitSub(guestTotals.room.seatsUnknown, `${guestTotals.room.guestsUnknown} travelling in`)}
                tone="muted"
                active={guestFocus === "room-unknown"}
                onClick={() => toggleGuestFocus("room-unknown")}
                title="Confirmed and coming from out of station, but hasn't said whether they want a room. Neither demand nor not — an answer still to get."
              />
              <Tile
                icon={TrendingUp}
                label="If the rest say yes"
                value={roomsMode ? guestTotals.room.roomsForecast : guestTotals.room.seatsForecast}
                sub={roomUnitSub(guestTotals.room.seatsForecast, `${guestTotals.room.guestsForecast} yet to reply`)}
                tone="muted"
                active={guestFocus === "room-forecast"}
                onClick={() => toggleGuestFocus("room-forecast")}
                title="Rooms already asked for by people who haven't replied yet. Not demand today, but what lands on top if every outstanding invitation comes back a yes."
              />
            </KpiGroup>

            <KpiGroup
              icon={UtensilsCrossed}
              title="Plates"
              note={`Out of the ${guestTotals.confirmedSeats} confirmed — the number the caterer asks for. A guest who hasn't said is counted apart rather than assumed.`}
            >
              {PLATE_BUCKETS.map((bucket) => {
                const m = guestTotals.meals[bucket] || { guests: 0, seats: 0 };
                const focus = `meal-${bucket}` as GuestFocus;
                return (
                  <Tile
                    key={bucket}
                    icon={PLATE_ICONS[bucket] || Utensils}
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
            </KpiGroup>
            </KpiGroups>
            </>
            )}

            {guestFocus && (
              <div
                className="fade-slide-down"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: -4,
                  marginBottom: 12,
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
              <FormError message={formError} />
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
                  <Field
                    label="Adults (over 2)"
                    help="How many seats we're setting aside. Everyone over 2 counts here. Guests never see this number. Seats, plates, beds and rooms are all sized from it."
                  >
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
                    label="Kids (2 and under)"
                    help="Recorded so you know they're coming, but not counted: no seat, no plate, no bed."
                  >
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={0}
                      max={20}
                      placeholder="0"
                      value={gKids}
                      onChange={(e) => setGKids(e.target.value)}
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
                  {gEvents.length > 0 && (
                    <Field
                      label="Count per ceremony"
                      full
                      group
                      help="Coming with fewer to one ceremony? Change it here. Every other ceremony uses the numbers above, and a ceremony can't have more adults than the invitation."
                    >
                      <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 1fr) 84px 84px auto", gap: "6px 10px", alignItems: "center", fontSize: 13 }}>
                        <span style={{ fontSize: 11.5, color: "var(--color-text-muted)" }}>Ceremony</span>
                        <span style={{ fontSize: 11.5, color: "var(--color-text-muted)" }}>Adults</span>
                        <span style={{ fontSize: 11.5, color: "var(--color-text-muted)" }}>Kids</span>
                        <span />
                        {eventOptions
                          .filter((ev) => gEvents.includes(ev.value))
                          .map((ev) => {
                            const own = gEventCounts[ev.value];
                            const adultsAll = Math.max(1, Number(gInvitedCount) || 1);
                            const kidsAll = Math.max(0, Number(gKids) || 0);
                            const shown = own ?? { adults: adultsAll, kids: kidsAll };
                            const set = (patch: Partial<EventCount>) => {
                              const next = { ...shown, ...patch };
                              next.adults = Math.max(0, Math.min(adultsAll, Math.floor(next.adults || 0)));
                              next.kids = Math.max(0, Math.min(20, Math.floor(next.kids || 0)));
                              setGEventCount(ev.value, next.adults === adultsAll && next.kids === kidsAll ? null : next);
                            };
                            return (
                              <React.Fragment key={ev.value}>
                                <span style={{ fontWeight: own ? 600 : 400 }}>{ev.label}</span>
                                <input
                                  style={{ ...input, width: "100%" }}
                                  type="number"
                                  min={0}
                                  max={adultsAll}
                                  aria-label={`Adults at ${ev.label}`}
                                  value={shown.adults}
                                  onChange={(e) => set({ adults: Number(e.target.value) })}
                                />
                                <input
                                  style={{ ...input, width: "100%" }}
                                  type="number"
                                  min={0}
                                  max={20}
                                  aria-label={`Kids at ${ev.label}`}
                                  value={shown.kids}
                                  onChange={(e) => set({ kids: Number(e.target.value) })}
                                />
                                {own ? (
                                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 8px", fontSize: 12 }} onClick={() => setGEventCount(ev.value, null)}>
                                    Same as invitation
                                  </button>
                                ) : (
                                  <span style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>same as invitation</span>
                                )}
                              </React.Fragment>
                            );
                          })}
                      </div>
                    </Field>
                  )}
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
              <FormError message={formError} />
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

            <ReminderQueue
              open={reminderQueueOpen}
              onClose={() => setReminderQueueOpen(false)}
              guests={guests}
              replyBy={reminderReplyBy}
              onReplyByChange={setReminderReplyBy}
              canWrite={canEdit}
              onSend={sendReminder}
              onCopyLink={copyRsvpLink}
            />

            {(() => {
              // The guest sheet. Everything the row's cells hold, including
              // what only fit in their tooltips (the RSVP message, the stated
              // dates, reminders, per-ceremony counts, every room), and the
              // row's actions — so a phone needs neither hover nor a swipe to
              // the far edge of the table.
              const g = guestDetailId ? guestById[guestDetailId] : undefined;
              if (!g) return null;
              const party = g.party_id ? partyById[g.party_id] : undefined;
              const status = rsvpStatus(g);
              const tone = RSVP_TONES[status] || RSVP_TONES.pending;
              const delta = invitedDelta(g);
              const needed = neededDatesForGuest(g);
              const stays = [
                ...(party ? assignments.filter((a) => a.party_id === party.id && a.slot_number != null) : []),
                ...(assignmentsByGuest[g.id] || []),
              ];
              const reminders = !g.rsvp_submitted_at ? describeReminders(g) : null;
              const row = (label: string, value: React.ReactNode) => (
                <div className="guest-sheet-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              );
              return (
                <Modal open onClose={() => setGuestDetailId(null)} title={g.name} icon={Users} maxWidth={520}>
                  <dl className="guest-sheet">
                    {row(
                      "Contact",
                      g.contact ? (
                        <a href={`tel:${g.contact.replace(/[^\d+]/g, "")}`} style={{ color: "var(--color-primary)" }}>
                          {g.contact}
                        </a>
                      ) : (
                        "None"
                      )
                    )}
                    {row(
                      "RSVP",
                      <>
                        <span className="status-pill" style={{ background: tone.bg, color: tone.fg }}>
                          {status}
                        </span>
                        {g.rsvp_submitted_at && (
                          <div className="cell-sub">
                            Replied {formatShortDate(g.rsvp_submitted_at)}
                            {g.rsvp_attending_count != null ? ` · ${g.rsvp_attending_count} coming` : ""}
                          </div>
                        )}
                        {reminders && <div className="cell-sub">{reminders}</div>}
                      </>
                    )}
                    {g.rsvp_message && row("Their message", <q>{g.rsvp_message}</q>)}
                    {(g.arrival_date || g.departure_date) &&
                      row(
                        "Their dates",
                        `${g.arrival_date ? weekdayNight(g.arrival_date) : "?"} → ${g.departure_date ? weekdayNight(g.departure_date) : "?"}`
                      )}
                    {row(
                      "Invited",
                      <>
                        {seatsOf(g)} adult{seatsOf(g) === 1 ? "" : "s"}
                        {kidsOf(g) > 0 ? ` and ${kidsOf(g)} kid${kidsOf(g) === 1 ? "" : "s"} (2 and under, not counted)` : ""}
                        {delta !== null && delta !== 0 && (
                          <div className="cell-sub" style={{ color: delta > 0 ? "var(--color-warning-fg)" : undefined }}>
                            {delta > 0
                              ? `Replied with ${g.rsvp_attending_count} — ${delta} more than set aside. Rooms and plates are sized from Invited.`
                              : `Replied with ${g.rsvp_attending_count} — ${-delta} fewer than set aside.`}
                          </div>
                        )}
                      </>
                    )}
                    {row(
                      "Ceremonies",
                      (g.events_invited || []).length
                        ? (g.events_invited || []).map((ev) => {
                            const c = eventSeats(g, ev);
                            return (
                              <div key={ev}>
                                {eventById[ev]?.name || ev}
                                {hasCustomEventCounts(g) ? ` — ${c.adults}${c.kids ? ` + ${c.kids} kid${c.kids === 1 ? "" : "s"}` : ""}` : ""}
                              </div>
                            );
                          })
                        : "None"
                    )}
                    {row(
                      "Party",
                      party ? `${party.name} · ${partyHeadcount(party.id)} people, ${partyPlaced(party.id)} with a bed` : "Not in a party"
                    )}
                    {row(
                      "Needs a room",
                      g.accommodation_needed === null || g.accommodation_needed === undefined
                        ? "Not answered"
                        : g.accommodation_needed
                        ? needed.length
                          ? `Yes · ${describeNights(needed)} (${needed.length} night${needed.length === 1 ? "" : "s"})`
                          : "Yes"
                        : "No"
                    )}
                    {row("Room", stays.length ? stays.map((a) => <div key={a.id}>{roomStayLabel(a)}</div>) : "None yet")}
                    {row("Side · category", [g.side, g.category].filter(Boolean).join(" · ") || "—")}
                    {row("Out of station", g.out_of_station ? "Yes" : "No")}
                    {row("Plate", g.plate_preference || "Not said")}
                  </dl>
                  <div className="guest-sheet-actions">
                    {guestMenuItems(g).map((it) => {
                      const Icon = it.icon;
                      return (
                        <button
                          key={it.label}
                          type="button"
                          className={"guest-sheet-action btn-anim" + (it.danger ? " is-danger" : "")}
                          onClick={() => {
                            setGuestDetailId(null);
                            it.onClick();
                          }}
                        >
                          <Icon size={16} aria-hidden="true" />
                          {it.label}
                        </button>
                      );
                    })}
                  </div>
                </Modal>
              );
            })()}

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
                  <ColumnsMenu cols={guestCols} />
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      ...(canEditOnline
                        ? [{ label: guestSelectMode ? "Hide select boxes" : "Select rows", icon: ListChecks, active: guestSelectMode, onClick: toggleGuestSelectMode }]
                        : []),
                      {
                        label: remindersDue > 0 ? `Chase replies (${remindersDue} due)` : "Chase replies",
                        icon: BellRing,
                        onClick: () => setReminderQueueOpen(true),
                      },
                      { label: "Export guests (CSV)", icon: Download, onClick: exportGuestsCSV },
                      ...(canEditOnline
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
                    padding: "8px 12px",
                    marginTop: 10,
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
                  <span style={{ fontSize: 13, flex: 1, minWidth: 220, lineHeight: 1.45 }}>
                    {guestsNeedingParty.length} guest{guestsNeedingParty.length === 1 ? " is" : "s are"} invited with more than one person
                    but {guestsNeedingParty.length === 1 ? "isn't" : "aren't"} in a party yet, so
                    {guestsNeedingParty.length === 1 ? " their room" : " their rooms"} can't be sized to the headcount.
                  </span>
                  {canEditOnline && (
                    <button className="btn-anim" style={{ ...btn, padding: "6px 12px", fontSize: 13 }} disabled={creatingParties} onClick={createPartiesForLargeInvites}>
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
                    padding: "8px 12px",
                    marginTop: 10,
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
                  <span
                    style={{ fontSize: 13, flex: 1, minWidth: 220, lineHeight: 1.45 }}
                    title={guestsOverInvited.map((g) => `${g.name} ${g.rsvp_attending_count}/${g.invited_count ?? 1}`).join(", ")}
                  >
                    {guestsOverInvited.length} guest{guestsOverInvited.length === 1 ? " has" : "s have"} replied with more people
                    than we set aside, so rooms and plates will be short until Invited is raised. They&apos;re marked
                    &ldquo;over&rdquo; in the RSVP column.
                  </span>
                  {canEditOnline && (
                    <button className="btn-anim" style={{ ...btn, padding: "6px 12px", fontSize: 13 }} disabled={syncingInvited} onClick={syncInvitedToReplies}>
                      {syncingInvited ? <Loader2 size={14} className="spin" /> : <Users2 size={14} />}
                      {syncingInvited ? "Updating…" : "Raise Invited to match"}
                    </button>
                  )}
                </div>
              )}
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
                  enabled={canEditOnline}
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
                  deletable={guests.filter((g) => selectedGuestIds.has(g.id) && canDelete(g)).length}
                  onDelete={() => deleteSelected("guests", guests, selectedGuestIds, () => setSelectedGuestIds(new Set()), "guests")}
                />
              </div>
              <DataTable
                label="Guest list"
                columns={guestColumns}
                cols={guestCols}
                pinned={guestSelectMode ? { select: 0, name: guestCols.widths.select } : { name: 0 }}
                special={{
                  select: (
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      aria-label="Select every guest on this page"
                      checked={focusedGuests.length > 0 && selectedGuestIds.size === focusedGuests.length}
                      onChange={toggleAllGuestsSelect}
                    />
                  ),
                }}
              >
                {pagedGuests.pageItems.map((g) => {
                  const needed = neededDatesForGuest(g);
                  const guestAssignments = assignmentsByGuest[g.id] || [];
                  const chosenBooking = gaBookingId ? bookingById[gaBookingId] : undefined;
                  const party = g.party_id ? partyById[g.party_id] : undefined;
                  // Every room the party holds — one per hotel, room and run of nights.
                  const partySlotAssignments = party ? assignments.filter((a) => a.party_id === party.id && a.slot_number != null) : [];
                  const waUrl = guestWhatsAppUrl(g);
                  return (
                    <React.Fragment key={g.id}>
                      <tr className="table-row">
                        {guestSelectMode && (
                          <td className="sticky-col cell-check" style={stickyColStyle(0)}>
                            <input
                              className="checkbox-input"
                              type="checkbox"
                              aria-label={`Select ${g.name}`}
                              checked={selectedGuestIds.has(g.id)}
                              onChange={() => toggleGuestSelect(g.id)}
                            />
                          </td>
                        )}
                        <td className="sticky-col" style={stickyColStyle(guestSelectMode ? guestCols.widths.select : 0)}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <Avatar name={g.name} seed={g.name + (g.contact || "")} size={24} />
                            {/* Tap for everything about them: on a touch screen the
                                cells' tooltips never show, and the ⋮ is far away. */}
                            <button
                              type="button"
                              className="guest-name-btn"
                              onClick={() => setGuestDetailId(g.id)}
                              aria-label={`${g.name}: details and actions`}
                              title={`${g.name}${g.contact ? ` · ${g.contact}` : ""}`}
                            >
                              <span className="cell-clip" style={{ fontWeight: 600 }}>{g.name}</span>
                              <span className="cell-clip" style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>{g.contact || "no contact"}</span>
                            </button>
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
                        {guestCols.show("party") && (
                        <td>
                          {party ? (
                            (() => {
                              const size = partyHeadcount(party.id);
                              const placed = partyPlaced(party.id);
                              const chip = (
                                <>
                                  <Users2 size={11} /> {party.name}
                                  <span style={{ color: "var(--color-text-faint)" }}>· {size}</span>
                                  {placed > 0 && placed < size && (
                                    <span style={{ color: "var(--color-warning-fg)" }} title={`${placed} of ${size} have a bed`}>
                                      {placed}/{size}
                                    </span>
                                  )}
                                  {size > 0 && placed >= size && <CheckCircle2 size={11} color="var(--color-success-fg)" />}
                                </>
                              );
                              // A view-only role can't manage a party, so for them the
                              // chip is a label, not a (dead) button.
                              return canEditOnline ? (
                                <button type="button" className="party-chip btn-anim" style={{ fontSize: 11.5 }} onClick={() => startEditParty(party)}>
                                  {chip}
                                </button>
                              ) : (
                                <span className="party-chip" style={{ fontSize: 11.5, cursor: "default" }}>
                                  {chip}
                                </span>
                              );
                            })()
                          ) : (
                            canEditOnline ? (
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
                        )}
                        {guestCols.show("side") && (
                        <td title={g.side || undefined}>{g.side || "—"}</td>
                        )}
                        {guestCols.show("category") && (
                        <td title={g.category || undefined}>{g.category || "—"}</td>
                        )}
                        {guestCols.show("oos") && (
                        <td>{g.out_of_station ? "yes" : "no"}</td>
                        )}
                        {guestCols.show("invited") && (
                        <td title={kidsOf(g) > 0 ? `${seatsOf(g)} adult${seatsOf(g) === 1 ? "" : "s"} and ${kidsOf(g)} kid${kidsOf(g) === 1 ? "" : "s"} (2 and under, not counted)` : undefined}>
                          {g.invited_count ?? 1}
                          {kidsOf(g) > 0 && <div className="cell-sub">+{kidsOf(g)} kid{kidsOf(g) === 1 ? "" : "s"}</div>}
                        </td>
                        )}
                        {guestCols.show("rsvp") && (
                        <td
                          title={
                            [
                              !g.rsvp_submitted_at ? describeReminders(g) : null,
                              g.rsvp_submitted_at
                                ? `self-replied ${formatShortDate(g.rsvp_submitted_at)}${
                                    g.rsvp_attending_count != null ? ` · ${g.rsvp_attending_count} coming` : ""
                                  }${g.arrival_date ? ` · ${g.arrival_date}→${g.departure_date || "?"}` : ""}`
                                : null,
                              g.rsvp_message ? `“${g.rsvp_message}”` : null,
                            ]
                              .filter(Boolean)
                              .join("\n") || undefined
                          }
                        >
                          <span
                            className="status-pill"
                            title={rsvpStatus(g) === "draft" ? "Their invitation hasn't been sent yet" : undefined}
                            style={{
                              background: (RSVP_TONES[rsvpStatus(g)] || RSVP_TONES.pending).bg,
                              color: (RSVP_TONES[rsvpStatus(g)] || RSVP_TONES.pending).fg,
                            }}
                          >
                            {rsvpStatus(g)}
                          </span>
                          {!g.rsvp_submitted_at && describeReminders(g) && (
                            <span className="cell-note">{describeReminders(g)}</span>
                          )}
                          {g.rsvp_submitted_at && (
                            <span className="cell-note">
                              replied {formatShortDate(g.rsvp_submitted_at)}
                              {g.rsvp_attending_count != null ? ` · ${g.rsvp_attending_count} coming` : ""}
                            </span>
                          )}
                          {(() => {
                            const delta = invitedDelta(g);
                            if (delta === null || delta === 0) return null;
                            const over = delta > 0;
                            return (
                              <span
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
                                  marginLeft: 6,
                                  verticalAlign: "middle",
                                  padding: "1px 7px",
                                  borderRadius: 12,
                                  fontSize: 11,
                                  background: over ? "var(--color-warning-bg)" : "var(--color-surface-alt)",
                                  color: over ? "var(--color-warning-fg)" : "var(--color-text-muted)",
                                  border: over ? "none" : "1px solid var(--color-border)",
                                }}
                              >
                                {over && <AlertCircle size={11} />}
                                {over ? `+${delta} over` : `${-delta} fewer`}
                              </span>
                            );
                          })()}
                        </td>
                        )}
                        {guestCols.show("events") && (
                        <td
                          title={
                            (g.events_invited || [])
                              .map((ev) => {
                                const c = eventSeats(g, ev);
                                return `${eventById[ev]?.name || ev}: ${c.adults}${c.kids ? ` + ${c.kids} kid${c.kids === 1 ? "" : "s"}` : ""}`;
                              })
                              .join("\n") || undefined
                          }
                        >
                          {(g.events_invited || []).map((ev) => eventById[ev]?.name || ev).join(", ") || "—"}
                          {hasCustomEventCounts(g) && <div className="cell-sub">counts differ by ceremony</div>}
                        </td>
                        )}
                        {guestCols.show("accommodation") && (
                        <td>
                          {g.accommodation_needed === null || g.accommodation_needed === undefined
                            ? "—"
                            : g.accommodation_needed
                            ? "yes"
                            : "no"}
                        </td>
                        )}
                        {guestCols.show("nights") && (
                        <td>
                          {needed.length === 0
                            ? "—"
                            : `${describeNights(needed)}${needed.length > 1 ? ` (${needed.length} nights)` : ""}`}
                        </td>
                        )}
                        {guestCols.show("room") && (
                        <td
                          title={
                            [...partySlotAssignments, ...guestAssignments].map((a) => roomStayLabel(a)).join("\n") || undefined
                          }
                        >
                          {partySlotAssignments.map((pa) => {
                            const pWaUrl = partyWhatsAppUrl(pa);
                            return (
                              <span key={pa.id} className="cell-item">
                                {roomStayLabel(pa)}
                                {pWaUrl && (
                                  <a href={pWaUrl} target="_blank" rel="noreferrer" title="Share room details on WhatsApp" style={{ color: "var(--color-success-fg)", marginLeft: 6, display: "inline-flex", verticalAlign: "middle" }}>
                                    <MessageCircle size={12} />
                                  </a>
                                )}
                              </span>
                            );
                          })}
                          {guestAssignments.length > 0 && (
                            <>
                              {guestAssignments.map((a) => {
                                const legacyWaUrl = assignmentWhatsAppUrl(a);
                                return (
                                  <span key={a.id} className="cell-item">
                                    {roomStayLabel(a)}{" "}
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
                                    {canEditOnline && (
                                      <button
                                        style={{ border: "none", background: "none", color: "var(--color-danger-fg)", cursor: "pointer", fontSize: 11 }}
                                        onClick={() => removeAssignment(a.id)}
                                      >
                                        remove
                                      </button>
                                    )}
                                  </span>
                                );
                              })}
                            </>
                          )}
                          {partySlotAssignments.length === 0 && guestAssignments.length === 0 && <span style={{ color: "var(--color-text-faint)" }}>—</span>}
                        </td>
                        )}
                        {guestCols.show("plate") && (
                        <td title={g.plate_preference || undefined}>{g.plate_preference || "—"}</td>
                        )}
                        <td style={{ overflow: "visible" }}>
                          <DropdownMenu
                            align="right"
                            trigger={(_open, toggle) => (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5 }} onClick={toggle} aria-label={`Actions for ${g.name}`}>
                                <MoreVertical size={15} />
                              </button>
                            )}
                            items={guestMenuItems(g)}
                          />
                        </td>
                      </tr>
                      {guestAssignOpenId === g.id && (
                        <tr>
                          <td colSpan={guestCols.visibleCount} className="cell-detail fade-slide-down" style={{ background: "var(--color-surface-alt)", padding: 12 }}>
                            <form
                              className="cell-detail-inner"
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
                                aria-label="Room label"
                                placeholder="room label"
                                value={gaRoomLabel}
                                onChange={(e) => setGaRoomLabel(e.target.value)}
                              />
                              <input
                                style={input}
                                aria-label="Notes for this assignment — the hotel sees these on its arrivals list"
                                placeholder="notes (the hotel sees these)"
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
                  <NoMatches colSpan={guestCols.visibleCount} query={guestQuery} />
                )}
                {guestFocus && filteredGuests.length > 0 && focusedGuests.length === 0 && (
                  <tr>
                    <td className="cell-detail" style={{ color: "var(--color-text-muted)" }} colSpan={guestCols.visibleCount}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Filter size={14} />
                        Nobody matches that tile — clear it to see the rest.
                      </span>
                    </td>
                  </tr>
                )}
              </DataTable>
              <Pager page={pagedGuests.page} totalPages={pagedGuests.totalPages} totalItems={pagedGuests.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedGuests.setPage} />
            </div>
          </div>
        )}

        {dataLoaded && tab === "vendors" && (
          <div key="vendors" className="fade-slide-up">
            <VendorEditor
              editingId={editingVendorId}
              vendor={vendors.find((v) => v.id === editingVendorId)}
              error={formError}
              onSave={saveVendor}
              onClose={resetVendorForm}
              files={
                showMoney && activeEventId && editingVendorId && editingVendorId !== "__new__" ? (
                  <AttachmentsPanel
                    eventId={activeEventId}
                    parent={{ kind: "vendor", id: editingVendorId }}
                    files={attachments.filter((f) => f.vendor_id === editingVendorId)}
                    canUpload={canEditOnline}
                    canDelete={canDelete}
                    onChanged={() => loadMoneyFiles()}
                    context={vendorById[editingVendorId]?.name}
                  />
                ) : showMoney && editingVendorId === "__new__" ? (
                  <></>
                ) : undefined
              }
            />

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

            {/* The Overview's Money tiles, again here, and each one the way
                into what it counts: it narrows the vendors and the expenses
                below, and clicking it again (or Clear) brings the whole list
                back. */}
            {showMoney && (
              <KpiGroups>
                <KpiGroup
                  icon={IndianRupee}
                  title="Money"
                  note="Vendors, plus miscellaneous expenses not tied to a vendor. A transport vendor with no total of its own is costed from its cars on the Transport tab. Click a figure to list what it counts."
                  footer={
                    fleetUnlinked.cost > 0 ? (
                      <>
                        {formatINR(fleetUnlinked.cost)} on {fleetUnlinked.cars} {fleetUnlinked.cars === 1 ? "car" : "cars"} with no vendor isn't counted —
                        link {fleetUnlinked.cars === 1 ? "it" : "them"} to a transport vendor on the Transport tab.
                      </>
                    ) : undefined
                  }
                >
                  <Tile
                    icon={IndianRupee}
                    label="Total cost"
                    value={formatINR(paymentTotals.totalCost)}
                    sub={`${moneyCounts.priced.vendors} vendors · ${moneyCounts.priced.expenses} expenses`}
                    active={moneyFocus === "priced"}
                    onClick={() => setMoneyFocus((f) => (f === "priced" ? null : "priced"))}
                    title="Everything with a cost entered. Click to list it."
                  />
                  <Tile
                    icon={Wallet}
                    label="Paid so far"
                    value={formatINR(paymentTotals.totalPaid)}
                    sub={`${moneyCounts.paid.vendors} vendors · ${moneyCounts.paid.expenses} expenses`}
                    tone="success"
                    active={moneyFocus === "paid"}
                    onClick={() => setMoneyFocus((f) => (f === "paid" ? null : "paid"))}
                    title="Vendors and expenses with something paid. Click to list them."
                  />
                  <Tile
                    icon={AlertTriangle}
                    label="Left to pay"
                    value={formatINR(Math.max(paymentTotals.remaining, 0))}
                    sub={`${moneyCounts.due.vendors} vendors · ${moneyCounts.due.expenses} expenses`}
                    tone={paymentTotals.remaining > 0 ? "warning" : "success"}
                    active={moneyFocus === "due"}
                    onClick={() => setMoneyFocus((f) => (f === "due" ? null : "due"))}
                    title="Vendors and expenses with a balance still owed. Click to list them."
                  />
                  <Tile
                    icon={HelpCircle}
                    label="No cost yet"
                    value={moneyCounts.unpriced.vendors}
                    sub={moneyCounts.unpriced.vendors === 1 ? "vendor" : "vendors"}
                    tone={moneyCounts.unpriced.vendors > 0 ? "warning" : "muted"}
                    active={moneyFocus === "unpriced"}
                    onClick={() => setMoneyFocus((f) => (f === "unpriced" ? null : "unpriced"))}
                    title="Vendors with no total entered, and no priced cars either — the totals above leave them out until they have one."
                  />
                </KpiGroup>
              </KpiGroups>
            )}

            {moneyFocus && (
              <div
                className="fade-slide-down"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: -4,
                  marginBottom: 12,
                  fontSize: 13,
                  color: "var(--color-text-muted)",
                }}
              >
                <Filter size={14} color="var(--color-primary)" />
                Showing {focusedVendors.length} of {filteredVendors.length} vendors
 and {moneyCounts[moneyFocus].expenses} of {expenses.length} expenses —{" "}
                {MONEY_FOCUS_LABELS[moneyFocus]}.
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 10px", fontSize: 12 }} onClick={() => setMoneyFocus(null)}>
                  <X size={12} /> Clear
                </button>
              </div>
            )}

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader icon={Store} title="Vendors" help="Wedding hall, catering, photography and the rest — with what each costs and what's been paid. Link an accommodation vendor to a booking below to carry its “check status” link across. Tick rows to bulk-edit category, platform, total cost or amount paid, or use Actions → Bulk upload to add and update the whole list from a CSV." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={vendorQuery} onChange={setVendorQuery} placeholder="Search vendors, category…" width={230} />
                  {canEditOnline && (
                    <button className="btn-anim" style={btn} onClick={startNewVendor}>
                      <Plus size={14} /> Add vendor
                    </button>
                  )}
                  <ColumnsMenu cols={vendorCols} />
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      ...(canEditOnline
                        ? [
                            {
                              label: vendorSelectMode ? "Hide select boxes" : "Select rows",
                              icon: ListChecks,
                              active: vendorSelectMode,
                              onClick: () =>
                                setVendorSelectMode((prev) => {
                                  if (prev) setSelectedVendorIds(new Set());
                                  return !prev;
                                }),
                            },
                          ]
                        : []),
                      { label: "Export vendors (CSV)", icon: Download, onClick: exportVendorsCSV },
                      ...(canEditOnline
                        ? [{ label: "Bulk upload (CSV)", icon: UploadCloud, onClick: () => setBulkUploadKind("vendors") }]
                        : []),
                    ]}
                  />
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
                  enabled={canEditOnline}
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
                  deletable={vendors.filter((v) => selectedVendorIds.has(v.id) && canDelete(v)).length}
                  onDelete={() => deleteSelected("vendors", vendors, selectedVendorIds, () => setSelectedVendorIds(new Set()), "vendors")}
                />
              </div>
              <DataTable
                label="Vendor list"
                columns={vendorColumns}
                cols={vendorCols}
                pinned={vendorSelectMode ? { select: 0, name: vendorCols.widths.select } : { name: 0 }}
                special={{
                  select: (
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      aria-label="Select every vendor on this page"
                      checked={focusedVendors.length > 0 && selectedVendorIds.size === focusedVendors.length}
                      onChange={toggleAllVendorsSelect}
                    />
                  ),
                }}
              >
                {pagedVendors.pageItems.map((v) => {
                  // Effective money: the cars' hire costs where the vendor has
                  // no total of its own (lib/vendorMoney).
                  const vm = vendorMoney[v.id] || { cost: v.total_cost || 0, paid: v.amount_paid || 0, fromCars: 0 };
                  const vRemaining = vm.cost - vm.paid;
                  const vStatus = derivePaymentStatus(vm.cost || null, vm.paid);
                  return (
                    <tr key={v.id} className="table-row">
                      {vendorSelectMode && (
                        <td className="sticky-col cell-check" style={stickyColStyle(0)}>
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            aria-label={`Select ${v.name}`}
                            checked={selectedVendorIds.has(v.id)}
                            onChange={() => toggleVendorSelect(v.id)}
                          />
                        </td>
                      )}
                      <td className="sticky-col" style={stickyColStyle(vendorSelectMode ? vendorCols.widths.select : 0)} title={v.name}>
                        <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                          <Avatar name={v.name} seed={"vendor:" + v.name} size={24} />
                          {/* Tap for the whole row, payments included (the money
                              breakdown used to live only in a tooltip). */}
                          <button type="button" className="guest-name-btn" onClick={() => setVendorDetailId(v.id)} aria-label={`${v.name}: details and actions`}>
                            <span className="cell-clip" style={{ fontWeight: 600 }}>{v.name}</span>
                          </button>
                        </span>
                      </td>
                      {vendorCols.show("category") && (
                      <td title={VENDOR_CATEGORY_LABELS[v.category] || v.category}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {(() => {
                            const CatIcon = VENDOR_CATEGORY_ICONS[v.category] || Store;
                            return <CatIcon size={14} color="var(--color-primary)" />;
                          })()}
                          {VENDOR_CATEGORY_LABELS[v.category] || v.category}
                        </span>
                      </td>
                      )}
                      {vendorCols.show("platform") && (
                      <td title={v.platform || undefined}>
                        {v.platform ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <Link2 size={12} color="var(--color-text-faint)" />
                            {v.platform}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      )}
                      {vendorCols.show("contact") && (
                      <td title={[v.contact_name, v.contact_phone].filter(Boolean).join(" · ") || undefined}>
                        {v.contact_name || v.contact_phone ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <Phone size={12} color="var(--color-text-faint)" />
                            {[v.contact_name, v.contact_phone].filter(Boolean).join(" · ")}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      )}
                      {vendorCols.show("link") && (
                      <td>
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
                      )}
                      {vendorCols.show("money") && (
                      <td
                        title={
                          vm.cost
                            ? `${formatINR(vm.cost)} total · ${formatINR(vm.paid)} paid · ${formatINR(Math.max(vRemaining, 0))} left` +
                              (vm.fromCars > 0
                                ? ` — the hire cost of its ${vm.fromCars} ${vm.fromCars === 1 ? "car" : "cars"} on the Transport tab. Enter a total on the vendor to use that instead.`
                                : "")
                            : undefined
                        }
                      >
                        {vm.cost ? (
                          <>
                            <span
                              className="status-pill"
                              style={{
                                background: paymentBg(vStatus),
                                color: paymentFg(vStatus),
                              }}
                            >
                              {vStatus}
                            </span>
                            <span className="cell-note">
                              {formatINR(vm.paid)} of {formatINR(vm.cost)} · {formatINR(Math.max(vRemaining, 0))} left
                              {vm.fromCars > 0 && <> · <Car size={11} style={{ verticalAlign: -1 }} /> {vm.fromCars} {vm.fromCars === 1 ? "car" : "cars"}</>}
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      )}
                      {vendorCols.show("notes") && (
                      <td title={v.notes || undefined}>{v.notes || "—"}</td>
                      )}
                      {vendorCols.show("files") && (
                      <td>
                        <FileCount
                          n={(vendorFiles[v.id] || []).length}
                          onClick={() => setVendorFilesId(v.id)}
                        />
                      </td>
                      )}
                      <td style={{ overflow: "visible" }}>
                        {(canEditOnline || canDelete(v) || showMoney) && (
                          <DropdownMenu
                            align="right"
                            trigger={(_open, toggle) => (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5 }} onClick={toggle} aria-label={`Actions for ${v.name}`}>
                                <MoreVertical size={15} />
                              </button>
                            )}
                            items={vendorMenuItems(v)}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
                {vendors.length === 0 && (
                  <tr>
                    <td className="cell-detail" colSpan={vendorCols.visibleCount}>
                      No vendors yet — add your first Airbnb host, wedding hall, or caterer above.
                    </td>
                  </tr>
                )}
                {vendors.length > 0 && filteredVendors.length === 0 && <NoMatches colSpan={vendorCols.visibleCount} query={vendorQuery} />}
                {moneyFocus && filteredVendors.length > 0 && focusedVendors.length === 0 && (
                  <tr>
                    <td className="cell-detail" colSpan={vendorCols.visibleCount}>
                      No vendor under “{MONEY_FOCUS_LABELS[moneyFocus]}”.
                    </td>
                  </tr>
                )}
              </DataTable>
              <Pager page={pagedVendors.page} totalPages={pagedVendors.totalPages} totalItems={pagedVendors.totalItems} pageSize={PAGE_SIZE} onPageChange={pagedVendors.setPage} />
            </div>

            {(() => {
              const v = vendorDetailId ? vendorById[vendorDetailId] : undefined;
              if (!v) return null;
              const vm = vendorMoney[v.id] || { cost: v.total_cost || 0, paid: v.amount_paid || 0, fromCars: 0 };
              const linkedBookings = bookings.filter((b) => b.vendor_id === v.id);
              const contact = [v.contact_name, v.contact_phone].filter(Boolean).join(" · ");
              return (
                <RecordSheet
                  open
                  onClose={() => setVendorDetailId(null)}
                  title={v.name}
                  icon={VENDOR_CATEGORY_ICONS[v.category] || Store}
                  rows={[
                    { label: "Category", value: VENDOR_CATEGORY_LABELS[v.category] || v.category },
                    {
                      label: "Contact",
                      value: v.contact_phone ? (
                        <a href={`tel:${v.contact_phone.replace(/[^\d+]/g, "")}`} style={{ color: "var(--color-primary)" }}>
                          {contact}
                        </a>
                      ) : (
                        contact || "None"
                      ),
                    },
                    ...(v.platform ? [{ label: "Platform", value: v.platform }] : []),
                    ...(v.booking_link
                      ? [
                          {
                            label: "Booking link",
                            value: (
                              <a href={v.booking_link} target="_blank" rel="noreferrer" style={{ color: "var(--color-primary)", overflowWrap: "anywhere" }}>
                                {v.booking_link}
                              </a>
                            ),
                          },
                        ]
                      : []),
                    ...(showMoney
                      ? [
                          {
                            label: "Money",
                            value: vm.cost ? (
                              <>
                                {formatINR(vm.cost)} total · {formatINR(vm.paid)} paid · {formatINR(Math.max(vm.cost - vm.paid, 0))} left
                                {vm.fromCars > 0 && (
                                  <div className="cell-sub">
                                    The hire cost of its {vm.fromCars} {vm.fromCars === 1 ? "car" : "cars"} on the Transport tab. Enter a total on the
                                    vendor to use that instead.
                                  </div>
                                )}
                              </>
                            ) : (
                              "No cost yet"
                            ),
                          },
                          { label: "Files", value: `${(vendorFiles[v.id] || []).length}` },
                        ]
                      : []),
                    ...(linkedBookings.length
                      ? [
                          {
                            label: "Bookings",
                            value: linkedBookings.map((b) => (
                              <div key={b.id}>
                                {hotelById[b.hotel_id]?.name || "Hotel"} · {describeNights(dateRangeISO(b.start_date, b.end_date))}
                              </div>
                            )),
                          },
                        ]
                      : []),
                    { label: "Notes", value: v.notes || "—" },
                  ]}
                  actions={vendorMenuItems(v)}
                />
              );
            })()}

            <Modal
              open={bookingModalOpen}
              onClose={resetForm}
              title={fEditingBookingId ? "Edit booking" : "Add a booking"}
              icon={fEditingBookingId ? Pencil : Plus}
            >
              <FormError message={formError} />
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
                  <Field label="Kids per room" help="Kids aged 2 and under each room takes, on top of its beds. Leave blank for no limit. Shown as supported or not when people are put in a room, never refused.">
                    <input
                      style={{ ...input, width: "100%" }}
                      type="number"
                      min={0}
                      placeholder="no limit"
                      value={fMaxKids}
                      onChange={(e) => setFMaxKids(e.target.value)}
                    />
                  </Field>
                  <Field label="Night by night" full group>
                    <BookingVariations
                      start={fStart}
                      end={fEnd}
                      rooms={Number(fRooms) || 0}
                      adults={Math.max(1, Number(fCapacity) || DEFAULT_ROOM_CAPACITY)}
                      kids={fMaxKids.trim() === "" ? null : Math.max(0, Number(fMaxKids) || 0)}
                      value={fVariation}
                      onChange={setFVariation}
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

            {showMoney && activeEventId && (
              <CollapsibleSection
                icon={Receipt}
                title="Miscellaneous expenses"
                subtitle="Spending that isn't a vendor (tips, puja, printing), each with its receipt."
                badge={<SectionCount n={expenses.length} />}
              >
                <ExpensesPanel
                  eventId={activeEventId}
                  expenses={expenses}
                  focus={moneyFocus}
                  vendors={vendors}
                  attachments={attachments}
                  canEdit={canEdit && online}
                  canDelete={canDelete}
                  userId={userId}
                  onChanged={() => loadMoneyFiles()}
                  onToast={toast}
                  describeError={describeSaveError}
                />
              </CollapsibleSection>
            )}

            {showMoney && (
              <CollapsibleSection
                icon={FolderOpen}
                title="All files"
                subtitle="Every quote, invoice and receipt attached to a vendor or an expense, in one place."
                badge={<SectionCount n={attachments.length} />}
              >
                <FilesPanel
                  attachments={attachments}
                  vendors={vendors}
                  expenses={expenses}
                  userId={userId}
                  canDelete={canDelete}
                  onChanged={() => loadMoneyFiles()}
                  onToast={toast}
                  onOpenVendor={(id) => setVendorFilesId(id)}
                />
              </CollapsibleSection>
            )}

            {vendorFilesId && activeEventId && vendorById[vendorFilesId] && (
              <Modal open onClose={() => setVendorFilesId(null)} title={`${vendorById[vendorFilesId].name}: files`} icon={Paperclip} maxWidth={640}>
                <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0 }}>
                  Quotes, contracts and invoices for this vendor. Click a file to preview it here.
                </p>
                <AttachmentsPanel
                  eventId={activeEventId}
                  parent={{ kind: "vendor", id: vendorFilesId }}
                  files={attachments.filter((f) => f.vendor_id === vendorFilesId)}
                  canUpload={canEditOnline}
                  canDelete={canDelete}
                  onChanged={() => loadMoneyFiles()}
                  context={vendorById[vendorFilesId].name}
                />
                {(() => {
                  const viaExpense = (vendorFiles[vendorFilesId] || []).filter((f) => !f.vendor_id);
                  if (viaExpense.length === 0) return null;
                  return (
                    <div style={{ marginTop: 16 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text-muted)", marginBottom: 6 }}>
                        From its expenses
                      </div>
                      <AttachmentsPanel
                        eventId={activeEventId}
                        parent={{ kind: "expense", id: viaExpense[0].expense_id! }}
                        files={viaExpense}
                        canUpload={false}
                        canDelete={canDelete}
                        onChanged={() => loadMoneyFiles()}
                        context={vendorById[vendorFilesId].name}
                      />
                    </div>
                  );
                })()}
              </Modal>
            )}

            <CollapsibleSection
              icon={CalendarRange}
              title="Accommodation bookings"
              subtitle="Confirmations, costs and payment status. Who sleeps where is on the Rooms tab."
              badge={<SectionCount n={bookings.length} />}
            >
              {bookings.length > 0 && (
                <div className="vendor-availability">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="vendor-availability-title">
                      <GanttChart size={14} aria-hidden /> Free {roomUnit} by night
                    </span>
                    <button
                      type="button"
                      className="rt-link"
                      onClick={() => {
                        setRoomQuery("");
                        setRoomView("timeline");
                        setTab("rooms");
                      }}
                    >
                      Open in Rooms →
                    </button>
                  </div>
                  <RoomTimeline
                    bookings={bookings}
                    hotelById={hotelById}
                    occ={occupancy}
                    headcountOf={headcountOf}
                    unit={roomUnit}
                    compact
                  />
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={bookingQuery} onChange={setBookingQuery} placeholder="Search hotel, vendor, date…" width={230} />
                  {canEditOnline && (
                    <button className="btn-anim" style={btn} onClick={startNewBooking}>
                      <Plus size={14} /> Add booking
                    </button>
                  )}
                  <ColumnsMenu cols={bookingCols} />
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      ...(canEditOnline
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
                    padding: "8px 12px",
                    marginTop: 10,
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
                  enabled={canEditOnline}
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
                  deletable={bookings.filter((b) => selectedBookingIds.has(b.id) && canDelete(b)).length}
                  onDelete={() =>
                    deleteSelected("room_bookings", bookings, selectedBookingIds, () => setSelectedBookingIds(new Set()), "bookings")
                  }
                />
              </div>
              <DataTable
                label="Accommodation bookings"
                columns={bookingColumns}
                cols={bookingCols}
                pinned={bookingSelectMode ? { select: 0, hotel: bookingCols.widths.select } : { hotel: 0 }}
                special={{
                  select: (
                    <input
                      className="checkbox-input"
                      type="checkbox"
                      aria-label="Select every booking on this page"
                      checked={filteredBookings.length > 0 && selectedBookingIds.size === filteredBookings.length}
                      onChange={toggleAllBookingsSelect}
                    />
                  ),
                }}
              >
                {pagedBookings.pageItems.map((b) => {
                  const bAssignments = assignmentsByBooking[b.id] || [];
                  const legacyGuestAssignments = bAssignments.filter((a) => a.slot_number === null || a.slot_number === undefined);
                  const vendor = vendorById[b.vendor_id || ""];
                  const nights = dateRangeISO(b.start_date, b.end_date);
                  const hotel = hotelById[b.hotel_id];
                  const filled = roomsInUse(b.id);
                  const isFull = b.rooms_booked > 0 && filled >= b.rooms_booked;
                  return (
                    <tr key={b.id} className="table-row">
                      {bookingSelectMode && (
                        <td className="sticky-col cell-check" style={stickyColStyle(0)}>
                          <input
                            className="checkbox-input"
                            type="checkbox"
                            aria-label={`Select the booking at ${hotel?.name || "this hotel"}`}
                            checked={selectedBookingIds.has(b.id)}
                            onChange={() => toggleBookingSelect(b.id)}
                          />
                        </td>
                      )}
                      <td
                        className="sticky-col"
                        style={stickyColStyle(bookingSelectMode ? bookingCols.widths.select : 0)}
                        title={[hotel?.name, hotel?.location].filter(Boolean).join(" · ") || undefined}
                      >
                        <span className="cell-clip" style={{ fontWeight: 600 }}>{hotel?.name || "—"}</span>
                        {hotel?.location && (
                          <span className="cell-clip" style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>{hotel.location}</span>
                        )}
                      </td>
                      {bookingCols.show("dates") && (
                      <td>
                        {b.start_date === b.end_date
                          ? b.start_date
                          : `${b.start_date} → ${b.end_date} (${nights.length} nights)`}
                      </td>
                      )}
                      {bookingCols.show("rooms") && (
                      <td title={`${b.rooms_booked} rooms, ${bookingCapacity(b)} bed${bookingCapacity(b) === 1 ? "" : "s"} each`}>
                        {b.rooms_booked}
                        <span className="cell-note">
                          × {bookingCapacity(b)} bed{bookingCapacity(b) === 1 ? "" : "s"}
                        </span>
                        {hasVariations(b) && <div className="cell-sub">varies by night or room</div>}
                      </td>
                      )}
                      {bookingCols.show("vendor") && (
                      <td
                        title={
                          vendor
                            ? [
                                `${vendor.name}${vendor.platform ? ` (${vendor.platform})` : ""}`,
                                [vendor.contact_name, vendor.contact_phone].filter(Boolean).join(" · "),
                              ]
                                .filter(Boolean)
                                .join("\n")
                            : undefined
                        }
                      >
                        {vendor ? (
                          <>
                            <span className="cell-clip">
                              {vendor.name}
                              {vendor.platform ? ` (${vendor.platform})` : ""}
                            </span>
                            {vendor.booking_link && (
                              <a
                                href={vendor.booking_link}
                                target="_blank"
                                rel="noreferrer"
                                style={{ color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11.5 }}
                              >
                                check status <ExternalLink size={11} />
                              </a>
                            )}
                          </>
                        ) : (
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span
                              className="status-pill"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                background: "var(--color-warning-bg)",
                                color: "var(--color-warning-fg)",
                              }}
                            >
                              <AlertCircle size={11} /> vendor needed
                            </span>
                            {canEditOnline && (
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
                      )}
                      {bookingCols.show("filled") && (
                      <td
                        title={
                          legacyGuestAssignments.length > 0
                            ? `+${legacyGuestAssignments.length} individual guest assignment${legacyGuestAssignments.length === 1 ? "" : "s"}`
                            : undefined
                        }
                      >
                        <span
                          className="status-pill"
                          style={{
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
                          <span className="cell-note">+{legacyGuestAssignments.length} individual</span>
                        )}
                      </td>
                      )}
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          {canEditOnline && (
                            <button
                              type="button"
                              className="btn-anim"
                              style={{ ...btnGhost, padding: "5px 8px" }}
                              onClick={() => startEdit(b)}
                              title="Edit booking"
                              aria-label={`Edit the booking at ${hotel?.name || "this hotel"}`}
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btn, padding: "5px 10px", fontSize: 12.5 }}
                            onClick={() => {
                              setTab("rooms");
                              setRoomView("map");
                              setRoomNight(null);
                              setRoomQuery(hotel?.name || "");
                            }}
                            title="Open this booking's room map"
                          >
                            <DoorOpen size={13} /> Rooms
                          </button>
                          {canDelete(b) && (
                            <button
                              type="button"
                              className="btn-anim"
                              style={{ ...btnGhost, padding: "5px 8px", color: "var(--color-danger-fg)" }}
                              onClick={() => {
                                const held = assignments.filter((a) => a.room_booking_id === b.id).length;
                                const what = `the booking at ${hotel?.name || "this hotel"} (${b.start_date} to ${b.end_date})`;
                                const tail = held > 0 ? ` Its ${held} room assignment${held === 1 ? "" : "s"} go${held === 1 ? "es" : ""} with it, and those people need a bed again.` : "";
                                if (window.confirm(`Delete ${what}?${tail} You'll have a few seconds to undo it.`)) void deleteRows("room_bookings", [b.id], "bookings");
                              }}
                              title="Delete booking"
                              aria-label={`Delete the booking at ${hotel?.name || "this hotel"}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {bookings.length === 0 && (
                  <tr>
                    <td className="cell-detail" colSpan={bookingCols.visibleCount}>
                      No bookings yet — add your first hotel booking above.
                    </td>
                  </tr>
                )}
                {bookings.length > 0 && filteredBookings.length === 0 && (
                  <NoMatches colSpan={bookingCols.visibleCount} query={bookingQuery} />
                )}
              </DataTable>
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
                <ColumnsMenu cols={hotelCols} />
              </div>
              <DataTable label="Hotels" columns={HOTEL_COLUMNS} cols={hotelCols} pinned={{ hotel: 0 }}>
                {filteredHotels.map((h) => {
                  const draft = hotelLocationEdits[h.id];
                  const value = draft === undefined ? h.location || "" : draft;
                  const dirty = draft !== undefined && draft !== (h.location || "");
                  return (
                    <tr key={h.id} className="table-row">
                      <td className="sticky-col" style={stickyColStyle(0)} title={h.name}>
                        <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                          <Avatar name={h.name} seed={"hotel:" + h.name} size={24} />
                          <span className="cell-clip" style={{ fontWeight: 600 }}>{h.name}</span>
                        </span>
                      </td>
                      {hotelCols.show("location") && (
                      <td title={value || undefined}>
                        {canEditOnline ? (
                          <input
                            style={{ ...input, width: "100%", padding: "5px 8px" }}
                            aria-label={`Location for ${h.name}`}
                            placeholder="address / area / map link"
                            value={value}
                            onChange={(e) => setHotelLocationEdits((prev) => ({ ...prev, [h.id]: e.target.value }))}
                          />
                        ) : (
                          <span>{value || "—"}</span>
                        )}
                      </td>
                      )}
                      {hotelCols.show("map") && (
                      <td>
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
                      )}
                      {hotelCols.show("contact") && (
                      <td title={[h.contact_name, h.contact_phone].filter(Boolean).join(" · ") || undefined}>
                        {h.contact_name || h.contact_phone ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <Phone size={12} color="var(--color-text-faint)" />
                            {[h.contact_name, h.contact_phone].filter(Boolean).join(" · ")}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      )}
                      <td>
                        {dirty && (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btn, padding: "5px 10px", fontSize: 12.5 }}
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
                    <td className="cell-detail" colSpan={hotelCols.visibleCount}>
                      No hotels yet — a hotel is created the first time you add a booking above.
                    </td>
                  </tr>
                )}
                {hotels.length > 0 && filteredHotels.length === 0 && <NoMatches colSpan={hotelCols.visibleCount} query={hotelQuery} />}
              </DataTable>
            </CollapsibleSection>
          </div>
        )}

        {dataLoaded && tab === "transport" && activeEventId && (
          <TransportTab
            eventId={activeEventId}
            eventName={activeEvent?.name || "wedding"}
            canEdit={canWriteTransport(role) && online}
            canEditEvent={canEditOnline}
            bookingEnabled={cabBookingOn}
            vendors={vendors}
            guests={guests}
            currentUserId={userId}
            showMoney={showMoney}
            canDelete={canDelete}
            canAdmin={canAdmin(role)}
            describeError={describeSaveError}
          />
        )}

        {dataLoaded && tab === "invitation" && activeEvent && role && (
          <InvitationPanel
            event={activeEvent}
            role={role}
            guestLink={(() => {
              const g = guests.find((x) => x.rsvp_token);
              return g ? rsvpLink(g) : null;
            })()}
            cabBookingOn={cabBookingOn}
            onSetCabBooking={setCabBooking}
            savingCabBooking={savingFeature}
          />
        )}

        {tab === "sharing" && activeEvent && role && (
          <MembersPanel
            event={activeEvent}
            role={role}
            currentUserId={session.user.id}
            renderAvatar={(name, email) => <Avatar name={name} seed={email} email={email} size={28} />}
            onChanged={refreshEvents}
            onLeft={async () => {
              setActiveEventId(null);
              setLoadState("idle");
              await refreshEvents();
            }}
            onDeleted={async () => {
              setActiveEventId(null);
              setLoadState("idle");
              await refreshEvents();
            }}
          />
        )}

        {tab === "help" && (
          <div key="help" className="fade-slide-up">
            {/* The same component the public /help route renders, given this
                reader's event so the contact section and the diagnostics know
                what to say. `bare` drops its own header — the page already has
                one above. */}
            <HelpContent
              bare
              ctx={{
                accountEmail,
                eventName: activeEvent?.name ?? null,
                eventId: activeEventId,
                role: role ? ROLE_LABELS[role] : null,
              }}
            />
          </div>
        )}

        {dataLoaded && tab === "messages" && (
          <div key="messages" className="fade-slide-up">
            <TemplateEditor
              editingId={editingTemplateId}
              template={messageTemplates.find((t) => t.id === editingTemplateId)}
              previewName={guests[0]?.name || ""}
              renderPreview={renderTemplate}
              error={formError}
              onSave={saveTemplate}
              onDelete={confirmDeleteTemplate}
              onClose={resetTemplateForm}
            />

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={MessageCircle}
                  title="Invite messages"
                  help="What the Guests tab sends when you share someone's RSVP link on WhatsApp. Keep as many versions as you like — the active one is the one that goes out."
                />
                {canEditOnline && (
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
                            {canEditOnline && !t.is_active && (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }} onClick={() => activateTemplate(t.id)}>
                                <CheckCircle2 size={12} /> Make active
                              </button>
                            )}
                            {canEditOnline && (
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

            {activeEventId && (
              <EventDetailsTemplateCard
                eventId={activeEventId}
                role={role}
                saved={detailsTemplate}
                guests={guests}
                ceremonies={leafEvents}
                signOff={inviteWording.coupleNames}
                staysFor={staysFor}
                onSaved={(message, item) => setDetailsTemplate((t) => ({ ...t, message, item }))}
              />
            )}
          </div>
        )}

        {tab === "profile" && (
          <div key="profile" className="fade-slide-up">
            <div style={{ ...card, marginBottom: 20, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
              <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={84} ring />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 20, fontFamily: "var(--font-heading)", fontWeight: 700 }}>{displayName}</div>
                <div style={{ fontSize: 13, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 4, wordBreak: "break-all" }}>
                  <Mail size={13} /> {accountEmail}
                </div>
                {/* A fleet coordinator writes transport, so isn't shown as view-only. */}
                <div style={{ fontSize: 12.5, color: canWriteTransport(role) ? "var(--color-success-fg)" : "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                  {canWriteTransport(role) ? <BadgeCheck size={14} /> : <Eye size={14} />}
                  {role ? ROLE_LABELS[role] : "Signed in"} on {activeEvent?.name}
                </div>
              </div>
              {/* The way out. The sidebar has its own on a laptop; a phone has
                  none, because the topbar the sidebar becomes has no room for
                  a button nobody opens the deck to press. This is where a
                  phone looks for it, next to the account it signs out of. */}
              <button
                type="button"
                className="btn-anim"
                style={{ ...btnGhost, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                onClick={signOut}
              >
                <LogOut size={14} /> Sign out
              </button>
            </div>

            {activeEventId && userId && (
              <NotificationPrefs eventId={activeEventId} userId={userId} eventName={activeEvent?.name || "this wedding"} onToast={toast} />
            )}

            {isAppAdmin && (
              <div style={{ ...card, marginBottom: 18, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <CalendarHeart size={20} color="var(--color-primary)" aria-hidden />
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontWeight: 600 }}>Ritual templates</div>
                  <div style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
                    You're an app administrator: you manage the traditions, rituals and tasks every wedding picks from.
                  </div>
                </div>
                <a href="/admin/templates" className="btn-anim" style={{ ...btnGhost, textDecoration: "none" }}>
                  Manage templates
                </a>
              </div>
            )}

            <DisplayNameCard
              currentName={session?.user?.user_metadata?.display_name || ""}
              onSaved={(user) => setSession((prev: any) => (prev ? { ...prev, user } : prev))}
              onError={setLoadError}
            />

            <PasswordCard weakPassword={weakPassword} onPasswordChanged={() => setWeakPassword(null)} />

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
                Guests, parties, vendors and hotels elsewhere in the deck show initials instead — nothing about them is
                sent to Gravatar.
              </p>
            </CollapsibleSection>
          </div>
        )}

        {dataLoaded && tab === "calendar" && (
          <CalendarTab
            view={calendarView}
            onViewChange={setCalendarView}
            calendarDates={calendarDates}
            bedsByNight={bedsByNight}
            bookings={bookings}
            hotelById={hotelById}
            assignedCountForBookingOnDate={assignedCountForBookingOnDate}
            openNight={calendarNight}
            onOpenNight={(d) => setCalendarNight((cur) => (cur === d ? null : d))}
          />
        )}

        {dataLoaded && tab === "calendar" && calendarNight && (() => {
          const i = calendarDates.indexOf(calendarNight);
          const prev = i > 0 ? calendarDates[i - 1] : null;
          const next = i >= 0 && i < calendarDates.length - 1 ? calendarDates[i + 1] : null;
          const t = roomNightTotals(bookings, occupancy, headcountOf, calendarNight);
          const evs = timelineEvents.filter((e) => e.event_date === calendarNight).map((e) => e.name);
          return (
            <div key={"night-" + calendarNight} className="fade-slide-up" style={{ ...card, marginTop: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={BedDouble}
                  title={`Rooms on ${weekdayNight(calendarNight)}`}
                  help="Every hotel and room booked for this night, and who sleeps in each. Click a room to put someone in it for this night only or for the whole booking."
                />
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 10px", fontSize: 12 }} disabled={!prev} onClick={() => prev && setCalendarNight(prev)} aria-label="Previous night">
                    <ChevronLeft size={13} />
                  </button>
                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 10px", fontSize: 12 }} disabled={!next} onClick={() => next && setCalendarNight(next)} aria-label="Next night">
                    <ChevronRight size={13} />
                  </button>
                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 10px", fontSize: 12 }} onClick={() => setCalendarNight(null)} aria-label="Close this night">
                    <X size={13} />
                  </button>
                </div>
              </div>
              <p style={{ margin: "6px 0 14px", fontSize: 12.5, color: "var(--color-text-muted)" }}>
                {evs.length > 0 && <strong style={{ color: "var(--color-primary)" }}>{evs.join(", ")} · </strong>}
                {t.roomNights} room{t.roomNights === 1 ? "" : "s"} booked · {t.filled} in use · {t.empty} empty · {t.spareBeds} spare bed{t.spareBeds === 1 ? "" : "s"} in shared rooms
              </p>
              <RoomBoard
                bookings={bookings}
                hotelById={hotelById}
                occ={occupancy}
                headcountOf={headcountOf}
                night={calendarNight}
                occupantName={occupantName}
                onOpenRoom={(bookingId, slot, preselect) => openRoom(bookingId, slot, calendarNight, preselect)}
                needing={needingOnNight(calendarNight)}
                canEdit={canEditOnline}
              />
            </div>
          );
        })()}

        {roomDialog && bookingById[roomDialog.bookingId] && (
          <RoomDialog
            open
            onClose={() => setRoomDialog(null)}
            booking={bookingById[roomDialog.bookingId]}
            hotel={hotelById[bookingById[roomDialog.bookingId].hotel_id]}
            slot={roomDialog.slot}
            night={roomDialog.night}
            preselect={roomDialog.preselect}
            occ={occupancy}
            headcountOf={headcountOf}
            occupantName={occupantName}
            options={occupantOptions}
            needOn={needOn}
            canEdit={canEdit && online}
            whatsAppUrlFor={roomWhatsAppUrl}
            onChanged={loadAll}
            onToast={toast}
            describeError={describeSaveError}
            kidsFor={(ref) =>
              ref.kind === "party"
                ? (membersByParty[ref.id] || []).filter((g) => rsvpStatus(g) !== "declined").reduce((n, g) => n + kidsOf(g), 0)
                : ref.kind === "guest"
                  ? kidsOf(guests.find((g) => g.id === ref.id) || ({} as Guest))
                  : 0
            }
          />
        )}

        {dataLoaded && offlineAt && (
          <div className="offline-banner" role="status">
            <WifiOff size={15} aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Offline.</strong> Showing what this device saved at{" "}
              {new Date(offlineAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Ticking off
              tasks, adding tasks and editing guests still work: they&apos;re kept here and sync when you&apos;re back. Cabs and sharing need the network.
            </span>
          </div>
        )}

        {dataLoaded && activeEventId && TAB_TIPS[tab] && (
          <TabTip id={`tab-${tab}`} userId={userId}>
            {TAB_TIPS[tab]}
          </TabTip>
        )}

        {dataLoaded && tab === "overview" && activeEventId && role && (
          <RoleWelcome
            role={role}
            userId={userId}
            eventId={activeEventId}
            eventName={activeEvent?.name || "this wedding"}
            tips={[
              // A viewer can never be given a task.
              ...(role === "viewer" ? [] : [{ label: "My tasks", run: () => setTab("tasks") }]),
              ...(role === "coordinator" || role === "viewer" ? [{ label: "Who's staying where", run: () => setTab("rooms") }] : []),
              { label: "The guest list", run: () => setTab("guests") },
            ]}
          />
        )}

        {dataLoaded && tab === "overview" && activeEventId && (role === "owner" || role === "admin") && (
          <GettingStarted
            userId={userId}
            eventId={activeEventId}
            steps={[
              { key: "date", label: "Set the wedding date", done: !!activeEvent?.wedding_date, action: { label: "Set it", run: () => setTab("sharing") } },
              {
                key: "rituals",
                label: "Pick your traditions and lay out the rituals",
                done: tasks.length > 0 || timelineEvents.some((e) => !!e.ritual_template_id),
                action: { label: "Set up", run: () => setRitualWizardOpen(true) },
              },
              { key: "team", label: "Invite the family who are helping", done: (activeEvent?.member_count || 0) > 1, action: { label: "Invite", run: () => setTab("sharing") } },
              { key: "guests", label: "Add your guests", done: guests.length > 0, action: { label: "Add", run: () => setTab("guests") } },
              { key: "rooms", label: "Add a hotel booking", done: bookings.length > 0, action: { label: "Add", run: () => setTab("vendors") } },
              {
                key: "invites",
                label: "Send the first invitations",
                done: guests.some((g) => g.rsvp_status && g.rsvp_status !== "draft"),
                action: { label: "Send", run: () => setTab("guests") },
              },
            ]}
          />
        )}

        {dataLoaded && tab === "overview" && activeEventId && (
          <MyDay
            role={role}
            userId={userId}
            tasks={tasks}
            ceremonies={timelineEvents}
            guests={guests}
            traditionsChosen={traditionIds.length > 0 && !timelineEvents.some((e) => e.ritual_template_id)}
            onOpenWizard={() => setRitualWizardOpen(true)}
            onGoToTasks={(view) => {
              setTasksView(view ?? null);
              setTab("tasks");
            }}
          />
        )}

        {dataLoaded && tab === "tasks" && activeEventId && (
          <TasksTab
            key={tasksView || "tasks"}
            eventId={activeEventId}
            tasks={tasks}
            ceremonies={leafEvents}
            vendors={vendors}
            role={role}
            userId={userId}
            online={online}
            canDelete={canDelete}
            onChanged={async () => {
              await loadTasks();
            }}
            onToast={toast}
            describeError={describeSaveError}
            onOpenWizard={() => setRitualWizardOpen(true)}
            initialView={tasksView}
            run={sync.run}
            onPatch={(id, patch) => setTasks((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))}
            onAdd={(task) => setTasks((l) => (l.some((x) => x.id === task.id) ? l : [...l, task]))}
          />
        )}

        {dataLoaded && tab === "catering" && activeEventId && (
          <CateringTab
            eventId={activeEventId}
            ceremonies={leafEvents}
            guests={guests}
            vendors={vendors}
            data={catering}
            canEdit={canEditOnline}
            canDelete={canDelete}
            showMoney={showMoney}
            onToast={toast}
            describeError={describeSaveError}
          />
        )}

        {dataLoaded && tab === "recap" && activeEventId && (
          <RecapTab
            eventId={activeEventId}
            input={recapInput}
            data={catering}
            isOver={weddingOver}
            canSave={canAdmin(role) && online}
            canSeeTransport={canSeeArea(role, "transport")}
            onToast={toast}
            describeError={describeSaveError}
            onGoToTab={setTab}
          />
        )}

        {activeEventId && ritualWizardOpen && (
          <RitualWizard
            open
            onClose={() => setRitualWizardOpen(false)}
            eventId={activeEventId}
            weddingDate={activeEvent?.wedding_date ?? null}
            initialTraditions={traditionIds}
            existingTemplateIds={new Set(timelineEvents.map((e) => e.ritual_template_id).filter((x): x is string => !!x))}
            existingNames={timelineEvents.filter((e) => !e.ritual_template_id).map((e) => e.name)}
            onApplied={async () => {
              await loadAll();
            }}
            onToast={toast}
            describeError={describeSaveError}
          />
        )}

        {dataLoaded && tab === "overview" && (
          <OverviewTab
            totals={guestTotalsAll}
            payments={paymentTotals}
            money={overviewMoney}
            showMoney={showMoney}
            onMakeTask={canEdit && online ? makeTaskFromInsight : undefined}
            rooms={{ roomsBooked: totals.roomsBooked, unassigned: totals.unassigned, bookings: totals.bookings }}
            nights={demandSupply}
            nightsBooked={nightsBooked.length}
            weddingWindow={weddingDateAxis}
            ceremonies={ceremonyRows}
            velocity={velocity}
            insights={shownInsights}
            readiness={readiness}
            countdown={countdown}
            unknownAccommodationConfirmed={unknownAccommodationConfirmed}
            rides={rides}
            roomUnit={guestRoomUnit}
            onRoomUnitChange={setGuestRoomUnit}
            onGoToTab={setTab}
            onFocusGuests={(focus) => {
              setGuestFocus(focus);
              setTab("guests");
            }}
            onFocusMoney={(focus) => {
              // A vendor search left in the box would hide part of the list.
              setVendorQuery("");
              setMoneyFocus(focus);
              setTab("vendors");
            }}
            onScopeCeremony={(eventId) => {
              // Set rather than toggle: arriving from a row of the ceremony
              // table means "count only this one", whatever the chips were.
              setGuestEventScope([eventId]);
              setGuestFocus(null);
              setTab("guests");
            }}
          />
        )}

        <footer
          style={{
            display: "flex",
            gap: "6px 14px",
            flexWrap: "wrap",
            alignItems: "center",
            marginTop: 40,
            paddingTop: 16,
            borderTop: "1px solid var(--color-border)",
            fontSize: 12.5,
            color: "var(--color-text-faint)",
          }}
        >
          <button
            type="button"
            className="btn-anim"
            onClick={() => setTab("help")}
            style={{ border: "none", background: "none", padding: 0, font: "inherit", color: "var(--color-text-muted)", cursor: "pointer" }}
          >
            Help
          </button>
          <a href="/privacy" style={{ color: "var(--color-text-muted)" }}>
            Privacy
          </a>
          <a href="/terms" style={{ color: "var(--color-text-muted)" }}>
            Terms
          </a>
          <span style={{ marginLeft: "auto" }}>Wedding Command Deck</span>
        </footer>
      </main>
      </div>

      {/* The phone's tab bar: the four tabs a phone is opened for, within
          thumb reach, and "More" for the rest. Hidden above 640px, where the
          rail does this job. */}
      {/* As many columns as buttons: an area coordinator has two or three, and
          a fixed five-column grid squeezed them into the left of the bar. */}
      <nav
        className="app-tabbar"
        aria-label="Deck, phone"
        style={{ "--tabbar-count": phoneGroups.length + 1 } as React.CSSProperties}
      >
        {phoneGroups.map((key) => {
          const item = navGroups.find((g) => g.key === key)!;
          const Icon = item.icon;
          const active = item.tabs.includes(tab);
          return (
            <button
              key={key}
              type="button"
              className={"tabbar-item" + (active ? " is-active" : "")}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                if (!active) setTab(item.tabs[0]);
              }}
            >
              <span className="tabbar-icon" aria-hidden="true">
                <Icon size={19} />
              </span>
              <span className="tabbar-label">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={"tabbar-item" + (!inPhoneBar ? " is-active" : "")}
          aria-current={!inPhoneBar ? "page" : undefined}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <span className="tabbar-icon" aria-hidden="true">
            <LayoutGrid size={19} />
          </span>
          <span className="tabbar-label">{!inPhoneBar ? activeGroup?.label ?? activeNav.label : "More"}</span>
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More" icon={LayoutGrid} maxWidth={480}>
        <div className="more-grid">
          {[
            ...navGroups.filter((g) => !phoneGroups.includes(g.key)),
            // Profile is the avatar in the phone's top bar; Help has no other
            // way in on a phone, so it is listed here with the groups.
            { key: "help", label: "Help", icon: LifeBuoy, tabs: ["help"] as TabKey[] },
          ].map((item) => {
            const Icon = item.icon;
            const active = item.tabs.includes(tab);
            return (
              <button
                key={item.key}
                type="button"
                className={"more-item" + (active ? " is-active" : "")}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  if (active) setMoreOpen(false);
                  else setTab(item.tabs[0]);
                }}
              >
                <Icon size={18} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
        <div className="more-theme">
          <span>Colour theme</span>
          <ThemeToggle />
        </div>
      </Modal>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={paletteOpen ? paletteItems() : []} />

      {/* Renders through a portal above `.modal-overlay`, so a save confirmed
          from inside a dialog is actually visible. */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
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
