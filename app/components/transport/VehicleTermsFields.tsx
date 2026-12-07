"use client";

// The rate contract, extra charges and daily hours of one hired car. Lives in
// the vehicle form; kept out of TransportTab so the form reads as fields.
//
// Controlled: the parent owns a `VehicleTerms` and gets the whole object back
// on every change. Numbers stay strings while typing and are converted by
// `termsToRow` on save.

import React from "react";
import { Clock, IndianRupee, Plus, X } from "lucide-react";
import { input } from "../../../lib/ui";
import { formatINR } from "../../../lib/format";
import {
  CHARGE_BASIS_LABELS,
  EXTRA_CHARGE_PRESETS,
  estimateHireCost,
  hireDays,
  type ChargeBasis,
  type FleetVehicle,
  type RatePer,
  type RateType,
} from "../../../lib/transport";

export type VehicleTerms = {
  rate_type: RateType;
  rate_amount: string;
  rate_per: RatePer;
  pkg_hours: string;
  pkg_km: string;
  extra_hour_rate: string;
  extra_km_rate: string;
  extras: { label: string; amount: string; basis: ChargeBasis }[];
  allDay: boolean;
  avail_from: string;
  avail_to: string;
};

const str = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function termsFromVehicle(v?: FleetVehicle): VehicleTerms {
  return {
    rate_type: v?.rate_type || "FIXED",
    rate_amount: str(v?.rate_amount),
    rate_per: v?.rate_per || "DAY",
    pkg_hours: str(v?.pkg_hours),
    pkg_km: str(v?.pkg_km),
    extra_hour_rate: str(v?.extra_hour_rate),
    extra_km_rate: str(v?.extra_km_rate),
    extras: (v?.extra_charges || []).map((c) => ({ label: c.label, amount: str(c.amount), basis: c.basis })),
    allDay: !v?.avail_from || !v?.avail_to,
    avail_from: (v?.avail_from || "08:00").slice(0, 5),
    avail_to: (v?.avail_to || "22:00").slice(0, 5),
  };
}

/** The columns that hold money. Someone who may not see costs can't read
    them (20261015) and must not write them either: the form leaves them out,
    and fleet_vehicles_keep_money (20261027) keeps them in the database. */
export const VEHICLE_MONEY_COLUMNS = [
  "total_cost",
  "amount_paid",
  "rate_amount",
  "extra_hour_rate",
  "extra_km_rate",
  "extra_charges",
] as const;

/** A vehicle payload without the money columns. */
export function withoutMoney<T extends Record<string, unknown>>(row: T): Partial<T> {
  const out: Partial<T> = { ...row };
  for (const k of VEHICLE_MONEY_COLUMNS) delete (out as Record<string, unknown>)[k];
  return out;
}

/** The columns these fields write. Package-only numbers are cleared on FIXED
    so a switched contract doesn't carry stale overage rates. */
export function termsToRow(t: VehicleTerms) {
  const pkg = t.rate_type === "PACKAGE";
  const sameHours = t.avail_from === t.avail_to;
  return {
    rate_type: t.rate_type,
    rate_amount: num(t.rate_amount),
    rate_per: pkg ? ("DAY" as const) : t.rate_per,
    pkg_hours: pkg ? num(t.pkg_hours) : null,
    pkg_km: pkg ? num(t.pkg_km) : null,
    extra_hour_rate: pkg ? num(t.extra_hour_rate) : null,
    extra_km_rate: pkg ? num(t.extra_km_rate) : null,
    extra_charges: t.extras
      .filter((c) => c.label.trim())
      .map((c) => ({ label: c.label.trim().slice(0, 40), amount: Number(c.amount) || 0, basis: c.basis })),
    avail_from: t.allDay || sameHours ? null : t.avail_from,
    avail_to: t.allDay || sameHours ? null : t.avail_to,
  };
}

const chip: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 10px",
  borderRadius: 999,
  border: "1px dashed var(--color-border)",
  background: "transparent",
  color: "var(--color-text-muted)",
  fontSize: 12,
  cursor: "pointer",
};

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="subtab-row" role="radiogroup" aria-label={label} style={{ margin: 0 }}>
      {options.map(([k, lbl]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          className={`subtab-btn${value === k ? " active" : ""}`}
          onClick={() => onChange(k)}
        >
          {lbl}
        </button>
      ))}
    </div>
  );
}

