"use client";

// The add/edit dialog for an invite message template, with a live preview of
// what a guest will receive.
//
// Same split as VendorEditor: the dialog owns the fields it edits; the page
// owns which template is open and the save/delete, since those reload the
// list the Guests tab sends from. Moved out of app/page.tsx.

import React, { useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { btn, btnGhost, input } from "../../lib/ui";
import type { MessageTemplate } from "../../lib/types";
import { Field, FormSection } from "./forms";
import { FormError } from "./StateViews";
import { Modal } from "./ui";

export type TemplatePayload = { name: string; body: string; video_url: string | null };

/** What a new template starts out as. */
const NEW_TEMPLATE_BODY = "Hi {{name}}!\n\n{{rsvp_link}}\n\n— Subhadip & Sneha";

export default function TemplateEditor({
  editingId,
  template,
  previewName,
  renderPreview,
  error,
  onSave,
  onDelete,
  onClose,
}: {
  /** "__new__" for a new template, a template id to edit one, null when closed. */
  editingId: string | null;
  /** The template being edited — read once, when the dialog opens. */
  template: MessageTemplate | undefined;
  /** Whose name the preview is written to. */
  previewName: string;
  /** The page's own renderer, so the preview is exactly what gets sent. */
  renderPreview: (body: string, vars: { name: string; rsvp_link: string; video: string }) => string;
  error: string | null;
  onSave: (payload: TemplatePayload) => Promise<void>;
  /** Asked only for an existing template; the page decides whether it may go. */
  onDelete: (template: MessageTemplate) => void;
  onClose: () => void;
}) {
  const [tName, setTName] = useState("");
  const [tBody, setTBody] = useState("");
  const [tVideo, setTVideo] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Filled once per opening, keyed on the id so a reload underneath an open
  // dialog doesn't wipe what's been typed.
  useEffect(() => {
    if (!editingId) return;
    const t = editingId === "__new__" ? undefined : template;
    setTName(t?.name || "");
    setTBody(t ? t.body : NEW_TEMPLATE_BODY);
    setTVideo(t?.video_url || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSavingTemplate(true);
    try {
      await onSave({ name: tName.trim(), body: tBody.trim(), video_url: tVideo.trim() || null });
    } finally {
      setSavingTemplate(false);
    }
  }

  return (
    <Modal
      open={!!editingId}
      onClose={onClose}
      title={editingId === "__new__" ? "New invite message" : "Edit invite message"}
      icon={editingId === "__new__" ? Plus : Pencil}
    >
      <FormError message={error} />
      <form id="template-form" onSubmit={submit}>
        <FormSection title="The message" required>
          <Field label="Name" required help="Just for you — how this version shows up in the list.">
            <input
              style={{ ...input, width: "100%" }}
              required
              placeholder="e.g. Invite — close family"
              value={tName}
              onChange={(e) => setTName(e.target.value)}
            />
          </Field>
          <Field
            label="Message"
            full
            required
            help="Use {{name}} for the guest's name, {{rsvp_link}} for their personal link, and {{video}} for the video below. A line holding only {{video}} disappears when there's no video."
          >
            <textarea
              style={{ ...input, width: "100%", minHeight: 170, resize: "vertical", lineHeight: 1.55 }}
              required
              value={tBody}
              onChange={(e) => setTBody(e.target.value)}
            />
          </Field>
          <Field
            label="Video link"
            full
            help="Optional. It travels as a link, so pick one that previews well in WhatsApp — a YouTube or Drive link shows a thumbnail the guest can tap."
          >
            <input
              style={{ ...input, width: "100%" }}
              placeholder="https://youtu.be/…"
              value={tVideo}
              onChange={(e) => setTVideo(e.target.value)}
            />
          </Field>
        </FormSection>
      </form>

      <div style={{ marginTop: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--color-text-muted)" }}>
          What {previewName || "a guest"} will get
        </span>
        <pre
          style={{
            marginTop: 8,
            background: "var(--color-accent-light)",
            borderRadius: "var(--radius-md)",
            padding: "12px 14px",
            fontFamily: "var(--font-body)",
            fontSize: 13.5,
            lineHeight: 1.55,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            color: "var(--color-text)",
          }}
        >
          {renderPreview(tBody, {
            name: previewName || "Arnab",
            rsvp_link: `${typeof window !== "undefined" ? window.location.origin : ""}/rsvp/…`,
            video: tVideo.trim(),
          })}
        </pre>
      </div>

      <div className="modal-actions-row">
        <button className="btn-anim" style={btn} type="submit" form="template-form" disabled={savingTemplate}>
          {savingTemplate ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
          {savingTemplate ? "Saving…" : editingId === "__new__" ? "Add" : "Update"}
        </button>
        <button type="button" className="btn-anim" style={btnGhost} onClick={onClose}>
          Cancel
        </button>
        {editingId && editingId !== "__new__" && template && (
          <button
            type="button"
            className="btn-anim"
            style={{ ...btnGhost, marginLeft: "auto", color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
            onClick={() => onDelete(template)}
          >
            <Trash2 size={14} /> Delete
          </button>
        )}
      </div>
    </Modal>
  );
}
