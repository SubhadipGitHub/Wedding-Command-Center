"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BedDouble,
  CalendarRange,
  Car,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock3,
  DoorClosed,
  HelpCircle,
  Hourglass,
  Info,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  MailCheck,
  Moon,
  Percent,
  Send,
  Store,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
  ListPlus,
} from "lucide-react";
import { KpiGroup, KpiGroups, SectionHeader, Tile } from "./ui";
import { btnGhost, card, td, th } from "../../lib/ui";
import { derivePaymentStatus, formatINR, paymentBg, paymentFg } from "../../lib/format";
import { VENDOR_CATEGORY_ICONS, VENDOR_CATEGORY_LABELS } from "../../lib/vendors";
import { invitationsWord, type GuestFocus, type GuestTotals } from "../../lib/guests";
import type { MoneyFocus } from "../../lib/vendorMoney";
import { niceTicks } from "../../lib/insights";
import type {
  CeremonyRow,
  DeckTab,
  Insight,
  InsightTarget,
  MoneyDerived,
  NightDemand,
  Readiness,
  Velocity,
  VelocityTooEarly,
  VelocityTrend,
} from "../../lib/insights";
import type { AlertRide } from "./useDeckAlerts";

// The page you open first.
//
// Everything here is read-only and derived: no query of its own, no write.
// What makes it a command centre rather than a wall of numbers is that every
// figure is a way into the list it counts — a tile that says five people have
// no bed hands you the five rows — and that the suggestions card says what to
// do rather than leaving you to infer it from four tables.

type Props = {
  /** Counts over the whole guest list, never a ceremony slice. */
  totals: GuestTotals;
  payments: { totalCost: number; totalPaid: number; remaining: number; byCategory: Record<string, { cost: number; paid: number }> };
  money: MoneyDerived;
  rooms: { roomsBooked: number; unassigned: number; bookings: number };
  nights: NightDemand[];
  nightsBooked: number;
  weddingWindow: string[];
  ceremonies: CeremonyRow[];
  velocity: Velocity;
  insights: Insight[];
  readiness: Readiness;
  /** `over` once the last ceremony is behind us: the tile then opens the Recap. */
  countdown: { label: string; daysToGo: number | null; start: string; over?: boolean } | null;
  unknownAccommodationConfirmed: number;
  /** Null when the rides table could not be read — not the same as none. */
  rides: AlertRide[] | null;
  roomUnit: "beds" | "rooms";
  onRoomUnitChange: (unit: "beds" | "rooms") => void;
  onGoToTab: (tab: DeckTab) => void;
  onFocusGuests: (focus: GuestFocus) => void;
  /** Open Vendors narrowed to one of its Money tiles. */
  onFocusMoney: (focus: MoneyFocus) => void;
  onScopeCeremony: (eventId: string) => void;
  /** False for a coordinator: the money band and the payments table go. */
  showMoney?: boolean;
  /** Turn a suggestion into a task on the list. Absent for read-only members. */
  onMakeTask?: (insight: Insight) => void;
};

const SEVERITY_STYLE: Record<Insight["severity"], { color: string; label: string }> = {
  critical: { color: "var(--color-danger-fg)", label: "Needs you now" },
  warning: { color: "var(--color-warning-fg)", label: "Worth sorting" },
  info: { color: "var(--color-text-muted)", label: "Worth knowing" },
};

// How many suggestions are shown before the rest fold away. A project on its
// first day legitimately fails most checks at once, and a wall of red says
// less than the worst eight do.
const INSIGHTS_SHOWN = 8;

