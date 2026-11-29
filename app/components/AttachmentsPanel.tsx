"use client";

import React, { useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, UploadCloud, File as FileIcon } from "lucide-react";
import {
  ATTACHMENT_ACCEPT,
  attachmentProblem,
  deleteAttachment,
  formatBytes,
  previewKind,
  uploadAttachment,
  type Attachment,
  type AttachmentParent,
} from "../../lib/attachments";
import { AttachmentPreview } from "./AttachmentPreview";

// The files of one vendor or one expense: a list to open, and a drop zone
// to add more. Used in the vendor's Files dialog, inside the vendor and
// expense editors, and (list only) wherever a record's files are shown.

export function fileIcon(a: Pick<Attachment, "mime_type" | "file_name">) {
  const k = previewKind(a.mime_type, a.file_name);
  return k === "image" ? FileImage : k === "sheet" || k === "csv" ? FileSpreadsheet : k === "pdf" ? FileText : FileIcon;
}

export function AttachmentsPanel({
  eventId,
  parent,
  files,
  canUpload,
  canDelete,
  onChanged,
  context,
  emptyText = "No files yet.",
}: {
  eventId: string;
  parent: AttachmentParent;
  files: Attachment[];
  canUpload: boolean;
  canDelete: (a: Attachment) => boolean;
  /** After an upload or delete: reload the list. */
  onChanged: () => void | Promise<void>;
  context?: string;
  emptyText?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);

  async function add(list: FileList | File[] | null) {
    const picked = Array.from(list || []);
    if (picked.length === 0) return;
    const problems = picked.map(attachmentProblem).filter((p): p is string => !!p);
    const ok = picked.filter((f) => !attachmentProblem(f));
    setErrors(problems);
    for (let i = 0; i < ok.length; i++) {
      setBusy(ok.length > 1 ? `Uploading ${i + 1} of ${ok.length}…` : `Uploading ${ok[i].name}…`);
      try {
        await uploadAttachment(eventId, parent, ok[i]);
      } catch (e: any) {
        setErrors((prev) => [...prev, `${ok[i].name}: ${e?.message || "upload failed"}`]);
      }
    }
    setBusy(null);
    if (picker.current) picker.current.value = "";
    if (ok.length > 0) await onChanged();
  }

  async function remove(a: Attachment) {
    if (!window.confirm(`Delete ${a.file_name}? This can't be undone.`)) return;
    try {
      const gone = await deleteAttachment(a);
      if (!gone) {
        setErrors(["That file was added by someone else, so only the owner or an admin can delete it."]);
        return;
      }
      setOpen(null);
      await onChanged();
    } catch (e: any) {
      setErrors([e?.message || "The file couldn't be deleted."]);
    }
  }

  return (
    <div>
      {files.length === 0 ? (
        <p style={{ margin: "0 0 8px", fontSize: 12.5, color: "var(--color-text-faint)" }}>{emptyText}</p>
      ) : (
        <ul className="attach-list">
          {files.map((a, i) => {
            const Icon = fileIcon(a);
            return (
              <li key={a.id}>
                <button type="button" className="attach-item btn-anim" onClick={() => setOpen(i)} title={`Open ${a.file_name}`}>
                  <Icon size={16} aria-hidden />
                  <span className="attach-name">{a.file_name}</span>
                  <span className="attach-meta">
                    {formatBytes(a.size_bytes)} · {new Date(a.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {canUpload && (
        <div
          className={"attach-drop" + (dragging ? " dragging" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void add(e.dataTransfer.files);
          }}
        >
          {busy ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Loader2 size={14} className="spin" /> {busy}
            </span>
          ) : (
            <>
              <UploadCloud size={16} aria-hidden />
              <span>
                Drop files here, or{" "}
                <button type="button" className="link-button" onClick={() => picker.current?.click()}>
                  choose files
                </button>
              </span>
              <span className="attach-meta">Photos, PDF, Excel, CSV, Word · up to 15 MB each</span>
            </>
          )}
          <input
            ref={picker}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => void add(e.target.files)}
          />
        </div>
      )}

      {errors.length > 0 && (
        <div role="alert" className="room-dialog-error" style={{ marginTop: 8 }}>
          {errors.map((m, i) => (
            <div key={i}>{m}</div>
          ))}
        </div>
      )}

      {open !== null && files[open] && (
        <AttachmentPreview
          files={files}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          canDelete={canDelete}
          onDelete={remove}
          context={context}
        />
      )}
    </div>
  );
}

/** "📎 3" in a table cell: how many files a record has. */
export function FileCount({ n, onClick }: { n: number; onClick?: () => void }) {
  if (n === 0 && !onClick) return <span style={{ color: "var(--color-text-faint)" }}>—</span>;
  return (
    <button
      type="button"
      className="btn-anim attach-count"
      onClick={onClick}
      aria-label={n === 0 ? "Add files" : `${n} file${n === 1 ? "" : "s"}, open`}
      title={n === 0 ? "Add files" : `${n} file${n === 1 ? "" : "s"}`}
    >
      <Paperclip size={12} aria-hidden /> {n || "+"}
    </button>
  );
}
