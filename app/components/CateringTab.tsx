"use client";

// The Catering tab: one card per ceremony, each with the meals served at it.
// A meal holds its caterer, its menu, and three plate counts side by side:
// the estimate (worked out from the guest list, never stored), the number
// given to the caterer, and the number served. With money, how the caterer
// prices it and what that comes to. See lib/catering.ts and migration 20261031.
//
// Writes go straight to the database (no offline queue): every control that
// writes is hidden when canEdit is false, which the deck passes as false
// offline as well as for read-only roles.

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  IndianRupee,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  Soup,
  Trash2,
  Users,
  UtensilsCrossed,
  Wand2,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, card, input, td, th } from "../../lib/ui";
import { downloadCSV, type CsvCell } from "../../lib/csv";
import { formatINR, formatShortDate } from "../../lib/format";
import type { Guest, TimelineEvent, Vendor } from "../../lib/types";
import {
  BILL_ON,
  BILL_ON_LABELS,
  COURSES,
  MENU_DIETS,
  PLATE_LINES,
  PLATE_LINE_LABELS,
  PRICING_LABELS,
  PRICING_MODES,
  actualOf,
  cateringCost,
  countColumns,
  estimateCounts,
  estimatePlates,
  guaranteedOf,
  mealTitle,
  menuByCourse,
  plateVariance,
  suggestGuarantee,
  totalOf,
  varianceTone,
  type BillOn,
  type CateringMeal,
  type CateringRates,
  type MenuDiet,
  type MenuItem,
  type PlateCounts,
  type PlateEstimate,
  type PlateLine,
  type PricingMode,
} from "../../lib/catering";
import { DropdownMenu, KpiGroup, KpiGroups, Modal, SectionHeader, Tile } from "./ui";
import { Field, FormSection } from "./forms";
import { ErrorState, FormError, SectionSkeleton, type ToastOptions, type ToastTone } from "./StateViews";
import type { CateringData } from "./useCateringData";

type Props = {
  eventId: string;
  /** The leaf ceremonies, in the deck's order. */
  ceremonies: TimelineEvent[];
  guests: Guest[];
  vendors: Vendor[];
  data: CateringData;
  /** Write access and online. */
  canEdit: boolean;
  canDelete: (row: { created_by?: string | null }) => boolean;
  showMoney: boolean;
  onToast: (msg: string, tone?: ToastTone, options?: ToastOptions) => void;
  describeError: (err: any) => string;
};

const DIET_TONE: Record<MenuDiet, string> = {
  veg: "var(--color-success-fg)",
  "non-veg": "var(--color-danger-fg)",
  jain: "var(--color-warning-fg)",
};

const DIET_LABEL: Record<MenuDiet, string> = { veg: "Veg", "non-veg": "Non-veg", jain: "Jain" };

const courseLabel = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : String(n));

function signed(n: number | null): string {
  if (n === null) return "—";
  return n > 0 ? `+${n}` : String(n);
}

