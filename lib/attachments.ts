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
import { isNetworkError } from "./offlineStore";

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
export function attachmentProblem(file: Pick<File, "name" | "type" | "size">): string | null {
  const ext = extensionOf(file.name);
  if (ext === "heic" || ext === "heif" || /image\/hei[cf]/i.test(file.type || "")) {
    return `${file.name} is an HEIC photo, which can't be attached. Save or share it as a JPEG (or take a screenshot of it) and attach that.`;
  }
  if (!attachmentType(file)) {
    return `${file.name} can't be attached. Only photos (JPG, PNG, WebP, GIF), PDFs, Excel, CSV, Word and text files can.`;
  }
  if (file.size === 0) return `${file.name} is empty, so there's nothing to attach.`;
  if (file.size > ATTACHMENT_MAX_BYTES) return `${file.name} is ${formatBytes(file.size)}. Files can be up to 15 MB.`;
  return null;
}

/** What the reader was trying to do when a file request failed. */
export type AttachmentAction = "add" | "delete" | "open";

/**
 * A failed upload, delete or download, in words a family member can act on.
 *
 * Storage and PostgREST answer in developer terms ("new row violates
 * row-level security policy", "Failed to fetch", a foreign-key name). Each
 * case below is one the reader can do something about; anything else gets a
 * plain "try again" and the original goes to the console for whoever debugs it.
 */
export function describeAttachmentError(
  err: unknown,
  action: AttachmentAction,
  online: boolean = typeof navigator === "undefined" ? true : navigator.onLine
): string {
  const raw = (err as { message?: string } | null)?.message || (typeof err === "string" ? err : "");
  const m = raw.toLowerCase();
  if (!online) return "You're offline. Connect to the internet and try again.";
  if (isNetworkError(err) || /failed to fetch|networkerror|network request failed|load failed|fetch failed/.test(m)) {
    return "We couldn't reach the server. Check your connection and try again.";
  }
  if (m.includes("bucket not found")) {
    return "File storage isn't set up for this deck yet. Ask whoever runs the deck to apply the attachments database update.";
  }
  if (/jwt|exp claim|token.*expired|not authenticated|invalid compact jws/.test(m)) {
    return "Your sign-in has expired. Reload the page, sign in again, and retry.";
  }
  if (/row-level security|row level security|violates policy|unauthorized|not authorized|permission denied/.test(m)) {
    return action === "open"
      ? "Your access to this wedding doesn't include its files."
      : action === "delete"
        ? "Only the person who added a file, or an admin, can delete it."
        : "Your access to this wedding doesn't allow adding files. Ask an admin for edit access.";
  }
  if (/mime type|invalid.*type/.test(m)) {
    return "That kind of file can't be attached. Use a photo, PDF, spreadsheet, CSV, Word or text file.";
  }
  if (/payload too large|exceeded the maximum|entity too large/.test(m)) return "That file is over the 15 MB limit.";
  if (/different wedding|foreign key|violates.*_fkey/.test(m)) {
    return "This vendor or expense no longer exists. It may have just been deleted. Close the dialog and reload the page.";
  }
  if (/not found|object not found/.test(m) && action !== "add") {
    return "That file is no longer stored. Someone may have just deleted it. Reload the page.";
  }
  if (raw) console.warn(`Attachment ${action} failed:`, raw);
  return action === "add"
    ? "Something went wrong saving the file. Please try again."
    : action === "delete"
      ? "Something went wrong deleting the file. Please try again."
      : "That file couldn't be opened. Please try again.";
}

/** A v4 UUID. `crypto.randomUUID` only exists on https (or localhost), and
    the deck is often tried on a phone over the dev server's plain-http
    address, where `getRandomValues` still works. */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Upload one file and record it. Photos are made smaller on the device
 * first. If recording the row fails, the uploaded object is removed again so
 * nothing is left in the bucket that no list can show.
 */
export async function uploadAttachment(eventId: string, parent: AttachmentParent, original: File): Promise<Attachment> {
  const problem = attachmentProblem(original);
  if (problem) throw new Error(problem);
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error(describeAttachmentError(null, "add", false));

  // A photo the browser can't shrink (out of memory on a huge panorama, say)
  // is still worth uploading as it is.
  let file: File = original;
  if (attachmentType(original)?.startsWith("image/")) {
    try {
      file = await downscaleImage(original);
    } catch {
      file = original;
    }
  }
  const type = attachmentType(file) || "application/octet-stream";
  const path = `${eventId}/${parent.kind}/${parent.id}/${newId()}-${safeFileName(file.name)}`;

  try {
    const up = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, file, { contentType: type, upsert: false });
    if (up.error) throw up.error;
  } catch (e) {
    throw new Error(describeAttachmentError(e, "add"));
  }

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
  if (error || !data) {
    // Best effort: a failed clean-up must not hide why the save failed.
    await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]).catch(() => undefined);
    throw new Error(describeAttachmentError(error || "No row came back.", "add"));
  }
  return data as Attachment;
}

/**
 * Delete a file: the row first (that's where who-may-delete is decided),
 * then the bytes. Returns false when the row was refused, so the caller can
 * say why instead of claiming it went.
 */
export async function deleteAttachment(a: Attachment): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error(describeAttachmentError(null, "delete", false));
  const { data, error } = await supabase.from("attachments").delete().eq("id", a.id).select("id");
  if (error) throw new Error(describeAttachmentError(error, "delete"));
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
  if (error || !data?.signedUrl) throw new Error(describeAttachmentError(error || "No link came back.", "open"));
  return data.signedUrl;
}

/** The file's bytes, for a preview that reads them (spreadsheets, CSV). */
export async function downloadBlob(a: Pick<Attachment, "storage_path">): Promise<Blob> {
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).download(a.storage_path);
  if (error || !data) throw new Error(describeAttachmentError(error || "The file couldn't be read.", "open"));
  return data;
}
