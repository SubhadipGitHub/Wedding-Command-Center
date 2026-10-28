"use client";

// Every booked room, hotel by hotel — for all nights, or for one night.
//
// The Rooms tab draws it with a night filter on top; the Calendar draws it for
// the night you click. Either way a room is a tile showing who is in it and how
// many beds are taken, and clicking it opens RoomDialog: the room night by
// night, who to put in it (a party, one guest, or a hold for the bride or the
// groom), and for which nights — just this one, the whole booking, or a pick.
//
// Occupancy is per night (lib/rooms.ts). A room with beds to spare can take a
// second party or a guest on their own — that is how a common room is filled —
// and a party housed somewhere else on some nights is only offered the nights
// it still needs. The database enforces the beds too (migration 20261003).

import React, { useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  CalendarRange,
  CheckCircle2,
  Crown,
  DoorOpen,
  Hash,
  Hotel as HotelIcon,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  Trash2,
  User,
  UserPlus,
  Users2,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, input } from "../../lib/ui";
import { mapsUrl } from "../../lib/format";
import type { Assignment, Hotel, RoomBooking } from "../../lib/types";
import {
  bedsTaken,
  bookingCovers,
  capacityOf,
  describeNights,
  nightsHeld,
  nightsLeftAfterRemoving,
  nightsOf,
  occupantOf,
  parseOccupantKey,
  planPlacement,
  rowsIn,
  rowsInRoom,
  weekdayNight,
  type HeadcountOf,
  type Occupancy,
  type OccupantRef,
} from "../../lib/rooms";
import { Modal } from "./ui";

/** Somebody who can be put in a room. */
export type OccupantOption = {
  key: string;
  ref: OccupantRef;
  label: string;
  /** "4 people", "Bride's side · in Sharma family" */
  detail: string;
  group: "The couple" | "Parties" | "Guests";
};

/** Somebody still without a bed on the board's night. */
export type NeedingBed = { key: string; label: string; people: number };

function OccupantIcon({ a, size = 11 }: { a: Assignment; size?: number }) {
  const who = occupantOf(a);
  if (who?.kind === "reserved") return <Crown size={size} aria-hidden />;
  if (who?.kind === "party") return <Users2 size={size} aria-hidden />;
  return <User size={size} aria-hidden />;
}

// ---- the board -------------------------------------------------------------