function shareText(share: number | null): string {
  if (share === null) return "";
  const pct = Math.round(share * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

function DietDot({ diet }: { diet: MenuDiet }) {
  return (
    <span
      aria-hidden
      style={{
        display: "inline-block",
        width: 9,
        height: 9,
        borderRadius: 2,
        border: `1.5px solid ${DIET_TONE[diet]}`,
        padding: 1,
        boxSizing: "content-box",
        flexShrink: 0,
      }}
    >
      <span style={{ display: "block", width: "100%", height: "100%", borderRadius: "50%", background: DIET_TONE[diet] }} />
    </span>
  );
}

function VariancePill({ diff, share }: { diff: number | null; share: number | null }) {
  if (diff === null) return <span style={{ color: "var(--color-text-faint)" }}>—</span>;
  const tone = varianceTone(share);
  const fg = tone === "success" ? "var(--color-success-fg)" : tone === "warning" ? "var(--color-warning-fg)" : "var(--color-text-muted)";
  const bg = tone === "success" ? "var(--color-success-bg)" : tone === "warning" ? "var(--color-warning-bg)" : "var(--color-surface-alt)";
  return (
    <span className="status-pill" style={{ background: bg, color: fg }} title={share === null ? undefined : `${shareText(share)} against the guarantee`}>
      {signed(diff)}
      {share !== null && <span style={{ opacity: 0.8, marginLeft: 4 }}>{shareText(share)}</span>}
    </span>
  );
}

export default function CateringTab({ eventId, ceremonies, guests, vendors, data, canEdit, canDelete, showMoney, onToast, describeError }: Props) {
  const { meals, items, rates, loading, error } = data;
  const [editingMeal, setEditingMeal] = useState<{ meal: CateringMeal | null; ceremony: string } | null>(null);
  const [platesFor, setPlatesFor] = useState<CateringMeal | null>(null);
  const [dishFor, setDishFor] = useState<{ meal: CateringMeal; dish: MenuItem | null } | null>(null);
  const [pricingFor, setPricingFor] = useState<CateringMeal | null>(null);

  const ceremonyName = useMemo(() => Object.fromEntries(ceremonies.map((c) => [c.event_id, c.name])), [ceremonies]);
  const vendorName = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v.name])), [vendors]);
  const mealsByCeremony = useMemo(() => {
    const m: Record<string, CateringMeal[]> = {};
    meals.forEach((x) => (m[x.ceremony] ||= []).push(x));
    Object.values(m).forEach((l) => l.sort((a, b) => a.sort_order - b.sort_order || a.meal_label.localeCompare(b.meal_label)));
    return m;
  }, [meals]);
  const itemsByMeal = useMemo(() => {
    const m: Record<string, MenuItem[]> = {};
    items.forEach((x) => (m[x.meal_id] ||= []).push(x));
    return m;
  }, [items]);
  const estimates = useMemo(() => {
    const m: Record<string, PlateEstimate> = {};
    ceremonies.forEach((c) => (m[c.event_id] = estimatePlates(guests, c.event_id)));
    return m;
  }, [guests, ceremonies]);

  // The headline, over every meal: what the caterers were told and what they served.
  const summary = useMemo(() => {
    const g = meals.map((m) => totalOf(guaranteedOf(m)));
    const a = meals.map((m) => totalOf(actualOf(m)));
    const paired = meals.filter((_, i) => g[i] !== null && a[i] !== null);
    const pg = paired.reduce((n, m) => n + (totalOf(guaranteedOf(m)) || 0), 0);
    const pa = paired.reduce((n, m) => n + (totalOf(actualOf(m)) || 0), 0);
    const sum = (l: (number | null)[]) => (l.some((x) => x !== null) ? l.reduce<number>((n, x) => n + (x || 0), 0) : null);
    const diff = paired.length ? pa - pg : null;
    let billed: number | null = null;
    if (showMoney)
      meals.forEach((m) => {
        const c = cateringCost(m, rates[m.id]);
        if (c.billed) billed = (billed || 0) + c.billed.amount;
      });
    return {
      guaranteed: sum(g),
      served: sum(a),
      diff,
      share: diff !== null && pg > 0 ? diff / pg : null,
      recorded: a.filter((x) => x !== null).length,
      billed: billed as number | null,
    };
  }, [meals, rates, showMoney]);

  async function deleteMeal(m: CateringMeal) {
    const title = mealTitle(m, ceremonyName[m.ceremony] || m.ceremony);
    const n = (itemsByMeal[m.id] || []).length;
    if (!window.confirm(`Delete ${title}?${n ? ` Its menu of ${n} dish${n === 1 ? "" : "es"} goes with it.` : ""} This can't be undone.`)) return;
    const { error: e } = await supabase.from("catering_meals").delete().eq("id", m.id);
    if (e) return onToast(describeError(e), "error");
    onToast(`Deleted ${title}.`);
    await data.reload();
  }

  async function deleteDish(d: MenuItem) {
    const { error: e } = await supabase.from("catering_menu_items").delete().eq("id", d.id);
    if (e) return onToast(describeError(e), "error");
    onToast(`Took ${d.name} off the menu.`);
    await data.reload();
  }

  function exportPlates() {
    const rows: CsvCell[][] = [["Ceremony", "Meal", "Caterer", "Line", "Estimated", "Guaranteed", "Served", "Difference"]];
    ceremonies.forEach((c) =>
      (mealsByCeremony[c.event_id] || []).forEach((m) => {
        const est = estimateCounts(estimates[c.event_id]);
        const v = plateVariance(m);
        PLATE_LINES.forEach((l) =>
          rows.push([c.name, m.meal_label || null, m.vendor_id ? vendorName[m.vendor_id] : null, PLATE_LINE_LABELS[l], est[l], v.lines[l].guaranteed, v.lines[l].actual, v.lines[l].diff])
        );
        rows.push([c.name, m.meal_label || null, null, "Not decided (estimate only)", estimates[c.event_id].undecided, null, null, null]);
      })
    );
    downloadCSV("catering-plates.csv", rows);
  }

  function exportMenus() {
    const rows: CsvCell[][] = [["Ceremony", "Meal", "Course", "Dish", "Diet", "Notes"]];
    ceremonies.forEach((c) =>
      (mealsByCeremony[c.event_id] || []).forEach((m) =>
        menuByCourse(itemsByMeal[m.id] || []).forEach((g) =>
          g.items.forEach((d) => rows.push([c.name, m.meal_label || null, courseLabel(g.course), d.name, DIET_LABEL[d.diet], d.notes]))
        )
      )
    );
    downloadCSV("catering-menus.csv", rows);
  }

  const header = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
      <SectionHeader
        icon={UtensilsCrossed}
        title="Catering"
        help="What each ceremony serves and how many plates. The estimate comes from confirmed RSVPs and their meal preference; give the caterer a guaranteed count, then record what was actually served after the meal."
      />
      <DropdownMenu
        align="right"
        trigger={(o, toggle) => (
          <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
            Actions <ChevronDown size={13} style={{ transform: o ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
          </button>
        )}
        items={[
          { label: "Export plate counts (CSV)", icon: Download, onClick: exportPlates },
          { label: "Export menus (CSV)", icon: Download, onClick: exportMenus },
        ]}
      />
    </div>
  );

  if (error) {
    return (
      <div style={card}>
        {header}
        <ErrorState
          title="Catering couldn't be loaded"
          message="If this wedding's database hasn't had the catering update (migration 20261031), ask whoever runs it to apply it. Otherwise check your connection and try again."
          onRetry={() => void data.reload()}
        />
      </div>
    );
  }

  if (loading && meals.length === 0) {
    return (
      <div style={card}>
        {header}
        <SectionSkeleton />
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={card}>
        {header}
        <KpiGroups>
          <KpiGroup icon={Soup} title="Plates" note="Added up over every meal. Served against guaranteed counts only the meals where both were recorded.">
            <Tile label="Meals planned" value={meals.length} icon={UtensilsCrossed} tone="brand" />
            <Tile label="Guaranteed" value={fmt(summary.guaranteed)} icon={ClipboardCheck} tone={summary.guaranteed === null ? "muted" : "info"} />
            <Tile
              label="Served"
              value={fmt(summary.served)}
              sub={meals.length ? `${summary.recorded} of ${meals.length} recorded` : undefined}
              icon={Users}
              tone={summary.served === null ? "muted" : "success"}
            />
            <Tile
              label="Difference"
              value={summary.diff === null ? "—" : signed(summary.diff)}
              sub={shareText(summary.share) || undefined}
              icon={Soup}
              tone={varianceTone(summary.share)}
            />
            {showMoney && <Tile label="Catering bill" value={summary.billed === null ? "—" : formatINR(summary.billed)} icon={IndianRupee} tone={summary.billed === null ? "muted" : "brand"} />}
          </KpiGroup>
        </KpiGroups>
      </div>

      {ceremonies.length === 0 && (
        <div style={card}>
          <p style={{ margin: 0, color: "var(--color-text-muted)" }}>No ceremonies yet. Add them under Invitation → Events, and each one gets a card here to plan its meals.</p>
        </div>
      )}

      {ceremonies.map((c) => {
        const list = mealsByCeremony[c.event_id] || [];
        const est = estimates[c.event_id];
        return (
          <section key={c.event_id} style={card} aria-label={c.name}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontFamily: "var(--font-heading)" }}>{c.name}</h3>
                <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--color-text-muted)" }}>
                  {c.event_date ? formatShortDate(c.event_date) + " · " : ""}
                  {est.confirmed} confirmed {est.confirmed === 1 ? "person" : "people"}
                  {est.unanswered > 0 ? ` · up to ${est.unanswered} more yet to reply` : ""}
                  {est.under2 > 0 ? ` · ${est.under2} under-2${est.under2 === 1 ? "" : "s"} (no plate)` : ""}
                </p>
              </div>
              {canEdit && (
                <button type="button" className="btn-anim" style={list.length ? btnGhost : btn} onClick={() => setEditingMeal({ meal: null, ceremony: c.event_id })}>
                  <Plus size={14} /> {list.length ? "Add another meal" : "Plan a meal"}
                </button>
              )}
            </div>

            {list.length === 0 && (
              <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
                No meal planned yet. The guest list says {est.veg + est.undecided} veg, {est["non-veg"]} non-veg and {est.jain} jain plates so far
                {est.undecided > 0 ? ` (${est.undecided} of the veg haven't said)` : ""}.
              </p>
            )}

            {list.map((m) => (
              <MealCard
                key={m.id}
                meal={m}
                title={mealTitle(m, c.name)}
                caterer={m.vendor_id ? vendorName[m.vendor_id] || null : null}
                estimate={est}
                dishes={itemsByMeal[m.id] || []}
                rates={rates[m.id]}
                showMoney={showMoney}
                canEdit={canEdit}
                canDeleteMeal={canEdit && canDelete(m)}
                canDeleteDish={(d) => canEdit && canDelete(d)}
                onEdit={() => setEditingMeal({ meal: m, ceremony: m.ceremony })}
                onPlates={() => setPlatesFor(m)}
                onAddDish={() => setDishFor({ meal: m, dish: null })}
                onEditDish={(d) => setDishFor({ meal: m, dish: d })}
                onDeleteDish={deleteDish}
                onPricing={() => setPricingFor(m)}
                onDelete={() => void deleteMeal(m)}
              />
            ))}
          </section>
        );
      })}

      {editingMeal && (
        <MealModal
          eventId={eventId}
          meal={editingMeal.meal}
          ceremony={editingMeal.ceremony}
          ceremonies={ceremonies}
          vendors={vendors}
          taken={meals}
          onClose={() => setEditingMeal(null)}
          onSaved={async (msg) => {
            setEditingMeal(null);
            onToast(msg);
            await data.reload();
          }}
          describeError={describeError}
        />
      )}
      {platesFor && (
        <PlatesModal
          meal={platesFor}
          title={mealTitle(platesFor, ceremonyName[platesFor.ceremony] || platesFor.ceremony)}
          estimate={estimates[platesFor.ceremony] || estimatePlates(guests, platesFor.ceremony)}
          onClose={() => setPlatesFor(null)}
          onSaved={async (msg) => {
            setPlatesFor(null);
            onToast(msg);
            await data.reload();
          }}
          describeError={describeError}
        />
      )}
      {dishFor && (
        <DishModal
          eventId={eventId}
          meal={dishFor.meal}
          dish={dishFor.dish}
          nextSort={(itemsByMeal[dishFor.meal.id] || []).reduce((n, d) => Math.max(n, d.sort_order), 0) + 1}
          onClose={() => setDishFor(null)}
          onSaved={async (msg, again) => {
            if (!again) setDishFor(null);
            onToast(msg);
            await data.reload();
          }}
          describeError={describeError}
        />
      )}
      {pricingFor && showMoney && (
        <PricingModal
          eventId={eventId}
          meal={pricingFor}
          title={mealTitle(pricingFor, ceremonyName[pricingFor.ceremony] || pricingFor.ceremony)}
          rates={rates[pricingFor.id]}
          onClose={() => setPricingFor(null)}
          onSaved={async (msg) => {
            setPricingFor(null);
            onToast(msg);
            await data.reload();
          }}
          describeError={describeError}
        />
      )}
    </div>
  );
}

