"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Eye, EyeOff, Loader2, Pencil, Plus, ShieldAlert, Trash2, Upload } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../../../lib/ui";
import { describeOffset, TASK_CATEGORY_LABELS, TASK_PRIORITY_LABELS } from "../../../lib/tasks";
import {
  RELIGIONS,
  TASK_PRIORITIES,
  TASK_ROLES,
  type Religion,
  type RitualTemplate,
  type RitualTradition,
  type TaskTemplate,
} from "../../../lib/types";
import { Modal } from "../../components/ui";
import { Field, FormSection } from "../../components/forms";
import { FormError, ToastStack, useToasts } from "../../components/StateViews";
import ThemeToggle from "../../ThemeToggle";

// Admin → Templates: the app-wide ritual and task starter packs.
//
// Only an app administrator (app_admins, migration 20261017) can change
// these, and RLS enforces it; this page just hides the buttons from everyone
// else. Weddings copy from the templates when they apply a tradition, so an
// edit here changes what the next wedding gets, never a wedding's own tasks.

type Lib = { traditions: RitualTradition[]; rituals: RitualTemplate[]; tasks: TaskTemplate[] };

async function loadAll(): Promise<Lib> {
  const [tr, ri, ta] = await Promise.all([
    supabase.from("ritual_traditions").select("*").order("sort_order"),
    supabase.from("ritual_templates").select("*").order("day_offset").order("sort_order"),
    supabase.from("task_templates").select("*").order("sort_order"),
  ]);
  const err = tr.error || ri.error || ta.error;
  if (err) throw err;
  return { traditions: (tr.data as RitualTradition[]) || [], rituals: (ri.data as RitualTemplate[]) || [], tasks: (ta.data as TaskTemplate[]) || [] };
}

type Editing =
  | { kind: "tradition"; row: Partial<RitualTradition> | null }
  | { kind: "ritual"; row: Partial<RitualTemplate> | null }
  | { kind: "task"; row: Partial<TaskTemplate> | null };

