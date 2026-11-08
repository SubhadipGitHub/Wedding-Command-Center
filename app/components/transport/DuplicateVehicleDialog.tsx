"use client";

// Copy one hired car N times. Everything is copied — vendor, seats, hire dates,
// rate contract, extras, hours — except the registration number, which is left
// empty ("TBA"): ten cars from one vendor are booked long before anyone knows
// their plates, and the plate's uniqueness is only checked once it is filled
// in. Payments are not copied either; each copy starts unpaid.

import React, { useState } from "react";
import { Copy, Loader2, Minus, Plus } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import { btn, btnGhost } from "../../../lib/ui";
import { Modal } from "../ui";
import type { FleetVehicle } from "../../../lib/transport";

const MAX_COPIES = 20;

export default function DuplicateVehicleDialog({
  vehicle,
  eventId,
  onClose,
  onDone,
}: {
  vehicle: FleetVehicle | null;
  eventId: string;
  onClose: () => void;
  onDone: (copies: number, error: string | null) => void;
}) {
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const clamp = (n: number) => Math.min(MAX_COPIES, Math.max(1, Math.round(n) || 1));

  async function create() {
    if (!vehicle) return;
    setBusy(true);
    // `id` and `created_at` come from the database; the payment is the copy's own.
    const template: Record<string, unknown> = { ...vehicle };
    delete template.id;
    delete template.created_at;
    const rows = Array.from({ length: count }, () => ({
      ...template,
      event_id: eventId,
      vehicle_plate: null,
      amount_paid: 0,
    }));
    const { error } = await supabase.from("fleet_vehicles").insert(rows);
    setBusy(false);
    onDone(error ? 0 : count, error ? error.message : null);
    if (!error) setCount(1);
  }

  const stepBtn: React.CSSProperties = { ...btnGhost, padding: 8, width: 40, height: 40, justifyContent: "center" };

  return (
    <Modal open={!!vehicle} onClose={onClose} title="Duplicate vehicle" icon={Copy} maxWidth={380}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "center", padding: "4px 0 8px" }}>
        <div style={{ fontSize: 14, textAlign: "center" }}>
          <strong>{vehicle?.vehicle_name}</strong>
          <span style={{ color: "var(--color-text-muted)" }}> · {vehicle?.seats} seats</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            className="btn-anim"
            style={stepBtn}
            aria-label="One fewer"
            disabled={count <= 1}
            onClick={() => setCount((c) => clamp(c - 1))}
          >
            <Minus size={16} />
          </button>
          <input
            type="number"
            min={1}
            max={MAX_COPIES}
            aria-label="Copies"
            value={count}
            onChange={(e) => setCount(clamp(Number(e.target.value)))}
            style={{
              width: 64,
              textAlign: "center",
              fontSize: 20,
              fontWeight: 600,
              padding: "6px 4px",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-sm)",
              background: "var(--color-surface)",
              color: "var(--color-text)",
            }}
          />
          <button
            type="button"
            className="btn-anim"
            style={stepBtn}
            aria-label="One more"
            disabled={count >= MAX_COPIES}
            onClick={() => setCount((c) => clamp(c + 1))}
          >
            <Plus size={16} />
          </button>
        </div>
        <span className="status-pill" style={{ background: "var(--color-warning-bg)", color: "var(--color-warning-fg)" }}>
          Plates TBA
        </span>
        <span style={{ fontSize: 12, color: "var(--color-text-muted)", textAlign: "center" }}>
          Same vendor, rate, extras, dates and hours. Unpaid.
        </span>
      </div>
      <div className="modal-actions-row">
        <button type="button" className="btn-anim" style={btn} onClick={create} disabled={busy || !vehicle}>
          {busy ? <Loader2 size={14} className="spin" /> : <Copy size={14} />}
          Create {count}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
