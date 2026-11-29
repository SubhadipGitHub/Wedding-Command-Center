// Files attached to a vendor or an expense: the quote, the invoice, the
// receipt. One private Storage bucket, `deck-attachments`, one row per file
// in `attachments` (migration 20261014).
//
// The bytes are never public. Anyone allowed to see money gets a signed link
// that lapses after a few minutes (`signedUrl`); a coordinator's read of both
// the row and the object is refused by the database.
//
// What a file is decides how the deck shows it (`previewKind`): images and
// PDFs in the browser's own viewers, spreadsheets and CSVs as a grid, and
// everything else as a card with a Download button.

import { supabase } from "./supabaseClient";
import { downscaleImage } from "./photo";

export const ATTACHMENT_BUCKET = "deck-attachments";
/** The bucket's own limit, restated so a big file is refused before upload. */
export const ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;
/** How long a viewing or download link lasts. */
export const SIGNED_URL_SECONDS = 300;

export type AttachmentParent = { kind: "vendor"; id: string } | { kind: "expense"; id: string };

export type Attachment = {
  id: string;
  event_id: string;
  vendor_id: string | null;
  expense_id: string | null;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_by: string | null;
  created_at: string;
};

export type Expense = {
  id: string;
  event_id: string;
  title: string;
  category: string | null;
  amount: number;
  amount_paid: number;
  spent_on: string | null;
  paid_by: string | null;
  vendor_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

/** Suggestions for an expense's category; the field stays free text. */
export const EXPENSE_CATEGORIES = ["travel", "gifts", "puja", "tips", "printing", "shopping", "food", "other"] as const;

// What the bucket accepts (migration 20261014), by type and by extension.
// The extension list is what a browser falls back on when it reports no type,
// which phones often do for spreadsheets.
const BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  txt: "text/plain",
};
const ALLOWED = new Set(Object.values(BY_EXTENSION));

/** The `accept` attribute for a file picker. */
export const ATTACHMENT_ACCEPT = [...Object.keys(BY_EXTENSION).map((e) => "." + e), ...ALLOWED].join(",");

function extensionOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

/** The type to store a file as, or null when the bucket won't take it. */
export function attachmentType(file: { name: string; type: string }): string | null {
  const t = (file.type || "").toLowerCase();
  if (ALLOWED.has(t)) return t;
  // Some browsers say "application/octet-stream" or nothing for a spreadsheet.
  const byExt = BY_EXTENSION[extensionOf(file.name)];
  return byExt || null;
}

export type PreviewKind = "image" | "pdf" | "sheet" | "csv" | "none";

/** How the deck can show a file in the page. */
export function previewKind(mime: string | null | undefined, name: string): PreviewKind {
  const t = (mime || "").toLowerCase();
  const ext = extensionOf(name);
  if (t.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "image";
  if (t === "application/pdf" || ext === "pdf") return "pdf";
  if (t === "text/csv" || ext === "csv") return "csv";
  if (t.includes("spreadsheetml") || t === "application/vnd.ms-excel" || ext === "xlsx" || ext === "xls") return "sheet";
  return "none";
}

/** A file name safe to put in a storage path: letters, digits, dot, dash. */
export function safeFileName(name: string): string {
  const ext = extensionOf(name);
  const base = (name || "file")
    .replace(/\.[a-z0-9]+$/i, "")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80) || "file";
  return ext ? `${base}.${ext}` : base;
}

/** "1.2 MB", "340 KB". */
export function formatBytes(n: number | null | undefined): string {
  if (!n || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** Why a file can't be attached, in words, or null when it can. */
export function attachmentProblem(file: File): string | null {
  if (!attachmentType(file)) return `${file.name}: only photos, PDFs, spreadsheets, CSV, Word and text files can be attached.`;
  if (file.size > ATTACHMENT_MAX_BYTES) return `${file.name} is ${formatBytes(file.size)} — the limit is 15 MB.`;
  return null;
}

/**
 * Upload one file and record it. Photos are made smaller on the device
 * first. If recording the row fails, the uploaded object is removed again so
 * nothing is left in the bucket that no list can show.
 */
export async function uploadAttachment(eventId: string, parent: AttachmentParent, original: File): Promise<Attachment> {
  const problem = attachmentProblem(original);
  if (problem) throw new Error(problem);
  const file = attachmentType(original)?.startsWith("image/") ? await downscaleImage(original) : original;
  const type = attachmentType(file) || "application/octet-stream";
  const id = crypto.randomUUID();
  const path = `${eventId}/${parent.kind}/${parent.id}/${id}-${safeFileName(file.name)}`;

  const up = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, file, { contentType: type, upsert: false });
  if (up.error) throw new Error(describeStorageError(up.error.message));

  const { data, error } = await supabase
    .from("attachments")
    .insert({
      event_id: eventId,
      vendor_id: parent.kind === "vendor" ? parent.id : null,
      expense_id: parent.kind === "expense" ? parent.id : null,
      storage_path: path,
      file_name: original.name.slice(0, 255) || "file",
      mime_type: type,
      size_bytes: file.size,
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
    throw new Error(error.message);
  }
  return data as Attachment;
}

/**
 * Delete a file: the row first (that's where who-may-delete is decided),
 * then the bytes. Returns false when the row was refused, so the caller can
 * say why instead of claiming it went.
 */
export async function deleteAttachment(a: Attachment): Promise<boolean> {
  const { data, error } = await supabase.from("attachments").delete().eq("id", a.id).select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return false;
  // A failure here leaves bytes no row points at; nothing can show or
  // download them, and they go with the bucket's own clean-up.
  await supabase.storage.from(ATTACHMENT_BUCKET).remove([a.storage_path]);
  return true;
}

/** A short-lived link to view a file, or to download it under its own name. */
export async function signedUrl(a: Pick<Attachment, "storage_path" | "file_name">, download = false): Promise<string> {
  const { data, error } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .createSignedUrl(a.storage_path, SIGNED_URL_SECONDS, download ? { download: a.file_name } : undefined);
  if (error || !data?.signedUrl) throw new Error(describeStorageError(error?.message || "No link came back."));
  return data.signedUrl;
}

/** The file's bytes, for a preview that reads them (spreadsheets, CSV). */
export async function downloadBlob(a: Pick<Attachment, "storage_path">): Promise<Blob> {
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).download(a.storage_path);
  if (error || !data) throw new Error(describeStorageError(error?.message || "The file couldn't be read."));
  return data;
}

function describeStorageError(m: string): string {
  if (/bucket not found/i.test(m)) {
    return "Attachments need the database update in supabase/migrations/20261014_expenses_and_attachments.sql.";
  }
  if (/row-level security|unauthorized|not authorized|permission/i.test(m)) {
    return "Your access to this event doesn't include its files.";
  }
  if (/mime type|invalid.*type/i.test(m)) return "That kind of file can't be attached.";
  if (/payload too large|exceeded the maximum/i.test(m)) return "That file is over the 15 MB limit.";
  return m;
}
