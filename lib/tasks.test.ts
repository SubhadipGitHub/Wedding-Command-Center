import { describe, expect, it } from "vitest";
import {
  canTick,
  describeOffset,
  dueLabel,
  dueState,
  groupByCeremony,
  isMine,
  planRituals,
  progressByCeremony,
  sortTasks,
} from "./tasks";
import type { RitualTemplate, Task, TaskTemplate, TimelineEvent } from "./types";

// 10 Dec 2026, 12:00 IST
const NOW = new Date("2026-12-10T06:30:00Z");

function task(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    event_id: "e",
    ceremony_id: null,
    template_id: null,
    auto_key: null,
    title: id,
    notes: null,
    category: "general",
    status: "todo",
    priority: "normal",
    due_at: null,
    assignee_id: null,
    assignee_role: null,
    checklist: [],
    vendor_id: null,
    auto: false,
    done_at: null,
    done_by: null,
    created_by: null,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}

const ist = (day: string, time = "10:00") => new Date(`${day}T${time}:00+05:30`).toISOString();

describe("due dates, read in IST", () => {
  it("says where a task stands", () => {
    expect(dueState(task("a", { due_at: ist("2026-12-10", "09:00") }), NOW)).toBe("overdue");
    expect(dueState(task("b", { due_at: ist("2026-12-10", "18:00") }), NOW)).toBe("today");
    expect(dueState(task("c", { due_at: ist("2026-12-12") }), NOW)).toBe("soon");
    expect(dueState(task("d", { due_at: ist("2026-12-20") }), NOW)).toBe("later");
    expect(dueState(task("e"), NOW)).toBe("none");
    expect(dueState(task("f", { status: "done", due_at: ist("2026-12-01") }), NOW)).toBe("done");
  });

  it("labels the due date the way people say it", () => {
    expect(dueLabel(task("a", { due_at: ist("2026-12-10", "18:00") }), NOW)).toBe("Today 18:00");
    expect(dueLabel(task("b", { due_at: ist("2026-12-11") }), NOW)).toBe("Tomorrow 10:00");
    expect(dueLabel(task("c", { due_at: ist("2026-12-14") }), NOW)).toBe("In 4 days");
    expect(dueLabel(task("d", { due_at: ist("2026-12-07") }), NOW)).toBe("Overdue · 3 days");
    expect(dueLabel(task("e", { due_at: ist("2027-01-20") }), NOW)).toBe("20 Jan");
    expect(dueLabel(task("f"), NOW)).toBe("No date");
  });
});

describe("whose task, and who may tick it", () => {
  it("is mine by name, or by my role when nobody is named", () => {
    expect(isMine(task("a", { assignee_id: "u1" }), "u1", "editor")).toBe(true);
    expect(isMine(task("b", { assignee_id: "u2", assignee_role: "editor" }), "u1", "editor")).toBe(false);
    expect(isMine(task("c", { assignee_role: "editor" }), "u1", "editor")).toBe(true);
    expect(isMine(task("d", { assignee_role: "admin" }), "u1", "owner")).toBe(true); // owner covers admin work
    expect(isMine(task("e", { assignee_role: "owner" }), "u1", "admin")).toBe(false);
  });

  it("lets a coordinator tick only their own work", () => {
    expect(canTick("editor", task("a", { assignee_id: "x" }), "u1")).toBe(true);
    expect(canTick("coordinator", task("b", { assignee_id: "u1" }), "u1")).toBe(true);
    expect(canTick("coordinator", task("c", { assignee_role: "coordinator" }), "u1")).toBe(true);
    expect(canTick("coordinator", task("d", { assignee_role: "editor" }), "u1")).toBe(false);
    expect(canTick("coordinator", task("e", { assignee_id: "u2", assignee_role: "coordinator" }), "u1")).toBe(false);
    expect(canTick("viewer", task("f", { assignee_id: "u1" }), "u1")).toBe(false);
  });
});

