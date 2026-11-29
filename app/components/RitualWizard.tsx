"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CalendarHeart, CheckCircle2, Loader2, Lock, Sparkles } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost } from "../../lib/ui";
import { describeOffset, planRituals } from "../../lib/tasks";
import type { Religion, RitualTemplate, RitualTradition, TaskTemplate } from "../../lib/types";
import { Modal } from "./ui";
import { FormError } from "./StateViews";

// Turning a tradition into this wedding's rituals and to-do list.
//
// The templates are app-wide (managed under Admin → Templates); a wedding picks
// one or more traditions, previews what that adds, chooses rituals, and
// apply_traditions() (migration 20261017) writes the ceremonies and tasks.
// Applying again is safe: what is already there is left alone.

const RELIGION_LABELS: Record<Religion, string> = {
  hindu: "Hindu",
  muslim: "Muslim",
  christian: "Christian",
  sikh: "Sikh",
  other: "Other",
};

export type TemplateLibrary = {
  traditions: RitualTradition[];
  rituals: RitualTemplate[];
  tasks: TaskTemplate[];
};

/** The app-wide templates. Small enough to load whole. */
export async function loadTemplateLibrary(): Promise<TemplateLibrary> {
  const [tr, ri, ta] = await Promise.all([
    supabase.from("ritual_traditions").select("*").order("sort_order"),
    supabase.from("ritual_templates").select("*").order("day_offset").order("sort_order"),
    supabase.from("task_templates").select("*").order("sort_order"),
  ]);
  const err = tr.error || ri.error || ta.error;
  if (err) throw err;
  return {
    traditions: ((tr.data as RitualTradition[]) || []).filter((t) => t.active),
    rituals: (ri.data as RitualTemplate[]) || [],
    tasks: (ta.data as TaskTemplate[]) || [],
  };
}

