"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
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
type TimelineEvent = { event_id: string; name: string; event_date: string | null; notes: string | null };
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
  events_invited: string[] | null;
  rsvp_status: "pending" | "confirmed" | "declined" | null;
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
function paymentBg(status: string) {
  return status === "paid" ? "var(--color-success-bg)" : status === "partial" ? "var(--color-warning-bg)" : "var(--color-danger-bg)";
}
function paymentFg(status: string) {
  return status === "paid" ? "var(--color-success-fg)" : status === "partial" ? "var(--color-warning-fg)" : "var(--color-danger-fg)";
}

function formatINR(n: number) {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

// Derives a pending/partial/paid status from the two amounts a booking or vendor
// actually carries, so the pill can't drift out of sync with the numbers.
function derivePaymentStatus(totalCost: number | null, amountPaid: number): "pending" | "partial" | "paid" {
  const total = totalCost || 0;
  const paid = amountPaid || 0;
  if (total <= 0) return paid > 0 ? "partial" : "pending";
  if (paid <= 0) return "pending";
  if (paid >= total) return "paid";
  return "partial";
}

// Normalizes a free-text guest/vendor "contact" field into a wa.me-ready digit
// string. Assumes India (+91) for a bare 10-digit local mobile number, since
// that's the guest list's default shape; returns null when it doesn't look
// like a usable phone number at all (an email address, "ask sister", etc.).
function toWhatsAppDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return "91" + digits;
  if (digits.length === 11 && digits.startsWith("0")) return "91" + digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 13 && digits.startsWith("091")) return "91" + digits.slice(3);
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

function whatsappUrl(digits: string, message: string) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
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

// Every term in the query must appear somewhere in the row's own text.
function filterRows<T>(rows: T[], query: string, fields: (row: T) => (string | null | undefined)[]): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return rows;
  return rows.filter((row) => {
    const hay = fields(row).filter(Boolean).join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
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

// Minimal CSV export — no dependency. Values are comma/quote/newline-escaped.
function downloadCSV(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const csv = rows.map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const card: React.CSSProperties = {
  background: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-md)",
  padding: 18,
  boxShadow: "var(--shadow-sm)",
};
const input: React.CSSProperties = {
  padding: "8px 10px",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-sm)",
  fontSize: 14,
  fontFamily: "var(--font-body)",
  background: "var(--color-surface)",
  color: "var(--color-text)",
};
const btn: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: "var(--radius-sm)",
  border: "none",
  background: "var(--color-primary)",
  color: "#fff",
  fontSize: 14,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};
