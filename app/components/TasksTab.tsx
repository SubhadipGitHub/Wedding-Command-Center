"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CalendarHeart,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Download,
  ListTodo,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../../lib/ui";
import { downloadCSV } from "../../lib/csv";
import { istLocalToIso, isoToIstLocal } from "../../lib/transport";
import { oneOf, useStickyState } from "../../lib/sticky";
import { ROLE_LABELS, canWrite, type EventRole } from "../../lib/eventAccess";
import {
  TASK_CATEGORY_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  canTick,
  dueLabel,
  dueState,
  groupByCeremony,
  isMine,
  isOpen,
  sortTasks,
} from "../../lib/tasks";
import { TASK_PRIORITIES, TASK_ROLES, type ChecklistItem, type Task, type TaskRole, type TimelineEvent, type Vendor } from "../../lib/types";
import { DropdownMenu, Modal, SearchInput, SectionHeader } from "./ui";
import { Field, FormSection } from "./forms";
import { FormError, type ToastOptions, type ToastTone } from "./StateViews";
import type { RunResult } from "./useSync";

/** Send now, or queue for when the network is back (useSync). */
export type Runner = (op: any) => Promise<RunResult>;

const failMsg = (r: RunResult) => ({ message: (r as { message: string }).message });

// The wedding's to-do list: made by the deck from the rituals (Set up
// rituals), by the deck's own automations (a room to find, an advance to pay),
// and by hand. Grouped under the ritual it serves, or by person, or just
// "mine". Ticking a task off offers Undo; a coordinator may tick only what is
// theirs (task_set_status in 20261017), editors and up anything.

/** Who a task can be given to by name: the roles that can open Tasks and tick
    one off (lib/tasks canTick). */
const TASK_ASSIGNABLE: EventRole[] = ["owner", "admin", "editor", "coordinator"];

export type Member = { user_id: string; email: string; display_name: string | null; role: EventRole };

type View = "mine" | "ritual" | "all" | "overdue";
const VIEW_LABELS: Record<View, string> = { mine: "Mine", ritual: "By ritual", all: "Everything", overdue: "Overdue" };

const ROLE_WORD: Record<TaskRole, string> = { owner: "Owner", admin: "Admins", editor: "Editors", coordinator: "Coordinators" };

export function memberName(m: Pick<Member, "display_name" | "email"> | undefined): string {
  if (!m) return "Someone";
  return m.display_name || m.email.split("@")[0];
}

