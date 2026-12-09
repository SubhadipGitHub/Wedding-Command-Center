"use client";

import React, { useRef, useState } from "react";
import { CheckCircle2, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, UploadCloud, WifiOff, File as FileIcon } from "lucide-react";
import {
  ATTACHMENT_ACCEPT,
  attachmentProblem,
  deleteAttachment,
  describeAttachmentError,
  formatBytes,
  previewKind,
  uploadAttachment,
  type Attachment,
  type AttachmentParent,
} from "../../lib/attachments";
import { slowAfter } from "../../lib/request";
import { useOnline } from "../../lib/useOnline";
import { AttachmentPreview } from "./AttachmentPreview";

/** How long an upload runs before we say the connection is slow. Photos on
    one bar of signal take a while; this only reassures, it never gives up. */
const SLOW_UPLOAD_MS = 10000;

function messageOf(e: unknown, fallback: string): string {
  return (e as { message?: string } | null)?.message || fallback;
}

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
  /** After an upload or delete: reload the list. Resolve `false` (or throw)
      when the reload failed, so the panel can say the list is stale. */
  onChanged: () => void | boolean | Promise<void | boolean>;
  context?: string;
  emptyText?: string;
}) {
  const online = useOnline();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement | null>(null);
  // A drop while files are still going up would run two loops at once and
  // interleave their progress text; the ref sees it before React re-renders.
  const uploading = useRef(false);

  /** Reload the list; false when it didn't come back. */
  async function refresh(): Promise<boolean> {
    try {
      return (await onChanged()) !== false;
    } catch {
      return false;
    }
  }

  async function add(list: FileList | File[] | null, fromDrop = false) {
    const picked = Array.from(list || []);
    // Cleared now, not after, so choosing the same file again still fires.
    if (picker.current) picker.current.value = "";
    if (uploading.current) return;
    setNotice(null);
    if (picked.length === 0) {
      if (fromDrop) setErrors(["Nothing to attach there. Drag a file from your device, or use “choose files”."]);
      return;
    }
    if (!online) {
      setErrors(["You're offline, so files can't be added right now. Try again once you're connected."]);
      return;
    }
    const problems = picked.map(attachmentProblem).filter((p): p is string => !!p);
    const ok = picked.filter((f) => !attachmentProblem(f));
    setErrors(problems);
    if (ok.length === 0) return;

    uploading.current = true;
    const added: string[] = [];
    try {
      for (let i = 0; i < ok.length; i++) {
        const label = ok.length > 1 ? `Uploading ${i + 1} of ${ok.length}…` : `Uploading ${ok[i].name}…`;
        setBusy(label);
        const stopSlow = slowAfter(() => setBusy(`${label} The connection is slow, so keep this open.`), SLOW_UPLOAD_MS);
        try {
          await uploadAttachment(eventId, parent, ok[i]);
          added.push(ok[i].name);
        } catch (e) {
          setErrors((prev) => [...prev, `${ok[i].name} wasn't added. ${messageOf(e, "Please try again.")}`]);
        } finally {
          stopSlow();
        }
      }
    } finally {
      uploading.current = false;
      setBusy(null);
    }
    if (added.length === 0) return;

    const what = added.length === 1 ? added[0] : `${added.length} files`;
    if (await refresh()) {
      setNotice(`Added ${what}.`);
    } else {
      setErrors((prev) => [
        ...prev,
        `${what} ${added.length === 1 ? "was" : "were"} saved, but the list couldn't refresh. Reload the page to see ${added.length === 1 ? "it" : "them"}.`,
      ]);
    }
  }

  async function remove(a: Attachment) {
    if (!window.confirm(`Delete ${a.file_name}? This can't be undone.`)) return;
    setNotice(null);
    try {
      const gone = await deleteAttachment(a);
      if (!gone) {
        setErrors([`${a.file_name} wasn't deleted. It was added by someone else, so only they or an admin can delete it.`]);
        return;
      }
      setOpen(null);
      setErrors([]);
      if (await refresh()) setNotice(`Deleted ${a.file_name}.`);
      else setErrors([`${a.file_name} was deleted, but the list couldn't refresh. Reload the page.`]);
    } catch (e) {
      setErrors([`${a.file_name} wasn't deleted. ${messageOf(e, describeAttachmentError(e, "delete"))}`]);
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

      {canUpload && !online && !busy && (
        <p className="attach-drop" style={{ margin: 0, cursor: "default" }}>
          <WifiOff size={16} aria-hidden />
          <span>You're offline. Files can be added once you're back online.</span>
        </p>
      )}

      {canUpload && (online || busy) && (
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
            void add(e.dataTransfer.files, true);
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

      {notice && errors.length === 0 && (
        <p
          role="status"
          style={{ margin: "8px 0 0", fontSize: 12.5, color: "var(--color-success-fg)", display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <CheckCircle2 size={14} aria-hidden /> {notice}
        </p>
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