export default function AdminTemplatesPage() {
  const [state, setState] = useState<"loading" | "signed-out" | "not-admin" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [lib, setLib] = useState<Lib>({ traditions: [], rituals: [], tasks: [] });
  const [tradition, setTradition] = useState<string | null>(null);
  const [ritual, setRitual] = useState<string | "__wedding__" | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const { toasts, toast, dismiss } = useToasts();
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function reload() {
    try {
      const next = await loadAll();
      setLib(next);
      setTradition((t) => t ?? next.traditions[0]?.id ?? null);
    } catch (e: any) {
      setError(e?.message || "Templates couldn't be loaded.");
    }
  }

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return setState("signed-out");
      const { data: isAdmin, error: err } = await supabase.rpc("is_app_admin");
      if (err) {
        setError(/is_app_admin|does not exist|schema cache/i.test(err.message) ? "Templates need the database update in supabase/migrations/20261017_rituals_and_tasks.sql." : err.message);
        return setState("error");
      }
      if (!isAdmin) return setState("not-admin");
      await reload();
      setState("ready");
    })();
  }, []);

  const rituals = useMemo(() => lib.rituals.filter((r) => r.tradition_id === tradition), [lib.rituals, tradition]);
  const tasks = useMemo(
    () =>
      lib.tasks.filter((t) =>
        ritual === "__wedding__" ? t.tradition_id === tradition && !t.ritual_template_id : ritual ? t.ritual_template_id === ritual : false
      ),
    [lib.tasks, ritual, tradition]
  );

  async function remove(table: "ritual_traditions" | "ritual_templates" | "task_templates", id: string, label: string) {
    const extra = table === "ritual_traditions" ? " Its rituals and tasks go with it." : table === "ritual_templates" ? " Its tasks go with it." : "";
    if (!window.confirm(`Delete ${label}?${extra} Weddings that already used it keep their own copies.`)) return;
    const { error: err } = await supabase.from(table).delete().eq("id", id);
    if (err) return toast(err.message, "error");
    toast(`Deleted ${label}.`);
    if (table === "ritual_traditions") setTradition(null);
    if (table === "ritual_templates") setRitual(null);
    await reload();
  }

  async function toggleActive(table: "ritual_traditions" | "ritual_templates" | "task_templates", id: string, active: boolean) {
    const { error: err } = await supabase.from(table).update({ active: !active }).eq("id", id);
    if (err) return toast(err.message, "error");
    toast(active ? "Hidden from new weddings." : "Offered to new weddings again.");
    await reload();
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(lib, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ritual-templates.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJSON(file: File) {
    try {
      const data = JSON.parse(await file.text()) as Partial<Lib>;
      const strip = <T extends object>(rows: T[] | undefined, drop: string[]) =>
        (rows || []).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k))));
      const t1 = await supabase.from("ritual_traditions").upsert(strip(data.traditions, ["updated_at"]), { onConflict: "id" });
      if (t1.error) throw t1.error;
      const t2 = await supabase.from("ritual_templates").upsert(strip(data.rituals, ["updated_at"]), { onConflict: "id" });
      if (t2.error) throw t2.error;
      const t3 = await supabase.from("task_templates").upsert(strip(data.tasks, ["updated_at"]), { onConflict: "id" });
      if (t3.error) throw t3.error;
      toast(`Imported ${data.traditions?.length || 0} traditions, ${data.rituals?.length || 0} rituals, ${data.tasks?.length || 0} tasks.`);
      await reload();
    } catch (e: any) {
      toast(`Import failed: ${e?.message || "not a templates file"}`, "error");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (state !== "ready") {
    return (
      <Shell>
        <div style={{ ...card, display: "flex", gap: 10, alignItems: "flex-start" }}>
          {state === "loading" ? (
            <>
              <Loader2 size={18} className="spin" /> Checking your access…
            </>
          ) : (
            <>
              <ShieldAlert size={18} color="var(--color-danger-fg)" style={{ flexShrink: 0 }} />
              <div>
                {state === "signed-out" && "Sign in to the deck first, then come back to this page."}
                {state === "not-admin" &&
                  "Only an app administrator can manage the ritual templates. Each wedding can still add, move and drop its own rituals and tasks."}
                {state === "error" && (error || "Something went wrong.")}
              </div>
            </>
          )}
        </div>
      </Shell>
    );
  }

  const currentTradition = lib.traditions.find((t) => t.id === tradition);
  const currentRitual = lib.rituals.find((r) => r.id === ritual);

  return (
    <Shell
      actions={
        <>
          <button type="button" className="btn-anim" style={btnGhost} onClick={exportJSON}>
            <Download size={14} /> Export
          </button>
          <button type="button" className="btn-anim" style={btnGhost} onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Import
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => e.target.files?.[0] && importJSON(e.target.files[0])} />
        </>
      }
    >
      {error && <FormError message={error} />}
      <div className="admin-cols">
        {/* Traditions */}
        <section style={card}>
          <ColHead title="Traditions" onAdd={() => setEditing({ kind: "tradition", row: null })} />
          <ul className="admin-list">
            {lib.traditions.map((t) => (
              <li key={t.id} className={(t.id === tradition ? "is-on " : "") + (t.active ? "" : "is-off")}>
                <button type="button" className="admin-item" onClick={() => { setTradition(t.id); setRitual(null); }}>
                  <span className="admin-item-name">{t.name}</span>
                  <span className="admin-item-sub">{t.religion} · {lib.rituals.filter((r) => r.tradition_id === t.id).length} rituals</span>
                </button>
                <RowActions
                  active={t.active}
                  onEdit={() => setEditing({ kind: "tradition", row: t })}
                  onToggle={() => toggleActive("ritual_traditions", t.id, t.active)}
                  onDelete={() => remove("ritual_traditions", t.id, t.name)}
                />
              </li>
            ))}
          </ul>
        </section>

        {/* Rituals */}
        <section style={card}>
          <ColHead title={currentTradition ? `${currentTradition.name}: rituals` : "Rituals"} onAdd={tradition ? () => setEditing({ kind: "ritual", row: null }) : undefined} />
          {tradition && (
            <ul className="admin-list">
              <li className={ritual === "__wedding__" ? "is-on" : ""}>
                <button type="button" className="admin-item" onClick={() => setRitual("__wedding__")}>
                  <span className="admin-item-name">Whole wedding</span>
                  <span className="admin-item-sub">{lib.tasks.filter((x) => x.tradition_id === tradition && !x.ritual_template_id).length} tasks not tied to a ritual</span>
                </button>
              </li>
              {rituals.map((r) => (
                <li key={r.id} className={(r.id === ritual ? "is-on " : "") + (r.active ? "" : "is-off")}>
                  <button type="button" className="admin-item" onClick={() => setRitual(r.id)}>
                    <span className="admin-item-name">{r.name}{r.is_private ? " · family only" : ""}</span>
                    <span className="admin-item-sub">
                      {describeOffset(r.day_offset)}
                      {r.default_start ? ` · ${r.default_start.slice(0, 5)}` : ""} · {r.side} · {lib.tasks.filter((x) => x.ritual_template_id === r.id).length} tasks
                    </span>
                  </button>
                  <RowActions
                    active={r.active}
                    onEdit={() => setEditing({ kind: "ritual", row: r })}
                    onToggle={() => toggleActive("ritual_templates", r.id, r.active)}
                    onDelete={() => remove("ritual_templates", r.id, r.name)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Tasks */}
        <section style={card}>
          <ColHead
            title={ritual === "__wedding__" ? "Whole-wedding tasks" : currentRitual ? `${currentRitual.name}: tasks` : "Tasks"}
            onAdd={ritual ? () => setEditing({ kind: "task", row: null }) : undefined}
          />
          {!ritual && <p className="admin-item-sub">Pick a ritual to see its tasks.</p>}
          <ul className="admin-list">
            {tasks.map((t) => (
              <li key={t.id} className={t.active ? "" : "is-off"}>
                <div className="admin-item">
                  <span className="admin-item-name">{t.title}</span>
                  <span className="admin-item-sub">
                    {t.due_offset_days === 0 ? "on the day" : `${Math.abs(t.due_offset_days)} days ${t.due_offset_days < 0 ? "before" : "after"}`} · {t.default_role} ·{" "}
                    {TASK_PRIORITY_LABELS[t.priority]} · {TASK_CATEGORY_LABELS[t.category] || t.category}
                    {t.checklist?.length ? ` · ${t.checklist.length} items` : ""}
                  </span>
                </div>
                <RowActions
                  active={t.active}
                  onEdit={() => setEditing({ kind: "task", row: t })}
                  onToggle={() => toggleActive("task_templates", t.id, t.active)}
                  onDelete={() => remove("task_templates", t.id, t.title)}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      {editing && (
        <TemplateEditor
          editing={editing}
          tradition={tradition}
          ritual={ritual === "__wedding__" ? null : ritual}
          onClose={() => setEditing(null)}
          onSaved={async (msg) => {
            setEditing(null);
            toast(msg);
            await reload();
          }}
        />
      )}
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </Shell>
  );
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="deck-scope" style={{ minHeight: "100vh", background: "var(--color-bg)" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "clamp(16px, 4vw, 32px) clamp(16px, 4vw, 28px) 60px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
          <Link href="/" className="btn-anim" style={{ ...btnGhost, textDecoration: "none" }}>
            <ArrowLeft size={14} /> Deck
          </Link>
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 24, margin: 0, flex: 1 }}>Ritual templates</h1>
          {actions}
          <ThemeToggle />
        </div>
        <p style={{ marginTop: 0, color: "var(--color-text-muted)", fontSize: 13.5 }}>
          The starter packs weddings pick from. Edits change what the next wedding gets; weddings that already applied a tradition keep their
          own copies. Hidden items stay in the list but aren&apos;t offered.
        </p>
        {children}
      </div>
    </div>
  );
}

function ColHead({ title, onAdd }: { title: string; onAdd?: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
      <h2 style={{ fontSize: 15, margin: 0, flex: 1, fontFamily: "var(--font-heading)" }}>{title}</h2>
      {onAdd && (
        <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 9px" }} onClick={onAdd}>
          <Plus size={13} /> Add
        </button>
      )}
    </div>
  );
}

function RowActions({ active, onEdit, onToggle, onDelete }: { active: boolean; onEdit: () => void; onToggle: () => void; onDelete: () => void }) {
  return (
    <span className="admin-row-actions">
      <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 4, border: "none" }} onClick={onEdit} aria-label="Edit">
        <Pencil size={13} />
      </button>
      <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 4, border: "none" }} onClick={onToggle} aria-label={active ? "Hide" : "Show"} title={active ? "Hide from new weddings" : "Offer again"}>
        {active ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 4, border: "none", color: "var(--color-danger-fg)" }} onClick={onDelete} aria-label="Delete">
        <Trash2 size={13} />
      </button>
    </span>
  );
}

function TemplateEditor({
  editing,
  tradition,
  ritual,
  onClose,
  onSaved,
}: {
  editing: Editing;
  tradition: string | null;
  ritual: string | null;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
}) {
  const row = (editing.row || {}) as Record<string, any>;
  const [f, setF] = useState<Record<string, any>>({ ...row });
  const [checklist, setChecklist] = useState<string>(
    ((row.checklist as (string | { text: string })[]) || []).map((c) => (typeof c === "string" ? c : c.text)).join("\n")
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const isNew = !editing.row;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    let res;
    if (editing.kind === "tradition") {
      const payload = {
        id: (f.id || "").trim().toLowerCase(),
        religion: f.religion || "hindu",
        region: f.region?.trim() || null,
        name: (f.name || "").trim(),
        description: f.description?.trim() || null,
        sort_order: Number(f.sort_order) || 0,
      };
      res = isNew ? await supabase.from("ritual_traditions").insert(payload) : await supabase.from("ritual_traditions").update(payload).eq("id", row.id);
    } else if (editing.kind === "ritual") {
      const payload = {
        tradition_id: row.tradition_id || tradition,
        slug: (f.slug || "").trim().toLowerCase(),
        name: (f.name || "").trim(),
        description: f.description?.trim() || null,
        day_offset: Number(f.day_offset) || 0,
        default_start: f.default_start || null,
        duration_min: f.duration_min === "" || f.duration_min == null ? null : Number(f.duration_min),
        side: f.side || "both",
        is_private: !!f.is_private,
        dress_code_hint: f.dress_code_hint?.trim() || null,
        sort_order: Number(f.sort_order) || 0,
        aliases: String(f.aliases_text ?? (row.aliases || []).join(", "))
          .split(",")
          .map((x: string) => x.trim())
          .filter(Boolean),
      };
      res = isNew ? await supabase.from("ritual_templates").insert(payload) : await supabase.from("ritual_templates").update(payload).eq("id", row.id);
    } else {
      const payload = {
        tradition_id: row.tradition_id || tradition,
        ritual_template_id: isNew ? ritual : row.ritual_template_id ?? null,
        title: (f.title || "").trim(),
        description: f.description?.trim() || null,
        category: f.category || "general",
        due_offset_days: Number(f.due_offset_days) || 0,
        default_role: f.default_role || "editor",
        priority: f.priority || "normal",
        checklist: checklist.split("\n").map((x) => x.trim()).filter(Boolean),
        sort_order: Number(f.sort_order) || 0,
      };
      res = isNew ? await supabase.from("task_templates").insert(payload) : await supabase.from("task_templates").update(payload).eq("id", row.id);
    }
    setSaving(false);
    if (res.error) return setError(res.error.message);
    await onSaved(isNew ? "Added." : "Saved.");
  }

  const title = `${isNew ? "Add" : "Edit"} ${editing.kind === "tradition" ? "tradition" : editing.kind === "ritual" ? "ritual" : "task"}`;
  return (
    <Modal open onClose={onClose} title={title} icon={isNew ? Plus : Pencil}>
      <FormError message={error} />
      <form id="tpl-form" onSubmit={save}>
        {editing.kind === "tradition" && (
          <FormSection title="Tradition" required>
            <Field label="Id" required help="Lowercase letters, digits and dashes. Fixed once weddings use it.">
              <input style={{ ...input, width: "100%" }} value={f.id || ""} disabled={!isNew} onChange={(e) => set("id", e.target.value)} placeholder="hindu-odia" />
            </Field>
            <Field label="Religion" required>
              <select style={{ ...input, width: "100%" }} value={f.religion || "hindu"} onChange={(e) => set("religion", e.target.value as Religion)}>
                {RELIGIONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field label="Name" required>
              <input style={{ ...input, width: "100%" }} value={f.name || ""} onChange={(e) => set("name", e.target.value)} placeholder="Hindu: Odia" />
            </Field>
            <Field label="Region / variant">
              <input style={{ ...input, width: "100%" }} value={f.region || ""} onChange={(e) => set("region", e.target.value)} placeholder="Odia" />
            </Field>
            <Field label="Description" full>
              <input style={{ ...input, width: "100%" }} value={f.description || ""} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Field label="Order">
              <input style={{ ...input, width: "100%" }} type="number" value={f.sort_order ?? 0} onChange={(e) => set("sort_order", e.target.value)} />
            </Field>
          </FormSection>
        )}
        {editing.kind === "ritual" && (
          <FormSection title="Ritual" required>
            <Field label="Name" required>
              <input style={{ ...input, width: "100%" }} value={f.name || ""} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label="Slug" required help="Lowercase, dashes. Used in each wedding's ceremony id.">
              <input style={{ ...input, width: "100%" }} value={f.slug || ""} onChange={(e) => set("slug", e.target.value)} />
            </Field>
            <Field label="Days from the wedding day" help="-2 is two days before; 0 the wedding day; 1 the day after.">
              <input style={{ ...input, width: "100%" }} type="number" value={f.day_offset ?? 0} onChange={(e) => set("day_offset", e.target.value)} />
            </Field>
            <Field label="Starts (IST)">
              <input style={{ ...input, width: "100%" }} type="time" value={(f.default_start || "").slice(0, 5)} onChange={(e) => set("default_start", e.target.value)} />
            </Field>
            <Field label="Lasts (minutes)">
              <input style={{ ...input, width: "100%" }} type="number" value={f.duration_min ?? ""} onChange={(e) => set("duration_min", e.target.value)} />
            </Field>
            <Field label="Side">
              <select style={{ ...input, width: "100%" }} value={f.side || "both"} onChange={(e) => set("side", e.target.value)}>
                <option value="both">Both</option>
                <option value="bride">Bride</option>
                <option value="groom">Groom</option>
              </select>
            </Field>
            <Field label="Dress code">
              <input style={{ ...input, width: "100%" }} value={f.dress_code_hint || ""} onChange={(e) => set("dress_code_hint", e.target.value)} />
            </Field>
            <Field label="Also called" full help="Other names families use, comma separated. A wedding's own ceremony with one of these names is adopted instead of duplicated.">
              <input
                style={{ ...input, width: "100%" }}
                value={f.aliases_text ?? (row.aliases || []).join(", ")}
                onChange={(e) => set("aliases_text", e.target.value)}
                placeholder="Haldi, Holud"
              />
            </Field>
            <Field label="Family only" group help="Not offered to guests by default.">
              <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                <input type="checkbox" className="checkbox-input" checked={!!f.is_private} onChange={(e) => set("is_private", e.target.checked)} /> Private ritual
              </label>
            </Field>
            <Field label="Description" full>
              <input style={{ ...input, width: "100%" }} value={f.description || ""} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Field label="Order">
              <input style={{ ...input, width: "100%" }} type="number" value={f.sort_order ?? 0} onChange={(e) => set("sort_order", e.target.value)} />
            </Field>
          </FormSection>
        )}
        {editing.kind === "task" && (
          <FormSection title="Task" required>
            <Field label="Title" required full>
              <input style={{ ...input, width: "100%" }} value={f.title || ""} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field label="Due, days from the ritual" help="-7 is a week before the ritual (or the wedding day, for whole-wedding tasks).">
              <input style={{ ...input, width: "100%" }} type="number" value={f.due_offset_days ?? -7} onChange={(e) => set("due_offset_days", e.target.value)} />
            </Field>
            <Field label="For">
              <select style={{ ...input, width: "100%" }} value={f.default_role || "editor"} onChange={(e) => set("default_role", e.target.value)}>
                {TASK_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field label="Priority">
              <select style={{ ...input, width: "100%" }} value={f.priority || "normal"} onChange={(e) => set("priority", e.target.value)}>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{TASK_PRIORITY_LABELS[p]}</option>
                ))}
              </select>
            </Field>
            <Field label="Category">
              <select style={{ ...input, width: "100%" }} value={f.category || "general"} onChange={(e) => set("category", e.target.value)}>
                {Object.entries(TASK_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Description" full>
              <input style={{ ...input, width: "100%" }} value={f.description || ""} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Field label="Checklist, one per line" full>
              <textarea style={{ ...input, width: "100%", minHeight: 90, fontFamily: "inherit" }} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
            </Field>
          </FormSection>
        )}
      </form>
      <div className="modal-actions-row">
        <button className="btn-anim" style={btn} type="submit" form="tpl-form" disabled={saving}>
          {saving ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} {isNew ? "Add" : "Save"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