export default function TasksTab({
  eventId,
  tasks,
  ceremonies,
  vendors,
  role,
  userId,
  online,
  canDelete,
  onChanged,
  onToast,
  describeError,
  onOpenWizard,
  focusTaskId,
  initialView,
  run,
  onPatch,
  onAdd,
}: {
  eventId: string;
  tasks: Task[];
  ceremonies: TimelineEvent[];
  vendors: Vendor[];
  role: EventRole | null;
  userId: string | null;
  online: boolean;
  canDelete: (row: { created_by?: string | null }) => boolean;
  onChanged: () => Promise<void>;
  onToast: (msg: string, tone?: ToastTone, options?: ToastOptions) => void;
  describeError: (err: any) => string;
  onOpenWizard: () => void;
  focusTaskId?: string | null;
  /** Arriving from My day: open on this view rather than the remembered one. */
  initialView?: View | null;
  /** Edits go through here so they work offline (queued, synced later). */
  run: Runner;
  /** Show a change on the page's own copy at once (offline, or before reload). */
  onPatch: (id: string, patch: Partial<Task>) => void;
  onAdd: (task: Task) => void;
}) {
  // Ticking, checklists, adding and editing work offline (queued); deleting
  // and taking a task on wait for the network.
  const editor = canWrite(role);
  const [view, setView] = useStickyState<View>(userId ? `wcd.tasks.view.${userId}` : null, "mine", oneOf("mine", "ritual", "all", "overdue"));
  // Runs after the remembered view is restored, so a link from My day wins.
  useEffect(() => {
    if (initialView) setView(initialView);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialView, userId]);
  const [query, setQuery] = useState("");
  const [ceremonyFilter, setCeremonyFilter] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set(focusTaskId ? [focusTaskId] : []));
  const [members, setMembers] = useState<Member[]>([]);
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [quick, setQuick] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Optimistic changes, shown until the next load replaces them.
  const [over, setOver] = useState<Record<string, Partial<Task>>>({});
  useEffect(() => setOver({}), [tasks]);

  useEffect(() => {
    let live = true;
    supabase.rpc("event_members_list", { p_event: eventId }).then(({ data }) => {
      if (live) setMembers(((data as Member[]) || []).map((m) => ({ user_id: m.user_id, email: m.email, display_name: m.display_name, role: m.role })));
    });
    return () => {
      live = false;
    };
  }, [eventId]);

  const memberById = useMemo(() => Object.fromEntries(members.map((m) => [m.user_id, m])), [members]);
  const ceremonyById = useMemo(() => Object.fromEntries(ceremonies.map((c) => [c.event_id, c])), [ceremonies]);
  const vendorById = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v])), [vendors]);

  const merged = useMemo(() => tasks.map((t) => (over[t.id] ? { ...t, ...over[t.id] } : t)), [tasks, over]);

  const now = new Date();
  const counts = useMemo(() => {
    const open = merged.filter(isOpen);
    return {
      mine: open.filter((t) => isMine(t, userId, role)).length,
      overdue: open.filter((t) => dueState(t, now) === "overdue").length,
      open: open.length,
      done: merged.filter((t) => t.status === "done").length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged, userId, role]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return merged.filter((t) => {
      if (!showDone && !isOpen(t) && view !== "all") return false;
      if (view === "mine" && !isMine(t, userId, role)) return false;
      if (view === "overdue" && dueState(t, now) !== "overdue") return false;
      if (ceremonyFilter && (t.ceremony_id || "__none__") !== ceremonyFilter) return false;
      if (q) {
        const hay = [t.title, t.notes, t.category, ceremonyById[t.ceremony_id || ""]?.name, t.assignee_id ? memberName(memberById[t.assignee_id]) : ""]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged, view, query, ceremonyFilter, showDone, userId, role, ceremonyById, memberById]);

  const groups = useMemo(
    () => (view === "ritual" ? groupByCeremony(shown, ceremonies) : [{ key: "all", label: "", date: null, tasks: sortTasks(shown) }]),
    [view, shown, ceremonies]
  );

  // ---- writes ---------------------------------------------------------------
  async function setStatus(t: Task, status: Task["status"], announce = true) {
    const before = t.status;
    setOver((o) => ({ ...o, [t.id]: { ...o[t.id], status } }));
    setBusy(t.id);
    const label = status === "done" ? `Ticked off ${t.title}` : `${t.title}: ${TASK_STATUS_LABELS[status].toLowerCase()}`;
    const res = editor
      ? await run({ kind: "update", table: "tasks", rowId: t.id, payload: { status }, baseUpdatedAt: t.updated_at, label })
      : await run({ kind: "rpc", fn: "task_set_status", args: { p_task: t.id, p_status: status }, label });
    setBusy(null);
    if (res.ok === false) {
      setOver((o) => ({ ...o, [t.id]: { ...o[t.id], status: before } }));
      onToast(describeError(failMsg(res)), "error");
      return;
    }
    onPatch(t.id, { status });
    if (announce && status === "done" && !res.queued) {
      onToast(`Done: ${t.title}`, "success", { key: `task-${t.id}`, action: { label: "Undo", onClick: () => void setStatus(t, before, false) } });
    }
    if (!res.queued) await onChanged();
  }

  async function toggleItem(t: Task, index: number) {
    const list = (t.checklist || []).map((c, i) => (i === index ? { ...c, done: !c.done } : c));
    setOver((o) => ({ ...o, [t.id]: { ...o[t.id], checklist: list } }));
    const label = `${t.title}: ${list[index].done ? "ticked" : "unticked"} ${list[index].text}`;
    const res = editor
      ? await run({ kind: "update", table: "tasks", rowId: t.id, payload: { checklist: list }, baseUpdatedAt: t.updated_at, label })
      : await run({ kind: "rpc", fn: "task_toggle_item", args: { p_task: t.id, p_index: index }, label });
    if (res.ok === false) {
      setOver((o) => ({ ...o, [t.id]: { ...o[t.id], checklist: t.checklist } }));
      onToast(describeError(failMsg(res)), "error");
      return;
    }
    onPatch(t.id, { checklist: list });
    if (!res.queued) await onChanged();
  }

  async function assignToMe(t: Task) {
    if (!userId) return;
    const { error } = await supabase.from("tasks").update({ assignee_id: userId }).eq("id", t.id);
    if (error) return onToast(describeError(error), "error");
    onToast(`${t.title} is yours now.`);
    await onChanged();
  }

  async function remove(t: Task) {
    if (!window.confirm(`Delete "${t.title}"? This can't be undone.`)) return;
    const { data, error } = await supabase.from("tasks").delete().eq("id", t.id).select("id");
    if (error) return onToast(describeError(error), "error");
    if (!data || data.length === 0) return onToast("That task was added by someone else, so only the owner or an admin can delete it.", "warning");
    onToast(`Deleted "${t.title}".`);
    await onChanged();
  }

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = quick.trim();
    if (!title) return;
    const ceremony = ceremonyFilter && ceremonyFilter !== "__none__" ? ceremonyFilter : null;
    // The id is made here, so a task added offline can be ticked off offline too.
    const row = { id: crypto.randomUUID(), event_id: eventId, title, ceremony_id: ceremony, assignee_id: userId };
    const res = await run({ kind: "insert", table: "tasks", payload: row, label: `Added ${title}` });
    if (res.ok === false) return onToast(describeError(failMsg(res)), "error");
    setQuick("");
    const now = new Date().toISOString();
    onAdd({
      ...row,
      template_id: null,
      auto_key: null,
      notes: null,
      category: "general",
      status: "todo",
      priority: "normal",
      due_at: null,
      assignee_role: null,
      checklist: [],
      vendor_id: null,
      auto: false,
      done_at: null,
      done_by: null,
      created_by: userId,
      created_at: now,
      updated_at: now,
    });
    if (!res.queued) {
      onToast(`Added "${title}" to your list.`);
      await onChanged();
    }
  }

  function exportCSV() {
    const header = ["Task", "Ritual", "Status", "Priority", "Due (IST)", "Assigned to", "Category", "Checklist", "Notes"];
    const rows = sortTasks(shown).map((t) => [
      t.title,
      t.ceremony_id ? ceremonyById[t.ceremony_id]?.name || "" : "Whole wedding",
      TASK_STATUS_LABELS[t.status],
      TASK_PRIORITY_LABELS[t.priority],
      t.due_at ? isoToIstLocal(t.due_at).replace("T", " ") : "",
      t.assignee_id ? memberName(memberById[t.assignee_id]) : t.assignee_role ? ROLE_WORD[t.assignee_role] : "",
      TASK_CATEGORY_LABELS[t.category] || t.category,
      (t.checklist || []).map((c) => `${c.done ? "[x]" : "[ ]"} ${c.text}`).join("; "),
      t.notes || "",
    ]);
    downloadCSV("tasks.csv", [header, ...rows]);
  }

  const whoLabel = (t: Task) =>
    t.assignee_id ? memberName(memberById[t.assignee_id]) : t.assignee_role ? ROLE_WORD[t.assignee_role] : "Unassigned";

  return (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <SectionHeader
          icon={ListTodo}
          title="Tasks"
          help="Everything that needs doing, by ritual. The deck adds the work for each ritual when you set up your traditions, opens tasks by itself (a guest who needs a room, an advance to pay) and closes them when the job is done. Reminders reach whoever a task is for."
        />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <SearchInput value={query} onChange={setQuery} placeholder="Search tasks…" width={180} />
          {editor && (
            <button type="button" className="btn-anim" style={btn} onClick={() => setEditing("new")}>
              <Plus size={14} /> Add task
            </button>
          )}
          <DropdownMenu
            align="right"
            trigger={(o, toggle) => (
              <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                Actions <ChevronDown size={13} style={{ transform: o ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
              </button>
            )}
            items={[
              ...(editor ? [{ label: "Set up rituals…", icon: CalendarHeart, onClick: onOpenWizard }] : []),
              { label: showDone ? "Hide finished" : "Show finished", icon: CheckCircle2, active: showDone, onClick: () => setShowDone((s) => !s) },
              { label: "Export tasks (CSV)", icon: Download, onClick: exportCSV },
            ]}
          />
        </div>
      </div>

      <div className="task-views" role="tablist" aria-label="Which tasks">
        {(Object.keys(VIEW_LABELS) as View[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={"chip-toggle" + (view === v ? " active" : "")} onClick={() => setView(v)}>
            {VIEW_LABELS[v]}
            {v === "mine" && counts.mine > 0 && <span className="task-count">{counts.mine}</span>}
            {v === "overdue" && counts.overdue > 0 && <span className="task-count is-danger">{counts.overdue}</span>}
          </button>
        ))}
        <select style={{ ...input, fontSize: 12.5, marginLeft: "auto" }} value={ceremonyFilter} onChange={(e) => setCeremonyFilter(e.target.value)} aria-label="Ritual">
          <option value="">Every ritual</option>
          <option value="__none__">Whole wedding</option>
          {ceremonies.map((c) => (
            <option key={c.event_id} value={c.event_id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {editor && (
        <form onSubmit={quickAdd} className="task-quick">
          <Plus size={14} aria-hidden />
          <input
            style={{ ...input, flex: 1, border: "none", background: "transparent", padding: "6px 0" }}
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            placeholder={ceremonyFilter && ceremonyFilter !== "__none__" ? `Add a task for ${ceremonyById[ceremonyFilter]?.name}…` : "Add a task for yourself, press Enter"}
            aria-label="Quick add a task"
          />
        </form>
      )}

      {tasks.length === 0 ? (
        <div className="task-empty">
          <CalendarHeart size={28} color="var(--color-primary)" aria-hidden />
          <div style={{ fontWeight: 600 }}>No tasks yet</div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", maxWidth: 420 }}>
            Pick your traditions and the deck lays out each ritual with the work it needs: the priest, the samagri, the mehendi artist, who
            does what and by when.
          </div>
          {editor && (
            <button type="button" className="btn-anim" style={btn} onClick={onOpenWizard}>
              <CalendarHeart size={14} /> Set up rituals
            </button>
          )}
        </div>
      ) : shown.length === 0 ? (
        <div className="task-empty">
          <CheckCircle2 size={26} color="var(--color-success-fg)" aria-hidden />
          <div style={{ fontWeight: 600 }}>{view === "mine" ? "Nothing on your list" : view === "overdue" ? "Nothing overdue" : "Nothing matches"}</div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
            {counts.open} open across the wedding · {counts.done} done
          </div>
        </div>
      ) : (
        groups.map((g) => {
          const done = g.tasks.filter((t) => t.status === "done").length;
          return (
            <section key={g.key} className="task-group">
              {view === "ritual" && (
                <header className="task-group-head">
                  <span className="task-group-title">{g.label}</span>
                  {g.date && (
                    <span className="task-group-date">
                      {new Date(`${g.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                    </span>
                  )}
                  <span className="task-progress" aria-label={`${done} of ${g.tasks.length} done`}>
                    <span style={{ width: `${g.tasks.length ? (done / g.tasks.length) * 100 : 0}%` }} />
                  </span>
                  <span className="task-group-date">
                    {done}/{g.tasks.length}
                  </span>
                </header>
              )}
              <ul className="task-list">
                {g.tasks.map((t) => {
                  const state = dueState(t, now);
                  const tickable = canTick(role, t, userId);
                  const expanded = open.has(t.id);
                  const items = t.checklist || [];
                  const itemsDone = items.filter((c) => c.done).length;
                  return (
                    <li key={t.id} className={"task-row" + (isOpen(t) ? "" : " is-done") + (t.id === focusTaskId ? " is-focus" : "")}>
                      <button
                        type="button"
                        className="task-check"
                        disabled={!tickable || busy === t.id}
                        onClick={() => void setStatus(t, t.status === "done" ? "todo" : "done")}
                        aria-label={t.status === "done" ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
                        title={tickable ? undefined : "Only the person it's for, or an editor, can tick this off"}
                      >
                        {busy === t.id ? (
                          <Loader2 size={18} className="spin" />
                        ) : t.status === "done" ? (
                          <CheckCircle2 size={18} />
                        ) : t.status === "doing" ? (
                          <CircleDot size={18} />
                        ) : (
                          <Circle size={18} />
                        )}
                      </button>
                      <div className="task-body">
                        <button
                          type="button"
                          className="task-title"
                          onClick={() =>
                            setOpen((s) => {
                              const n = new Set(s);
                              if (n.has(t.id)) n.delete(t.id);
                              else n.add(t.id);
                              return n;
                            })
                          }
                          aria-expanded={expanded}
                        >
                          {(items.length > 0 || t.notes) && (expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
                          {t.title}
                        </button>
                        <div className="task-meta">
                          {view !== "ritual" && <span>{t.ceremony_id ? ceremonyById[t.ceremony_id]?.name || "A ritual" : "Whole wedding"}</span>}
                          <span>{whoLabel(t)}</span>
                          {items.length > 0 && (
                            <span>
                              {itemsDone}/{items.length} items
                            </span>
                          )}
                          {t.vendor_id && vendorById[t.vendor_id] && <span>{vendorById[t.vendor_id].name}</span>}
                          {t.auto && <span title="Made by the deck">auto</span>}
                        </div>
                        {expanded && (
                          <div className="task-detail">
                            {t.notes && <p>{t.notes}</p>}
                            {items.length > 0 && (
                              <ul className="task-checklist">
                                {items.map((c, i) => (
                                  <li key={i}>
                                    <label>
                                      <input
                                        type="checkbox"
                                        className="checkbox-input"
                                        checked={c.done}
                                        disabled={!tickable}
                                        onChange={() => void toggleItem(t, i)}
                                      />
                                      <span className={c.done ? "is-done" : undefined}>{c.text}</span>
                                    </label>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="task-side">
                        {(t.priority === "urgent" || t.priority === "high") && isOpen(t) && (
                          <span className={"task-pill is-" + t.priority}>{TASK_PRIORITY_LABELS[t.priority]}</span>
                        )}
                        {t.due_at && <span className={"task-due is-" + state}>{dueLabel(t, now)}</span>}
                        {(editor || canDelete(t)) && (
                          <DropdownMenu
                            align="right"
                            trigger={(_o, toggle) => (
                              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5, border: "none" }} onClick={toggle} aria-label={`Actions for ${t.title}`}>
                                <MoreVertical size={15} />
                              </button>
                            )}
                            items={[
                              ...(editor
                                ? [
                                    { label: "Edit", icon: Pencil, onClick: () => setEditing(t) },
                                    ...(t.status !== "doing" && isOpen(t)
                                      ? [{ label: "Mark in progress", icon: CircleDot, onClick: () => void setStatus(t, "doing", false) }]
                                      : []),
                                    ...(t.assignee_id !== userId && online ? [{ label: "Take it on", icon: UserCheck, onClick: () => void assignToMe(t) }] : []),
                                    ...(isOpen(t) ? [{ label: "Skip it", icon: X, onClick: () => void setStatus(t, "skipped", false) }] : []),
                                  ]
                                : []),
                              ...(canDelete(t) && online ? [{ label: "Delete", icon: Trash2, danger: true, onClick: () => void remove(t) }] : []),
                            ]}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      {editing && (
        <TaskEditor
          eventId={eventId}
          task={editing === "new" ? null : editing}
          ceremonies={ceremonies}
          vendors={vendors}
          members={members}
          defaultCeremony={ceremonyFilter && ceremonyFilter !== "__none__" ? ceremonyFilter : null}
          run={run}
          onClose={() => setEditing(null)}
          onSaved={async (msg, queued, row) => {
            const was = editing;
            setEditing(null);
            if (was && was !== "new") onPatch(was.id, row);
            else onAdd(row as Task);
            if (!queued) {
              onToast(msg);
              await onChanged();
            }
          }}
          describeError={describeError}
        />
      )}
    </div>
  );
}

// ---- add / edit -----------------------------------------------------------

function TaskEditor({
  eventId,
  task,
  ceremonies,
  vendors,
  members,
  defaultCeremony,
  run,
  onClose,
  onSaved,
  describeError,
}: {
  eventId: string;
  task: Task | null;
  ceremonies: TimelineEvent[];
  vendors: Vendor[];
  members: Member[];
  defaultCeremony: string | null;
  run: Runner;
  onClose: () => void;
  onSaved: (msg: string, queued: boolean, row: Partial<Task>) => Promise<void>;
  describeError: (err: any) => string;
}) {
  const [title, setTitle] = useState(task?.title || "");
  const [notes, setNotes] = useState(task?.notes || "");
  const [ceremony, setCeremony] = useState(task?.ceremony_id || defaultCeremony || "");
  const [category, setCategory] = useState(task?.category || "general");
  const [priority, setPriority] = useState<Task["priority"]>(task?.priority || "normal");
  const [due, setDue] = useState(task?.due_at ? isoToIstLocal(task.due_at) : "");
  // "u:<id>" for a person, "r:<role>" for a role, "" for nobody.
  const [who, setWho] = useState(task?.assignee_id ? `u:${task.assignee_id}` : task?.assignee_role ? `r:${task.assignee_role}` : "");
  const [vendor, setVendor] = useState(task?.vendor_id || "");
  const [items, setItems] = useState<ChecklistItem[]>(task?.checklist || []);
  const [newItem, setNewItem] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError("Give the task a name.");
    const extra = newItem.trim() ? [...items, { text: newItem.trim(), done: false }] : items;
    const payload = {
      title: title.trim(),
      notes: notes.trim() || null,
      ceremony_id: ceremony || null,
      category,
      priority,
      due_at: due ? istLocalToIso(due) : null,
      assignee_id: who.startsWith("u:") ? who.slice(2) : null,
      assignee_role: who.startsWith("r:") ? who.slice(2) : null,
      vendor_id: vendor || null,
      checklist: extra.filter((c) => c.text.trim()),
    };
    setSaving(true);
    const id = task ? task.id : crypto.randomUUID();
    const res = task
      ? await run({ kind: "update", table: "tasks", rowId: task.id, payload, baseUpdatedAt: task.updated_at, label: `Edited ${payload.title}` })
      : await run({ kind: "insert", table: "tasks", payload: { ...payload, id, event_id: eventId }, label: `Added ${payload.title}` });
    setSaving(false);
    if (res.ok === false) return setError(describeError(failMsg(res)));
    const now = new Date().toISOString();
    const row: Partial<Task> = task
      ? (payload as Partial<Task>)
      : ({
          ...payload,
          id,
          event_id: eventId,
          status: "todo",
          template_id: null,
          auto_key: null,
          auto: false,
          done_at: null,
          done_by: null,
          created_by: null,
          created_at: now,
          updated_at: now,
        } as Partial<Task>);
    await onSaved(task ? `Saved "${payload.title}".` : `Added "${payload.title}".`, res.queued, row);
  }

  return (
    <Modal open onClose={onClose} title={task ? "Edit task" : "Add a task"} icon={task ? Pencil : Plus}>
      <FormError message={error} />
      <form id="task-form" onSubmit={save}>
        <FormSection title="The task" required>
          <Field label="What needs doing" required full>
            <input style={{ ...input, width: "100%" }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Book the mehendi artist" autoFocus />
          </Field>
          <Field label="For which ritual">
            <select style={{ ...input, width: "100%" }} value={ceremony} onChange={(e) => setCeremony(e.target.value)}>
              <option value="">Whole wedding</option>
              {ceremonies.map((c) => (
                <option key={c.event_id} value={c.event_id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due (IST)" help="Reminders go out two hours before, and again if it slips.">
            <input style={{ ...input, width: "100%" }} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Who's doing it" help="A person, or a role: everyone with that role sees it under Mine and gets the reminder.">
            <select style={{ ...input, width: "100%" }} value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Nobody yet</option>
              <optgroup label="People">
                {/* Only people who can open Tasks and tick the task off. A viewer
                    and the two area coordinators have no Tasks tab and can't
                    tick anything, yet used to be offered here and then got
                    reminders for work they couldn't reach. Someone already
                    given this task stays listed, so editing it doesn't change
                    who has it. */}
                {members
                  .filter((m) => TASK_ASSIGNABLE.includes(m.role) || who === `u:${m.user_id}`)
                  .map((m) => (
                    <option key={m.user_id} value={`u:${m.user_id}`}>
                      {memberName(m)} ({ROLE_LABELS[m.role] ?? m.role})
                    </option>
                  ))}
              </optgroup>
              <optgroup label="A role">
                {TASK_ROLES.map((r) => (
                  <option key={r} value={`r:${r}`}>
                    {ROLE_WORD[r]}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          <Field label="Priority">
            <select style={{ ...input, width: "100%" }} value={priority} onChange={(e) => setPriority(e.target.value as Task["priority"])}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
        </FormSection>
        <FormSection title="Details">
          <Field label="Category">
            <select style={{ ...input, width: "100%" }} value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(TASK_CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vendor">
            <select style={{ ...input, width: "100%" }} value={vendor} onChange={(e) => setVendor(e.target.value)}>
              <option value="">None</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Notes" full>
            <textarea style={{ ...input, width: "100%", minHeight: 64, fontFamily: "inherit" }} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <Field label="Checklist" full group help="Sub-items ticked off one by one: a samagri list, what to carry.">
            <ul className="task-checklist">
              {items.map((c, i) => (
                <li key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    style={{ ...input, flex: 1 }}
                    value={c.text}
                    onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                    aria-label={`Checklist item ${i + 1}`}
                  />
                  <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5 }} onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove item">
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <input
                style={{ ...input, flex: 1 }}
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (newItem.trim()) {
                      setItems([...items, { text: newItem.trim(), done: false }]);
                      setNewItem("");
                    }
                  }
                }}
                placeholder="Add an item, press Enter"
              />
            </div>
          </Field>
        </FormSection>
      </form>
      <div className="modal-actions-row">
        <button className="btn-anim" style={btn} type="submit" form="task-form" disabled={saving}>
          {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
          {task ? "Save" : "Add task"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
