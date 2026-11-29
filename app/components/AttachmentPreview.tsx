"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Loader2, Paperclip, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { btn, btnGhost } from "../../lib/ui";
import { parseCsv } from "../../lib/csv";
import {
  downloadBlob,
  formatBytes,
  previewKind,
  signedUrl,
  type Attachment,
} from "../../lib/attachments";
import { Modal } from "./ui";

// One file, shown in the page: a photo, a PDF in the browser's own viewer, a
// spreadsheet or CSV as a grid. Anything else is a card with Download. Prev /
// next step through the record's other files.
//
// Spreadsheets are read by SheetJS, imported only when one is opened, so the
// deck doesn't carry it otherwise. Cells are rendered as React text, never as
// HTML, so a workbook can't put markup on the page.

const SHEET_ROWS = 500;
const SHEET_COLS = 40;

type Grid = { sheets: { name: string; rows: string[][]; total: number }[] };

async function readSheet(blob: Blob): Promise<Grid> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await blob.arrayBuffer(), { type: "array", cellDates: true, dense: true });
  return {
    sheets: wb.SheetNames.map((name) => {
      const all = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: "", blankrows: false });
      return {
        name,
        total: all.length,
        rows: all.slice(0, SHEET_ROWS).map((r) => r.slice(0, SHEET_COLS).map((c) => (c === null || c === undefined ? "" : String(c)))),
      };
    }),
  };
}

async function readCsv(blob: Blob): Promise<Grid> {
  const rows = parseCsv(await blob.text()).map((r) => r.cells.slice(0, SHEET_COLS));
  return { sheets: [{ name: "CSV", total: rows.length, rows: rows.slice(0, SHEET_ROWS) }] };
}

