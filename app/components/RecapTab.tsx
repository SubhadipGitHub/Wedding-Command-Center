"use client";

// The Recap: the wedding looked back on, under Overview. Live from the deck's
// own counts (lib/recap.ts) until an owner or admin saves it; a saved recap
// (event_recaps, and event_recap_money for the money half, migration 20261031)
// is what everyone sees from then on, so clearing guests' details after the
// wedding doesn't rewrite it. Money shows only to members who see money, and
// is neither fetched nor saved by anyone else.

import React, { useEffect, useMemo, useState } from "react";
import {
  Bed,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Download,
  History,
  IndianRupee,
  ListTodo,
  Loader2,
  NotebookPen,
  Printer,
  Save,
  Soup,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, card, input, td, th } from "../../lib/ui";
import { downloadCSV } from "../../lib/csv";
import { formatINR, formatShortDate } from "../../lib/format";
import { VENDOR_CATEGORY_LABELS } from "../../lib/vendors";
import { buildRecap, recapCsvRows, type RecapInput, type RecapMoney, type RecapStats } from "../../lib/recap";
import { varianceTone } from "../../lib/catering";
import { KpiGroup, KpiGroups, SectionHeader, Tile } from "./ui";
import { ErrorState, SectionSkeleton, type ToastOptions, type ToastTone } from "./StateViews";
import type { CateringData } from "./useCateringData";

type Props = {
  eventId: string;
  /** Everything buildRecap needs except the meals and rides, which this tab
      reads itself. `money` only for a member who sees money. */
  input: Omit<RecapInput, "meals" | "rides" | "money"> & { money: Omit<NonNullable<RecapInput["money"]>, "rates"> | null };
  data: CateringData;
  /** The wedding's last ceremony is behind us. */
  isOver: boolean;
  /** Owner or admin, and online. */
  canSave: boolean;
  /** Whether this member can read transport at all. */
  canSeeTransport: boolean;
  onToast: (msg: string, tone?: ToastTone, options?: ToastOptions) => void;
  describeError: (err: any) => string;
  onGoToTab: (tab: "catering") => void;
};

type RideRow = { status: string; party_size: number | null };

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-IN"));
const pct = (share: number | null) => (share === null ? "" : `${share > 0 ? "+" : ""}${Math.round(share * 100)}%`);
const signed = (n: number | null) => (n === null ? "—" : n > 0 ? `+${n}` : String(n));

