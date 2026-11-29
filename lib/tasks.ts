// The to-do list behind the rituals: what is due, whose it is, and how a
// tradition's templates turn into this wedding's plan.
//
// Pure functions of the rows, like lib/guests.ts and lib/rooms.ts — no React,
// no Supabase. Dates are read in IST because that is where the wedding is and
// where the reminders (20261018) are computed; a phone set to London must
// still say "due today" on the right day.

import { addDaysISO } from "./dates";
import { istWallClock, istToday } from "./transport";
import type { EventRole } from "./eventAccess";
import type {
  RitualTemplate,
  Task,
  TaskPriority,
  TaskRole,
  TaskTemplate,
  TimelineEvent,
} from "./types";

export const TASK_STATUS_LABELS: Record<Task["status"], string> = {
  todo: "To do",
  doing: "In progress",
  done: "Done",
  skipped: "Skipped",
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export const TASK_CATEGORY_LABELS: Record<string, string> = {
  general: "General",
  priest: "Priest / officiant",
  samagri: "Ritual items",
  venue: "Venue",
  decor: "Decor",
  food: "Food",
  photo: "Photo / video",
  attire: "Attire",
  invites: "Invitations",
  vendors: "Vendors",
  guests: "Guests",
  rooms: "Rooms",
  logistics: "Logistics",
  entertainment: "Entertainment",
  paperwork: "Paperwork",
  payment: "Payments",
  ceremony: "Ceremony",
};

export const isOpen = (t: Pick<Task, "status">) => t.status === "todo" || t.status === "doing";

/** The IST calendar day an instant falls on. */
export function istDay(iso: string): string {
  return istWallClock(new Date(iso)).date;
}

export type DueState = "done" | "overdue" | "today" | "soon" | "later" | "none";

/** Where a task stands against its due date. "soon" is within three days. */
export function dueState(t: Pick<Task, "status" | "due_at">, now: Date = new Date()): DueState {
  if (!isOpen(t)) return "done";
  if (!t.due_at) return "none";
  const due = new Date(t.due_at).getTime();
  if (due < now.getTime()) return "overdue";
  const today = istWallClock(now).date;
  const day = istDay(t.due_at);
  if (day === today) return "today";
  if (day <= addDaysISO(today, 3)) return "soon";
  return "later";
}

/** "Overdue · 2 days", "Today 10:00", "Tomorrow 10:00", "In 5 days", "12 Dec". */
export function dueLabel(t: Pick<Task, "status" | "due_at">, now: Date = new Date()): string {
  if (!t.due_at) return "No date";
  const state = dueState(t, now);
  const { date, time } = istWallClock(new Date(t.due_at));
  const today = istWallClock(now).date;
  if (state === "overdue") {
    const days = Math.floor((now.getTime() - new Date(t.due_at).getTime()) / 86400000);
    return days >= 1 ? `Overdue · ${days} day${days === 1 ? "" : "s"}` : `Overdue · was ${time}`;
  }
  if (date === today) return `Today ${time}`;
  if (date === addDaysISO(today, 1)) return `Tomorrow ${time}`;
  const diff = Math.round((Date.parse(date) - Date.parse(today)) / 86400000);
  if (diff > 0 && diff <= 7) return `In ${diff} days`;
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** The roles a member's own work comes under: an owner also answers for admin work. */
export function rolesCovering(role: EventRole | null | undefined): TaskRole[] {
  switch (role) {
    case "owner":
      return ["owner", "admin"];
    case "admin":
      return ["admin"];
    case "editor":
      return ["editor"];
    case "coordinator":
      return ["coordinator"];
    default:
      return [];
  }
}

/** Given to me by name, or to my role with nobody named. */
export function isMine(t: Pick<Task, "assignee_id" | "assignee_role">, userId: string | null, role: EventRole | null | undefined): boolean {
  if (t.assignee_id) return !!userId && t.assignee_id === userId;
  return !!t.assignee_role && rolesCovering(role).includes(t.assignee_role);
}

/**
 * Whether this member may tick a task off. Editors and up may change any task;
 * a coordinator only work given to them (or to coordinators). Mirrors
 * task_may_tick() in 20261017 — the database is still the gate.
 */
export function canTick(role: EventRole | null | undefined, t: Pick<Task, "assignee_id" | "assignee_role">, userId: string | null): boolean {
  if (role === "owner" || role === "admin" || role === "editor") return true;
  if (role !== "coordinator") return false;
  return (!!userId && t.assignee_id === userId) || (!t.assignee_id && t.assignee_role === "coordinator");
}

/** Open first; then by due date (undated last); then by priority; then title. */
export function sortTasks<T extends Pick<Task, "status" | "due_at" | "priority" | "title">>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const oa = isOpen(a) ? 0 : 1;
    const ob = isOpen(b) ? 0 : 1;
    if (oa !== ob) return oa - ob;
    const da = a.due_at ? Date.parse(a.due_at) : Infinity;
    const db = b.due_at ? Date.parse(b.due_at) : Infinity;
    if (da !== db) return da - db;
    const pa = PRIORITY_RANK[a.priority] ?? 2;
    const pb = PRIORITY_RANK[b.priority] ?? 2;
    if (pa !== pb) return pa - pb;
    return a.title.localeCompare(b.title);
  });
}

