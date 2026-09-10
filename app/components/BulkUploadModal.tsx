"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  UploadCloud,
} from "lucide-react";
import { Modal } from "./ui";
import { btn, btnGhost } from "../../lib/ui";
import { downloadCSV, parseCsv } from "../../lib/csv";
import {
  buildImportPlan,
  templateRows,
  type ImportContext,
  type ImportField,
  type ImportPlan,
  type ImportTargetRow,
  type PlannedRow,
  type RowAction,
} from "../../lib/bulkImport";

// Adding a whole list at once, in the two steps it actually takes: take the
// template away, bring it back filled in.
//
// The rule the whole thing rests on is that **the name is the identifier** —
// so the same file can be uploaded twice without doubling the list, and a
// correction is just the same row typed again. Nothing is written until the
// preview has said, row by row, what will happen; a row that can't be read is
// skipped with its reason rather than failing the file.

export type BulkUploadResult = { created: number; updated: number };

const ACTION_STYLE: Record<RowAction, { label: string; bg: string; fg: string }> = {
  create: { label: "New", bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
  update: { label: "Update", bg: "var(--color-accent-light)", fg: "var(--color-warning-fg)" },
  unchanged: { label: "No change", bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" },
  skip: { label: "Skipped", bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" },
};

function ActionBadge({ action }: { action: RowAction }) {
  const s = ACTION_STYLE[action];
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: "nowrap",
        background: s.bg,
        color: s.fg,
      }}
    >
      {s.label}
    </span>
  );
}

function Tally({ n, label, tone }: { n: number; label: string; tone: RowAction }) {
  const s = ACTION_STYLE[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 6,
        padding: "6px 12px",
        borderRadius: 999,
        background: s.bg,
        color: s.fg,
        fontSize: 13,
      }}
    >
      <strong style={{ fontSize: 15 }}>{n}</strong>
      {label}
    </span>
  );
}