export default function RecapTab({ eventId, input, data, isOver, canSave, canSeeTransport, onToast, describeError, onGoToTab }: Props) {
  const [rides, setRides] = useState<RideRow[] | null>(null);
  const [view, setView] = useState<"saved" | "live">("saved");
  const [notes, setNotes] = useState<string>(data.recap?.notes || "");
  const [saving, setSaving] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  useEffect(() => setNotes(data.recap?.notes || ""), [data.recap?.notes]);

  // Cars: ride status and size only, read here rather than by the whole deck.
  useEffect(() => {
    if (!canSeeTransport) return;
    let live = true;
    supabase
      .from("rides")
      .select("status,party_size")
      .eq("event_id", eventId)
      .then(({ data: rows, error }) => {
        if (live && !error) setRides((rows as RideRow[]) || []);
      });
    return () => {
      live = false;
    };
  }, [eventId, canSeeTransport]);

  const current = useMemo(
    () =>
      buildRecap({
        ...input,
        meals: data.meals,
        rides,
        money: input.money ? { ...input.money, rates: data.rates } : null,
      }),
    [input, data.meals, data.rates, rides]
  );

  const saved = data.recap;
  const showingSaved = !!saved && view === "saved";
  const stats: RecapStats = showingSaved ? saved!.stats : current.stats;
  const money: RecapMoney | null = input.money ? (showingSaved ? saved!.money : current.money) : null;

  async function save() {
    if (saved && !window.confirm("Replace the saved recap with today's figures? The one saved now is what everyone sees from then on.")) return;
    setSaving(true);
    const r1 = await supabase.from("event_recaps").upsert({ event_id: eventId, stats: current.stats, notes: notes.trim() || null }, { onConflict: "event_id" });
    let failure = r1.error;
    if (!failure && current.money) {
      const r2 = await supabase.from("event_recap_money").upsert({ event_id: eventId, money: current.money }, { onConflict: "event_id" });
      failure = r2.error;
    }
    setSaving(false);
    if (failure) return onToast(describeError(failure), "error");
    setView("saved");
    onToast(saved ? "Saved the recap again with today's figures." : "Saved the recap. These figures won't change now, whatever happens to the lists.", "success");
    await data.reload();
  }

  async function saveNotes() {
    setSavingNotes(true);
    const { error } = await supabase.from("event_recaps").update({ notes: notes.trim() || null }).eq("event_id", eventId);
    setSavingNotes(false);
    if (error) return onToast(describeError(error), "error");
    onToast("Saved the notes.");
    await data.reload();
  }

  function print() {
    const root = document.documentElement;
    root.classList.add("print-recap");
    const done = () => {
      root.classList.remove("print-recap");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  const header = (
    <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
      <SectionHeader
        icon={Sparkles}
        title="Recap"
        help="The wedding looked back on: who was asked and who came, plates against what the caterer was told, the stay, the cars and the work. Save it once it's over so the figures stay put after the lists are tidied."
      />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn-anim" style={btnGhost} onClick={print}>
          <Printer size={14} /> Print
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={() => downloadCSV("wedding-recap.csv", recapCsvRows(stats, money))}>
          <Download size={14} /> CSV
        </button>
        {canSave && (
          <button type="button" className="btn-anim" style={btn} onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
            {saved ? "Save again" : "Save recap"}
          </button>
        )}
      </div>
    </div>
  );

  if (data.loading && !saved && data.meals.length === 0) {
    return (
      <div style={card}>
        {header}
        <SectionSkeleton />
      </div>
    );
  }

  const g = stats.guests;
  const p = stats.plates;

  return (
    <div className="recap-print" style={{ display: "grid", gap: 16 }}>
      <div style={card} className="print-keep">
        {header}
        <h2 style={{ margin: "4px 0 2px", fontSize: 20, fontFamily: "var(--font-display)" }}>
          {stats.wedding.name}
        </h2>
        <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-muted)" }}>
          {stats.wedding.date ? formatShortDate(stats.wedding.date) : "Date not set"}
          {" · "}
          {showingSaved ? `Saved ${formatShortDate(saved!.saved_at.slice(0, 10))}` : "Live figures"}
        </p>

        {data.error && (
          <div className="no-print" style={{ marginTop: 10 }}>
            <ErrorState
              title="Catering and the saved recap couldn't be loaded"
              message="The rest of the recap is here. If the catering update (migration 20261031) hasn't been applied to this wedding's database, ask whoever runs it."
              onRetry={() => void data.reload()}
            />
          </div>
        )}

        <div className="no-print" role="status" aria-live="polite" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 10, background: "var(--color-surface-alt)", fontSize: 13, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <History size={14} aria-hidden />
          {saved ? (
            showingSaved ? (
              <>
                <span>These are the figures saved on {formatShortDate(saved.saved_at.slice(0, 10))}; they don&apos;t change as the lists do.</span>
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 10px", fontSize: 12.5 }} onClick={() => setView("live")}>
                  Show today&apos;s figures
                </button>
              </>
            ) : (
              <>
                <span>These are today&apos;s figures, worked out from the lists now.</span>
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 10px", fontSize: 12.5 }} onClick={() => setView("saved")}>
                  Show the saved recap
                </button>
              </>
            )
          ) : isOver ? (
            <span>
              Worked out live from the lists.{" "}
              {canSave ? "Save it now, before anyone tidies the guest list, so these figures stay put." : "An owner or admin can save it so the figures stay put."}
            </span>
          ) : (
            <span>The wedding isn&apos;t over yet, so this is a preview of the figures so far.</span>
          )}
        </div>

        <div style={{ marginTop: 14 }}>
          <KpiGroups>
            <KpiGroup icon={Users} title="Guests" note="People, not invitations: an invitation for a family of four is four. Kids aged 2 and under are shown, never counted.">
              <Tile label="Invited" value={fmt(g.invited.people)} sub={`${g.invited.invitations} invitations`} icon={Users} tone="brand" />
              <Tile label="Confirmed" value={fmt(g.confirmed.people)} sub={g.replyRate === null ? undefined : `${Math.round(g.replyRate * 100)}% replied`} icon={CheckCircle2} tone="success" />
              <Tile label="Declined" value={fmt(g.declined.people)} icon={Users} tone="muted" />
              <Tile label="No reply" value={fmt(g.pending.people + g.notSent.people)} icon={Users} tone={g.pending.people + g.notSent.people ? "warning" : "muted"} />
            </KpiGroup>
            <KpiGroup icon={Soup} title="Plates" note="Served against guaranteed counts only the meals where both were recorded on the Catering tab.">
              <Tile label="Estimated" value={fmt(p.meals ? p.estimated : null)} sub={p.meals ? `${p.meals} meal${p.meals === 1 ? "" : "s"}` : "No meals planned"} icon={Soup} tone="muted" />
              <Tile label="Guaranteed" value={fmt(p.guaranteed)} icon={ClipboardCheck} tone="info" />
              <Tile label="Served" value={fmt(p.actual)} sub={p.meals ? `${p.recorded} of ${p.meals} recorded` : undefined} icon={Users} tone={p.actual === null ? "muted" : "success"} />
              <Tile label="Difference" value={signed(p.diff)} sub={pct(p.share) || undefined} icon={Soup} tone={varianceTone(p.share)} />
            </KpiGroup>
          </KpiGroups>
          <div style={{ marginTop: 12 }}>
            <KpiGroups>
              <KpiGroup icon={Bed} title="Stay">
                <Tile label="Rooms booked" value={fmt(stats.stay.roomsBooked)} sub={`${stats.stay.hotels} hotel${stats.stay.hotels === 1 ? "" : "s"}`} icon={Bed} tone="brand" />
                <Tile label="Room-nights" value={fmt(stats.stay.roomNights)} icon={Bed} tone="muted" />
                <Tile label="People housed" value={fmt(stats.stay.peopleHoused)} icon={Users} tone="success" />
              </KpiGroup>
              {stats.transport && (
                <KpiGroup icon={Car} title="Cars">
                  <Tile label="Rides done" value={fmt(stats.transport.completed)} icon={Car} tone="success" />
                  <Tile label="People moved" value={fmt(stats.transport.peopleMoved)} icon={Users} tone="brand" />
                  <Tile label="Called off" value={fmt(stats.transport.cancelled)} icon={Car} tone="muted" />
                </KpiGroup>
              )}
              <KpiGroup icon={ListTodo} title="Tasks">
                <Tile label="Done" value={fmt(stats.tasks.done)} icon={CheckCircle2} tone="success" />
                <Tile label="Left open" value={fmt(stats.tasks.open)} icon={ListTodo} tone={stats.tasks.open ? "warning" : "muted"} />
              </KpiGroup>
            </KpiGroups>
          </div>
        </div>
      </div>

      <PlatesSection stats={stats} onPlan={() => onGoToTab("catering")} />

      {money && <MoneySection money={money} />}

      <section style={card} className="print-keep" aria-label="Notes">
        <h3 style={{ margin: 0, fontSize: 15, display: "flex", gap: 8, alignItems: "center" }}>
          <NotebookPen size={16} aria-hidden /> Notes
        </h3>
        {canSave ? (
          <>
            <textarea
              style={{ ...input, width: "100%", minHeight: 110, marginTop: 10, fontFamily: "inherit" }}
              maxLength={4000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Highlights, what worked, what you'd do differently, who to thank"
              aria-label="Recap notes"
            />
            <div className="no-print" style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
              {saved ? (
                <button type="button" className="btn-anim" style={btnGhost} onClick={() => void saveNotes()} disabled={savingNotes || (notes.trim() || null) === (saved.notes || null)}>
                  {savingNotes ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save notes
                </button>
              ) : (
                <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>Saved with the recap.</span>
              )}
            </div>
          </>
        ) : (
          <p style={{ margin: "8px 0 0", fontSize: 13.5, whiteSpace: "pre-wrap", color: saved?.notes ? "var(--color-text)" : "var(--color-text-faint)" }}>
            {saved?.notes || "No notes yet."}
          </p>
        )}
      </section>
    </div>
  );
}

// ---- plates, ceremony by ceremony ---------------------------------------------------

const SERIES = [
  { key: "estimated", label: "Estimated", color: "var(--chart-1)" },
  { key: "guaranteed", label: "Guaranteed", color: "var(--chart-2)" },
  { key: "served", label: "Served", color: "var(--chart-3)" },
] as const;

function PlatesSection({ stats, onPlan }: { stats: RecapStats; onPlan: () => void }) {
  const meals = stats.ceremonies.flatMap((c) => c.meals);
  const max = Math.max(1, ...meals.flatMap((m) => [m.estimated.confirmed, m.guaranteedTotal || 0, m.actualTotal || 0]));
  return (
    <section style={card} className="print-keep" aria-label="Ceremonies and plates">
      <h3 style={{ margin: 0, fontSize: 15, display: "flex", gap: 8, alignItems: "center" }}>
        <Soup size={16} aria-hidden /> Ceremonies and plates
      </h3>

      {meals.length > 0 ? (
        <>
          <div className="recap-bars" role="img" aria-label="Plates estimated, guaranteed and served for each meal. The same numbers are in the table below.">
            {meals.map((m) => {
              const values = { estimated: m.estimated.confirmed, guaranteed: m.guaranteedTotal, served: m.actualTotal };
              return (
                <div key={m.id} className="recap-bar-row">
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={m.title}>
                    {m.title}
                  </span>
                  <div className="recap-bar-track">
                    {SERIES.map((s) => {
                      const v = values[s.key];
                      return (
                        <div
                          key={s.key}
                          className="recap-bar"
                          title={`${s.label}: ${v === null ? "not recorded" : v}`}
                          style={{ width: v === null ? 0 : `${(v / max) * 100}%`, background: s.color, opacity: v === null ? 0 : 1 }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="recap-bar-legend" aria-hidden>
            {SERIES.map((s) => (
              <span key={s.key}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }} />
                {s.label}
              </span>
            ))}
          </div>
        </>
      ) : (
        <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--color-text-muted)" }}>
          No meals were planned, so there&apos;s nothing to compare.{" "}
          <button type="button" className="no-print" onClick={onPlan} style={{ border: "none", background: "none", padding: 0, font: "inherit", color: "var(--color-primary)", cursor: "pointer" }}>
            Plan them on the Catering tab
          </button>
        </p>
      )}

      <div className="scroll-x" style={{ marginTop: 14 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 720 }}>
          <thead>
            <tr>
              <th style={th}>Ceremony</th>
              <th style={{ ...th, textAlign: "right" }}>Invited</th>
              <th style={{ ...th, textAlign: "right" }}>Confirmed</th>
              <th style={{ ...th, textAlign: "right" }}>Declined</th>
              <th style={{ ...th, textAlign: "right" }}>No reply</th>
              <th style={th}>Meal</th>
              <th style={{ ...th, textAlign: "right" }}>Estimated</th>
              <th style={{ ...th, textAlign: "right" }}>Guaranteed</th>
              <th style={{ ...th, textAlign: "right" }}>Served</th>
              <th style={{ ...th, textAlign: "right" }}>Difference</th>
            </tr>
          </thead>
          <tbody>
            {stats.ceremonies.map((c) => {
              const rows = c.meals.length ? c.meals : [null];
              return rows.map((m, i) => (
                <tr key={`${c.slug}-${m?.id || "none"}`} style={{ borderTop: i === 0 ? "1px solid var(--color-border)" : undefined }}>
                  {i === 0 && (
                    <>
                      <td style={td} rowSpan={rows.length}>
                        <strong>{c.name}</strong>
                        {c.date && <div style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{formatShortDate(c.date)}</div>}
                      </td>
                      <td style={{ ...td, textAlign: "right" }} rowSpan={rows.length}>
                        {c.invited}
                      </td>
                      <td style={{ ...td, textAlign: "right" }} rowSpan={rows.length}>
                        {c.confirmed}
                      </td>
                      <td style={{ ...td, textAlign: "right" }} rowSpan={rows.length}>
                        {c.declined}
                      </td>
                      <td style={{ ...td, textAlign: "right" }} rowSpan={rows.length}>
                        {c.unanswered}
                      </td>
                    </>
                  )}
                  {m ? (
                    <>
                      <td style={td}>{m.label || "Meal"}</td>
                      <td style={{ ...td, textAlign: "right" }}>{m.estimated.confirmed}</td>
                      <td style={{ ...td, textAlign: "right" }}>{fmt(m.guaranteedTotal)}</td>
                      <td style={{ ...td, textAlign: "right" }}>{fmt(m.actualTotal)}</td>
                      <td style={{ ...td, textAlign: "right" }}>
                        {signed(m.diff)}
                        {m.share !== null && <span style={{ color: "var(--color-text-muted)" }}> {pct(m.share)}</span>}
                      </td>
                    </>
                  ) : (
                    <td style={{ ...td, color: "var(--color-text-faint)" }} colSpan={5}>
                      No meal planned
                    </td>
                  )}
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---- money ----------------------------------------------------------------------------

function MoneySection({ money }: { money: RecapMoney }) {
  const cats = Object.entries(money.byCategory).sort((a, b) => b[1].cost - a[1].cost);
  const c = money.catering;
  return (
    <section style={card} className="print-keep" aria-label="Money">
      <KpiGroups>
        <KpiGroup
          icon={Wallet}
          title="Money"
          note="Committed and paid, from vendors and expenses. Per head is the total over confirmed people."
          footer={money.perHead !== null ? `${formatINR(Math.round(money.perHead))} per confirmed person` : undefined}
        >
          <Tile label="Total cost" value={formatINR(money.totalCost)} icon={Wallet} tone="brand" />
          <Tile label="Paid" value={formatINR(money.totalPaid)} icon={CheckCircle2} tone="success" />
          <Tile label="Left to pay" value={formatINR(Math.max(money.remaining, 0))} icon={Wallet} tone={money.remaining > 0 ? "warning" : "success"} />
        </KpiGroup>
        {c.meals.length > 0 && (
          <KpiGroup icon={IndianRupee} title="Catering" note="From the rates on the Catering tab, for comparing plates. The totals beside use the caterer's own cost on Vendors.">
            <Tile label="Guaranteed cost" value={c.guaranteed === null ? "—" : formatINR(c.guaranteed)} icon={ClipboardCheck} tone="info" />
            <Tile label="Billed" value={c.billed === null ? "—" : formatINR(c.billed)} icon={IndianRupee} tone="brand" />
            <Tile label="Per plate served" value={c.perPlate === null ? "—" : formatINR(Math.round(c.perPlate))} icon={Soup} tone="muted" />
          </KpiGroup>
        )}
      </KpiGroups>
      {cats.length > 0 && (
        <div className="scroll-x" style={{ marginTop: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 420 }}>
            <thead>
              <tr>
                <th style={th}>Category</th>
                <th style={{ ...th, textAlign: "right" }}>Cost</th>
                <th style={{ ...th, textAlign: "right" }}>Paid</th>
                <th style={{ ...th, textAlign: "right" }}>Left</th>
              </tr>
            </thead>
            <tbody>
              {cats.map(([k, v]) => (
                <tr key={k} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={td}>{k === "misc" ? "Other expenses" : VENDOR_CATEGORY_LABELS[k] || k}</td>
                  <td style={{ ...td, textAlign: "right" }}>{formatINR(v.cost)}</td>
                  <td style={{ ...td, textAlign: "right" }}>{formatINR(v.paid)}</td>
                  <td style={{ ...td, textAlign: "right" }}>{formatINR(Math.max(v.cost - v.paid, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