export default function RoomBoard({
  bookings,
  hotelById,
  occ,
  headcountOf,
  night,
  occupantName,
  onOpenRoom,
  needing,
  canEdit,
}: {
  bookings: RoomBooking[];
  hotelById: Record<string, Hotel>;
  occ: Occupancy;
  headcountOf: HeadcountOf;
  /** One night (YYYY-MM-DD), or null for every night of every booking. */
  night: string | null;
  occupantName: (a: Assignment) => string;
  onOpenRoom: (bookingId: string, slot: number, preselect?: string) => void;
  needing?: NeedingBed[];
  canEdit: boolean;
}) {
  const shown = night ? bookings.filter((b) => bookingCovers(b, night)) : bookings;

  // Bookings at the same hotel sit under one heading, in the order given.
  const byHotel = useMemo(() => {
    const groups: { hotelId: string; bookings: RoomBooking[] }[] = [];
    shown.forEach((b) => {
      const g = groups.find((x) => x.hotelId === b.hotel_id);
      if (g) g.bookings.push(b);
      else groups.push({ hotelId: b.hotel_id, bookings: [b] });
    });
    return groups;
  }, [shown]);

  // The room a "Find a room" click should open: on this night, the first room
  // with enough free beds for the whole group, else the first empty one, else
  // the one with the most beds free.
  function findRoom(people: number): { bookingId: string; slot: number } | null {
    if (!night) return null;
    let best: { bookingId: string; slot: number; free: number } | null = null;
    for (const b of shown) {
      const cap = capacityOf(b);
      for (let s = 1; s <= b.rooms_booked; s++) {
        const free = cap - bedsTaken(occ, b.id, s, night, headcountOf);
        if (free >= Math.min(people, cap)) return { bookingId: b.id, slot: s };
        if (free > 0 && (!best || free > best.free)) best = { bookingId: b.id, slot: s, free };
      }
    }
    return best;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {night && needing && needing.length > 0 && (
        <div className="room-needing" role="region" aria-label={`Still without a bed on ${weekdayNight(night)}`}>
          <div style={{ fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <BedDouble size={13} aria-hidden /> Still without a bed on {weekdayNight(night)} ·{" "}
            {needing.reduce((n, x) => n + x.people, 0)} people
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {needing.map((x) => {
              const target = canEdit ? findRoom(x.people) : null;
              return (
                <button
                  key={x.key}
                  type="button"
                  className="party-chip btn-anim"
                  disabled={!target}
                  onClick={() => target && onOpenRoom(target.bookingId, target.slot, x.key)}
                  title={target ? `Open a room with space for ${x.label}` : canEdit ? "No room has a free bed on this night" : x.label}
                >
                  {x.label} <span style={{ color: "var(--color-text-faint)" }}>· {x.people}</span>
                  {target && <UserPlus size={11} aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {shown.length === 0 && (
        <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
          {night ? `No booking covers ${weekdayNight(night)}. Add one under Vendors → Accommodation bookings.` : "No bookings to show."}
        </p>
      )}

      {byHotel.map(({ hotelId, bookings: hb }) => {
        const hotel = hotelById[hotelId];
        const link = hotel?.location ? mapsUrl(hotel.location) : null;
        return (
          <div key={hotelId} className="floor-panel">
            <div className="floor-head">
              <HotelIcon size={17} color="var(--color-primary)" style={{ flexShrink: 0 }} aria-hidden />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14, fontFamily: "var(--font-heading)" }}>{hotel?.name || "Hotel"}</div>
                {hotel?.location && (
                  <div style={{ fontSize: 11.5, color: "var(--color-text-faint)", display: "flex", alignItems: "center", gap: 5, marginTop: 2 }}>
                    <MapPin size={11} aria-hidden />
                    {link ? (
                      <a href={link} target="_blank" rel="noreferrer" style={{ color: "inherit", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {hotel.location}
                      </a>
                    ) : (
                      hotel.location
                    )}
                  </div>
                )}
              </div>
            </div>

            {hb.map((b) => (
              <BookingRooms
                key={b.id}
                booking={b}
                occ={occ}
                headcountOf={headcountOf}
                night={night}
                occupantName={occupantName}
                onOpenRoom={onOpenRoom}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function BookingRooms({
  booking: b,
  occ,
  headcountOf,
  night,
  occupantName,
  onOpenRoom,
}: {
  booking: RoomBooking;
  occ: Occupancy;
  headcountOf: HeadcountOf;
  night: string | null;
  occupantName: (a: Assignment) => string;
  onOpenRoom: (bookingId: string, slot: number) => void;
}) {
  const cap = capacityOf(b);
  const nights = nightsOf(b);
  const slots = Array.from({ length: b.rooms_booked }, (_, i) => i + 1);
  const shownNights = night ? [night] : nights;

  let filled = 0;
  let freeBeds = 0;
  slots.forEach((s) =>
    shownNights.forEach((n) => {
      const t = bedsTaken(occ, b.id, s, n, headcountOf);
      if (t > 0) filled++;
      freeBeds += Math.max(cap - t, 0);
    })
  );
  const total = slots.length * shownNights.length;
  const isFull = total > 0 && freeBeds === 0;

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <CalendarRange size={12} aria-hidden />
        <span>{describeNights(nights)}</span>
        <span aria-hidden>·</span>
        <BedDouble size={12} aria-hidden />
        <span>
          {b.rooms_booked} room{b.rooms_booked === 1 ? "" : "s"} × {cap} bed{cap === 1 ? "" : "s"}
        </span>
        <span
          className="room-fill-badge"
          data-state={isFull ? "full" : filled > 0 ? "part" : "empty"}
          title={night ? "Rooms with someone in them on this night" : "Room-nights with someone in them, out of every room × night of this booking"}
        >
          {isFull && <CheckCircle2 size={11} aria-hidden />}
          {filled}/{total} {night ? "rooms in use" : "room-nights in use"} · {freeBeds} bed{freeBeds === 1 ? "" : "s"} free
        </span>
      </div>

      {b.rooms_booked === 0 ? (
        <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--color-text-faint)" }}>No rooms on this booking yet.</p>
      ) : (
        <div className="room-map-grid">
          {slots.map((s) => {
            const rows = night ? rowsIn(occ, b.id, s, night) : rowsInRoom(occ, b.id, s);
            const perNight = nights.map((n) => bedsTaken(occ, b.id, s, n, headcountOf));
            const taken = night ? bedsTaken(occ, b.id, s, night, headcountOf) : Math.max(0, ...perNight);
            const names = Array.from(new Set(rows.map(occupantName)));
            const reserved = rows.some((a) => occupantOf(a)?.kind === "reserved");
            const sameEveryNight = !night && perNight.every((t) => t > 0) && rows.every((a) => !a.assignment_date);
            // Across all nights a room with someone in on only some of them is
            // part-used, not filled — those empty nights are still paid for.
            const someNightsEmpty = !night && taken > 0 && perNight.some((t) => t === 0);
            const summary = names.length
              ? `${names.join(", ")} — ${taken} of ${cap} beds${night ? "" : " on the busiest night"}`
              : `empty, ${cap} beds`;
            return (
              <button
                key={s}
                type="button"
                className={
                  "room-map-tile btn-anim" +
                  (taken > 0 ? (someNightsEmpty ? " partial" : " filled") : "") +
                  (taken >= cap && !someNightsEmpty ? " full" : "") +
                  (reserved ? " reserved" : "")
                }
                onClick={() => onOpenRoom(b.id, s)}
                aria-label={`Room ${s}: ${summary}. Open to manage.`}
                title={summary}
              >
                <span className="room-map-num">
                  <Hash size={9} aria-hidden />
                  {s}
                </span>
                {names.length > 0 ? (
                  <>
                    <span className="room-map-name">
                      {rows.slice(0, 1).map((a) => (
                        <OccupantIcon key={a.id} a={a} />
                      ))}{" "}
                      {names.slice(0, 2).join(" · ")}
                      {names.length > 2 ? ` +${names.length - 2}` : ""}
                    </span>
                    <span className="room-map-sub">
                      <Users2 size={10} aria-hidden /> {taken}/{cap}
                      {!night && (sameEveryNight ? " · whole stay" : someNightsEmpty ? ` · ${perNight.filter((t) => t > 0).length} of ${nights.length} nights` : "")}
                    </span>
                  </>
                ) : (
                  <>
                    <DoorOpen size={24} color="var(--color-text-faint)" aria-hidden />
                    <span className="room-map-sub">
                      <BedDouble size={10} aria-hidden /> {cap} free
                    </span>
                  </>
                )}
                {!night && nights.length > 1 && (
                  <span className="room-nights" aria-hidden>
                    {nights.map((n, i) => (
                      <span
                        key={n}
                        className="room-night"
                        data-state={perNight[i] >= cap ? "full" : perNight[i] > 0 ? "part" : "empty"}
                        title={`${weekdayNight(n)}: ${perNight[i]}/${cap}`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---- one room --------------------------------------------------------------

type Scope = "night" | "booking" | "pick";

export function RoomDialog({
  open,
  onClose,
  booking,
  hotel,
  slot,
  night,
  preselect,
  occ,
  headcountOf,
  occupantName,
  options,
  needOn,
  canEdit,
  whatsAppUrlFor,
  onChanged,
  onToast,
  describeError,
}: {
  open: boolean;
  onClose: () => void;
  booking: RoomBooking;
  hotel?: Hotel;
  slot: number;
  /** The night the dialog was opened for, if any — it becomes the default scope. */
  night: string | null;
  preselect?: string;
  occ: Occupancy;
  headcountOf: HeadcountOf;
  occupantName: (a: Assignment) => string;
  options: OccupantOption[];
  /** Beds this occupant still needs on a night, wherever they are. */
  needOn: (ref: OccupantRef, night: string) => number;
  canEdit: boolean;
  whatsAppUrlFor: (a: Assignment) => string | null;
  onChanged: () => Promise<void>;
  onToast: (msg: string) => void;
  describeError: (err: { message: string }) => string;
}) {
  const cap = capacityOf(booking);
  const nights = nightsOf(booking);
  const rows = rowsInRoom(occ, booking.id, slot);
  const focusNight = night && bookingCovers(booking, night) ? night : null;

  const [who, setWho] = useState(preselect || "");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>(focusNight ? "night" : "booking");
  const [picked, setPicked] = useState<string[]>(focusNight ? [focusNight] : nights);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A new room, a new form.
  useEffect(() => {
    setWho(preselect || "");
    setQuery("");
    setScope(focusNight ? "night" : "booking");
    setPicked(focusNight ? [focusNight] : nightsOf(booking));
    setNote("");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, slot, focusNight, preselect]);

  const ref = parseOccupantKey(who);
  const targetNights = scope === "night" && focusNight ? [focusNight] : scope === "booking" ? nights : picked;

  const plan = useMemo(() => {
    if (!ref) return null;
    return planPlacement({
      booking,
      slot,
      nights: targetNights,
      need: (n) => needOn(ref, n),
      occ,
      headcountOf,
      spill: ref.kind !== "reserved",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, scope, picked.join(","), focusNight, booking, slot, occ]);

  const q = query.trim().toLowerCase();
  const visible = options.filter((o) => !q || o.label.toLowerCase().includes(q) || o.detail.toLowerCase().includes(q) || o.key === who);
  const groups: OccupantOption["group"][] = ["The couple", "Parties", "Guests"];

  // How an option reads for the nights in scope: still needing a bed, or not.
  function optionNote(o: OccupantOption): string {
    const needs = targetNights.map((n) => needOn(o.ref, n));
    const max = Math.max(0, ...needs);
    if (targetNights.length === 0) return "";
    if (max === 0) return " · has a bed on these nights";
    const missing = targetNights.filter((_, i) => needs[i] > 0);
    return missing.length === targetNights.length ? ` · needs ${max}` : ` · needs ${max} on ${describeNights(missing)}`;
  }

  async function save() {
    if (!ref || !plan || plan.rows.length === 0) return;
    setSaving(true);
    setError(null);
    const inserts = plan.rows.map((r) => ({
      room_booking_id: booking.id,
      slot_number: r.slot,
      assignment_date: r.night,
      headcount: r.people,
      party_id: ref.kind === "party" ? ref.id : null,
      guest_id: ref.kind === "guest" ? ref.id : null,
      ...(ref.kind === "reserved" ? { reserved_for: ref.id } : {}),
      room_label: `Room ${r.slot}`,
      notes: note.trim() || null,
    }));
    const { error: err } = await supabase.from("room_assignments").insert(inserts);
    setSaving(false);
    if (err) {
      setError(roomError(err, describeError));
      return;
    }
    const label = options.find((o) => o.key === who)?.label || "They";
    const rooms = Array.from(new Set(plan.rows.map((r) => r.slot)));
    const roomsText = rooms.length > 1 ? `rooms ${rooms.join(", ")}` : `room ${rooms[0]}`;
    const placedNights = describeNights(plan.rows.flatMap((r) => (r.night ? [r.night] : nights)));
    const shortNights = Object.keys(plan.short);
    onToast(
      shortNights.length > 0
        ? `${label} placed in ${roomsText} for ${placedNights} — still ${Math.max(...Object.values(plan.short))} without a bed on ${describeNights(shortNights)}.`
        : `${label} placed in ${roomsText} for ${placedNights}.`
    );
    setWho("");
    setNote("");
    await onChanged();
  }

  async function removeRow(a: Assignment) {
    if (!window.confirm(`Take ${occupantName(a)} out of room ${slot} for ${describeNights(nightsHeld(a, booking))}?`)) return;
    setSaving(true);
    const { error: err } = await supabase.from("room_assignments").delete().eq("id", a.id);
    setSaving(false);
    if (err) setError(roomError(err, describeError));
    else await onChanged();
  }

  // One night out of a row. A whole-stay row keeps its other nights: it is
  // narrowed to the first of them and the rest are added back one by one.
  async function freeNight(a: Assignment, n: string) {
    const left = nightsLeftAfterRemoving(a, booking, n);
    if (left.length === 0) return removeRow(a);
    if (!window.confirm(`Free ${occupantName(a)}'s bed in room ${slot} on ${weekdayNight(n)} only? They keep ${describeNights(left)}.`)) return;
    setSaving(true);
    setError(null);
    const { error: e1 } = await supabase.from("room_assignments").update({ assignment_date: left[0] }).eq("id", a.id);
    if (e1) {
      setSaving(false);
      setError(roomError(e1, describeError));
      return;
    }
    if (left.length > 1) {
      const { error: e2 } = await supabase.from("room_assignments").insert(
        left.slice(1).map((d) => ({
          room_booking_id: a.room_booking_id,
          slot_number: a.slot_number,
          assignment_date: d,
          headcount: a.headcount,
          party_id: a.party_id,
          guest_id: a.guest_id,
          ...(a.reserved_for ? { reserved_for: a.reserved_for } : {}),
          room_label: a.room_label,
          notes: a.notes,
        }))
      );
      if (e2) setError(`Freed ${weekdayNight(n)}, but couldn't keep every other night: ${roomError(e2, describeError)}`);
    }
    setSaving(false);
    await onChanged();
  }

  return (
    <Modal open={open} onClose={onClose} title={`${hotel?.name || "Hotel"} — room ${slot}`} icon={DoorOpen} maxWidth={720}>
      {error && (
        <div role="alert" className="room-dialog-error">
          {error}
        </div>
      )}
      <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0 }}>
        {describeNights(nights)} · {cap} bed{cap === 1 ? "" : "s"}. A room with beds to spare can be shared — put a second party or a
        guest on their own in it.
      </p>

      {/* The room, night by night */}
      <div className="room-night-list">
        {nights.map((n) => {
          const here = rowsIn(occ, booking.id, slot, n);
          const taken = bedsTaken(occ, booking.id, slot, n, headcountOf);
          return (
            <div key={n} className={"room-night-row" + (n === focusNight ? " focus" : "")}>
              <div style={{ fontWeight: 600, fontSize: 12.5, minWidth: 104 }}>{weekdayNight(n)}</div>
              <span className="room-fill-badge" data-state={taken >= cap ? "full" : taken > 0 ? "part" : "empty"}>
                {taken}/{cap}
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, flex: 1, minWidth: 0 }}>
                {here.length === 0 ? (
                  <span style={{ fontSize: 12.5, color: "var(--color-text-faint)" }}>empty</span>
                ) : (
                  here.map((a) => (
                    <span key={a.id} className="room-occupant">
                      <OccupantIcon a={a} /> {occupantName(a)} · {Math.max(1, headcountOf(a))}
                      {canEdit && (
                        <button
                          type="button"
                          className="room-occupant-x"
                          onClick={() => freeNight(a, n)}
                          disabled={saving}
                          aria-label={`Free ${occupantName(a)}'s bed on ${weekdayNight(n)}`}
                          title={a.assignment_date ? "Free this night" : "Free this night only — keeps the other nights"}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {rows.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text-muted)", marginBottom: 6 }}>In this room</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {rows.map((a) => {
              const wa = whatsAppUrlFor(a);
              return (
                <div key={a.id} className="room-occupant-row">
                  <OccupantIcon a={a} size={13} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{occupantName(a)}</div>
                    <div style={{ fontSize: 11.5, color: "var(--color-text-faint)" }}>
                      {Math.max(1, headcountOf(a))} bed{Math.max(1, headcountOf(a)) === 1 ? "" : "s"} ·{" "}
                      {a.assignment_date ? describeNights([a.assignment_date]) : `whole stay, ${describeNights(nights)}`}
                      {a.notes ? ` · ${a.notes}` : ""}
                    </div>
                  </div>
                  {wa && (
                    <a
                      href={wa}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-anim"
                      style={{ ...btnGhost, padding: "4px 8px", fontSize: 12, color: "var(--color-success-fg)", borderColor: "var(--color-success-fg)" }}
                      title="Share room details on WhatsApp"
                    >
                      <MessageCircle size={12} /> WhatsApp
                    </a>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      className="btn-anim"
                      style={{ ...btnGhost, padding: "4px 8px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                      onClick={() => removeRow(a)}
                      disabled={saving}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {canEdit && (
        <div className="room-add">
          <div style={{ fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <UserPlus size={14} aria-hidden /> Put someone in this room
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <label style={{ position: "relative", flex: "1 1 160px" }}>
              <span className="sr-only">Search people</span>
              <Search size={13} aria-hidden style={{ position: "absolute", left: 9, top: 11, color: "var(--color-text-faint)" }} />
              <input
                style={{ ...input, width: "100%", paddingLeft: 28, fontSize: 13 }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search party or guest…"
              />
            </label>
            <label style={{ flex: "2 1 240px" }}>
              <span className="sr-only">Who</span>
              <select style={{ ...input, width: "100%", fontSize: 13 }} value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">— choose who —</option>
                {groups.map((g) => {
                  const inGroup = visible.filter((o) => o.group === g);
                  if (inGroup.length === 0) return null;
                  return (
                    <optgroup key={g} label={g}>
                      {inGroup.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label} — {o.detail}
                          {optionNote(o)}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </label>
          </div>

          <fieldset className="room-scope">
            <legend className="sr-only">For which nights</legend>
            {focusNight && (
              <label className={"chip-toggle" + (scope === "night" ? " active" : "")}>
                <input type="radio" name="room-scope" className="sr-only" checked={scope === "night"} onChange={() => setScope("night")} />
                Only {weekdayNight(focusNight)}
              </label>
            )}
            <label className={"chip-toggle" + (scope === "booking" ? " active" : "")}>
              <input type="radio" name="room-scope" className="sr-only" checked={scope === "booking"} onChange={() => setScope("booking")} />
              Whole booking · {describeNights(nights)}
            </label>
            {nights.length > 1 && (
              <label className={"chip-toggle" + (scope === "pick" ? " active" : "")}>
                <input type="radio" name="room-scope" className="sr-only" checked={scope === "pick"} onChange={() => setScope("pick")} />
                Choose nights
              </label>
            )}
          </fieldset>
          {scope === "pick" && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
              {nights.map((n) => (
                <label key={n} style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <input
                    type="checkbox"
                    className="checkbox-input"
                    checked={picked.includes(n)}
                    onChange={() => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]))}
                  />
                  {weekdayNight(n)}
                </label>
              ))}
            </div>
          )}

          <label style={{ display: "block", marginTop: 10 }}>
            <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Note for the hotel (optional — it appears on their arrivals list)</span>
            <input style={{ ...input, width: "100%", fontSize: 13, marginTop: 4 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Early check-in, extra mattress…" />
          </label>

          {plan && (
            <div className="room-plan" role="status" aria-live="polite">
              {plan.rows.length === 0 ? (
                plan.alreadyHoused.length === targetNights.length && targetNights.length > 0 ? (
                  <>Already has a bed on {describeNights(targetNights)} — nothing to add. Pick other nights, or free their other room first.</>
                ) : targetNights.length === 0 ? (
                  <>Pick at least one night.</>
                ) : (
                  <>No free bed in this room on {describeNights(Object.keys(plan.short))}{ref?.kind === "reserved" ? "" : ", and no empty room to spill into"}.</>
                )
              ) : (
                <>
                  {!plan.rows.some((r) => r.slot === slot) && <>Room {slot} has no free bed then. </>}
                  Will add:{" "}
                  {plan.rows
                    .map((r) => `room ${r.slot} · ${r.night ? describeNights([r.night]) : "whole stay"} · ${r.people} bed${r.people === 1 ? "" : "s"}`)
                    .join("; ")}
                  .
                  {plan.alreadyHoused.length > 0 && <> Skipping {describeNights(plan.alreadyHoused)} — already has a bed then.</>}
                  {Object.keys(plan.short).length > 0 && (
                    <> Still short on {describeNights(Object.keys(plan.short))} — no room left with beds free.</>
                  )}
                </>
              )}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
            <button type="button" className="btn-anim" style={btn} disabled={!plan || plan.rows.length === 0 || saving} onClick={save}>
              {saving ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />} Save
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// The database's own refusals, said in the deck's words. A database without
// 20261003 still has the one-party-per-room index and no reserved_for column.
function roomError(err: { message: string }, describe: (e: { message: string }) => string): string {
  const m = err.message || "";
  if (/reserved_for|room_assignments_slot_unique|duplicate key/i.test(m)) {
    return "Sharing rooms and holding rooms for the couple need the database update in supabase/migrations/20261003_shared_rooms_by_night.sql. Run it, then try again.";
  }
  return describe(err);
}
