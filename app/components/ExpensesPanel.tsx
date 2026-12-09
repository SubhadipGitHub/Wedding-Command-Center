"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, Download, Loader2, MoreVertical, Paperclip, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, btnGhost, input } from "../../lib/ui";
import { derivePaymentStatus, filterRows, formatINR, paymentBg, paymentFg } from "../../lib/format";
import { downloadCSV } from "../../lib/csv";
import { useColumnWidths, type ColumnSpec } from "../../lib/useColumnWidths";
import { EXPENSE_CATEGORIES, type Attachment, type Expense } from "../../lib/attachments";
import type { Vendor } from "../../lib/types";
import { MONEY_FOCUS_LABELS, matchesMoneyFocus, type MoneyFocus } from "../../lib/vendorMoney";
import { ColumnsMenu, DataTable, DropdownMenu, Modal, NoMatches, SearchInput, stickyColStyle } from "./ui";
import { Field, FormLegend, FormSection } from "./forms";
import { FormError } from "./StateViews";
import { AttachmentsPanel, FileCount } from "./AttachmentsPanel";

// Spending that isn't a vendor: tips, puja samagri, printing, a taxi. Each
// line can carry its receipt. A line linked to a vendor is an itemised part
// of that vendor (it shows under the vendor, and is not counted twice); an
// unlinked one is counted as Miscellaneous in the Overview's money.

const COLUMNS: ColumnSpec[] = [
  { key: "title", label: "Expense", width: 220, min: 140, hideable: false },
  { key: "date", label: "Date", width: 110 },
  { key: "category", label: "Category", width: 120 },
  { key: "vendor", label: "Vendor", width: 160 },
  { key: "amount", label: "Amount / paid", width: 210, min: 130 },
  { key: "paidBy", label: "Paid by", width: 130 },
  { key: "files", label: "Files", width: 76 },
  { key: "notes", label: "Notes", width: 200 },
  { key: "actions", label: "Actions", width: 52, min: 52, resizable: false },
];

type Draft = {
  title: string;
  category: string;
  amount: string;
  amount_paid: string;
  spent_on: string;
  paid_by: string;
  vendor_id: string;
  notes: string;
};

const EMPTY: Draft = { title: "", category: "", amount: "", amount_paid: "", spent_on: "", paid_by: "", vendor_id: "", notes: "" };