function StepHeading({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h3 style={{ margin: "0 0 6px", fontSize: 13.5, display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 20,
          height: 20,
          borderRadius: 999,
          background: "var(--gradient-primary)",
          color: "var(--color-on-primary)",
          fontSize: 11.5,
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {n}
      </span>
      {children}
    </h3>
  );
}

export function BulkUploadModal({
  open,
  onClose,
  title,
  noun,
  nounPlural,
  templateFilename,
  fields,
  existing,
  ctx,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** "guest" — used in the sentences the modal writes. */
  noun: string;
  nounPlural: string;
  templateFilename: string;
  fields: ImportField[];
  existing: ImportTargetRow[];
  ctx: ImportContext;
  onApply: (plan: ImportPlan, onProgress: (done: number) => void) => Promise<BulkUploadResult>;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkUploadResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const writeCount = plan ? plan.creates.length + plan.updates.length : 0;

  const reset = useCallback(() => {
    setFileName(null);
    setPlan(null);
    setError(null);
    setResult(null);
    setProgress(0);
    if (fileInput.current) fileInput.current.value = "";
  }, []);

  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  function downloadTemplate() {
    downloadCSV(templateFilename, templateRows(fields));
  }

  const readFile = useCallback(
    async (file: File) => {
      setError(null);
      setResult(null);
      setPlan(null);
      setFileName(file.name);
      // The commonest wrong file by a mile: the template, filled in, but saved
      // in the spreadsheet's own format rather than exported back to CSV.
      if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) {
        setError(
          `“${file.name}” is a spreadsheet file, not a CSV. Open it and use File → Save as (or Download as) → CSV, then upload that.`
        );
        return;
      }
      try {
        const text = await file.text();
        setPlan(buildImportPlan(fields, parseCsv(text), existing, ctx));
      } catch (err: any) {
        setError(err?.message || "That file couldn't be read.");
      }
    },
    [fields, existing, ctx]
  );

  async function apply() {
    if (!plan || writeCount === 0) return;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      setResult(await onApply(plan, setProgress));
    } catch (err: any) {
      // The preview is no longer true — some rows may have gone in before this
      // failed. Dropping it is what stops a second press from adding them
      // twice; the same file, uploaded again, reads those rows as updates.
      setPlan(null);
      setError(
        `${err?.message || String(err)} — the list has been refreshed. Upload the same file again to carry on from where it stopped.`
      );
    } finally {
      setBusy(false);
    }
  }

  // Problems first: they're the only rows anyone needs to act on.
  const previewRows = useMemo(() => {
    if (!plan) return [];
    return [...plan.skipped, ...plan.creates, ...plan.updates, ...plan.unchanged];
  }, [plan]);
  const PREVIEW_LIMIT = 12;

  return (
    <Modal open={open} onClose={close} title={title} icon={UploadCloud} maxWidth={760}>
      {result ? (
        <div style={{ textAlign: "center", padding: "18px 0 6px" }}>
          <CheckCircle2 size={34} color="var(--color-success-fg)" />
          <p style={{ fontSize: 15, margin: "12px 0 0" }}>
            {result.created > 0 && (
              <strong>
                {result.created} {result.created === 1 ? noun : nounPlural} added
              </strong>
            )}
            {result.created > 0 && result.updated > 0 && ", "}
            {result.updated > 0 && (
              <strong>
                {result.updated} updated
              </strong>
            )}
            {result.created === 0 && result.updated === 0 && <strong>Nothing needed changing</strong>}.
          </p>
          {plan && plan.skipped.length > 0 && (
            <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "8px 0 0" }}>
              {plan.skipped.length} row{plan.skipped.length === 1 ? " was" : "s were"} skipped — fix{" "}
              {plan.skipped.length === 1 ? "it" : "them"} in the file and upload it again.
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Step 1 shrinks to a single line once a file is in — by then the
              reader has the template and is reviewing, and the explanation is
              just something to scroll past. */}
          {fileName ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
              <button
                type="button"
                className="btn-anim"
                style={{ ...btnGhost, padding: "4px 10px", fontSize: 12.5 }}
                onClick={downloadTemplate}
              >
                <Download size={12} /> Template
              </button>
              <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
                Name is what we match on. A blank cell leaves that detail as it is.
              </span>
            </div>
          ) : (
            <section style={{ marginBottom: 20 }}>
              <StepHeading n={1}>Get the template</StepHeading>
              <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "0 0 10px", lineHeight: 1.55 }}>
                One row per {noun}. <strong>Name is what we match on</strong> — a name already on the list is updated,
                a new one is added. Leave a cell blank to leave that detail exactly as it is.
              </p>
              <button type="button" className="btn-anim" style={btn} onClick={downloadTemplate}>
                <Download size={14} /> Download CSV template
              </button>
              <details className="upload-guide">
                <summary>What each column accepts</summary>
                <dl>
                  {fields.map((f) => (
                    <div key={f.column}>
                      <dt>
                        {f.header}
                        {f.required && <span style={{ color: "var(--color-danger-fg)", fontWeight: 700 }}> *</span>}
                      </dt>
                      <dd>{f.accepts}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </section>
          )}

          <section>
            {!fileName && <StepHeading n={2}>Upload it back</StepHeading>}
            {!plan && !error && (
              <div
                className={`dropzone${dragging ? " dragging" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) readFile(f);
                }}
                onClick={() => fileInput.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInput.current?.click();
                  }
                }}
              >
                <UploadCloud size={26} color="var(--color-primary)" />
                <span style={{ fontSize: 14, fontWeight: 500 }}>Drop the filled-in CSV here</span>
                <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>or click to choose a file</span>
              </div>
            )}
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv,text/plain"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFile(f);
              }}
            />

            {(plan || error) && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <FileSpreadsheet size={15} color="var(--color-text-muted)" />
                <span style={{ fontSize: 13.5, fontWeight: 500, wordBreak: "break-all" }}>{fileName}</span>
                <button
                  type="button"
                  className="btn-anim"
                  style={{ ...btnGhost, padding: "4px 10px", fontSize: 12.5 }}
                  onClick={() => {
                    reset(); // clears the input's value, so re-picking the same file still fires onChange
                    fileInput.current?.click();
                  }}
                  disabled={busy}
                >
                  <RotateCcw size={12} /> Choose another
                </button>
              </div>
            )}

            {error && (
              <p
                style={{
                  fontSize: 13,
                  color: "var(--color-danger-fg)",
                  background: "var(--color-danger-bg)",
                  padding: "10px 12px",
                  borderRadius: "var(--radius-sm)",
                  margin: 0,
                  lineHeight: 1.55,
                }}
              >
                {error}
              </p>
            )}

            {plan?.fatal && !error && (
              <p
                style={{
                  fontSize: 13,
                  color: "var(--color-danger-fg)",
                  background: "var(--color-danger-bg)",
                  padding: "10px 12px",
                  borderRadius: "var(--radius-sm)",
                  margin: 0,
                  lineHeight: 1.55,
                }}
              >
                {plan.fatal}
              </p>
            )}

            {plan && !plan.fatal && (
              <>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                  {plan.creates.length > 0 && <Tally n={plan.creates.length} label="to add" tone="create" />}
                  {plan.updates.length > 0 && <Tally n={plan.updates.length} label="to update" tone="update" />}
                  {plan.unchanged.length > 0 && <Tally n={plan.unchanged.length} label="unchanged" tone="unchanged" />}
                  {plan.skipped.length > 0 && <Tally n={plan.skipped.length} label="to fix" tone="skip" />}
                  {plan.rows.length === 0 && (
                    <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                      That file has headings but no rows under them.
                    </span>
                  )}
                </div>

                {plan.ignoredHeaders.length > 0 && (
                  <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "0 0 12px", lineHeight: 1.55 }}>
                    <AlertTriangle size={12} style={{ verticalAlign: -1 }} /> Ignored column
                    {plan.ignoredHeaders.length === 1 ? "" : "s"}: {plan.ignoredHeaders.join(", ")}. Everything else is read
                    as normal.
                  </p>
                )}

                {previewRows.length > 0 && (
                  <div className="scroll-x upload-preview">
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid var(--color-border)" }}>
                          <th style={{ padding: "6px 8px", width: 46, color: "var(--color-text-muted)", fontWeight: 600 }}>Row</th>
                          <th style={{ padding: "6px 8px", color: "var(--color-text-muted)", fontWeight: 600 }}>Name</th>
                          <th style={{ padding: "6px 8px", width: 92, color: "var(--color-text-muted)", fontWeight: 600 }}>
                            Action
                          </th>
                          <th style={{ padding: "6px 8px", color: "var(--color-text-muted)", fontWeight: 600 }}>Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.slice(0, PREVIEW_LIMIT).map((r: PlannedRow) => (
                          <tr key={`${r.line}-${r.name}`} style={{ borderBottom: "1px solid var(--color-surface-alt)" }}>
                            <td style={{ padding: "7px 8px", color: "var(--color-text-faint)" }}>{r.line}</td>
                            <td style={{ padding: "7px 8px", fontWeight: 500 }}>{r.name.trim() || "—"}</td>
                            <td style={{ padding: "7px 8px" }}>
                              <ActionBadge action={r.action} />
                            </td>
                            <td style={{ padding: "7px 8px", color: r.action === "skip" ? "var(--color-danger-fg)" : "var(--color-text-muted)", lineHeight: 1.5 }}>
                              {/* What changed is the useful half of an update.
                                  On a new row the badge already says it all. */}
                              {r.action === "skip"
                                ? r.problems.join(" ")
                                : r.action === "update"
                                ? r.changes.join(", ")
                                : r.action === "unchanged"
                                ? "Already matches the file"
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {previewRows.length > PREVIEW_LIMIT && (
                      <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "8px 2px 0" }}>
                        …and {previewRows.length - PREVIEW_LIMIT} more row
                        {previewRows.length - PREVIEW_LIMIT === 1 ? "" : "s"}.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}

      <div className="modal-actions-row">
        {result ? (
          <button type="button" className="btn-anim" style={btn} onClick={close}>
            <CheckCircle2 size={14} /> Done
          </button>
        ) : (
          <>
            <button type="button" className="btn-anim" style={btn} onClick={apply} disabled={busy || writeCount === 0}>
              {busy ? <Loader2 size={14} className="spin" /> : <UploadCloud size={14} />}
              {busy
                ? `Uploading ${progress} of ${writeCount}…`
                : writeCount > 0
                ? `Upload ${writeCount} ${writeCount === 1 ? "row" : "rows"}`
                : !plan || plan.fatal
                ? "Nothing to upload yet"
                : plan.skipped.length > 0
                ? "Fix those rows first"
                : "Nothing to change"}
            </button>
            <button type="button" className="btn-anim" style={btnGhost} onClick={close} disabled={busy}>
              Cancel
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