/** Chips grouped by religion. Several may be picked (interfaith, two regions). */
export function TraditionPicker({
  traditions,
  value,
  onChange,
  disabled,
}: {
  traditions: RitualTradition[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const byReligion = useMemo(() => {
    const m = new Map<Religion, RitualTradition[]>();
    traditions.forEach((t) => {
      const list = m.get(t.religion) || [];
      list.push(t);
      m.set(t.religion, list);
    });
    return Array.from(m.entries());
  }, [traditions]);

  if (traditions.length === 0) {
    return (
      <p style={{ margin: 0, fontSize: 12.5, color: "var(--color-text-faint)" }}>
        No traditions are set up yet. An app administrator adds them under Admin → Templates.
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {byReligion.map(([religion, list]) => (
        <div key={religion}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>
            {RELIGION_LABELS[religion] || religion}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {list.map((t) => {
              const on = value.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={"chip-toggle" + (on ? " active" : "")}
                  aria-pressed={on}
                  disabled={disabled}
                  title={t.description || undefined}
                  onClick={() => onChange(on ? value.filter((x) => x !== t.id) : [...value, t.id])}
                >
                  {on && <CheckCircle2 size={12} aria-hidden />} {t.region || t.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function RitualWizard({
  open,
  onClose,
  eventId,
  weddingDate,
  initialTraditions,
  existingTemplateIds,
  existingNames = [],
  onApplied,
  onToast,
  describeError,
}: {
  open: boolean;
  onClose: () => void;
  eventId: string;
  weddingDate: string | null;
  initialTraditions: string[];
  /** Ritual templates this wedding already has a ceremony for. */
  existingTemplateIds: ReadonlySet<string>;
  /** Names of the wedding's ceremonies: a ritual of the same name is adopted. */
  existingNames?: string[];
  onApplied: () => Promise<void> | void;
  onToast: (msg: string, tone?: "success" | "error" | "info" | "warning") => void;
  describeError: (err: any) => string;
}) {
  const [lib, setLib] = useState<TemplateLibrary | null>(null);
  const [picked, setPicked] = useState<string[]>(initialTraditions);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPicked(initialTraditions);
    setSkip(new Set());
    setError(null);
    loadTemplateLibrary()
      .then(setLib)
      .catch((e) =>
        setError(
          /ritual_traditions|does not exist|schema cache/i.test(e?.message || "")
            ? "Rituals need the database update in supabase/migrations/20261017_rituals_and_tasks.sql (and its starter packs)."
            : describeError(e)
        )
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const plan = useMemo(
    () =>
      lib && weddingDate
        ? planRituals({ traditionIds: picked, rituals: lib.rituals, taskTemplates: lib.tasks, weddingDate, existingTemplateIds, existingNames })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lib, picked, weddingDate, existingTemplateIds, existingNames.join("|")]
  );

  const included = plan ? plan.rituals.filter((r) => !skip.has(r.template.id)) : [];
  const newRituals = included.filter((r) => !r.exists).length;
  // An existing ritual's tasks were made when it was added; only count new ones.
  const newTasks =
    included.filter((r) => !existingTemplateIds.has(r.template.id)).reduce((n, r) => n + r.taskCount, 0) + (plan?.weddingWideTasks || 0);

  async function apply() {
    if (!plan) return;
    setSaving(true);
    setError(null);
    const { data, error: err } = await supabase.rpc("apply_traditions", {
      p_event: eventId,
      p_tradition_ids: picked,
      p_include: included.map((r) => r.template.id),
    });
    setSaving(false);
    if (err) {
      setError(describeError(err));
      return;
    }
    const d = (data || {}) as { rituals_added?: number; rituals_linked?: number; tasks_added?: number };
    onToast(
      d.rituals_added || d.tasks_added || d.rituals_linked
        ? `${d.rituals_added || 0} ritual${d.rituals_added === 1 ? "" : "s"} added${
            d.rituals_linked ? `, ${d.rituals_linked} of yours linked` : ""
          }, ${d.tasks_added || 0} task${d.tasks_added === 1 ? "" : "s"}.`
        : "Traditions saved. Everything was already in place."
    );
    await onApplied();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="Set up rituals" icon={CalendarHeart} maxWidth={760}>
      <FormError message={error} />
      <p style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 0 }}>
        Pick the traditions this wedding follows. Each brings its rituals, placed around the wedding day, and the work each one needs. You can
        rename, move or drop anything afterwards on the Events tab, and applying again never duplicates.
      </p>

      {!weddingDate ? (
        <div className="room-dialog-error" role="alert">
          Set the wedding date first (Sharing → event details): every ritual is placed relative to it.
        </div>
      ) : !lib ? (
        !error && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--color-text-muted)" }}>
            <Loader2 size={15} className="spin" /> Loading traditions…
          </div>
        )
      ) : (
        <>
          <TraditionPicker traditions={lib.traditions} value={picked} onChange={setPicked} disabled={saving} />

          {plan && plan.rituals.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={13} aria-hidden /> What this adds
              </div>
              <ul className="ritual-plan">
                {plan.rituals.map((r) => {
                  const on = !skip.has(r.template.id);
                  return (
                    <li key={r.template.id} className={on ? "" : "is-off"}>
                      <label>
                        <input
                          type="checkbox"
                          className="checkbox-input"
                          checked={on}
                          disabled={existingTemplateIds.has(r.template.id)}
                          onChange={() =>
                            setSkip((s) => {
                              const next = new Set(s);
                              if (next.has(r.template.id)) next.delete(r.template.id);
                              else next.add(r.template.id);
                              return next;
                            })
                          }
                        />
                        <span className="ritual-plan-name">
                          {r.template.name}
                          {r.template.is_private && (
                            <span title="Family only: not offered to guests by default">
                              <Lock size={11} aria-label="Family only" />
                            </span>
                          )}
                        </span>
                      </label>
                      <span className="ritual-plan-meta">
                        {new Date(`${r.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
                        {r.template.default_start ? ` · ${r.template.default_start.slice(0, 5)}` : ""} · {describeOffset(r.template.day_offset)}
                        {r.template.side !== "both" ? ` · ${r.template.side}'s side` : ""}
                      </span>
                      <span className="ritual-plan-tasks">
                        {r.exists
                          ? existingTemplateIds.has(r.template.id)
                            ? "Already added"
                            : `Uses your ${r.template.name} · ${r.taskCount} task${r.taskCount === 1 ? "" : "s"}`
                          : `${r.taskCount} task${r.taskCount === 1 ? "" : "s"}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {plan.weddingWideTasks > 0 && (
                <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "8px 0 0" }}>
                  Plus {plan.weddingWideTasks} task{plan.weddingWideTasks === 1 ? "" : "s"} for the wedding as a whole (the priest, the cards).
                </p>
              )}
            </div>
          )}
          {plan && picked.length > 0 && plan.rituals.length === 0 && (
            <p style={{ fontSize: 12.5, color: "var(--color-text-faint)" }}>These traditions have no rituals set up yet.</p>
          )}
        </>
      )}

      <div className="modal-actions-row">
        <button type="button" className="btn-anim" style={btn} disabled={!plan || picked.length === 0 || saving} onClick={apply}>
          {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
          {saving ? "Adding…" : newRituals || newTasks ? `Add ${newRituals} ritual${newRituals === 1 ? "" : "s"} · ${newTasks} tasks` : "Save traditions"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