export type CeremonyProgress = { done: number; total: number; open: number; overdue: number; next: Task | null };

/** Per ceremony: how much of its work is done, and the next thing due. */
export function progressByCeremony(tasks: Task[], now: Date = new Date()): Record<string, CeremonyProgress> {
  const out: Record<string, CeremonyProgress> = {};
  for (const t of tasks) {
    if (!t.ceremony_id || t.status === "skipped") continue;
    const p = (out[t.ceremony_id] ||= { done: 0, total: 0, open: 0, overdue: 0, next: null });
    p.total++;
    if (t.status === "done") p.done++;
    else {
      p.open++;
      if (dueState(t, now) === "overdue") p.overdue++;
      if (t.due_at && (!p.next || !p.next.due_at || Date.parse(t.due_at) < Date.parse(p.next.due_at))) p.next = t;
    }
  }
  return out;
}

export type TaskGroup = { key: string; label: string; date: string | null; tasks: Task[] };

/**
 * Tasks under their ritual, rituals in date order, then a group for work not
 * tied to one ("Whole wedding"). A ceremony with no tasks is left out.
 */
export function groupByCeremony(tasks: Task[], ceremonies: TimelineEvent[]): TaskGroup[] {
  const byId = new Map(ceremonies.map((c) => [c.event_id, c]));
  const groups = new Map<string, TaskGroup>();
  for (const t of tasks) {
    const c = t.ceremony_id ? byId.get(t.ceremony_id) : undefined;
    const key = c ? c.event_id : "__none__";
    if (!groups.has(key)) groups.set(key, { key, label: c ? c.name : "Whole wedding", date: c?.event_date ?? null, tasks: [] });
    groups.get(key)!.tasks.push(t);
  }
  const list = Array.from(groups.values()).map((g) => ({ ...g, tasks: sortTasks(g.tasks) }));
  return list.sort((a, b) => {
    if (a.key === "__none__") return -1; // the big-ticket bookings come first
    if (b.key === "__none__") return 1;
    return (a.date || "9999").localeCompare(b.date || "9999") || a.label.localeCompare(b.label);
  });
}

// ---- turning templates into a plan (the Set up rituals preview) -------------

export type PlannedRitual = {
  template: RitualTemplate;
  date: string;
  taskCount: number;
  /** Already added to this wedding: applying again leaves it alone. */
  exists: boolean;
};

export type RitualPlan = {
  rituals: PlannedRitual[];
  /** Tasks for the tradition as a whole (book the priest, the cards). */
  weddingWideTasks: number;
};

/**
 * What applying these traditions would add, for the preview. The database
 * does the real work (apply_traditions in 20261017); this only has to agree
 * with it about dates and counts.
 */
export function planRituals(input: {
  traditionIds: string[];
  rituals: RitualTemplate[];
  taskTemplates: TaskTemplate[];
  weddingDate: string;
  existingTemplateIds: ReadonlySet<string>;
  /** Names of ceremonies the wedding already has: one of the same name is
      adopted, not duplicated (apply_traditions, 20261021). Compared
      ignoring case and surrounding spaces. */
  existingNames?: Iterable<string>;
}): RitualPlan {
  const names = new Set(Array.from(input.existingNames || [], (n) => n.trim().toLowerCase()));
  const chosen = new Set(input.traditionIds);
  const tasksPer = new Map<string, number>();
  let weddingWide = 0;
  for (const t of input.taskTemplates) {
    if (!t.active || !chosen.has(t.tradition_id)) continue;
    if (t.ritual_template_id) tasksPer.set(t.ritual_template_id, (tasksPer.get(t.ritual_template_id) || 0) + 1);
    else weddingWide++;
  }
  const rituals = input.rituals
    .filter((r) => r.active && chosen.has(r.tradition_id))
    .sort((a, b) => a.day_offset - b.day_offset || a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((r) => ({
      template: r,
      date: addDaysISO(input.weddingDate, r.day_offset),
      taskCount: tasksPer.get(r.id) || 0,
      exists:
        input.existingTemplateIds.has(r.id) ||
        [r.name, ...(r.aliases || [])].some((n) => names.has(n.trim().toLowerCase())),
    }));
  return { rituals, weddingWideTasks: weddingWide };
}

/** "2 days before", "Wedding day", "1 day after". */
export function describeOffset(days: number): string {
  if (days === 0) return "Wedding day";
  const n = Math.abs(days);
  return `${n} day${n === 1 ? "" : "s"} ${days < 0 ? "before" : "after"}`;
}

/** Today in IST, re-exported so components needn't reach into transport. */
export { istToday };
