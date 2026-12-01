"use client";

// Send a ceremony's "where and when" to the guests invited to it.
//
// WhatsApp can't send in bulk, so — like Chase replies — this is a list to
// walk: each Send opens that guest's chat with the message filled in, and a
// person presses send. The message is built by lib/eventDetails, either for
// this ceremony alone or for every ceremony the guest is invited to (so a
// guest asked to three gets one message, not three). Either way, a guest who
// has been given a room also gets where they're staying.
//
// Sending is a read: nothing about the guest row changes, so anyone who can
// see the Events tab can use it.

import React, { useMemo, useState } from "react";
import { Check, MapPin, MessageCircle, PhoneOff } from "lucide-react";
import { btn, btnGhost } from "../../lib/ui";
import { filterRows, toWhatsAppDigits, whatsappUrl } from "../../lib/format";
import {
  eventDetailsMessage,
  guestEvents,
  formatEventDate,
  formatEventTime,
  type DetailsTemplate,
  type GuestStay,
} from "../../lib/eventDetails";
import type { Guest, TimelineEvent } from "../../lib/types";
import { Modal, SearchInput } from "./ui";

type Scope = "this" | "all";

export default function EventDetailsDialog({
  ceremony,
  guests,
  ceremonies,
  signOff,
  template,
  staysFor,
  onClose,
}: {
  /** The ceremony whose guests are listed; null keeps the dialog closed. */
  ceremony: TimelineEvent | null;
  guests: Guest[];
  /** Every invitable ceremony, for "all their ceremonies". */
  ceremonies: TimelineEvent[];
  signOff: string | null;
  /** The family's wording from Invitation → Messages; blank boxes use the built-in one. */
  template?: DetailsTemplate | null;
  /** Where a guest is staying (lib/eventDetails guestStays); none leaves it out. */
  staysFor?: (g: Guest) => GuestStay[];
  onClose: () => void;
}) {
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState<string | null>(null);
  // Who's been sent it while the dialog is open — just a tick to keep your
  // place in the list, not recorded anywhere.
  const [sent, setSent] = useState<Set<string>>(() => new Set());

  const invited = useMemo(
    () =>
      ceremony
        ? guests.filter((g) => (g.events_invited || []).includes(ceremony.event_id)).sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [ceremony, guests]
  );
  const shown = filterRows(invited, query, (g) => [g.name, g.contact, g.side, g.category]);

  function messageFor(g: Guest): string | null {
    if (!ceremony) return null;
    const events = scope === "this" ? [ceremony] : guestEvents(g, ceremonies);
    return eventDetailsMessage({ name: g.name, events, signOff, template, stays: staysFor?.(g) });
  }

  function send(g: Guest) {
    const message = messageFor(g);
    if (!message) return;
    // A missing number opens WhatsApp on its contact picker with the message
    // filled in — better than hiding the button for someone we can still reach.
    window.open(whatsappUrl(toWhatsAppDigits(g.contact), message), "_blank", "noreferrer");
    setSent((prev) => new Set(prev).add(g.id));
    setPreviewId(g.id);
  }

  function close() {
    setQuery("");
    setPreviewId(null);
    setSent(new Set());
    onClose();
  }

  const previewGuest = invited.find((g) => g.id === previewId) || shown[0] || null;
  const preview = previewGuest ? messageFor(previewGuest) : null;
  const when = ceremony
    ? [ceremony.event_date && formatEventDate(ceremony.event_date), formatEventTime(ceremony.start_time, ceremony.end_time)]
        .filter(Boolean)
        .join(" · ")
    : "";
  const missing = ceremony
    ? [
        !ceremony.event_date && "date",
        !ceremony.start_time && "time",
        !ceremony.venue_name && !ceremony.venue_address && "venue",
        !ceremony.venue_map_url && !ceremony.venue_address && "map link",
      ].filter(Boolean)
    : [];

  return (
    <Modal open={!!ceremony} onClose={close} title={`Send ${ceremony?.name || "event"} details`} icon={MessageCircle} maxWidth={620}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
          {when || "No date set yet"}
          {ceremony?.venue_name ? ` · ${ceremony.venue_name}` : ""}
        </div>
        {missing.length > 0 && (
          <div
            role="note"
            style={{
              fontSize: 12.5,
              padding: "8px 10px",
              borderRadius: "var(--radius-sm)",
              background: "var(--color-warning-bg)",
              color: "var(--color-warning-fg)",
            }}
          >
            No {missing.join(", ")} on this ceremony yet — the message leaves {missing.length === 1 ? "it" : "them"} out. Add{" "}
            {missing.length === 1 ? "it" : "them"} with Edit first if guests need {missing.length === 1 ? "it" : "them"}.
          </div>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }} role="group" aria-label="What to send">
          <button
            type="button"
            className={"chip-toggle btn-anim" + (scope === "all" ? " active" : "")}
            aria-pressed={scope === "all"}
            onClick={() => setScope("all")}
          >
            All their ceremonies
          </button>
          <button
            type="button"
            className={"chip-toggle btn-anim" + (scope === "this" ? " active" : "")}
            aria-pressed={scope === "this"}
            onClick={() => setScope("this")}
          >
            Only {ceremony?.name}
          </button>
        </div>

        {invited.length > 6 && <SearchInput value={query} onChange={setQuery} placeholder="Find a guest" />}

        {invited.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
            Nobody is invited to this ceremony yet. Tick it on a guest in the Guests tab first.
          </div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 260, overflowY: "auto", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" }}>
            {shown.map((g) => {
              const digits = toWhatsAppDigits(g.contact);
              const done = sent.has(g.id);
              const active = previewGuest?.id === g.id;
              return (
                <li
                  key={g.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 10px",
                    borderBottom: "1px solid var(--color-border)",
                    background: active ? "var(--color-surface-alt)" : undefined,
                  }}
                >
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setPreviewId(g.id)}
                    aria-pressed={active}
                    title="Preview their message"
                    style={{ flex: 1, minWidth: 0, textAlign: "left", textDecoration: "none", display: "flex", flexDirection: "column", gap: 2 }}
                  >
                    <span style={{ fontWeight: 600, color: "var(--color-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                      {g.name}
                    </span>
                    <span style={{ fontSize: 11.5, color: "var(--color-text-faint)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {digits ? (
                        g.contact
                      ) : (
                        <>
                          <PhoneOff size={11} aria-hidden="true" /> no number — you&apos;ll pick them in WhatsApp
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn-anim"
                    style={{ ...(done ? btnGhost : btn), padding: "5px 10px", fontSize: 12.5, flexShrink: 0 }}
                    onClick={() => send(g)}
                    aria-label={`${done ? "Send again to" : "Send to"} ${g.name} on WhatsApp`}
                  >
                    {done ? <Check size={13} /> : <MessageCircle size={13} />}
                    {done ? "Sent" : "Send"}
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && (
              <li style={{ padding: "10px", fontSize: 13, color: "var(--color-text-muted)" }}>No guest matches &ldquo;{query}&rdquo;.</li>
            )}
          </ul>
        )}

        {preview && previewGuest && (
          <div>
            <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginBottom: 4, display: "flex", alignItems: "center", gap: 4 }}>
              <MapPin size={11} aria-hidden="true" /> What {previewGuest.name} gets
            </div>
            <pre
              style={{
                margin: 0,
                padding: "10px 12px",
                maxHeight: 220,
                overflowY: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                fontFamily: "inherit",
                fontSize: 12.5,
                lineHeight: 1.5,
                background: "var(--color-surface-alt)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                color: "var(--color-text)",
              }}
            >
              {preview}
            </pre>
          </div>
        )}
      </div>
      <div className="modal-actions-row">
        <span style={{ fontSize: 12, color: "var(--color-text-muted)", marginRight: "auto" }}>
          {sent.size > 0 ? `${sent.size} of ${invited.length} opened` : `${invited.length} invited`}
        </span>
        <button type="button" className="btn-anim" style={btnGhost} onClick={close}>
          Done
        </button>
      </div>
    </Modal>
  );
}