export default function OverviewTab({
  totals,
  payments,
  money,
  rooms,
  nights,
  nightsBooked,
  weddingWindow,
  ceremonies,
  velocity,
  insights,
  readiness,
  countdown,
  unknownAccommodationConfirmed,
  rides,
  roomUnit,
  onRoomUnitChange,
  onGoToTab,
  onFocusGuests,
  onFocusMoney,
  onScopeCeremony,
  showMoney = true,
  onMakeTask,
}: Props) {
  const [showAllInsights, setShowAllInsights] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement | null>(null);

  const open = useMemo(() => insights.filter((i) => i.applicable && i.open), [insights]);
  const shown = showAllInsights ? open : open.slice(0, INSIGHTS_SHOWN);
  const roomsMode = roomUnit === "rooms";
  // Both readings on every accommodation tile, so switching the unit only
  // decides which one is big.
  const unitSub = (seats: number, invitations: string) =>
    roomsMode ? `${seats} ${seats === 1 ? "person" : "people"} · ${invitations}` : invitations;

  function go(target: InsightTarget) {
    if (target.kind === "tab") onGoToTab(target.tab);
    else if (target.kind === "guests") onFocusGuests(target.focus);
    else if (target.kind === "money") onFocusMoney(target.focus);
    else onScopeCeremony(target.eventId);
  }

  const datedCeremonies = ceremonies.filter((c) => !!c.date).length;

  return (
    <div key="overview" className="fade-slide-up">
      <KpiGroups>
      {/* ---- invitations: the same tiles as the Guests tab, deliberately ---- */}
      <KpiGroup
        icon={MailCheck}
        title="Invitations"
        note="People, not rows — one invitation can stand for a whole family, and rooms and plates are sized from that number. The whole wedding, whatever the Guests tab is filtered to."
      >
        <Tile
          icon={Users}
          label="Total invited"
          value={totals.totalInvited}
          sub={`across ${invitationsWord(totals.count)}`}
          title="Everyone on the list, whatever they've replied."
          onClick={() => onGoToTab("guests")}
        />
        <Tile
          icon={Send}
          label="Not sent"
          value={totals.byStatus.draft.seats}
          sub={invitationsWord(totals.byStatus.draft.guests)}
          tone="muted"
          onClick={() => onFocusGuests("draft")}
          title="Still draft: nobody has been handed their link yet. Sending it on WhatsApp is what ends that."
        />
        <Tile
          icon={Hourglass}
          label="Awaiting reply"
          value={totals.byStatus.pending.seats}
          sub={invitationsWord(totals.byStatus.pending.guests)}
          tone="warning"
          onClick={() => onFocusGuests("pending")}
          title="Their link has gone out and they haven't answered. These are the people to chase."
        />
        <Tile
          icon={CheckCircle2}
          label="Confirmed"
          value={totals.byStatus.confirmed.seats}
          sub={
            totals.confirmedAttending !== totals.byStatus.confirmed.seats
              ? `${totals.confirmedAttending} actually coming`
              : invitationsWord(totals.byStatus.confirmed.guests)
          }
          tone="success"
          onClick={() => onFocusGuests("confirmed")}
          title="Seats set aside for the guests who said yes. Where they replied with fewer people than we set aside, the smaller number is underneath — rooms and plates are still sized from the larger one."
        />
        <Tile
          icon={XCircle}
          label="Declined"
          value={totals.byStatus.declined.seats}
          sub={invitationsWord(totals.byStatus.declined.guests)}
          tone="muted"
          onClick={() => onFocusGuests("declined")}
          title="Said no. Their seats are free again — worth a look before booking another room."
        />
      </KpiGroup>

      {/* ---- accommodation ---- */}
      <KpiGroup
        icon={BedDouble}
        title="Accommodation"
        note={
          roomsMode
            ? `Out of the ${totals.confirmedSeats} confirmed, at ${totals.room.capacity} to a room. A party never shares with another party, so each is rounded up on its own.`
            : `Out of the ${totals.confirmedSeats} confirmed. A bed held for someone who hasn't replied is a guess, so nothing below counts them.`
        }
        action={
          <div className="view-toggle">
            <button
              type="button"
              className={"view-toggle-btn" + (roomUnit === "beds" ? " active" : "")}
              onClick={() => onRoomUnitChange("beds")}
            >
              <Users size={13} /> Beds
            </button>
            <button
              type="button"
              className={"view-toggle-btn" + (roomsMode ? " active" : "")}
              onClick={() => onRoomUnitChange("rooms")}
            >
              <DoorClosed size={13} /> Rooms
            </button>
          </div>
        }
      >
        <Tile
          icon={roomsMode ? DoorClosed : BedDouble}
          label={roomsMode ? "Rooms needed" : "Beds needed"}
          value={roomsMode ? totals.room.roomsNeeded : totals.room.seatsNeeded}
          sub={unitSub(totals.room.seatsNeeded, invitationsWord(totals.room.guestsNeeded))}
          onClick={() => onFocusGuests("room-needed")}
          title="Confirmed guests who asked for a room — everyone who needs housing, whether or not they have it yet."
        />
        <Tile
          icon={CheckCircle2}
          label={roomsMode ? "Rooms in use" : "Beds assigned"}
          value={roomsMode ? totals.room.roomsPlaced : totals.room.seatsPlaced}
          sub={`${totals.room.guestsPlaced} of ${totals.room.guestsNeeded} sorted`}
          tone="success"
          onClick={() => onFocusGuests("room-placed")}
          title="Already placed in a room, counted party by party."
        />
        <Tile
          icon={AlertTriangle}
          label={roomsMode ? "Rooms still to find" : "Awaiting a room"}
          value={roomsMode ? totals.room.roomsPending : totals.room.seatsPending}
          sub={unitSub(totals.room.seatsPending, invitationsWord(totals.room.guestsPending))}
          tone={totals.room.guestsPending > 0 ? "danger" : "success"}
          onClick={() => onFocusGuests("room-pending")}
          title="Confirmed, asked for a room, and still without one. This is the queue."
        />
        <Tile
          icon={HelpCircle}
          label="Stay not answered"
          value={roomsMode ? totals.room.roomsUnknown : totals.room.seatsUnknown}
          sub={unitSub(totals.room.seatsUnknown, invitationsWord(totals.room.guestsUnknown))}
          tone="warning"
          onClick={() => onFocusGuests("room-unknown")}
          title="Confirmed and travelling in, but the accommodation question is still blank. Neither demand nor not — they're in none of the counts above."
        />
        <Tile
          icon={TrendingUp}
          label="If the rest say yes"
          value={roomsMode ? totals.room.roomsForecast : totals.room.seatsForecast}
          sub={unitSub(totals.room.seatsForecast, invitationsWord(totals.room.guestsForecast))}
          tone="muted"
          onClick={() => onFocusGuests("room-forecast")}
          title="Rooms asked for by people who haven't replied — the demand that lands if every outstanding invitation comes back a yes."
        />
      </KpiGroup>

      {/* ---- money ---- */}
      {showMoney && (
      <KpiGroup
        icon={IndianRupee}
        title="Money"
        note="Vendors, plus miscellaneous expenses not tied to a vendor. A room booking inherits its cost from the vendor it's linked to, and an expense tied to a vendor is part of that vendor, so nothing is counted twice. A transport vendor with no total of its own is costed from its cars on the Transport tab."
        footer={
          money.perHead !== null || money.perRoomNight !== null ? (
            <>
              {money.perHead !== null && <>{formatINR(money.perHead)} per confirmed head</>}
              {money.perHead !== null && money.perRoomNight !== null && " · "}
              {money.perRoomNight !== null && (
                <>
                  {formatINR(money.perRoomNight)} per room-night across {money.roomNights} booked
                </>
              )}
            </>
          ) : undefined
        }
      >
        {/* Each opens Vendors already narrowed to what it counts. */}
        <Tile
          icon={IndianRupee}
          label="Total cost"
          value={formatINR(payments.totalCost)}
          onClick={() => onFocusMoney("priced")}
          title="Click to list every vendor and expense with a cost."
        />
        <Tile
          icon={Wallet}
          label="Paid so far"
          value={formatINR(payments.totalPaid)}
          tone="success"
          onClick={() => onFocusMoney("paid")}
          title="Click to list what has something paid."
        />
        <Tile
          icon={AlertTriangle}
          label="Left to pay"
          value={formatINR(Math.max(payments.remaining, 0))}
          tone={payments.remaining > 0 ? "warning" : "success"}
          onClick={() => onFocusMoney("due")}
          title="Click to list the vendors and expenses with a balance still owed."
        />
        <Tile
          icon={Percent}
          label="Paid"
          value={money.paidShare === null ? "—" : `${Math.round(money.paidShare * 100)}%`}
          sub={money.paidShare === null ? "no costs entered yet" : undefined}
          tone="muted"
          title="Of the total entered — which is only as complete as the vendor list."
        />
      </KpiGroup>
      )}

      {/* ---- readiness ---- */}
      <KpiGroup
        icon={ClipboardCheck}
        title="Readiness"
        note="How much of the plan is actually filled in, weighed so a night short of rooms counts for more than a missing start time. Checks that can't be judged yet are left out."
      >
        <Tile
          icon={Clock3}
          label="Days to go"
          value={countdown ? (countdown.daysToGo ?? countdown.label) : "—"}
          sub={countdown ? (countdown.over ? "see the recap" : undefined) : "no ceremony has a date yet"}
          tone={countdown?.daysToGo !== null && (countdown?.daysToGo ?? 99) <= 30 ? "warning" : "brand"}
          onClick={() => onGoToTab(countdown?.over ? "recap" : "events")}
        />
        <Tile
          icon={ClipboardCheck}
          label="Plan complete"
          value={readiness.score === null ? "—" : `${readiness.score}%`}
          sub={
            readiness.score === null
              ? "not enough set up to judge"
              : `${readiness.open} of ${readiness.checked} checks open`
          }
          tone={
            readiness.score === null
              ? "muted"
              : readiness.score >= 90
                ? "success"
                : readiness.score >= 60
                  ? "warning"
                  : "danger"
          }
          onClick={() => suggestionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          title="Click to jump to what's open."
        />
        <Tile
          icon={CalendarRange}
          label="Ceremonies dated"
          value={`${datedCeremonies} of ${ceremonies.length}`}
          sub={weddingWindow.length > 0 ? `${weddingWindow.length}-day window` : "no window yet"}
          tone={ceremonies.length === 0 ? "muted" : datedCeremonies === ceremonies.length ? "success" : "warning"}
          onClick={() => onGoToTab("events")}
        />
        <Tile
          icon={Moon}
          label="Nights booked"
          value={nightsBooked}
          sub={`${rooms.roomsBooked} rooms across ${rooms.bookings} ${rooms.bookings === 1 ? "booking" : "bookings"}`}
          onClick={() => onGoToTab("rooms")}
        />
      </KpiGroup>

      {/* ---- transport: only where the rides table could be read at all ---- */}
      {rides && <TransportBand rides={rides} onGoToTab={onGoToTab} />}
      </KpiGroups>

      {/* ---- what needs you ---- */}
      <div ref={suggestionsRef} style={{ ...card, marginBottom: 20 }}>
        <SectionHeader
          icon={ClipboardCheck}
          title="What needs you"
          help="Worked out from what's on the list right now, worst first. Nothing here changes anything on its own — each one takes you to the list that answers it."
        />
        {open.length === 0 ? (
          <p
            style={{
              margin: "14px 0 0",
              fontSize: 13,
              color: "var(--color-success-fg)",
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
            }}
          >
            <CheckCircle2 size={15} style={{ marginTop: 1, flexShrink: 0 }} />
            {readiness.checked === 0
              ? "Nothing to check yet — add the ceremonies and the guest list and this fills in."
              : `Nothing needs you right now. All ${readiness.checked} checks pass.`}
          </p>
        ) : (
          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 2 }}>
            {shown.map((i) => (
              <InsightRow key={i.id} insight={i} onAct={go} onMakeTask={onMakeTask} />
            ))}
            {open.length > INSIGHTS_SHOWN && (
              <button
                type="button"
                className="btn-anim"
                style={{ ...btnGhost, alignSelf: "flex-start", marginTop: 8, fontSize: 12.5, padding: "5px 12px" }}
                onClick={() => setShowAllInsights((v) => !v)}
              >
                {showAllInsights ? "Show the worst 8" : `Show all ${open.length}`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ---- demand vs supply, by night ---- */}
      {nights.length === 0 ? (
        <div style={{ ...card, marginBottom: 20 }}>
          <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
            <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
            No event dates set yet in the Events tab — nothing to compute demand against.
          </p>
        </div>
      ) : (
        <div style={{ ...card, marginBottom: 20 }}>
          <SectionHeader
            icon={LayoutDashboard}
            title="Demand vs supply, by night"
            help={`Demand = confirmed guests marked "accommodation needed" whose invited events span that night (earliest to latest invited event, inclusive), turned into whole rooms at ${totals.room.capacity} to a room — each party rounded up on its own, because a party never shares with another party. Supply = rooms booked that night across every booking whose range covers it. The gap compares rooms with rooms.`}
          />
          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 700 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>Date</th>
                  <th style={th}>Events</th>
                  <th style={th}>Supply (rooms)</th>
                  <th style={th}>Demand (rooms)</th>
                  <th style={th}>Gap</th>
                  <th style={th}>Parties</th>
                  <th style={th}>People</th>
                </tr>
              </thead>
              <tbody>
                {nights.map((d) => (
                  <tr key={d.date} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{d.date}</td>
                    <td style={td}>{d.eventsToday.join(", ") || "—"}</td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{d.supply}</td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{d.demandRooms}</td>
                    <td style={td}>
                      <span
                        className="status-pill"
                        style={{
                          background: d.gap >= 0 ? "var(--color-success-bg)" : "var(--color-danger-bg)",
                          color: d.gap >= 0 ? "var(--color-success-fg)" : "var(--color-danger-fg)",
                        }}
                      >
                        {d.gap >= 0 ? `+${d.gap} spare` : `${Math.abs(d.gap)} short`}
                      </span>
                    </td>
                    <td style={{ ...td, color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums" }}>{d.demandParties}</td>
                    <td style={{ ...td, color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums" }}>{d.demandHeadcount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {unknownAccommodationConfirmed > 0 && (
            <p style={{ fontSize: 12, color: "var(--color-warning-fg)", marginTop: 12, marginBottom: 0, display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Info size={13} style={{ marginTop: 1, flexShrink: 0 }} />
              {unknownAccommodationConfirmed} confirmed guest(s) haven't had their accommodation preference set yet — not
              counted in demand above until you mark it in the Guests tab.
            </p>
          )}
        </div>
      )}

      {/* ---- per ceremony ---- */}
      {ceremonies.length > 0 && (
        <div style={{ ...card, marginBottom: 20 }}>
          <SectionHeader
            icon={CalendarRange}
            title="Ceremony by ceremony"
            help="Attendance at each ceremony, in people — confirmed, awaiting, not sent and declined add up to that ceremony's invited. A guest invited to three ceremonies counts in all three, so the column down the page is not a slice of the guest list and won't total it. Click a ceremony to open the Guests tab counting only that one."
          />
          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                  <th style={th}>Ceremony</th>
                  <th style={th}>Date</th>
                  <th style={th}>Invited</th>
                  <th style={th}>Confirmed</th>
                  <th style={th}>Awaiting</th>
                  <th style={th}>Not sent</th>
                  <th style={th}>Declined</th>
                  <th style={th}>Rooms</th>
                  <th style={th}>No plate</th>
                </tr>
              </thead>
              <tbody>
                {ceremonies.map((c) => (
                  <tr key={c.eventId} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                    <td style={td}>
                      <button
                        type="button"
                        className="btn-anim"
                        onClick={() => onScopeCeremony(c.eventId)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          font: "inherit",
                          color: "var(--color-primary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        {c.name}
                        <ChevronRight size={13} />
                      </button>
                    </td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>
                      {c.date || <span style={{ color: "var(--color-danger-fg)" }}>not set</span>}
                    </td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>
                      {c.invited}
                      <span style={{ color: "var(--color-text-faint)" }}> · {c.invitations}</span>
                      {c.kids > 0 && (
                        <span style={{ color: "var(--color-text-faint)" }} title="Kids aged 2 and under: recorded, not counted">
                          {" "}
                          · +{c.kids} kid{c.kids === 1 ? "" : "s"}
                        </span>
                      )}
                    </td>
                    <td style={{ ...td, color: "var(--color-success-fg)", fontVariantNumeric: "tabular-nums" }}>{c.confirmed}</td>
                    <td style={{ ...td, color: c.pending > 0 ? "var(--color-warning-fg)" : undefined, fontVariantNumeric: "tabular-nums" }}>
                      {c.pending}
                    </td>
                    <td style={{ ...td, color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums" }}>{c.notSent}</td>
                    <td style={{ ...td, color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums" }}>{c.declined}</td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{c.roomsNeeded}</td>
                    <td style={{ ...td, color: c.platesUnknown > 0 ? "var(--color-warning-fg)" : undefined, fontVariantNumeric: "tabular-nums" }}>
                      {c.platesUnknown}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---- how fast replies are coming in ---- */}
      <VelocityCard velocity={velocity} countdown={countdown} onFocusGuests={onFocusGuests} />

      {/* ---- payments, per category ---- */}
      {showMoney && (
      <div style={card}>
        <SectionHeader
          icon={IndianRupee}
          title="Payments, category by category"
          help="Every cost is tracked on its vendor (Vendors tab) — accommodation, wedding hall, catering, photography, decor, transport, other. Room bookings inherit their cost from the vendor they're linked to, so nothing is counted twice."
        />
        {payments.totalCost === 0 ? (
          <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
            <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
            No costs entered yet — add total cost / amount paid on a vendor in the Vendors tab.
          </p>
        ) : (
          <div className="scroll-x" style={{ marginTop: 14 }}>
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
                {Object.entries(payments.byCategory)
                  .filter(([, v]) => v.cost > 0 || v.paid > 0)
                  .map(([key, v]) => {
                    const label = VENDOR_CATEGORY_LABELS[key] || key;
                    const status = derivePaymentStatus(v.cost, v.paid);
                    const catRemaining = v.cost - v.paid;
                    const CatIcon = VENDOR_CATEGORY_ICONS[key] || Store;
                    return (
                      <tr key={key} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                        <td style={td}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <CatIcon size={14} color="var(--color-primary)" />
                            {label}
                          </span>
                        </td>
                        <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{formatINR(v.cost)}</td>
                        <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{formatINR(v.paid)}</td>
                        <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{formatINR(Math.max(catRemaining, 0))}</td>
                        <td style={td}>
                          <span
                            className="status-pill"
                            style={{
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
      )}
    </div>
  );
}

// ---- one suggestion --------------------------------------------------------

function InsightRow({
  insight,
  onAct,
  onMakeTask,
}: {
  insight: Insight;
  onAct: (t: InsightTarget) => void;
  onMakeTask?: (insight: Insight) => void;
}) {
  const tone = SEVERITY_STYLE[insight.severity];
  const Icon = insight.severity === "critical" ? AlertTriangle : insight.severity === "warning" ? Circle : Info;
  return (
    <div
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        padding: "11px 0",
        borderBottom: "1px solid var(--color-surface-alt)",
      }}
    >
      <Icon size={15} color={tone.color} style={{ marginTop: 2, flexShrink: 0 }} aria-hidden />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--color-text)" }}>
          {insight.title}
          {/* The severity is said in words as well as drawn in colour - a dot
              on its own is not a reading for everyone. */}
          <span style={{ fontWeight: 500, fontSize: 11.5, color: tone.color, marginLeft: 8 }}>{tone.label}</span>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 3, lineHeight: 1.5 }}>{insight.body}</div>
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          {insight.actions.map((a) => (
            <button
              key={a.label}
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "4px 11px", fontSize: 12 }}
              onClick={() => onAct(a.target)}
            >
              {a.label} <ChevronRight size={12} />
            </button>
          ))}
          {onMakeTask && (
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "4px 11px", fontSize: 12 }}
              onClick={() => onMakeTask(insight)}
              title="Put this on the task list, so someone owns it and gets reminded"
            >
              <ListPlus size={12} /> Make a task
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- transport, from the rides the alert poll already fetched -------------

function TransportBand({ rides, onGoToTab }: { rides: AlertRide[]; onGoToTab: (tab: DeckTab) => void }) {
  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      today: rides.filter((r) => (r.scheduled_time || "").slice(0, 10) === today).length,
      undispatched: rides.filter((r) => r.status === "PENDING_DISPATCH" && r.dispatch_mode !== "MANUAL").length,
      unaccepted: rides.filter((r) => r.status === "SCHEDULED" && r.driver_id && !r.accepted_at).length,
      overrides: rides.filter((r) => r.override_status === "PENDING").length,
    };
  }, [rides]);

  return (
      <KpiGroup
        icon={Car}
        title="Transport"
        note="Every cab on this event as of a moment ago. Guests book their own pickup from their invitation and the nearest free driver is assigned automatically — these are the ones that needed a person."
      >
        <Tile icon={Car} label="Trips today" value={stats.today} onClick={() => onGoToTab("transport")} />
        <Tile
          icon={AlertTriangle}
          label="Waiting on a driver"
          value={stats.undispatched}
          tone={stats.undispatched > 0 ? "danger" : "success"}
          onClick={() => onGoToTab("transport")}
          title="Nobody free was found. A request left in the queue is cancelled after 24 hours."
        />
        <Tile
          icon={Hourglass}
          label="Not yet accepted"
          value={stats.unaccepted}
          tone={stats.unaccepted > 0 ? "warning" : "success"}
          onClick={() => onGoToTab("transport")}
          title="A driver holds the trip but hasn't confirmed it."
        />
        <Tile
          icon={KeyRound}
          label="Needs unlocking"
          value={stats.overrides}
          tone={stats.overrides > 0 ? "danger" : "success"}
          onClick={() => onGoToTab("transport")}
          title="A driver can't start or finish where they are — somebody is standing still until this is answered."
        />
      </KpiGroup>
  );
}

// ---- how fast replies are coming in --------------------------------------
//
// A cumulative line, because the question is "will they all be in before we
// have to book the rooms" rather than "how many came in on Tuesday". The
// projection is the same line continued, drawn dashed: one hue, one series,
// and the dash is what says "this half is an assumption". Two colours here
// would be a lie about the data and, checked against the palette, the muted
// grey against the brand red is indistinguishable to a deuteranope in dark
// mode anyway.

const PLOT = { w: 720, h: 220, left: 46, right: 18, top: 16, bottom: 34 };
const INNER_W = PLOT.w - PLOT.left - PLOT.right;
const INNER_H = PLOT.h - PLOT.top - PLOT.bottom;

type CountdownProp = { label: string; daysToGo: number | null; start: string } | null;

function VelocityCard({
  velocity,
  countdown,
  onFocusGuests,
}: {
  velocity: Velocity;
  countdown: CountdownProp;
  onFocusGuests: (focus: GuestFocus) => void;
}) {
  // Two genuinely different renders rather than one with a hole in it: the
  // early case has no chart at all, so it gets no chart machinery.
  return velocity.tooEarly ? (
    <VelocityTooEarlyCard velocity={velocity as VelocityTooEarly} />
  ) : (
    <VelocityChartCard velocity={velocity as VelocityTrend} countdown={countdown} onFocusGuests={onFocusGuests} />
  );
}

function VelocityTooEarlyCard({ velocity }: { velocity: VelocityTooEarly }) {
  return (
    <div style={{ ...card, marginBottom: 20 }}>
      <SectionHeader
        icon={TrendingUp}
        title="How fast replies are coming in"
        help="Replies per day, and what that rate implies for the ones still outstanding."
      />
      <p style={{ margin: "14px 0 0", fontSize: 13, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
        <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
        <span>
          {velocity.replyDays === 0
            ? "No replies yet — this fills in once guests start answering."
            : `Only ${velocity.replyDays} ${velocity.replyDays === 1 ? "day" : "days"} has had a reply on it. Too early to project a rate: a line drawn through three points would look like a forecast and isn't one.`}
          {velocity.outstanding > 0 &&
            ` ${velocity.outstanding} ${velocity.outstanding === 1 ? "invitation is" : "invitations are"} outstanding.`}
        </span>
      </p>
    </div>
  );
}

function VelocityChartCard({
  velocity,
  countdown,
  onFocusGuests,
}: {
  velocity: VelocityTrend;
  countdown: CountdownProp;
  onFocusGuests: (focus: GuestFocus) => void;
}) {
  const [showTable, setShowTable] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { points, rate, outstanding, projected, unlikely, chaseBy } = velocity;
  const lastActual = points[points.length - 1];
  // The projection runs from where the line is now to the wedding, so the
  // x-axis has to make room for it.
  // No outstanding replies means there is nothing to carry the line on to,
  // and a flat dashed line to the wedding would only look like a forecast.
  const projectionDays = outstanding > 0 ? (countdown?.daysToGo ?? 0) : 0;
  const totalSteps = Math.max(points.length - 1 + projectionDays, 1);
  // The axis tops out at the last round gridline, so the line and its
  // projection always sit inside the grid rather than running past it.
  const ticks = niceTicks(Math.max(lastActual.cumulative + projected, 1));
  const yMax = ticks[ticks.length - 1] || 1;

  const x = (step: number) => PLOT.left + (step / totalSteps) * INNER_W;
  const y = (v: number) => PLOT.top + INNER_H - (v / yMax) * INNER_H;

  const actualPath = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.cumulative).toFixed(1)}`).join(" ");
  const projEndStep = points.length - 1 + projectionDays;
  const projPath =
    projectionDays > 0
      ? `M${x(points.length - 1).toFixed(1)},${y(lastActual.cumulative).toFixed(1)} L${x(projEndStep).toFixed(1)},${y(lastActual.cumulative + projected).toFixed(1)}`
      : null;

  function moveCursorFromEvent(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const box = svg.getBoundingClientRect();
    if (box.width === 0) return;
    // Back out of the viewBox scaling rather than assuming 1:1 — the chart is
    // the same SVG at 400px and at 1200px.
    const vbX = ((clientX - box.left) / box.width) * PLOT.w;
    const step = ((vbX - PLOT.left) / INNER_W) * totalSteps;
    const i = Math.round(step);
    setCursor(i >= 0 && i < points.length ? i : null);
  }

  const hovered = cursor !== null ? points[cursor] : null;

  return (
    <div style={{ ...card, marginBottom: 20 }}>
      <SectionHeader
        icon={TrendingUp}
        title="How fast replies are coming in"
        help="Every reply since the first one, added up. The dashed half is the same line carried on at the recent rate — an assumption, not data."
      />

      <div style={{ marginTop: 14 }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${PLOT.w} ${PLOT.h}`}
          width="100%"
          // Scales with the card; the viewBox reserves the x-axis band so the
          // labels can never be cropped by a fixed height.
          style={{ display: "block", height: "auto", maxWidth: "100%", overflow: "visible", touchAction: "pan-y" }}
          role="img"
          tabIndex={0}
          aria-label={`Cumulative RSVP replies: ${lastActual.cumulative} so far over ${points.length} days, at about ${rate.toFixed(1)} a day.`}
          onMouseMove={(e) => moveCursorFromEvent(e.clientX)}
          onMouseLeave={() => setCursor(null)}
          onFocus={() => setCursor(points.length - 1)}
          onBlur={() => setCursor(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              setCursor((c) => {
                const at = c === null ? points.length - 1 : c;
                return Math.min(Math.max(at + (e.key === "ArrowRight" ? 1 : -1), 0), points.length - 1);
              });
            }
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PLOT.left}
                x2={PLOT.left + INNER_W}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-border)"
                strokeWidth={1}
              />
              <text x={PLOT.left - 8} y={y(t) + 4} textAnchor="end" fontSize={10.5} fill="var(--color-text-faint)" style={{ fontVariantNumeric: "tabular-nums" }}>
                {t}
              </text>
            </g>
          ))}

          {/* Where today is, when the projection carries on past it. */}
          {projPath && (
            <line
              x1={x(points.length - 1)}
              x2={x(points.length - 1)}
              y1={PLOT.top}
              y2={PLOT.top + INNER_H}
              stroke="var(--color-border)"
              strokeWidth={1}
            />
          )}

          {projPath && (
            <path d={projPath} fill="none" stroke="var(--color-primary)" strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" opacity={0.65} />
          )}
          <path d={actualPath} fill="none" stroke="var(--color-primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {/* Only the endpoints are labelled. A number on every point is chaos. */}
          <circle cx={x(points.length - 1)} cy={y(lastActual.cumulative)} r={4} fill="var(--color-primary)" stroke="var(--color-surface)" strokeWidth={2} />
          <text
            x={x(points.length - 1) - 8}
            y={y(lastActual.cumulative) - 10}
            textAnchor="end"
            fontSize={11}
            fontWeight={600}
            fill="var(--color-text)"
          >
            {lastActual.cumulative} replied
          </text>
          {projPath && (
            <text
              x={x(projEndStep)}
              y={y(lastActual.cumulative + projected) - 10}
              textAnchor="end"
              fontSize={11}
              fill="var(--color-text-muted)"
            >
              {projected} more projected
            </text>
          )}

          {hovered && (
            <g>
              <line x1={x(cursor!)} x2={x(cursor!)} y1={PLOT.top} y2={PLOT.top + INNER_H} stroke="var(--color-text-faint)" strokeWidth={1} />
              <circle cx={x(cursor!)} cy={y(hovered.cumulative)} r={4.5} fill="var(--color-primary)" stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          )}

          <text x={PLOT.left} y={PLOT.h - 10} fontSize={10.5} fill="var(--color-text-faint)" style={{ fontVariantNumeric: "tabular-nums" }}>
            {points[0].date}
          </text>
          <text x={PLOT.left + INNER_W} y={PLOT.h - 10} textAnchor="end" fontSize={10.5} fill="var(--color-text-faint)" style={{ fontVariantNumeric: "tabular-nums" }}>
            {projPath && countdown ? countdown.start : lastActual.date}
          </text>
        </svg>

        {/* Reading of the hovered day, in text under the chart rather than a
            floating box — it can't be clipped and a keyboard reaches it. */}
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--color-text-muted)", minHeight: 18, fontVariantNumeric: "tabular-nums" }}>
          {hovered
            ? `${hovered.date} — ${hovered.replies} ${hovered.replies === 1 ? "reply" : "replies"} that day, ${hovered.cumulative} in total`
            : "Hover or focus the chart for a day's figures."}
        </p>
      </div>

      <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--color-text-muted)", lineHeight: 1.55 }}>
        About <strong style={{ color: "var(--color-text)" }}>{rate.toFixed(1)} replies a day</strong> over the last fortnight.
        {outstanding > 0 ? (
          <>
            {" "}
            Of the {outstanding} still outstanding, that rate brings in{" "}
            <strong style={{ color: "var(--color-text)" }}>{projected}</strong>
            {countdown?.daysToGo !== null && countdown ? ` before the first ceremony` : ""} —{" "}
            {unlikely > 0 ? (
              <>
                which leaves <strong style={{ color: "var(--color-warning-fg)" }}>{unlikely}</strong> who look like they never
                will{chaseBy ? `, so chase them by ${chaseBy}` : ""}.
              </>
            ) : (
              <>enough for all of them, if the rate holds.</>
            )}
          </>
        ) : (
          " Nothing is outstanding."
        )}
      </p>

      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        {outstanding > 0 && (
          <button
            type="button"
            className="btn-anim"
            style={{ ...btnGhost, padding: "4px 11px", fontSize: 12 }}
            onClick={() => onFocusGuests("pending")}
          >
            <MailCheck size={12} /> Show who hasn't replied
          </button>
        )}
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, padding: "4px 11px", fontSize: 12 }}
          onClick={() => setShowTable((v) => !v)}
        >
          {showTable ? "Hide the numbers" : "Show the numbers"}
        </button>
      </div>

      {/* The chart's table twin. Every value in it is readable without a
          pointer, which the chart alone cannot promise. */}
      {showTable && (
        <div className="scroll-x" style={{ marginTop: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 320 }}>
            <caption style={{ captionSide: "top", textAlign: "left", fontSize: 12, color: "var(--color-text-faint)", paddingBottom: 6 }}>
              Replies per day, and the running total.
            </caption>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid var(--color-border)" }}>
                <th style={th}>Date</th>
                <th style={th}>Replies</th>
                <th style={th}>Running total</th>
              </tr>
            </thead>
            <tbody>
              {points
                .filter((p) => p.replies > 0)
                .map((p) => (
                  <tr key={p.date} className="table-row" style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{p.date}</td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{p.replies}</td>
                    <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{p.cumulative}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