// ---- one meal ---------------------------------------------------------------------

function MealCard({
  meal,
  title,
  caterer,
  estimate,
  dishes,
  rates,
  showMoney,
  canEdit,
  canDeleteMeal,
  canDeleteDish,
  onEdit,
  onPlates,
  onAddDish,
  onEditDish,
  onDeleteDish,
  onPricing,
  onDelete,
}: {
  meal: CateringMeal;
  title: string;
  caterer: string | null;
  estimate: PlateEstimate;
  dishes: MenuItem[];
  rates: CateringRates | undefined;
  showMoney: boolean;
  canEdit: boolean;
  canDeleteMeal: boolean;
  canDeleteDish: (d: MenuItem) => boolean;
  onEdit: () => void;
  onPlates: () => void;
  onAddDish: () => void;
  onEditDish: (d: MenuItem) => void;
  onDeleteDish: (d: MenuItem) => void;
  onPricing: () => void;
  onDelete: () => void;
}) {
  const est = estimateCounts(estimate);
  const v = plateVariance(meal);
  const courses = menuByCourse(dishes);
  const cost = showMoney ? cateringCost(meal, rates) : null;

  const lineRow = (l: PlateLine) => {
    const lv = v.lines[l];
    if (est[l] === null && lv.guaranteed === null && lv.actual === null) return null;
    return (
      <tr key={l} style={{ borderTop: "1px solid var(--color-border)" }}>
        <td style={td}>{PLATE_LINE_LABELS[l]}</td>
        <td style={{ ...td, textAlign: "right" }}>{fmt(est[l])}</td>
        <td style={{ ...td, textAlign: "right" }}>{fmt(lv.guaranteed)}</td>
        <td style={{ ...td, textAlign: "right" }}>{fmt(lv.actual)}</td>
        <td style={{ ...td, textAlign: "right" }}>
          <VariancePill diff={lv.diff} share={lv.share} />
        </td>
      </tr>
    );
  };

  return (
    <article style={{ marginTop: 14, padding: 14, border: "1px solid var(--color-border)", borderRadius: 12, background: "var(--color-surface)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <h4 style={{ margin: 0, fontSize: 14.5 }}>{title}</h4>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--color-text-muted)" }}>
            {caterer ? `Caterer: ${caterer}` : "No caterer picked"}
            {meal.guaranteed_at ? ` · count given ${formatShortDate(meal.guaranteed_at.slice(0, 10))}` : ""}
            {meal.actual_recorded_at ? ` · served recorded ${formatShortDate(meal.actual_recorded_at.slice(0, 10))}` : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {canEdit && (
            <button type="button" className="btn-anim" style={btn} onClick={onPlates}>
              <ClipboardCheck size={14} /> Plate counts
            </button>
          )}
          {canEdit && (
            <DropdownMenu
              align="right"
              trigger={(_o, toggle) => (
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 7 }} onClick={toggle} aria-label={`Actions for ${title}`}>
                  <MoreVertical size={15} />
                </button>
              )}
              items={[
                { label: "Edit meal", icon: Pencil, onClick: onEdit },
                { label: "Add a dish", icon: Plus, onClick: onAddDish },
                ...(showMoney ? [{ label: "Pricing", icon: IndianRupee, onClick: onPricing }] : []),
                ...(canDeleteMeal ? [{ label: "Delete meal", icon: Trash2, onClick: onDelete, danger: true }] : []),
              ]}
            />
          )}
        </div>
      </div>

      <div className="scroll-x" style={{ marginTop: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 460 }}>
          <thead>
            <tr>
              <th style={th}>Plates</th>
              <th style={{ ...th, textAlign: "right" }} title="From confirmed RSVPs and their meal preference">
                Estimated
              </th>
              <th style={{ ...th, textAlign: "right" }}>Guaranteed</th>
              <th style={{ ...th, textAlign: "right" }}>Served</th>
              <th style={{ ...th, textAlign: "right" }}>Difference</th>
            </tr>
          </thead>
          <tbody>
            {lineRow("veg")}
            {lineRow("non-veg")}
            {lineRow("jain")}
            {estimate.undecided > 0 && (
              <tr style={{ borderTop: "1px solid var(--color-border)", color: "var(--color-text-muted)" }}>
                <td style={td}>Not decided</td>
                <td style={{ ...td, textAlign: "right" }} title="No preference, something else, or not said. Filling from the estimate counts them as veg.">
                  {estimate.undecided}
                </td>
                <td style={td} colSpan={3} />
              </tr>
            )}
            {lineRow("kids")}
            {lineRow("staff")}
            <tr style={{ borderTop: "2px solid var(--color-border)", fontWeight: 600 }}>
              <td style={td}>Total</td>
              <td style={{ ...td, textAlign: "right" }}>{estimate.confirmed}</td>
              <td style={{ ...td, textAlign: "right" }}>{fmt(v.total.guaranteed)}</td>
              <td style={{ ...td, textAlign: "right" }}>{fmt(v.total.actual)}</td>
              <td style={{ ...td, textAlign: "right" }}>
                <VariancePill diff={v.total.diff} share={v.total.share} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {showMoney && (
        <div style={{ marginTop: 10, fontSize: 13, display: "flex", gap: "4px 16px", flexWrap: "wrap", alignItems: "center", color: "var(--color-text-muted)" }}>
          <IndianRupee size={13} aria-hidden />
          {!rates || rates.pricing === "none" ? (
            <span>
              Not priced here.{" "}
              {canEdit && (
                <button type="button" onClick={onPricing} style={{ border: "none", background: "none", padding: 0, font: "inherit", color: "var(--color-primary)", cursor: "pointer" }}>
                  Add how the caterer charges
                </button>
              )}
            </span>
          ) : (
            <>
              <span>{PRICING_LABELS[rates.pricing]}</span>
              {cost?.guaranteed && <span>Guaranteed {formatINR(cost.guaranteed.amount)}</span>}
              {cost?.actual && <span>Served {formatINR(cost.actual.amount)}</span>}
              {cost?.billed && (
                <strong style={{ color: "var(--color-text)" }}>
                  Bill {formatINR(cost.billed.amount)}
                  <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}> (on {cost.billedOn === "actual" ? "served" : "guaranteed"})</span>
                </strong>
              )}
              {cost?.billed && cost.billed.unpriced.length > 0 && (
                <span style={{ color: "var(--color-warning-fg)" }}>No rate yet for {cost.billed.unpriced.map((l) => PLATE_LINE_LABELS[l].toLowerCase()).join(", ")}</span>
              )}
            </>
          )}
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
          <h5 style={{ margin: 0, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--color-text-muted)" }}>
            Menu{dishes.length ? ` · ${dishes.length} dish${dishes.length === 1 ? "" : "es"}` : ""}
          </h5>
          {canEdit && (
            <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12.5 }} onClick={onAddDish}>
              <Plus size={13} /> Add a dish
            </button>
          )}
        </div>
        {dishes.length === 0 ? (
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-text-faint)" }}>No dishes yet{canEdit ? " — add the caterer's final menu, course by course." : "."}</p>
        ) : (
          <div className="catering-menu">
            {courses.map((g) => (
              <div key={g.course} className="catering-course">
                <div className="catering-course-title">{courseLabel(g.course)}</div>
                <ul>
                  {g.items.map((d) => (
                    <li key={d.id}>
                      <DietDot diet={d.diet} />
                      <span className="sr-only">{DIET_LABEL[d.diet]}: </span>
                      <span style={{ minWidth: 0 }}>
                        {d.name}
                        {d.notes && <span style={{ color: "var(--color-text-muted)" }}> — {d.notes}</span>}
                      </span>
                      {canEdit && (
                        <span className="catering-dish-actions">
                          <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 4, border: "none" }} onClick={() => onEditDish(d)} aria-label={`Edit ${d.name}`}>
                            <Pencil size={12} />
                          </button>
                          {canDeleteDish(d) && (
                            <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 4, border: "none" }} onClick={() => onDeleteDish(d)} aria-label={`Remove ${d.name}`}>
                              <Trash2 size={12} />
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      {meal.notes && <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--color-text-muted)" }}>{meal.notes}</p>}
    </article>
  );
}

// ---- dialogs ----------------------------------------------------------------------

function ModalActions({ saving, label, formId, onClose, extra }: { saving: boolean; label: string; formId: string; onClose: () => void; extra?: React.ReactNode }) {
  return (
    <div className="modal-actions-row">
      <button className="btn-anim" style={btn} type="submit" form={formId} disabled={saving}>
        {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
        {label}
      </button>
      {extra}
      <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

function MealModal({
  eventId,
  meal,
  ceremony: initialCeremony,
  ceremonies,
  vendors,
  taken,
  onClose,
  onSaved,
  describeError,
}: {
  eventId: string;
  meal: CateringMeal | null;
  ceremony: string;
  ceremonies: TimelineEvent[];
  vendors: Vendor[];
  taken: CateringMeal[];
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  describeError: (err: any) => string;
}) {
  const [ceremony, setCeremony] = useState(meal?.ceremony || initialCeremony);
  const [label, setLabel] = useState(meal?.meal_label || "");
  const [vendor, setVendor] = useState(meal?.vendor_id || "");
  const [notes, setNotes] = useState(meal?.notes || "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Caterers first: a vendor filed under food is almost always the one.
  const sorted = useMemo(
    () => vendors.slice().sort((a, b) => Number(b.category === "food") - Number(a.category === "food") || a.name.localeCompare(b.name)),
    [vendors]
  );
  const firstMeal = !meal && !taken.some((t) => t.ceremony === ceremony);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const meal_label = label.trim();
    if (taken.some((t) => t.id !== meal?.id && t.ceremony === ceremony && t.meal_label.trim().toLowerCase() === meal_label.toLowerCase()))
      return setError(meal_label ? `This ceremony already has a meal called "${meal_label}".` : "This ceremony already has a meal. Give this one a name, such as lunch or dinner.");
    const payload = { ceremony, meal_label, vendor_id: vendor || null, notes: notes.trim() || null };
    setSaving(true);
    const res = meal
      ? await supabase.from("catering_meals").update(payload).eq("id", meal.id)
      : await supabase.from("catering_meals").insert({ ...payload, event_id: eventId, sort_order: taken.filter((t) => t.ceremony === ceremony).length });
    setSaving(false);
    if (res.error) return setError(describeError(res.error));
    const name = ceremonies.find((c) => c.event_id === ceremony)?.name || ceremony;
    await onSaved(meal ? `Saved ${mealTitle({ meal_label }, name)}.` : `Planned ${mealTitle({ meal_label }, name)}.`);
  }

  return (
    <Modal open onClose={onClose} title={meal ? "Edit meal" : "Plan a meal"} icon={meal ? Pencil : UtensilsCrossed}>
      <FormError message={error} />
      <form id="meal-form" onSubmit={save}>
        <FormSection title="The meal" required>
          <Field label="Ceremony" required>
            <select style={{ ...input, width: "100%" }} value={ceremony} onChange={(e) => setCeremony(e.target.value)}>
              {ceremonies.map((c) => (
                <option key={c.event_id} value={c.event_id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Which meal" help={firstMeal ? "Leave blank when the ceremony has one meal. Name it (lunch, dinner, hi-tea) when it has more." : "Lunch, dinner, hi-tea: what tells this meal apart from the ceremony's others."}>
            <input style={{ ...input, width: "100%" }} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder={firstMeal ? "Optional" : "Dinner"} />
          </Field>
        </FormSection>
        <FormSection title="Details">
          <Field label="Caterer" help="One of your vendors. Add the caterer under Vendors first if they aren't here.">
            <select style={{ ...input, width: "100%" }} value={vendor} onChange={(e) => setVendor(e.target.value)}>
              <option value="">Not picked yet</option>
              {sorted.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.category === "food" ? " (catering)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Notes" full>
            <textarea style={{ ...input, width: "100%", minHeight: 60, fontFamily: "inherit" }} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Serving style, timings, counters to set up" />
          </Field>
        </FormSection>
      </form>
      <ModalActions saving={saving} label={meal ? "Save" : "Plan meal"} formId="meal-form" onClose={onClose} />
    </Modal>
  );
}

const toInput = (n: number | null) => (n === null ? "" : String(n));
const fromInput = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const n = Math.round(Number(t));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

function PlatesModal({
  meal,
  title,
  estimate,
  onClose,
  onSaved,
  describeError,
}: {
  meal: CateringMeal;
  title: string;
  estimate: PlateEstimate;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  describeError: (err: any) => string;
}) {
  const initial = (c: PlateCounts) => Object.fromEntries(PLATE_LINES.map((l) => [l, toInput(c[l])])) as Record<PlateLine, string>;
  const [guaranteed, setGuaranteed] = useState(initial(guaranteedOf(meal)));
  const [actual, setActual] = useState(initial(actualOf(meal)));
  const [buffer, setBuffer] = useState(String(meal.buffer_pct || 0));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function fill() {
    const s = suggestGuarantee(estimate, Number(buffer) || 0, { kids: fromInput(guaranteed.kids), staff: fromInput(guaranteed.staff) });
    setGuaranteed(initial(s));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const bad = PLATE_LINES.find((l) => (guaranteed[l].trim() && fromInput(guaranteed[l]) === null) || (actual[l].trim() && fromInput(actual[l]) === null));
    if (bad) return setError(`${PLATE_LINE_LABELS[bad]}: plates are a whole number, 0 or more.`);
    const pct = Math.round(Number(buffer));
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) return setError("The buffer is a percentage from 0 to 50.");
    const g = Object.fromEntries(PLATE_LINES.map((l) => [l, fromInput(guaranteed[l])])) as PlateCounts;
    const a = Object.fromEntries(PLATE_LINES.map((l) => [l, fromInput(actual[l])])) as PlateCounts;
    setSaving(true);
    const { error: err } = await supabase
      .from("catering_meals")
      .update({ ...countColumns("guaranteed", g), ...countColumns("actual", a), buffer_pct: pct })
      .eq("id", meal.id);
    setSaving(false);
    if (err) return setError(describeError(err));
    await onSaved(`Saved the plate counts for ${title}.`);
  }

  const num = (v: Record<PlateLine, string>, set: (x: Record<PlateLine, string>) => void, l: PlateLine, label: string) => (
    <input
      style={{ ...input, width: "100%", textAlign: "right" }}
      type="number"
      inputMode="numeric"
      min={0}
      step={1}
      value={v[l]}
      onChange={(e) => set({ ...v, [l]: e.target.value })}
      aria-label={`${label}: ${PLATE_LINE_LABELS[l]}`}
    />
  );

  const gTotal = totalOf(Object.fromEntries(PLATE_LINES.map((l) => [l, fromInput(guaranteed[l])])) as PlateCounts);
  const aTotal = totalOf(Object.fromEntries(PLATE_LINES.map((l) => [l, fromInput(actual[l])])) as PlateCounts);

  return (
    <Modal open onClose={onClose} title={`Plates · ${title}`} icon={ClipboardCheck}>
      <FormError message={error} />
      <form id="plates-form" onSubmit={save}>
        <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--color-text-muted)" }}>
          The guest list says {estimate.confirmed} confirmed: {estimate.veg} veg, {estimate["non-veg"]} non-veg, {estimate.jain} jain
          {estimate.undecided ? `, ${estimate.undecided} not decided` : ""}
          {estimate.unanswered ? `. Up to ${estimate.unanswered} more haven't replied` : ""}.
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 14 }}>
          <Field label="Buffer %" help="Extra plates on top of the estimate, rounded up. Caterers usually suggest 5–10%.">
            <input style={{ ...input, width: 90 }} type="number" inputMode="numeric" min={0} max={50} value={buffer} onChange={(e) => setBuffer(e.target.value)} />
          </Field>
          <button type="button" className="btn-anim" style={btnGhost} onClick={fill}>
            <Wand2 size={14} /> Fill guarantee from estimate
          </button>
        </div>
        <div className="scroll-x">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 380 }}>
            <thead>
              <tr>
                <th style={th}>Plates</th>
                <th style={{ ...th, textAlign: "right" }}>Estimated</th>
                <th style={{ ...th, width: 110 }}>Guaranteed</th>
                <th style={{ ...th, width: 110 }}>Served</th>
              </tr>
            </thead>
            <tbody>
              {PLATE_LINES.map((l) => (
                <tr key={l} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={td}>{PLATE_LINE_LABELS[l]}</td>
                  <td style={{ ...td, textAlign: "right", color: "var(--color-text-muted)" }}>
                    {l === "veg" && estimate.undecided ? `${estimate.veg} + ${estimate.undecided}` : fmt(estimateCounts(estimate)[l])}
                  </td>
                  <td style={{ ...td, padding: "6px 4px" }}>{num(guaranteed, setGuaranteed, l, "Guaranteed")}</td>
                  <td style={{ ...td, padding: "6px 4px" }}>{num(actual, setActual, l, "Served")}</td>
                </tr>
              ))}
              <tr style={{ borderTop: "2px solid var(--color-border)", fontWeight: 600 }}>
                <td style={td}>Total</td>
                <td style={{ ...td, textAlign: "right" }}>{estimate.confirmed}</td>
                <td style={{ ...td, textAlign: "right" }}>{fmt(gTotal)}</td>
                <td style={{ ...td, textAlign: "right" }}>{fmt(aTotal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--color-text-muted)" }}>
          Kids&apos; plates and staff meals aren&apos;t in the guest list: enter what you agreed with the caterer. Fill in Served after the meal, from the caterer&apos;s final count or bill.
        </p>
      </form>
      <ModalActions saving={saving} label="Save counts" formId="plates-form" onClose={onClose} />
    </Modal>
  );
}

function DishModal({
  eventId,
  meal,
  dish,
  nextSort,
  onClose,
  onSaved,
  describeError,
}: {
  eventId: string;
  meal: CateringMeal;
  dish: MenuItem | null;
  nextSort: number;
  onClose: () => void;
  onSaved: (msg: string, again: boolean) => Promise<void>;
  describeError: (err: any) => string;
}) {
  const [course, setCourse] = useState(dish?.course || "mains");
  const [name, setName] = useState(dish?.name || "");
  const [diet, setDiet] = useState<MenuDiet>(dish?.diet || "veg");
  const [notes, setNotes] = useState(dish?.notes || "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [again, setAgain] = useState(false);
  const [added, setAdded] = useState(0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Name the dish.");
    const payload = { course, name: name.trim(), diet, notes: notes.trim() || null };
    setSaving(true);
    const res = dish
      ? await supabase.from("catering_menu_items").update(payload).eq("id", dish.id)
      : await supabase.from("catering_menu_items").insert({ ...payload, event_id: eventId, meal_id: meal.id, sort_order: nextSort + added });
    setSaving(false);
    if (res.error) return setError(describeError(res.error));
    const keepOpen = !dish && again;
    if (keepOpen) {
      setAdded((n) => n + 1);
      setName("");
      setNotes("");
    }
    await onSaved(dish ? `Saved ${payload.name}.` : `Added ${payload.name} to the menu.`, keepOpen);
  }

  return (
    <Modal open onClose={onClose} title={dish ? "Edit dish" : "Add a dish"} icon={dish ? Pencil : Plus}>
      <FormError message={error} />
      <form id="dish-form" onSubmit={save}>
        <FormSection title="The dish" required>
          <Field label="Dish" required full>
            <input style={{ ...input, width: "100%" }} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Paneer tikka" autoFocus />
          </Field>
          <Field label="Course">
            <select style={{ ...input, width: "100%" }} value={course} onChange={(e) => setCourse(e.target.value)}>
              {COURSES.map((c) => (
                <option key={c} value={c}>
                  {courseLabel(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Diet" group>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="radiogroup" aria-label="Diet">
              {MENU_DIETS.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={diet === d} className={"chip-toggle" + (diet === d ? " active" : "")} onClick={() => setDiet(d)}>
                  <DietDot diet={d} /> {DIET_LABEL[d]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Notes" full>
            <input style={{ ...input, width: "100%" }} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="Live counter, no onion-garlic, mild" />
          </Field>
        </FormSection>
      </form>
      <ModalActions
        saving={saving}
        label={dish ? "Save" : "Add dish"}
        formId="dish-form"
        onClose={onClose}
        extra={
          !dish ? (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--color-text-muted)" }}>
              <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} /> Add another after this
            </label>
          ) : undefined
        }
      />
    </Modal>
  );
}

const RATE_FIELDS: { key: keyof CateringRates; label: string; modes: PricingMode[] }[] = [
  { key: "rate_veg", label: "Veg, per plate", modes: ["per_type"] },
  { key: "rate_nonveg", label: "Non-veg, per plate", modes: ["per_type"] },
  { key: "rate_jain", label: "Jain, per plate", modes: ["per_type"] },
  { key: "rate_plate", label: "Per plate", modes: ["per_plate"] },
  { key: "package_amount", label: "Package amount", modes: ["package"] },
  { key: "package_plates", label: "Plates included", modes: ["package"] },
  { key: "extra_plate_rate", label: "Each plate beyond that", modes: ["package"] },
  { key: "rate_kids", label: "Kids' plate", modes: ["per_type", "per_plate"] },
  { key: "rate_staff", label: "Staff meal", modes: ["per_type", "per_plate"] },
];

function PricingModal({
  eventId,
  meal,
  title,
  rates,
  onClose,
  onSaved,
  describeError,
}: {
  eventId: string;
  meal: CateringMeal;
  title: string;
  rates: CateringRates | undefined;
  onClose: () => void;
  onSaved: (msg: string) => Promise<void>;
  describeError: (err: any) => string;
}) {
  const [pricing, setPricing] = useState<PricingMode>(rates?.pricing && rates.pricing !== "none" ? rates.pricing : "per_type");
  const [billOn, setBillOn] = useState<BillOn>(rates?.bill_on || "higher");
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(RATE_FIELDS.map((f) => [f.key, rates && rates[f.key] !== null && rates[f.key] !== undefined ? String(rates[f.key]) : ""]))
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const row: Record<string, unknown> = { meal_id: meal.id, event_id: eventId, pricing, bill_on: billOn };
    for (const f of RATE_FIELDS) {
      const raw = (values[f.key as string] || "").trim();
      if (!raw) {
        row[f.key] = null;
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return setError(`${f.label}: enter an amount, 0 or more.`);
      row[f.key] = f.key === "package_plates" ? Math.round(n) : Math.round(n * 100) / 100;
    }
    if (pricing === "per_plate" && row.rate_plate === null) return setError("Enter the rate per plate.");
    if (pricing === "package" && row.package_amount === null) return setError("Enter the package amount.");
    setSaving(true);
    const { error: err } = await supabase.from("catering_rates").upsert(row, { onConflict: "meal_id" });
    setSaving(false);
    if (err) return setError(describeError(err));
    await onSaved(pricing === "none" ? `${title} is no longer priced here.` : `Saved how ${title} is priced.`);
  }

  const shown = RATE_FIELDS.filter((f) => f.modes.includes(pricing));

  return (
    <Modal open onClose={onClose} title={`Pricing · ${title}`} icon={IndianRupee}>
      <FormError message={error} />
      <form id="pricing-form" onSubmit={save}>
        <FormSection title="How the caterer charges" required help="Pick whichever matches the caterer's quote. This is for comparing guaranteed and served plates; the money totals keep using the caterer vendor's own cost.">
          <Field label="Pricing" full group>
            <div style={{ display: "grid", gap: 6 }} role="radiogroup" aria-label="Pricing">
              {PRICING_MODES.map((p) => (
                <label key={p} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5 }}>
                  <input type="radio" name="pricing" checked={pricing === p} onChange={() => setPricing(p)} />
                  {PRICING_LABELS[p]}
                </label>
              ))}
            </div>
          </Field>
          {shown.map((f) => (
            <Field key={f.key} label={f.label} help={f.key === "rate_kids" || f.key === "rate_staff" ? (pricing === "per_plate" ? "Leave blank to charge these at the plate rate." : undefined) : undefined}>
              <input
                style={{ ...input, width: "100%" }}
                type="number"
                inputMode="decimal"
                min={0}
                step={f.key === "package_plates" ? 1 : "any"}
                value={values[f.key as string]}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                placeholder={f.key === "package_plates" ? "Plates" : "₹"}
              />
            </Field>
          ))}
        </FormSection>
        {pricing !== "none" && (
          <FormSection title="What the bill is based on">
            <Field label="Bill on" full>
              <select style={{ ...input, width: "100%" }} value={billOn} onChange={(e) => setBillOn(e.target.value as BillOn)}>
                {BILL_ON.map((b) => (
                  <option key={b} value={b}>
                    {BILL_ON_LABELS[b]}
                  </option>
                ))}
              </select>
            </Field>
          </FormSection>
        )}
      </form>
      <ModalActions saving={saving} label="Save pricing" formId="pricing-form" onClose={onClose} />
    </Modal>
  );
}
