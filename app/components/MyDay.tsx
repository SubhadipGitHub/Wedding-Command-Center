"use client";

import React, { useMemo } from "react";
import { AlertTriangle, ArrowRight, CalendarHeart, Clock, ListTodo, MapPin, PlaneLanding, Shirt, Sun, UserX } from "lucide-react";
import { btn, btnGhost, card } from "../../lib/ui";
import { addDaysISO } from "../../lib/dates";
import { istWallClock } from "../../lib/transport";
import { ROLE_LABELS, canWrite, type EventRole } from "../../lib/eventAccess";
import { dueLabel, dueState, isMine, isOpen, sortTasks } from "../../lib/tasks";
import type { Guest, Task, TimelineEvent } from "../../lib/types";

// The top of the Overview, written for whoever is reading it.
//
// Everybody gets today's rituals (or the next one) and their own work. The
// owner and admins also see the team's slippage — overdue and unclaimed
// tasks — because chasing it is their job. A coordinator gets the run of the
// day: times, venues, dress codes and who is arriving. Nothing here shows
// money, so it reads the same for a coordinator as for anyone else.

function minutesUntil(date: string, time: string | null, now: Date): number | null {
  if (!time) return null;
  const at = new Date(`${date}T${time.slice(0, 5)}:00+05:30`).getTime();
  return Math.round((at - now.getTime()) / 60000);
}

function untilLabel(mins: number): string {
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `in ${h} h ${m} min` : `in ${h} h`;
}

