"use client";

// The add/edit vendor dialog.
//
// It owns the ten fields it edits, because nothing else in the deck reads a
// half-typed vendor. The page keeps what the rest of the deck does care about:
// which vendor is open (its dialog routing clears stale errors on that), and
// the save itself — the write, the toast, the reload and the error text — so
// it goes through the same offline check and error wording as every other
// form. Moved out of app/page.tsx.

import React, { useEffect, useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { btn, btnGhost, input } from "../../lib/ui";
import { VENDOR_CATEGORIES, type Vendor } from "../../lib/types";
import { VENDOR_CATEGORY_LABELS } from "../../lib/vendors";
import { Field, FormLegend, FormSection } from "./forms";
import { FormError } from "./StateViews";
import { Modal } from "./ui";

/** Exactly the columns a vendor save writes. */
export type VendorPayload = {
  name: string;
  category: Vendor["category"];
  platform: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  booking_link: string | null;
  notes: string | null;
  total_cost: number | null;
  amount_paid: number;
};

export default function VendorEditor({
  editingId,
  vendor,
  error,
  onSave,
  onClose,
  files,
}: {
  /** "__new__" for a new vendor, a vendor id to edit one, null when closed. */
  editingId: string | null;
  /** The vendor being edited — read once, when the dialog opens. */
  vendor: Vendor | undefined;
  /** The page's form error, shown at the top of the dialog. */
  error: string | null;
  /** Writes the vendor. Resolves once the page has finished with it. */
  onSave: (payload: VendorPayload) => Promise<void>;
  onClose: () => void;
  /** The vendor's quotes, contracts and invoices (migration 20261014), from
      the page. Undefined hides the section, for a coordinator. */
  files?: React.ReactNode;
}) {
  const [vName, setVName] = useState("");
  const [vCategory, setVCategory] = useState<Vendor["category"]>("accommodation");
  const [vPlatform, setVPlatform] = useState("");
  const [vContactName, setVContactName] = useState("");
  const [vContactPhone, setVContactPhone] = useState("");
  const [vBookingLink, setVBookingLink] = useState("");
  const [vNotes, setVNotes] = useState("");
  const [vTotalCost, setVTotalCost] = useState("");
  const [vAmountPaid, setVAmountPaid] = useState("");
  const [savingVendor, setSavingVendor] = useState(false);

  // Filled once per opening. Keyed on the id alone, not the vendor object: the
  // list reloads underneath an open dialog, and re-reading it then would wipe
  // whatever had been typed.
  useEffect(() => {
    if (!editingId) return;
    const v = editingId === "__new__" ? undefined : vendor;
    setVName(v?.name || "");
    setVCategory(v?.category || "accommodation");
    setVPlatform(v?.platform || "");
    setVContactName(v?.contact_name || "");
    setVContactPhone(v?.contact_phone || "");
    setVBookingLink(v?.booking_link || "");
    setVNotes(v?.notes || "");
    setVTotalCost(v?.total_cost === null || v?.total_cost === undefined ? "" : String(v.total_cost));
    setVAmountPaid(v ? String(v.amount_paid ?? 0) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSavingVendor(true);
    try {
      await onSave({
        name: vName.trim(),
        category: vCategory,
        platform: vPlatform || null,
        contact_name: vContactName || null,
        contact_phone: vContactPhone || null,
        booking_link: vBookingLink || null,
        notes: vNotes || null,
        total_cost: vTotalCost === "" ? null : Number(vTotalCost),
        amount_paid: vAmountPaid === "" ? 0 : Number(vAmountPaid),
      });
    } finally {
      setSavingVendor(false);
    }
  }

  return (
    <Modal
      open={!!editingId}
      onClose={onClose}
      title={editingId === "__new__" ? "Add vendor" : "Edit vendor"}
      icon={editingId === "__new__" ? Plus : Pencil}
    >
      <FormError message={error} />
      <FormLegend />
      <form id="vendor-form" onSubmit={submit}>
        <FormSection title="The vendor" required>
          <Field label="Name" required help="Name it the way you'd recognise it on a bank statement — e.g. “Airbnb — host Rina”.">
            <input
              style={{ ...input, width: "100%" }}
              required
              placeholder="e.g. Airbnb — host Rina"
              value={vName}
              onChange={(e) => setVName(e.target.value)}
            />
          </Field>
          <Field label="Category" required help="Accommodation vendors are the ones a room booking can be linked to.">
            <select style={{ ...input, width: "100%" }} value={vCategory} onChange={(e) => setVCategory(e.target.value as any)}>
              {VENDOR_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {VENDOR_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Platform" help="Where the booking was made — Airbnb, Booking.com, or direct with the vendor.">
            <input
              style={{ ...input, width: "100%" }}
              placeholder="e.g. Airbnb"
              value={vPlatform}
              onChange={(e) => setVPlatform(e.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection title="Who to reach">
          <Field label="Contact name">
            <input
              style={{ ...input, width: "100%" }}
              placeholder="person we deal with"
              value={vContactName}
              onChange={(e) => setVContactName(e.target.value)}
            />
          </Field>
          <Field label="Contact phone">
            <input
              style={{ ...input, width: "100%" }}
              placeholder="+91…"
              value={vContactPhone}
              onChange={(e) => setVContactPhone(e.target.value)}
            />
          </Field>
          <Field label="Booking link" full help="The URL that shows this booking's live status. It's carried across to any room booking linked to this vendor.">
            <input
              style={{ ...input, width: "100%" }}
              placeholder="https://…"
              value={vBookingLink}
              onChange={(e) => setVBookingLink(e.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection title="Money" help="Payment status across the whole build is worked out from these two numbers.">
          <Field label="Total cost (₹)">
            <input
              style={{ ...input, width: "100%" }}
              type="number"
              min={0}
              placeholder="0"
              value={vTotalCost}
              onChange={(e) => setVTotalCost(e.target.value)}
            />
          </Field>
          <Field label="Amount paid (₹)" help="Leave at 0 until something is actually paid — partial payments show as amber.">
            <input
              style={{ ...input, width: "100%" }}
              type="number"
              min={0}
              placeholder="0"
              value={vAmountPaid}
              onChange={(e) => setVAmountPaid(e.target.value)}
            />
          </Field>
          <Field label="Notes" full>
            <input
              style={{ ...input, width: "100%" }}
              placeholder="deposit terms, cancellation window, anything to remember"
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
            />
          </Field>
        </FormSection>
      </form>
      {files !== undefined && (
        <FormSection title="Quotes, contracts and invoices" help="Files attached here preview in the deck, and are listed under Vendors → All files.">
          <div style={{ gridColumn: "1 / -1" }}>
            {editingId === "__new__" ? (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--color-text-faint)" }}>Add the vendor first, then attach its files here.</p>
            ) : (
              files
            )}
          </div>
        </FormSection>
      )}
      <div className="modal-actions-row">
        <button className="btn-anim" style={btn} type="submit" form="vendor-form" disabled={savingVendor}>
          {savingVendor ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
          {savingVendor ? "Saving…" : editingId === "__new__" ? "Add" : "Update"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