function Num({
  label,
  value,
  onChange,
  placeholder,
  prefix,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  prefix?: string;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: "1 1 96px" }}>
      <span style={{ fontSize: 11.5, color: "var(--color-text-muted)" }}>
        {prefix ? `${prefix} ` : ""}
        {label}
      </span>
      <input
        style={{ ...input, width: "100%" }}
        type="number"
        min={0}
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export default function VehicleTermsFields({
  value: t,
  onChange,
  hireStart,
  hireEnd,
  showMoney = true,
}: {
  value: VehicleTerms;
  onChange: (t: VehicleTerms) => void;
  hireStart: string;
  hireEnd: string;
  /** False for a role that sees no costs: the rate is left off, the daily
      hours stay. */
  showMoney?: boolean;
}) {
  const set = (patch: Partial<VehicleTerms>) => onChange({ ...t, ...patch });
  const row = termsToRow(t);
  const days = hireDays({ hire_start: hireStart || null, hire_end: hireEnd || null });
  // A package estimate at the allowance exactly: what the contract costs if
  // nobody runs over. Overage shows on the fleet row once rides exist.
  const est = estimateHireCost(row, {
    days,
    hours: (row.pkg_hours || 0) * days,
    km: (row.pkg_km || 0) * days,
    trips: 0,
  });
  const usedPresets = new Set(t.extras.map((c) => c.label.toLowerCase()));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, gridColumn: "1 / -1" }}>
      {/* rate */}
      {showMoney && (
      <fieldset style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: 12, margin: 0, minWidth: 0 }}>
        <legend style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 4, padding: "0 4px" }}>
          <IndianRupee size={13} aria-hidden /> Rate
        </legend>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          <Segmented
            label="Rate type"
            value={t.rate_type}
            onChange={(v) => set({ rate_type: v })}
            options={[
              ["FIXED", "Fixed"],
              ["PACKAGE", "Hours + km"],
            ]}
          />
          {t.rate_type === "FIXED" && (
            <Segmented
              label="Charged per"
              value={t.rate_per}
              onChange={(v) => set({ rate_per: v })}
              options={[
                ["DAY", "/day"],
                ["HIRE", "whole hire"],
              ]}
            />
          )}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Num
            label={t.rate_type === "PACKAGE" ? "Base /day" : t.rate_per === "DAY" ? "Per day" : "Hire total"}
            prefix="₹"
            value={t.rate_amount}
            onChange={(v) => set({ rate_amount: v })}
            placeholder="3000"
          />
          {t.rate_type === "PACKAGE" && (
            <>
              <Num label="Incl. hrs" value={t.pkg_hours} onChange={(v) => set({ pkg_hours: v })} placeholder="8" />
              <Num label="Incl. km" value={t.pkg_km} onChange={(v) => set({ pkg_km: v })} placeholder="80" />
              <Num label="/extra hr" prefix="₹" value={t.extra_hour_rate} onChange={(v) => set({ extra_hour_rate: v })} placeholder="250" />
              <Num label="/extra km" prefix="₹" value={t.extra_km_rate} onChange={(v) => set({ extra_km_rate: v })} placeholder="18" />
            </>
          )}
        </div>

        {/* extras */}
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {t.extras.map((c, i) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                style={{ ...input, flex: "2 1 120px", minWidth: 0 }}
                aria-label="Charge"
                placeholder="Charge"
                value={c.label}
                onChange={(e) => set({ extras: t.extras.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
              />
              <input
                style={{ ...input, flex: "1 1 70px", minWidth: 0 }}
                aria-label="Amount ₹"
                type="number"
                min={0}
                inputMode="decimal"
                placeholder="₹"
                disabled={c.basis === "ACTUALS"}
                value={c.basis === "ACTUALS" ? "" : c.amount}
                onChange={(e) => set({ extras: t.extras.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)) })}
              />
              <select
                style={{ ...input, flex: "1 1 80px", minWidth: 0 }}
                aria-label="Basis"
                value={c.basis}
                onChange={(e) =>
                  set({ extras: t.extras.map((x, j) => (j === i ? { ...x, basis: e.target.value as ChargeBasis } : x)) })
                }
              >
                {(Object.keys(CHARGE_BASIS_LABELS) as ChargeBasis[]).map((b) => (
                  <option key={b} value={b}>
                    {CHARGE_BASIS_LABELS[b]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-anim"
                style={{ background: "none", border: "none", padding: 6, color: "var(--color-text-muted)", cursor: "pointer" }}
                aria-label={`Remove ${c.label || "charge"}`}
                onClick={() => set({ extras: t.extras.filter((_, j) => j !== i) })}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {EXTRA_CHARGE_PRESETS.filter((p) => !usedPresets.has(p.label.toLowerCase())).map((p) => (
              <button
                key={p.label}
                type="button"
                style={chip}
                onClick={() => set({ extras: [...t.extras, { label: p.label, amount: p.amount ? String(p.amount) : "", basis: p.basis }] })}
              >
                <Plus size={12} aria-hidden /> {p.label}
              </button>
            ))}
            <button
              type="button"
              style={chip}
              onClick={() => set({ extras: [...t.extras, { label: "", amount: "", basis: "ONCE" }] })}
            >
              <Plus size={12} aria-hidden /> Other
            </button>
          </div>
        </div>

        {est.total > 0 && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: "var(--color-text-muted)" }} aria-live="polite">
            Est. {formatINR(est.total)}
            {days > 1 ? ` · ${days} days` : ""}
            {est.actuals.length ? ` + ${est.actuals.join(", ").toLowerCase()} at actuals` : ""}
          </div>
        )}
      </fieldset>
      )}

      {/* hours */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Clock size={15} aria-hidden style={{ color: "var(--color-text-muted)" }} />
        <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>Available</span>
        <Segmented
          label="Daily availability"
          value={t.allDay ? "ALL" : "HOURS"}
          onChange={(v) => set({ allDay: v === "ALL" })}
          options={[
            ["ALL", "24h"],
            ["HOURS", "Set hours"],
          ]}
        />
        {!t.allDay && (
          <>
            <input
              style={input}
              type="time"
              aria-label="Available from"
              value={t.avail_from}
              onChange={(e) => set({ avail_from: e.target.value })}
            />
            <span aria-hidden>–</span>
            <input
              style={input}
              type="time"
              aria-label="Available until"
              value={t.avail_to}
              onChange={(e) => set({ avail_to: e.target.value })}
            />
            {t.avail_to < t.avail_from && (
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>overnight</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