export function ExpensesPanel({
  eventId,
  expenses,
  focus = null,
  vendors,
  attachments,
  canEdit,
  canDelete,
  userId,
  onChanged,
  onToast,
  describeError,
}: {
  eventId: string;
  expenses: Expense[];
  /** The Vendors tab's selected Money tile, which narrows this list too. */
  focus?: MoneyFocus | null;
  vendors: Vendor[];
  attachments: Attachment[];
  canEdit: boolean;
  canDelete: (row: { created_by?: string | null }) => boolean;
  userId: string | null;
  onChanged: () => Promise<void | boolean>;
  onToast: (msg: string) => void;
  describeError: (err: any) => string;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null); // "__new__" | id
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cols = useColumnWidths("expenses", COLUMNS, { userId });

  const vendorById = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v])), [vendors]);
  const filesByExpense = useMemo(() => {
    const m: Record<string, Attachment[]> = {};
    attachments.forEach((a) => a.expense_id && (m[a.expense_id] ||= []).push(a));
    return m;
  }, [attachments]);

  const shown = useMemo(
    () =>
      filterRows(expenses, query, (e) => [e.title, e.category, e.paid_by, e.notes, e.vendor_id ? vendorById[e.vendor_id]?.name : null])
        .filter((e) => !focus || matchesMoneyFocus(Number(e.amount) || 0, Number(e.amount_paid) || 0, focus))
        .sort((a, b) => (b.spent_on || b.created_at).localeCompare(a.spent_on || a.created_at)),
    [expenses, query, vendorById, focus]
  );

  const unlinked = expenses.filter((e) => !e.vendor_id);
  const total = unlinked.reduce((n, e) => n + Number(e.amount || 0), 0);
  const paid = unlinked.reduce((n, e) => n + Number(e.amount_paid || 0), 0);

  function open(e?: Expense) {
    setError(null);
    if (!e) {
      setEditing("__new__");
      setDraft({ ...EMPTY, spent_on: new Date().toISOString().slice(0, 10) });
      return;
    }
    setEditing(e.id);
    setDraft({
      title: e.title,
      category: e.category || "",
      amount: String(e.amount ?? ""),
      amount_paid: String(e.amount_paid ?? ""),
      spent_on: e.spent_on || "",
      paid_by: e.paid_by || "",
      vendor_id: e.vendor_id || "",
      notes: e.notes || "",
    });
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);
    const title = draft.title.trim();
    if (!title) return setError("Give the expense a name.");
    const amount = Math.max(0, Number(draft.amount) || 0);
    const payload = {
      title,
      category: draft.category.trim() || null,
      amount,
      // Blank "paid" on a new line means it's settled: most of these are
      // logged after the money has gone.
      amount_paid: draft.amount_paid.trim() === "" ? (editing === "__new__" ? amount : 0) : Math.max(0, Number(draft.amount_paid) || 0),
      spent_on: draft.spent_on || null,
      paid_by: draft.paid_by.trim() || null,
      vendor_id: draft.vendor_id || null,
      notes: draft.notes.trim() || null,
    };
    setSaving(true);
    try {
      if (editing === "__new__") {
        const { data, error: err } = await supabase.from("expenses").insert({ ...payload, event_id: eventId }).select("id").single();
        if (err) throw err;
        // Stay open on the saved line, so its receipt can be attached now.
        setEditing(data.id);
        onToast(`${title} added. Attach its receipt below, or close.`);
      } else if (editing) {
        const { error: err } = await supabase.from("expenses").update(payload).eq("id", editing);
        if (err) throw err;
        onToast(`${title} saved.`);
        setEditing(null);
      }
      await onChanged();
    } catch (err: any) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(e: Expense) {
    const n = (filesByExpense[e.id] || []).length;
    if (!window.confirm(`Delete ${e.title}?${n ? ` Its ${n} file${n === 1 ? "" : "s"} go${n === 1 ? "es" : ""} with it.` : ""} This can't be undone.`)) return;
    const files = filesByExpense[e.id] || [];
    const { data, error: err } = await supabase.from("expenses").delete().eq("id", e.id).select("id");
    if (err) return onToast(describeError(err));
    if (!data || data.length === 0) return onToast("That expense was added by someone else, so only the owner or an admin can delete it.");
    // The rows went with the expense (on delete cascade); the bytes don't.
    if (files.length > 0) await supabase.storage.from("deck-attachments").remove(files.map((f) => f.storage_path));
    onToast(`${e.title} deleted.`);
    await onChanged();
  }

  function exportCSV() {
    const header = ["Date", "Expense", "Category", "Vendor", "Amount", "Paid", "Left", "Paid by", "Files", "Notes"];
    const rows = shown.map((e) => [
      e.spent_on || "",
      e.title,
      e.category || "",
      e.vendor_id ? vendorById[e.vendor_id]?.name || "" : "",
      Number(e.amount || 0),
      Number(e.amount_paid || 0),
      Math.max(Number(e.amount || 0) - Number(e.amount_paid || 0), 0),
      e.paid_by || "",
      (filesByExpense[e.id] || []).map((f) => f.file_name).join("; "),
      e.notes || "",
    ]);
    downloadCSV("expenses.csv", [header, ...rows]);
  }

  const editingRow = editing && editing !== "__new__" ? expenses.find((e) => e.id === editing) : undefined;

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
        <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
          {unlinked.length > 0
            ? `${formatINR(total)} across ${unlinked.length} not tied to a vendor · ${formatINR(Math.max(total - paid, 0))} still to pay`
            : "Anything spent outside a vendor: tips, puja, printing, a taxi. Attach the receipt to each."}
        </span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <SearchInput value={query} onChange={setQuery} placeholder="Search expenses…" width={190} />
          {canEdit && (
            <button type="button" className="btn-anim" style={btn} onClick={() => open()}>
              <Plus size={14} /> Add expense
            </button>
          )}
          <ColumnsMenu cols={cols} />
          <DropdownMenu
            align="right"
            trigger={(o, toggle) => (
              <button type="button" className="btn-anim" style={btnGhost} onClick={toggle}>
                Actions <ChevronDown size={13} style={{ transform: o ? "rotate(180deg)" : undefined, transition: "transform 140ms" }} />
              </button>
            )}
            items={[{ label: "Export expenses (CSV)", icon: Download, onClick: exportCSV }]}
          />
        </div>
      </div>

      <DataTable label="Miscellaneous expenses" columns={COLUMNS} cols={cols} pinned={{ title: 0 }}>
        {shown.map((e) => {
          const left = Number(e.amount || 0) - Number(e.amount_paid || 0);
          const status = derivePaymentStatus(Number(e.amount || 0), Number(e.amount_paid || 0));
          const files = filesByExpense[e.id] || [];
          return (
            <tr key={e.id} className="table-row">
              <td className="sticky-col" style={{ ...stickyColStyle(0), fontWeight: 600 }} title={e.title}>
                {e.title}
              </td>
              {cols.show("date") && <td>{e.spent_on || "—"}</td>}
              {cols.show("category") && <td title={e.category || undefined}>{e.category || "—"}</td>}
              {cols.show("vendor") && (
                <td title={e.vendor_id ? `Part of ${vendorById[e.vendor_id]?.name || "a vendor"}: counted in that vendor's cost, not again here.` : undefined}>
                  {e.vendor_id ? vendorById[e.vendor_id]?.name || "—" : <span style={{ color: "var(--color-text-faint)" }}>none</span>}
                </td>
              )}
              {cols.show("amount") && (
                <td title={`${formatINR(Number(e.amount || 0))} · ${formatINR(Number(e.amount_paid || 0))} paid · ${formatINR(Math.max(left, 0))} left`}>
                  <span className="status-pill" style={{ background: paymentBg(status), color: paymentFg(status), marginRight: 6 }}>
                    {status}
                  </span>
                  {formatINR(Number(e.amount || 0))}
                  {left > 0 && <div className="cell-sub">{formatINR(left)} left</div>}
                </td>
              )}
              {cols.show("paidBy") && <td title={e.paid_by || undefined}>{e.paid_by || "—"}</td>}
              {cols.show("files") && (
                <td>
                  <FileCount n={files.length} onClick={() => open(e)} />
                </td>
              )}
              {cols.show("notes") && <td title={e.notes || undefined}>{e.notes || "—"}</td>}
              <td style={{ overflow: "visible" }}>
                <DropdownMenu
                  align="right"
                  trigger={(_o, toggle) => (
                    <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5 }} onClick={toggle} aria-label={`Actions for ${e.title}`}>
                      <MoreVertical size={15} />
                    </button>
                  )}
                  items={[
                    { label: canEdit ? "Edit and files" : "Files", icon: canEdit ? Pencil : Paperclip, onClick: () => open(e) },
                    ...(canDelete(e) ? [{ label: "Delete expense", icon: Trash2, danger: true, onClick: () => void remove(e) }] : []),
                  ]}
                />
              </td>
            </tr>
          );
        })}
        {expenses.length === 0 && (
          <tr>
            <td className="cell-detail" colSpan={cols.visibleCount}>
              No expenses yet.{canEdit ? " Add the first one above." : ""}
            </td>
          </tr>
        )}
        {expenses.length > 0 && shown.length === 0 &&
          (focus && !query.trim() ? (
            <tr>
              <td className="cell-detail" colSpan={cols.visibleCount}>
                No expense under “{MONEY_FOCUS_LABELS[focus]}”.
              </td>
            </tr>
          ) : (
            <NoMatches colSpan={cols.visibleCount} query={query} />
          ))}
      </DataTable>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === "__new__" ? "Add an expense" : editingRow?.title || "Expense"}
        icon={Receipt}
      >
        <FormError message={error} />
        {canEdit ? (
          <form id="expense-form" onSubmit={save}>
            <FormLegend />
            <FormSection title="What and how much" required>
              <Field label="Expense" required full>
                <input style={{ ...input, width: "100%" }} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Pandit dakshina, invitation printing…" />
              </Field>
              <Field label="Amount (₹)" required>
                <input style={{ ...input, width: "100%" }} type="number" min={0} step="0.01" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
              </Field>
              <Field label="Paid so far (₹)" help="Leave blank on a new line if it's already settled, which most are.">
                <input style={{ ...input, width: "100%" }} type="number" min={0} step="0.01" value={draft.amount_paid} onChange={(e) => setDraft({ ...draft, amount_paid: e.target.value })} placeholder={editing === "__new__" ? "all of it" : "0"} />
              </Field>
              <Field label="Date">
                <input style={{ ...input, width: "100%" }} type="date" value={draft.spent_on} onChange={(e) => setDraft({ ...draft, spent_on: e.target.value })} />
              </Field>
            </FormSection>
            <FormSection title="Details">
              <Field label="Category">
                <input style={{ ...input, width: "100%" }} list="expense-categories" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
                <datalist id="expense-categories">
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
              <Field label="Paid by">
                <input style={{ ...input, width: "100%" }} value={draft.paid_by} onChange={(e) => setDraft({ ...draft, paid_by: e.target.value })} placeholder="Who paid it" />
              </Field>
              <Field label="Part of a vendor" full help="Pick one if this is an itemised part of a vendor's bill. It then shows under that vendor and isn't counted twice in the totals.">
                <select style={{ ...input, width: "100%" }} value={draft.vendor_id} onChange={(e) => setDraft({ ...draft, vendor_id: e.target.value })}>
                  <option value="">No vendor: a miscellaneous expense</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Notes" full>
                <input style={{ ...input, width: "100%" }} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
              </Field>
            </FormSection>
          </form>
        ) : null}

        <FormSection title="Receipts and files">
          <div style={{ gridColumn: "1 / -1" }}>
            {editing === "__new__" ? (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--color-text-faint)" }}>Save the expense first, then attach its receipt here.</p>
            ) : editing ? (
              <AttachmentsPanel
                eventId={eventId}
                parent={{ kind: "expense", id: editing }}
                files={filesByExpense[editing] || []}
                canUpload={canEdit}
                canDelete={canDelete}
                onChanged={onChanged}
                context={editingRow?.title}
                emptyText="No receipt attached yet."
              />
            ) : null}
          </div>
        </FormSection>

        {canEdit && (
          <div className="modal-actions-row">
            <button className="btn-anim" style={btn} type="submit" form="expense-form" disabled={saving}>
              {saving ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
              {editing === "__new__" ? "Add expense" : "Save"}
            </button>
            <button type="button" className="btn-anim" style={btnGhost} onClick={() => setEditing(null)}>
              {editing === "__new__" ? "Cancel" : "Close"}
            </button>
          </div>
        )}
      </Modal>
    </>
  );
}