export function AttachmentPreview({
  files,
  index,
  onIndex,
  onClose,
  canDelete,
  onDelete,
  context,
}: {
  files: Attachment[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  canDelete: (a: Attachment) => boolean;
  onDelete: (a: Attachment) => void;
  /** What the file belongs to, under the title: "Lakeside Resort", "Tips". */
  context?: string;
}) {
  const file = files[index];
  const kind = file ? previewKind(file.mime_type, file.file_name) : "none";
  const [url, setUrl] = useState<string | null>(null);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [sheet, setSheet] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setUrl(null);
    setGrid(null);
    setSheet(0);
    setZoom(false);
    setError(null);
    setLoading(true);
    (async () => {
      try {
        if (kind === "sheet" || kind === "csv") {
          const blob = await downloadBlob(file);
          const g = kind === "sheet" ? await readSheet(blob) : await readCsv(blob);
          if (live) setGrid(g);
        } else {
          const u = await signedUrl(file);
          if (live) setUrl(u);
        }
      } catch (e: any) {
        if (live) setError(e?.message || "This file couldn't be opened.");
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [file?.id, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arrow keys step between files, like any viewer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (e.key === "ArrowRight" && index < files.length - 1) onIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, files.length, onIndex]);

  async function download() {
    if (!file) return;
    try {
      const u = await signedUrl(file, true);
      window.location.assign(u);
    } catch (e: any) {
      setError(e?.message || "The download couldn't start.");
    }
  }

  async function openInTab() {
    if (!file) return;
    try {
      window.open(url || (await signedUrl(file)), "_blank", "noopener,noreferrer");
    } catch (e: any) {
      setError(e?.message || "The file couldn't be opened.");
    }
  }

  const current = grid?.sheets[sheet];
  const widest = useMemo(() => (current ? Math.max(0, ...current.rows.map((r) => r.length)) : 0), [current]);

  if (!file) return null;

  // On <body>: this often opens from inside another dialog, whose animated
  // panel would otherwise trap a fixed overlay inside itself.
  const dialog = (
    <Modal open onClose={onClose} title={file.file_name} icon={Paperclip} maxWidth={980}>
      <div className="attach-preview-bar">
        <span style={{ fontSize: 12.5, color: "var(--color-text-muted)", minWidth: 0, flex: 1 }}>
          {context ? `${context} · ` : ""}
          {formatBytes(file.size_bytes)}
          {files.length > 1 ? ` · ${index + 1} of ${files.length}` : ""}
        </span>
        {files.length > 1 && (
          <>
            <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 8px" }} disabled={index === 0} onClick={() => onIndex(index - 1)} aria-label="Previous file">
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "5px 8px" }}
              disabled={index === files.length - 1}
              onClick={() => onIndex(index + 1)}
              aria-label="Next file"
            >
              <ChevronRight size={14} />
            </button>
          </>
        )}
        {kind === "image" && url && (
          <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 8px" }} onClick={() => setZoom((z) => !z)} aria-label={zoom ? "Fit to window" : "Actual size"}>
            {zoom ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
          </button>
        )}
        {(kind === "pdf" || kind === "image") && (
          <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "5px 8px" }} onClick={openInTab} title="Open in a new tab">
            <ExternalLink size={14} />
          </button>
        )}
        <button type="button" className="btn-anim" style={btnGhost} onClick={download}>
          <Download size={14} /> Download
        </button>
        {canDelete(file) && (
          <button
            type="button"
            className="btn-anim"
            style={{ ...btnGhost, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
            onClick={() => onDelete(file)}
          >
            <Trash2 size={14} /> Delete
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="room-dialog-error" style={{ marginTop: 10 }}>
          {error}
        </div>
      )}

      <div className={"attach-preview-stage" + (kind === "sheet" || kind === "csv" ? " is-grid" : "")}>
        {loading && (
          <div className="attach-preview-empty">
            <Loader2 size={20} className="spin" /> Opening…
          </div>
        )}

        {!loading && kind === "image" && url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={file.file_name} className={"attach-preview-img" + (zoom ? " zoomed" : "")} onClick={() => setZoom((z) => !z)} />
        )}

        {!loading && kind === "pdf" && url && (
          <>
            {/* Not sandboxed: Chrome refuses to draw a PDF in a sandboxed frame.
                The file is served from the storage host, a different origin,
                so it can't reach this page either way. */}
            <iframe src={url} title={file.file_name} className="attach-preview-pdf" referrerPolicy="no-referrer" />
            {/* iOS Safari shows only the first page of an embedded PDF. */}
            <p className="attach-preview-hint">
              Only seeing the first page?{" "}
              <button type="button" className="link-button" onClick={openInTab}>
                Open it in its own tab
              </button>
              .
            </p>
          </>
        )}

        {!loading && grid && current && (
          <>
            {grid.sheets.length > 1 && (
              <div className="attach-sheet-tabs" role="tablist" aria-label="Sheets">
                {grid.sheets.map((sh, i) => (
                  <button key={sh.name + i} type="button" role="tab" aria-selected={i === sheet} className={"chip-toggle" + (i === sheet ? " active" : "")} onClick={() => setSheet(i)}>
                    {sh.name}
                  </button>
                ))}
              </div>
            )}
            {current.rows.length === 0 ? (
              <div className="attach-preview-empty">This sheet is empty.</div>
            ) : (
              <div className="attach-grid-box" tabIndex={0} role="region" aria-label={`${current.name}, first ${current.rows.length} rows`}>
                <table className="attach-grid">
                  <thead>
                    <tr>
                      <th aria-hidden />
                      {Array.from({ length: widest }, (_, c) => (
                        <th key={c}>{columnLetter(c)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {current.rows.map((r, i) => (
                      <tr key={i} className={i === 0 ? "is-head" : undefined}>
                        <th>{i + 1}</th>
                        {Array.from({ length: widest }, (_, c) => (
                          <td key={c} title={r[c] && r[c].length > 30 ? r[c] : undefined}>
                            {r[c] ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {current.total > current.rows.length && (
              <p className="attach-preview-hint">
                Showing the first {current.rows.length} of {current.total} rows. Download it for the rest.
              </p>
            )}
          </>
        )}

        {!loading && kind === "none" && (
          <div className="attach-preview-empty">
            <FileText size={34} color="var(--color-text-faint)" />
            <div>This kind of file can&apos;t be shown here.</div>
            <button type="button" className="btn-anim" style={btn} onClick={download}>
              <Download size={14} /> Download {file.file_name}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
  return typeof document === "undefined" ? dialog : createPortal(dialog, document.body);
}

/** A, B, … Z, AA, AB — the spreadsheet's own column names. */
function columnLetter(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