const btnGhost: React.CSSProperties = {
  ...btn,
  background: "transparent",
  color: "var(--color-primary)",
  border: "1px solid var(--color-primary)",
};
const th: React.CSSProperties = {
  padding: "10px 8px",
  color: "var(--color-text-muted)",
  fontWeight: 600,
  fontSize: 12,
  letterSpacing: 0.3,
  textTransform: "uppercase",
};
const td: React.CSSProperties = { padding: "10px 8px", verticalAlign: "top" };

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
}) {
  if (count === 0) return null;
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

// Compact search box used above every long table. Filtering is plain
// case-insensitive substring matching over a row's own text, so a search for
// "lakeside" or "9836" behaves the way anyone would expect.
function SearchInput({
  value,
  onChange,
  placeholder,
  width = 220,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  width?: number;
}) {
  return (
    <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
      <Search size={14} color="var(--color-text-faint)" style={{ position: "absolute", left: 9, pointerEvents: "none" }} />
      <input
        style={{ ...input, paddingLeft: 29, paddingRight: value ? 28 : 10, width, maxWidth: "100%" }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          style={{
            position: "absolute",
            right: 6,
            border: "none",
            background: "none",
            cursor: "pointer",
            display: "inline-flex",
            color: "var(--color-text-faint)",
            padding: 2,
          }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

// Shown in place of a table body when a search filters everything out.
function NoMatches({ colSpan, query }: { colSpan: number; query: string }) {
  return (
    <tr>
      <td style={{ ...td, color: "var(--color-text-muted)" }} colSpan={colSpan}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Search size={14} />
          Nothing matches “{query}”.
        </span>
      </td>
    </tr>
  );
}

function SectionHeader({ icon: Icon, title, help }: { icon: React.ComponentType<{ size?: number }>; title: string; help?: string }) {
  return (
    <div style={{ marginBottom: 4 }}>
      <h2 style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
        <Icon size={18} />
        {title}
      </h2>
      {help && <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "4px 0 0" }}>{help}</p>}
    </div>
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
        color: "#fff",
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

// Centered on desktop, bottom-sheet on mobile (see .modal-overlay/.modal-panel
// in globals.css). Esc closes; clicking the backdrop closes; clicking inside
// the panel does not.
function Modal({
  open,
  onClose,
  title,
  icon: Icon,
  children,
  footer,
  maxWidth = 640,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-overlay fade-in" onMouseDown={onClose}>
      <div className="modal-panel scale-in" style={{ maxWidth }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ fontSize: 17, margin: 0, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-heading)" }}>
            <Icon size={18} />
            {title}
          </h2>
          <button type="button" className="btn-anim" style={{ ...btnGhost, border: "none", padding: 6 }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

// Simple client-side pagination for a list that's already loaded in full
// (guests / bookings / vendors tables). Keeps the current page in bounds as
// the underlying list shrinks (e.g. after a delete) or grows.
function usePagedList<T>(items: T[], pageSize: number) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [safePage, page]);
  const pageItems = useMemo(
    () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
    [items, safePage, pageSize]
  );
  return { page: safePage, setPage, totalPages, pageItems, totalItems: items.length };
}

// Prev/next pager shown under a paginated table. Hidden once everything
// already fits on one page.
function Pager({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) {
  if (totalItems === 0 || totalPages <= 1) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
      <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
        {start}–{end} of {totalItems}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "6px 10px" }}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        <span style={{ fontSize: 12.5, color: "var(--color-text-muted)", minWidth: 76, textAlign: "center" }}>
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "6px 10px" }}
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

type MenuItem = {
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
};

// Small self-contained dropdown (Actions menu, per-row kebab menu). Closes on
// blur (clicking anywhere else) or after an item is chosen.
function DropdownMenu({
  trigger,
  items,
  align = "left",
}: {
  trigger: (open: boolean, toggle: () => void) => React.ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      style={{ position: "relative", display: "inline-block" }}
      tabIndex={-1}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div
          className="dropdown-menu fade-slide-down"
          style={{ [align === "right" ? "right" : "left"]: 0 }}
        >
          {items.map((it, i) => {
            const ItemIcon = it.icon;
            return (
              <button
                key={i}
                type="button"
                className="dropdown-item"
                style={{ color: it.danger ? "var(--color-danger-fg)" : "var(--color-text)" }}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                <ItemIcon size={14} />
                {it.label}
                {it.active && <CheckCircle2 size={13} style={{ marginLeft: "auto" }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [email, setEmail] = useState("");
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [bookings, setBookings] = useState<RoomBooking[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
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

  // tabs
  const [tab, setTab] = useState<"overview" | "calendar" | "rooms" | "guests" | "vendors" | "profile">("rooms");

  // Rooms tab: floor-plan map (default) vs. compact occupancy list
  const [roomView, setRoomView] = useState<"map" | "list">("map");

  // search boxes (one per long table)
  const [roomQuery, setRoomQuery] = useState("");
  const [guestQuery, setGuestQuery] = useState("");
  const [vendorQuery, setVendorQuery] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");
  const [hotelQuery, setHotelQuery] = useState("");

  // profile
  const [profileName, setProfileName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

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
  const [gInvitedCount, setGInvitedCount] = useState("1");
  const [gRsvp, setGRsvp] = useState<"pending" | "confirmed" | "declined">("pending");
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

  // ---- search filters. `matches` lowercases the haystack once per row and
  // requires every whitespace-separated term to appear somewhere in it, so
  // "lakeside dec" narrows further rather than widening.
  const filteredGuests = useMemo(() => filterRows(guests, guestQuery, (g) => [
    g.name, g.contact, g.side, g.category, g.rsvp_status, g.plate_preference,
    g.party_id ? parties.find((p) => p.id === g.party_id)?.name : null,
    ...(g.events_invited || []),
  ]), [guests, guestQuery, parties]);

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
  const pagedGuests = usePagedList(filteredGuests, PAGE_SIZE);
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

  useEffect(() => {
    if (session) loadAll();
  }, [session]);

  // Display name lives in Supabase auth user_metadata, so it survives across
  // devices without needing a profiles table.
  useEffect(() => {
    if (session?.user) setProfileName(session.user.user_metadata?.display_name || "");
  }, [session]);

  async function loadAll() {
    setLoadError(null);
    const [h, b, g, a, v, t, p] = await Promise.all([
      supabase.from("hotels").select("*").order("name"),
      supabase.from("room_bookings").select("*").order("start_date"),
      supabase.from("guests").select("*").order("name"),
      supabase.from("room_assignments").select("*"),
      supabase.from("vendors").select("*").order("name"),
      supabase.from("timeline_events").select("*").order("event_date"),
      supabase.from("parties").select("*").order("name"),
    ]);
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

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined },
    });
    if (error) setAuthError(error.message);
    else setMagicLinkSent(true);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setDataLoaded(false);
    setHotels([]);
    setBookings([]);
    setGuests([]);
    setAssignments([]);
    setVendors([]);
    setParties([]);
    setTimelineEvents([]);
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

  function rsvpWhatsAppUrl(g: Guest): string | null {
    const link = rsvpLink(g);
    const digits = toWhatsAppDigits(g.contact);
    if (!link || !digits) return null;
    const message = [
      `Hi ${g.name}! We're getting married on 10–13 December 2026 in Kolkata, and we'd love to have you there.`,
      "",
      "Please confirm your RSVP here (this link is just for you):",
      link,
      "",
      "— Subhadip & Sneha",
    ].join("\n");
    return whatsappUrl(digits, message);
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

  const guestTotals = useMemo(() => {
    const totalInvited = guests.reduce((s, g) => s + (g.invited_count || 1), 0);
    const byStatus: Record<string, number> = { pending: 0, confirmed: 0, declined: 0 };
    let accommodationNeeded = 0;
    guests.forEach((g) => {
      const st = g.rsvp_status || "pending";
      byStatus[st] = (byStatus[st] || 0) + 1;
      if (g.accommodation_needed) accommodationNeeded += g.invited_count || 1;
    });
    return { totalInvited, byStatus, accommodationNeeded, count: guests.length };
  }, [guests]);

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
        const { error } = await supabase.from("vendors").insert(payload);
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

  function nextGuestId() {
    let max = 0;
    guests.forEach((g) => {
      const m = /^g(\d+)$/.exec(g.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return "g" + String(max + 1).padStart(3, "0");
  }

  function startEditGuest(g: Guest) {
    setEditingGuestId(g.id);
    setGName(g.name);
    setGSide(g.side || "");
    setGCategory(g.category || "");
    setGInvitedCount(String(g.invited_count ?? 1));
    setGRsvp((g.rsvp_status as any) || "pending");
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
    setGInvitedCount("1");
    setGRsvp("pending");
    setGEvents([...EVENTS]);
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
        invited_count: Number(gInvitedCount) || 1,
        rsvp_status: gRsvp,
        events_invited: gEvents,
        accommodation_needed: gAccommodation === "" ? null : gAccommodation === "true",
        plate_preference: gPlatePref || null,
        contact: gContact || null,
      };
      if (!payload.name) throw new Error("Guest name is required");

      if (editingGuestId === "__new__") {
        const { error } = await supabase.from("guests").insert({ id: nextGuestId(), ...payload });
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
        .insert({ name: g.name, head_of_party_guest_id: g.id, notes: null })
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
          .insert({ name, head_of_party_guest_id: headId, notes: pNotes || null })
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
          .insert({ name: fNewHotel.trim(), location: fNewHotelLocation.trim() || null })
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
        const { error } = await supabase.from("room_bookings").insert({ ...payload, payment_status: "pending", amount_paid: 0 });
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
      prev.size === filteredGuests.length ? new Set() : new Set(filteredGuests.map((g) => g.id))
    );
  }
  function toggleGuestSelectMode() {
    setGuestSelectMode((prev) => {
      if (prev) setSelectedGuestIds(new Set());
      return !prev;
    });
  }
  function exportGuestsCSV() {
    const header = [
      "Name", "Party", "Side", "Category", "Invited", "RSVP", "Events", "Accommodation needed",
      "Needed nights", "Room assignment", "Plate preference", "Contact",
    ];
    const rows = guests.map((g) => {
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
        g.invited_count ?? 1,
        g.rsvp_status || "pending",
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
      options: [
        { value: "pending", label: "Pending" },
        { value: "confirmed", label: "Confirmed" },
        { value: "declined", label: "Declined" },
      ],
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
    { key: "category", label: "Category", type: "text" },
    {
      key: "events_invited",
      label: "Events invited (replaces each guest's list)",
      type: "multiselect",
      options: EVENTS.map((ev) => ({ value: ev, label: ev })),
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

  if (!authChecked) {
    return (
      <Centered>
        <Loader2 size={28} className="spin" color="var(--color-primary)" />
      </Centered>
    );
  }

  if (!session) {
    return (
      <Centered>
        <div className="scale-in" style={{ ...card, width: 360, textAlign: "center" }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "var(--color-accent-light)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 14px",
            }}
          >
            <HeartHandshake size={26} color="var(--color-primary)" />
          </div>
          <h1 style={{ fontSize: 21, marginTop: 0, marginBottom: 6 }}>Wedding Command Deck</h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 13.5, marginTop: 0 }}>
            Rooms, guests &amp; vendors — Dec 10–13, 2026. Sign in with your family email to continue.
          </p>
          {magicLinkSent ? (
            <p style={{ fontSize: 14 }}>
              Check <strong>{email}</strong> for a sign-in link.
            </p>
          ) : (
            <form onSubmit={sendMagicLink} style={{ display: "flex", flexDirection: "column", gap: 10, textAlign: "left" }}>
              <label style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
                <Mail size={13} /> Email
              </label>
              <input
                style={input}
                type="email"
                required
                placeholder="you@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button className="btn-anim" style={{ ...btn, justifyContent: "center" }} type="submit">
                <Sparkles size={14} /> Send magic link
              </button>
              {authError && (
                <div style={{ color: "var(--color-danger-fg)", fontSize: 13, display: "flex", gap: 6, alignItems: "flex-start" }}>
                  <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {authError}
                </div>
              )}
            </form>
          )}
        </div>
      </Centered>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.key === tab)!;
  const accountEmail: string = session.user.email || "";
  const displayName: string = session.user.user_metadata?.display_name || accountEmail.split("@")[0] || "You";

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="sidebar-brand" style={{ padding: "22px 20px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HeartHandshake size={20} color="var(--color-primary)" />
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 17 }}>Command Deck</span>
          </div>
          <div style={{ fontSize: 11, color: "var(--color-text-muted)", marginTop: 4 }}>Dutta Wedding · Dec 10–13, 2026</div>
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
                  background: active ? "var(--color-primary)" : "transparent",
                  color: active ? "#fff" : "var(--color-text)",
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 22, flexWrap: "wrap", gap: 12 }}>
            <div className="fade-in">
              <h1
                style={{
                  fontSize: 25,
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <activeNav.icon size={22} />
                {activeNav.label}
              </h1>
              <p style={{ color: "var(--color-text-muted)", fontSize: 13, marginTop: 6, maxWidth: 540 }}>{activeNav.help}</p>
            </div>
            {countdown && (
              <div
                className="fade-in"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 14px",
                  borderRadius: 999,
                  background: "var(--color-accent-light)",
                  color: "var(--color-primary-dark)",
                  fontSize: 12.5,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                <Clock3 size={14} /> {countdown}
              </div>
            )}
          </div>
        )}

        {loadError && (
          <div
            className="fade-slide-down"
            style={{ ...card, borderColor: "var(--color-danger-fg)", color: "var(--color-danger-fg)", marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start" }}
          >
            <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>
              {loadError.includes("permission") || loadError.includes("policy")
                ? "Your account isn't on the family access list yet — ask Subhadip to add your email."
                : loadError}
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
                                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 8px", fontSize: 12 }} onClick={() => { setSlotPickerOpenFor(slotNumber); setSlotPickerPartyId(a!.party_id || ""); }}>
                                  Change
                                </button>
                                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 8px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }} onClick={() => clearSlot(a!.id)} disabled={savingSlot}>
                                  <Trash2 size={12} /> Clear
                                </button>
                              </div>
                            </>
                          ) : (
                            <div style={{ marginTop: 8, fontSize: 12.5, color: "var(--color-text-faint)" }}>
                              Empty · {capacity} bed{capacity === 1 ? "" : "s"}
                            </div>
                          )}
                          {picking ? (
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
                              <button style={{ border: "none", background: "none", color: "var(--color-danger-fg)", cursor: "pointer", fontSize: 12 }} onClick={() => removeAssignment(a.id)}>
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

        {dataLoaded && tab === "guests" && (
          <div key="guests" className="fade-slide-up">
            <div className="stat-grid stat-grid-5">
              <Tile label="Guests" value={guestTotals.count} />
              <Tile label="Total invited" value={guestTotals.totalInvited} />
              <Tile label="Confirmed" value={guestTotals.byStatus.confirmed || 0} />
              <Tile label="Pending" value={guestTotals.byStatus.pending || 0} />
              <Tile label="Need accommodation" value={guestTotals.accommodationNeeded} />
            </div>

            <Modal
              open={!!editingGuestId}
              onClose={resetGuestForm}
              title={editingGuestId === "__new__" ? "Add guest" : "Edit guest"}
              icon={editingGuestId === "__new__" ? Plus : Pencil}
            >
              <form id="guest-form" onSubmit={saveGuest} className="form-grid">
                <input style={input} required placeholder="name" value={gName} onChange={(e) => setGName(e.target.value)} />
                <select style={input} value={gSide} onChange={(e) => setGSide(e.target.value)}>
                  <option value="">side: —</option>
                  <option value="bride">bride's side</option>
                  <option value="groom">groom's side</option>
                </select>
                <input style={input} placeholder="category (family/friend...)" value={gCategory} onChange={(e) => setGCategory(e.target.value)} />
                <input style={input} type="number" min={1} placeholder="invited count" value={gInvitedCount} onChange={(e) => setGInvitedCount(e.target.value)} />
                <select style={input} value={gRsvp} onChange={(e) => setGRsvp(e.target.value as any)}>
                  <option value="pending">RSVP: pending</option>
                  <option value="confirmed">RSVP: confirmed</option>
                  <option value="declined">RSVP: declined</option>
                </select>
                <select style={input} value={gAccommodation} onChange={(e) => setGAccommodation(e.target.value)}>
                  <option value="">accommodation: unknown</option>
                  <option value="true">accommodation: needed</option>
                  <option value="false">accommodation: not needed</option>
                </select>
                <input style={input} placeholder="plate preference" value={gPlatePref} onChange={(e) => setGPlatePref(e.target.value)} />
                <input style={input} placeholder="contact (phone, for WhatsApp)" value={gContact} onChange={(e) => setGContact(e.target.value)} />
                <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>Events:</span>
                  {EVENTS.map((ev) => (
                    <label key={ev} style={{ fontSize: 13, display: "flex", gap: 4, alignItems: "center" }}>
                      <input className="checkbox-input" type="checkbox" checked={gEvents.includes(ev)} onChange={() => toggleGEvent(ev)} />
                      {ev}
                    </label>
                  ))}
                  <button type="button" className="btn-anim" style={btnGhost} onClick={() => setGEvents([...EVENTS])}>
                    all
                  </button>
                  <button type="button" className="btn-anim" style={btnGhost} onClick={() => setGEvents([])}>
                    none
                  </button>
                </div>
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
              <form id="party-form" onSubmit={saveParty} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <input style={input} required placeholder="party name (e.g. Sharma family)" value={pName} onChange={(e) => setPName(e.target.value)} />
                <select style={input} value={pHeadGuestId} onChange={(e) => setPHeadGuestId(e.target.value)}>
                  <option value="">Head of party (for WhatsApp) — none</option>
                  {guests
                    .filter((g) => pMemberIds.has(g.id))
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                </select>
                <input style={input} placeholder="notes" value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
                <div>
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
                </div>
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

            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader icon={Users} title="Guests" help="Select rows (via Actions) to bulk-edit RSVP, accommodation, side, category, or Party." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={guestQuery} onChange={setGuestQuery} placeholder="Search guests, party, phone…" width={240} />
                  <button className="btn-anim" style={btn} onClick={startNewGuest}>
                    <Plus size={14} /> Add guest
                  </button>
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      { label: guestSelectMode ? "Hide select boxes" : "Select rows", icon: ListChecks, active: guestSelectMode, onClick: toggleGuestSelectMode },
                      { label: "Export guests (CSV)", icon: Download, onClick: exportGuestsCSV },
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
                  <button className="btn-anim" style={btn} disabled={creatingParties} onClick={createPartiesForLargeInvites}>
                    {creatingParties ? <Loader2 size={14} className="spin" /> : <Users2 size={14} />}
                    {creatingParties ? "Creating…" : `Create ${guestsNeedingParty.length} part${guestsNeedingParty.length === 1 ? "y" : "ies"}`}
                  </button>
                </div>
              )}
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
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
                            checked={filteredGuests.length > 0 && selectedGuestIds.size === filteredGuests.length}
                            onChange={toggleAllGuestsSelect}
                          />
                        </th>
                      )}
                      <th style={th}>Guest</th>
                      <th style={th}>Party</th>
                      <th style={th}>Side</th>
                      <th style={th}>Category</th>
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
                                    <button type="button" className="party-chip btn-anim" style={{ fontSize: 11.5 }} onClick={() => startEditParty(party)}>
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
                                <button
                                  type="button"
                                  className="btn-anim"
                                  style={{ ...btnGhost, padding: "3px 8px", fontSize: 11.5 }}
                                  onClick={() => startNewParty([g.id])}
                                >
                                  <Plus size={11} /> Add to party
                                </button>
                              )}
                            </td>
                            <td style={td}>{g.side || "—"}</td>
                            <td style={td}>{g.category || "—"}</td>
                            <td style={td}>{g.invited_count ?? 1}</td>
                            <td style={td}>
                              <span
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 12,
                                  fontSize: 12,
                                  background:
                                    g.rsvp_status === "confirmed"
                                      ? "var(--color-success-bg)"
                                      : g.rsvp_status === "declined"
                                      ? "var(--color-danger-bg)"
                                      : "var(--color-warning-bg)",
                                  color:
                                    g.rsvp_status === "confirmed"
                                      ? "var(--color-success-fg)"
                                      : g.rsvp_status === "declined"
                                      ? "var(--color-danger-fg)"
                                      : "var(--color-warning-fg)",
                                }}
                              >
                                {g.rsvp_status || "pending"}
                              </span>
                              {g.rsvp_submitted_at && (
                                <div style={{ fontSize: 11, color: "var(--color-text-faint)", marginTop: 3 }} title={g.rsvp_message || undefined}>
                                  self-replied {new Date(g.rsvp_submitted_at).toLocaleDateString()}
                                  {g.rsvp_attending_count != null ? ` · ${g.rsvp_attending_count} coming` : ""}
                                  {g.arrival_date ? ` · ${g.arrival_date}→${g.departure_date || "?"}` : ""}
                                </div>
                              )}
                            </td>
                            <td style={td}>{(g.events_invited || []).join(", ") || "—"}</td>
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
                                        <button
                                          style={{ border: "none", background: "none", color: "var(--color-danger-fg)", cursor: "pointer", fontSize: 11 }}
                                          onClick={() => removeAssignment(a.id)}
                                        >
                                          remove
                                        </button>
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
                                  { label: "Copy RSVP link", icon: Copy, onClick: () => copyRsvpLink(g) },
                                  ...(rsvpWhatsAppUrl(g)
                                    ? [
                                        {
                                          label: "Send RSVP link on WhatsApp",
                                          icon: MessageCircle,
                                          onClick: () => window.open(rsvpWhatsAppUrl(g)!, "_blank", "noreferrer"),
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
              <form id="vendor-form" onSubmit={saveVendor} className="form-grid">
                <input
                  style={input}
                  required
                  placeholder="name (e.g. Airbnb — host Rina)"
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                />
                <select style={input} value={vCategory} onChange={(e) => setVCategory(e.target.value as any)}>
                  {VENDOR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {VENDOR_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
                <input
                  style={input}
                  placeholder="platform (Airbnb, direct, Booking.com...)"
                  value={vPlatform}
                  onChange={(e) => setVPlatform(e.target.value)}
                />
                <input
                  style={input}
                  placeholder="contact name"
                  value={vContactName}
                  onChange={(e) => setVContactName(e.target.value)}
                />
                <input
                  style={input}
                  placeholder="contact phone"
                  value={vContactPhone}
                  onChange={(e) => setVContactPhone(e.target.value)}
                />
                <input
                  style={input}
                  placeholder="booking link (URL to check status)"
                  value={vBookingLink}
                  onChange={(e) => setVBookingLink(e.target.value)}
                />
                <input
                  style={input}
                  type="number"
                  min={0}
                  placeholder="total cost ₹"
                  value={vTotalCost}
                  onChange={(e) => setVTotalCost(e.target.value)}
                />
                <input
                  style={input}
                  type="number"
                  min={0}
                  placeholder="amount paid ₹"
                  value={vAmountPaid}
                  onChange={(e) => setVAmountPaid(e.target.value)}
                />
                <input
                  style={input}
                  placeholder="notes"
                  value={vNotes}
                  onChange={(e) => setVNotes(e.target.value)}
                />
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

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <SectionHeader icon={Store} title="Vendors" help="Wedding hall, catering, photography and the rest — with what each costs and what's been paid. Link an accommodation vendor to a booking below to carry its “check status” link across. Tick rows to bulk-edit category, platform, total cost or amount paid." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={vendorQuery} onChange={setVendorQuery} placeholder="Search vendors, category…" width={230} />
                  <button className="btn-anim" style={btn} onClick={startNewVendor}>
                    <Plus size={14} /> Add vendor
                  </button>
                </div>
              </div>
              <div style={{ marginTop: 14 }}>
                <BulkEditBar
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
                            <button className="btn-anim" style={btnGhost} onClick={() => startEditVendor(v)}>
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
              <form id="booking-form" onSubmit={saveBooking} className="form-grid">
                <select
                  style={input}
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
                <input
                  style={input}
                  placeholder="…or new hotel name"
                  value={fNewHotel}
                  onChange={(e) => {
                    setFNewHotel(e.target.value);
                    if (e.target.value) setFHotelId("");
                  }}
                />
                {fNewHotel.trim() && (
                  <input
                    style={input}
                    placeholder="new hotel location"
                    value={fNewHotelLocation}
                    onChange={(e) => setFNewHotelLocation(e.target.value)}
                  />
                )}
                <select style={input} required value={fVendorId} onChange={(e) => setFVendorId(e.target.value)}>
                  <option value="">— choose vendor (required) —</option>
                  {accommodationVendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <label style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 4 }}>
                  From
                  <input style={input} type="date" required value={fStart} onChange={(e) => setFStart(e.target.value)} />
                </label>
                <label style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 4 }}>
                  To
                  <input style={input} type="date" required value={fEnd} onChange={(e) => setFEnd(e.target.value)} />
                </label>
                <input
                  style={input}
                  type="number"
                  min={0}
                  required
                  placeholder="rooms booked"
                  value={fRooms}
                  onChange={(e) => setFRooms(e.target.value)}
                />
                <label style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", flexDirection: "column", gap: 4 }}>
                  Beds per room
                  <input
                    style={input}
                    type="number"
                    min={1}
                    required
                    value={fCapacity}
                    onChange={(e) => setFCapacity(e.target.value)}
                  />
                </label>
                <input
                  style={input}
                  placeholder="notes"
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                />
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

            <div style={{ ...card, marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader icon={CalendarRange} title="Accommodation bookings" help="Confirmation numbers, costs and payment status for every hotel booking. Who sleeps where is on the Rooms tab." />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <SearchInput value={bookingQuery} onChange={setBookingQuery} placeholder="Search hotel, vendor, date…" width={230} />
                  <button className="btn-anim" style={btn} onClick={startNewBooking}>
                    <Plus size={14} /> Add booking
                  </button>
                  <DropdownMenu
                    align="right"
                    trigger={(open, toggle) => (
                      <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                        Actions <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
                      </button>
                    )}
                    items={[
                      { label: bookingSelectMode ? "Hide select boxes" : "Select rows", icon: ListChecks, active: bookingSelectMode, onClick: toggleBookingSelectMode },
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
                              <button className="btn-anim" style={btnGhost} onClick={() => startEdit(b)} title="Edit booking">
                                <Pencil size={13} />
                              </button>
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
            </div>

            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <SectionHeader
                  icon={MapPin}
                  title="Hotels, addresses & maps"
                  help="The address here is what guests get in their WhatsApp room message, and what the Map link opens. Paste a plain address or a map URL — either works."
                />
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
                            <input
                              style={{ ...input, minWidth: 260 }}
                              placeholder="address / area / map link"
                              value={value}
                              onChange={(e) => setHotelLocationEdits((prev) => ({ ...prev, [h.id]: e.target.value }))}
                            />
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
            </div>
          </div>
        )}

        {tab === "profile" && (
          <div key="profile" className="fade-slide-up">
            <div style={{ ...card, marginBottom: 20, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
              <Avatar name={displayName} seed={accountEmail} email={accountEmail} size={84} ring />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 20, fontFamily: "var(--font-heading)", fontWeight: 700 }}>{displayName}</div>
                <div style={{ fontSize: 13, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 4, wordBreak: "break-all" }}>
                  <Mail size={13} /> {accountEmail}
                </div>
                <div style={{ fontSize: 12.5, color: "var(--color-success-fg)", display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                  <BadgeCheck size={14} /> Signed in — full edit access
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

            <div style={{ ...card, marginBottom: 20 }}>
              <SectionHeader
                icon={Sparkles}
                title="Your Gravatar"
                help="The picture above comes from Gravatar, matched to your sign-in email. Guests and parties elsewhere in the deck use generated identicons instead — no email needed."
              />
              <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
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
            </div>

            {dataLoaded && (
              <div style={card}>
                <SectionHeader icon={ListChecks} title="What you're looking after" help="A quick count of everything currently in the deck." />
                <div className="stat-grid stat-grid-5" style={{ marginTop: 14, marginBottom: 0 }}>
                  <Tile label="Guests" value={guests.length} />
                  <Tile label="Parties" value={parties.length} />
                  <Tile label="Bookings" value={bookings.length} />
                  <Tile label="Rooms booked" value={totals.roomsBooked} />
                  <Tile label="Vendors" value={vendors.length} />
                </div>
              </div>
            )}
          </div>
        )}

        {dataLoaded && tab === "calendar" && (
          <div key="calendar" className="fade-slide-up" style={card}>
            <SectionHeader
              icon={CalendarDays}
              title="Calendar — room bookings"
              help="Each row is a booking; shaded cells are the nights it covers. Cell text is rooms assigned / rooms booked. Color follows payment status (green = paid, amber = partial, red = pending)."
            />
            {calendarDates.length === 0 || bookings.length === 0 ? (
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

function Tile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="fade-in" style={card}>
      <div style={{ fontSize: 26, fontWeight: 700, color: "var(--color-primary)", fontFamily: "var(--font-heading)" }}>{value}</div>
      <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{label}</div>
    </div>
  );
}
