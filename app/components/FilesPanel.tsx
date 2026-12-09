"use client";

import React, { useMemo, useState } from "react";
import { Eye } from "lucide-react";
import { btnGhost, input } from "../../lib/ui";
import { filterRows } from "../../lib/format";
import { useColumnWidths, type ColumnSpec } from "../../lib/useColumnWidths";
import { deleteAttachment, formatBytes, previewKind, type Attachment, type Expense, type PreviewKind } from "../../lib/attachments";
import type { Vendor } from "../../lib/types";
import { ColumnsMenu, DataTable, NoMatches, SearchInput, stickyColStyle } from "./ui";
import { AttachmentPreview } from "./AttachmentPreview";
import { fileIcon } from "./AttachmentsPanel";

// Every file on the wedding, in one list: what it is, what it belongs to,
// when it was added. The Vendors tab is the family's one place for quotes,
// invoices and receipts, and this is how something is found again without
// remembering which vendor or expense it was filed under.

const COLUMNS: ColumnSpec[] = [
  { key: "name", label: "File", width: 260, min: 150, hideable: false },
  { key: "type", label: "Type", width: 90 },
  { key: "parent", label: "Attached to", width: 220 },
  { key: "added", label: "Added", width: 140 },
  { key: "size", label: "Size", width: 80 },
  { key: "actions", label: "Open", width: 60, min: 60, resizable: false },
];

const KIND_LABEL: Record<PreviewKind, string> = { image: "Photo", pdf: "PDF", sheet: "Spreadsheet", csv: "CSV", none: "Other" };

export function FilesPanel({
  attachments,
  vendors,
  expenses,
  userId,
  canDelete,
  onChanged,
  onToast,
  onOpenVendor,
}: {
  attachments: Attachment[];
  vendors: Vendor[];
  expenses: Expense[];
  userId: string | null;
  canDelete: (a: Attachment) => boolean;
  onChanged: () => Promise<void | boolean>;
  onToast: (msg: string) => void;
  onOpenVendor?: (vendorId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<PreviewKind | "">("");
  const [open, setOpen] = useState<number | null>(null);
  const cols = useColumnWidths("files", COLUMNS, { userId });

  const vendorById = useMemo(() => Object.fromEntries(vendors.map((v) => [v.id, v])), [vendors]);
  const expenseById = useMemo(() => Object.fromEntries(expenses.map((e) => [e.id, e])), [expenses]);
  const parentOf = (a: Attachment): string =>
    a.vendor_id ? vendorById[a.vendor_id]?.name || "A vendor" : a.expense_id ? expenseById[a.expense_id]?.title || "An expense" : "—";

  const shown = useMemo(
    () =>
      filterRows(
        attachments.filter((a) => !kind || previewKind(a.mime_type, a.file_name) === kind),
        query,
        (a) => [a.file_name, parentOf(a)]
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attachments, kind, query, vendorById, expenseById]
  );

  async function remove(a: Attachment) {
    if (!window.confirm(`Delete ${a.file_name}? This can't be undone.`)) return;
    try {
      const gone = await deleteAttachment(a);
      if (!gone) return onToast("That file was added by someone else, so only the owner or an admin can delete it.");
      setOpen(null);
      onToast(`${a.file_name} deleted.`);
      await onChanged();
    } catch (e: any) {
      onToast(e?.message || "The file couldn't be deleted.");
    }
  }

  return (
    <>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <SearchInput value={query} onChange={setQuery} placeholder="Search files…" width={190} />
        <select style={{ ...input, fontSize: 13 }} value={kind} onChange={(e) => setKind(e.target.value as PreviewKind | "")} aria-label="Kind of file">
          <option value="">Every kind</option>
          {(Object.keys(KIND_LABEL) as PreviewKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <ColumnsMenu cols={cols} />
      </div>
      <DataTable label="All files" columns={COLUMNS} cols={cols} pinned={{ name: 0 }}>
        {shown.map((a, i) => {
          const Icon = fileIcon(a);
          return (
            <tr key={a.id} className="table-row">
              <td className="sticky-col" style={stickyColStyle(0)} title={a.file_name}>
                <button type="button" className="link-button" onClick={() => setOpen(i)} style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                  <Icon size={14} aria-hidden />
                  <span className="cell-clip">{a.file_name}</span>
                </button>
              </td>
              {cols.show("type") && <td>{KIND_LABEL[previewKind(a.mime_type, a.file_name)]}</td>}
              {cols.show("parent") && (
                <td title={parentOf(a)}>
                  {a.vendor_id && onOpenVendor ? (
                    <button type="button" className="link-button" onClick={() => onOpenVendor(a.vendor_id!)}>
                      {parentOf(a)}
                    </button>
                  ) : (
                    parentOf(a)
                  )}
                  <div className="cell-sub">{a.vendor_id ? "vendor" : "expense"}</div>
                </td>
              )}
              {cols.show("added") && (
                <td>
                  {new Date(a.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  {a.created_by && a.created_by === userId && <div className="cell-sub">by you</div>}
                </td>
              )}
              {cols.show("size") && <td>{formatBytes(a.size_bytes)}</td>}
              <td>
                <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5 }} onClick={() => setOpen(i)} aria-label={`Open ${a.file_name}`}>
                  <Eye size={14} />
                </button>
              </td>
            </tr>
          );
        })}
        {attachments.length === 0 && (
          <tr>
            <td className="cell-detail" colSpan={cols.visibleCount}>
              No files yet. Attach quotes and invoices from a vendor&apos;s row menu, and receipts from an expense.
            </td>
          </tr>
        )}
        {attachments.length > 0 && shown.length === 0 && <NoMatches colSpan={cols.visibleCount} query={query || "this kind"} />}
      </DataTable>
      {open !== null && shown[open] && (
        <AttachmentPreview
          files={shown}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          canDelete={canDelete}
          onDelete={remove}
          context={parentOf(shown[open])}
        />
      )}
    </>
  );
}