describe("ordering and grouping", () => {
  it("puts open work first, soonest and most urgent first", () => {
    const out = sortTasks([
      task("done", { status: "done", due_at: ist("2026-12-01") }),
      task("later", { due_at: ist("2026-12-20") }),
      task("undated"),
      task("soon-low", { due_at: ist("2026-12-11"), priority: "low" }),
      task("soon-urgent", { due_at: ist("2026-12-11"), priority: "urgent" }),
    ]).map((t) => t.id);
    expect(out).toEqual(["soon-urgent", "soon-low", "later", "undated", "done"]);
  });

  it("groups under rituals in date order, wedding-wide work first", () => {
    const c = (event_id: string, name: string, event_date: string) => ({ event_id, name, event_date }) as TimelineEvent;
    const groups = groupByCeremony(
      [task("a", { ceremony_id: "biye" }), task("b"), task("c", { ceremony_id: "holud" })],
      [c("biye", "Biye", "2026-12-12"), c("holud", "Gaye Holud", "2026-12-12"), c("aiburo", "Aiburobhat", "2026-12-10")]
    );
    expect(groups.map((g) => g.label)).toEqual(["Whole wedding", "Biye", "Gaye Holud"]);
  });

  it("measures each ritual's progress and finds the next thing due", () => {
    const p = progressByCeremony(
      [
        task("a", { ceremony_id: "x", status: "done" }),
        task("b", { ceremony_id: "x", due_at: ist("2026-12-09") }),
        task("c", { ceremony_id: "x", due_at: ist("2026-12-11") }),
        task("d", { ceremony_id: "x", status: "skipped" }),
      ],
      NOW
    );
    expect(p.x).toMatchObject({ done: 1, total: 3, open: 2, overdue: 1 });
    expect(p.x.next?.id).toBe("b");
  });
});

describe("planning rituals from a tradition", () => {
  const rit = (id: string, tradition_id: string, day_offset: number, over: Partial<RitualTemplate> = {}) =>
    ({ id, tradition_id, slug: id, name: id, description: null, day_offset, default_start: null, duration_min: null, side: "both", is_private: false, dress_code_hint: null, sort_order: 0, active: true, ...over }) as RitualTemplate;
  const tt = (id: string, tradition_id: string, ritual_template_id: string | null) =>
    ({ id, tradition_id, ritual_template_id, title: id, description: null, category: "general", due_offset_days: -7, default_role: "editor", priority: "normal", checklist: [], sort_order: 0, active: true }) as TaskTemplate;

  it("places each ritual against the wedding day and counts its tasks", () => {
    const plan = planRituals({
      traditionIds: ["bengali"],
      rituals: [rit("biye", "bengali", 0), rit("holud", "bengali", 0, { sort_order: -1 }), rit("aiburo", "bengali", -2), rit("sangeet", "punjabi", -1), rit("old", "bengali", -1, { active: false })],
      taskTemplates: [tt("t1", "bengali", "biye"), tt("t2", "bengali", "biye"), tt("t3", "bengali", null), tt("t4", "punjabi", "sangeet")],
      weddingDate: "2026-12-12",
      existingTemplateIds: new Set(["aiburo"]),
    });
    expect(plan.rituals.map((r) => [r.template.id, r.date, r.taskCount, r.exists])).toEqual([
      ["aiburo", "2026-12-10", 0, true],
      ["holud", "2026-12-12", 0, false],
      ["biye", "2026-12-12", 2, false],
    ]);
    expect(plan.weddingWideTasks).toBe(1);
  });

  it("counts a hand-made ceremony of the same name as already there", () => {
    const plan = planRituals({
      traditionIds: ["bengali"],
      rituals: [rit("biye", "bengali", 0, { name: "Biye" }), rit("holud", "bengali", 0, { name: "Gaye Holud" })],
      taskTemplates: [],
      weddingDate: "2026-12-12",
      existingTemplateIds: new Set(),
      existingNames: ["  biye "],
    });
    expect(plan.rituals.map((r) => [r.template.id, r.exists])).toEqual([
      ["biye", true],
      ["holud", false],
    ]);
    const byAlias = planRituals({
      traditionIds: ["bengali"],
      rituals: [rit("holud", "bengali", 0, { name: "Gaye Holud", aliases: ["Haldi"] })],
      taskTemplates: [],
      weddingDate: "2026-12-12",
      existingTemplateIds: new Set(),
      existingNames: ["HALDI"],
    });
    expect(byAlias.rituals[0].exists).toBe(true);
  });

  it("describes an offset in words", () => {
    expect(describeOffset(0)).toBe("Wedding day");
    expect(describeOffset(-2)).toBe("2 days before");
    expect(describeOffset(1)).toBe("1 day after");
  });
});