export default function MyDay({
  role,
  userId,
  tasks,
  ceremonies,
  guests,
  onGoToTasks,
  onOpenWizard,
  traditionsChosen,
}: {
  role: EventRole | null;
  userId: string | null;
  tasks: Task[];
  ceremonies: TimelineEvent[];
  guests: Guest[];
  onGoToTasks: (view?: "mine" | "ritual" | "overdue") => void;
  onOpenWizard: () => void;
  /** The wedding has picked traditions but nothing has been set up from them. */
  traditionsChosen: boolean;
}) {
  const now = new Date();
  const today = istWallClock(now).date;
  const lead = role === "owner" || role === "admin";

  const todays = useMemo(
    () =>
      ceremonies
        .filter((c) => c.event_date === today)
        .sort((a, b) => (a.start_time || "99").localeCompare(b.start_time || "99")),
    [ceremonies, today]
  );
  const next = useMemo(
    () =>
      ceremonies
        .filter((c) => c.event_date && c.event_date > today)
        .sort((a, b) => (a.event_date || "").localeCompare(b.event_date || "") || (a.start_time || "").localeCompare(b.start_time || ""))[0],
    [ceremonies, today]
  );

  const open = tasks.filter(isOpen);
  const mine = sortTasks(open.filter((t) => isMine(t, userId, role)));
  const mineNow = mine.filter((t) => {
    const s = dueState(t, now);
    return s === "overdue" || s === "today";
  });
  const teamOverdue = open.filter((t) => dueState(t, now) === "overdue").length;
  const unclaimed = open.filter((t) => !t.assignee_id && !t.assignee_role).length;
  const arriving = guests.filter((g) => g.rsvp_status === "confirmed" && g.arrival_date === today);
  const arrivingPeople = arriving.reduce((n, g) => n + (g.rsvp_attending_count ?? g.invited_count ?? 1), 0);
  const tomorrow = addDaysISO(today, 1);
  const arrivingTomorrow = guests.filter((g) => g.rsvp_status === "confirmed" && g.arrival_date === tomorrow).length;

  const dateLine = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

  if (tasks.length === 0 && canWrite(role)) {
    return (
      <div style={{ ...card, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }} className="myday myday-setup">
        <CalendarHeart size={28} color="var(--color-primary)" aria-hidden />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 700, fontFamily: "var(--font-heading)", fontSize: 16 }}>
            {traditionsChosen ? "Your traditions are picked: lay out the rituals" : "Plan the rituals and who does what"}
          </div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 3 }}>
            Pick your traditions and the deck adds each ritual around the wedding day, with the work it needs, due dates and reminders.
          </div>
        </div>
        <button type="button" className="btn-anim" style={btn} onClick={onOpenWizard}>
          <CalendarHeart size={14} /> Set up rituals
        </button>
      </div>
    );
  }

  return (
    <div style={card} className="myday">
      <div className="myday-head">
        <Sun size={17} color="var(--color-primary)" aria-hidden />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="myday-title">Your day</div>
          <div className="myday-sub">
            {dateLine}
            {role ? ` · ${ROLE_LABELS[role]}` : ""}
          </div>
        </div>
        <button type="button" className="btn-anim" style={btnGhost} onClick={() => onGoToTasks("mine")}>
          <ListTodo size={14} /> My tasks{mine.length ? ` · ${mine.length}` : ""}
        </button>
      </div>

      <div className="myday-grid">
        {/* Rituals */}
        <div className="myday-block">
          <div className="myday-label">
            <CalendarHeart size={13} aria-hidden /> {todays.length ? "Today" : "Next up"}
          </div>
          {todays.length === 0 && !next && <div className="myday-empty">No rituals dated yet.</div>}
          {todays.length === 0 && next && (
            <div className="myday-ritual">
              <div className="myday-ritual-name">{next.name}</div>
              <div className="myday-ritual-meta">
                {new Date(`${next.event_date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                {next.start_time ? ` · ${next.start_time.slice(0, 5)}` : ""}
                {next.venue_name ? ` · ${next.venue_name}` : ""}
              </div>
            </div>
          )}
          {todays.map((c) => {
            const mins = minutesUntil(today, c.start_time, now);
            const live = mins !== null && mins <= 0;
            return (
              <div key={c.event_id} className={"myday-ritual" + (live ? " is-live" : "")}>
                <div className="myday-ritual-name">
                  {c.start_time && <span className="myday-time">{c.start_time.slice(0, 5)}</span>} {c.name}
                  {mins !== null && mins > 0 && mins <= 180 && <span className="myday-soon">{untilLabel(mins)}</span>}
                </div>
                <div className="myday-ritual-meta">
                  {c.venue_name && (
                    <span>
                      <MapPin size={11} aria-hidden />{" "}
                      {c.venue_map_url ? (
                        <a href={c.venue_map_url} target="_blank" rel="noreferrer">
                          {c.venue_name}
                        </a>
                      ) : (
                        c.venue_name
                      )}
                    </span>
                  )}
                  {c.dress_code && (
                    <span>
                      <Shirt size={11} aria-hidden /> {c.dress_code}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* My work */}
        <div className="myday-block">
          <div className="myday-label">
            <Clock size={13} aria-hidden /> Yours, due now
          </div>
          {mineNow.length === 0 ? (
            <div className="myday-empty">
              {mine.length ? `Nothing due today. Next: ${mine[0].title} (${dueLabel(mine[0], now)}).` : "Nothing on your list."}
            </div>
          ) : (
            <ul className="myday-tasks">
              {mineNow.slice(0, 5).map((t) => (
                <li key={t.id}>
                  <span className={"task-due is-" + dueState(t, now)}>{dueLabel(t, now)}</span> {t.title}
                </li>
              ))}
              {mineNow.length > 5 && (
                <li>
                  <button type="button" className="link-button" onClick={() => onGoToTasks("mine")}>
                    and {mineNow.length - 5} more <ArrowRight size={11} />
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>

        {/* The team (lead) or arrivals (everyone else) */}
        {lead ? (
          <div className="myday-block">
            <div className="myday-label">
              <AlertTriangle size={13} aria-hidden /> The team
            </div>
            <button type="button" className="myday-stat" onClick={() => onGoToTasks("overdue")} disabled={teamOverdue === 0}>
              <span className={teamOverdue ? "is-danger" : undefined}>{teamOverdue}</span> overdue
            </button>
            <button type="button" className="myday-stat" onClick={() => onGoToTasks("ritual")} disabled={unclaimed === 0}>
              <UserX size={12} aria-hidden /> <span>{unclaimed}</span> nobody's taken
            </button>
            <div className="myday-stat is-static">
              <PlaneLanding size={12} aria-hidden /> <span>{arrivingPeople}</span> arriving today
              {arrivingTomorrow ? ` · ${arrivingTomorrow} tomorrow` : ""}
            </div>
          </div>
        ) : (
          <div className="myday-block">
            <div className="myday-label">
              <PlaneLanding size={13} aria-hidden /> Arriving today
            </div>
            {arriving.length === 0 ? (
              <div className="myday-empty">Nobody due today{arrivingTomorrow ? ` · ${arrivingTomorrow} tomorrow` : ""}.</div>
            ) : (
              <ul className="myday-tasks">
                {arriving.slice(0, 6).map((g) => (
                  <li key={g.id}>
                    {g.name}
                    <span style={{ color: "var(--color-text-faint)" }}> · {g.rsvp_attending_count ?? g.invited_count ?? 1}</span>
                  </li>
                ))}
                {arriving.length > 6 && <li style={{ color: "var(--color-text-faint)" }}>and {arriving.length - 6} more</li>}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
