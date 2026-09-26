"use client";

// "Chase replies": everyone awaiting an answer, sorted into who can be nudged
// now and who can't, with one Send per person.
//
// WhatsApp can't send in bulk, so this is a list to walk rather than a button
// that fires: each Send opens that guest's chat with the reminder written, a
// person presses send, and the row moves down to "reminded". The rules — only
// pending guests, no more than two reminders, three days' rest — live in
// lib/reminders.ts; the page does the opening and the stamping.

import React from "react";
import { BellRing, CalendarClock, Copy, MessageCircle, PhoneOff } from "lucide-react";
import { btn, btnGhost, input } from "../../lib/ui";
import type { Guest } from "../../lib/types";
import { toWhatsAppDigits } from "../../lib/format";
import { describeReminders, MAX_REMINDERS, REMINDER_GAP_DAYS, reminderState } from "../../lib/reminders";
import { Modal } from "./ui";

type Row = { g: Guest; line: string | null };

export default function ReminderQueue({
  open,
  onClose,
  guests,
  replyBy,
  onReplyByChange,
  canWrite,
  onSend,
  onCopyLink,
  now = new Date(),
}: {
  open: boolean;
  onClose: () => void;
  guests: Guest[];
  /** `YYYY-MM-DD`, or "" for no date in the message. */
  replyBy: string;
  onReplyByChange: (value: string) => void;
  /** A viewer can open the messages but the deck can't record that they went. */
  canWrite: boolean;
  onSend: (g: Guest) => void;
  onCopyLink: (g: Guest) => void;
  now?: Date;
}) {
  const due: Row[] = [];
  const noPhone: Row[] = [];
  const resting: (Row & { dueAt: string })[] = [];
  const capped: Row[] = [];

  guests.forEach((g) => {
    const s = reminderState(g, now);
    const row = { g, line: describeReminders(g, now) };
    if (s.kind === "due") (toWhatsAppDigits(g.contact) ? due : noPhone).push(row);
    else if (s.kind === "resting") resting.push({ ...row, dueAt: s.dueAt });
    else if (s.kind === "capped") capped.push(row);
  });
  // Longest-waiting first: whoever was last nudged (or invited) longest ago.
  const waitingSince = (g: Guest) => g.last_reminded_at || g.invite_sent_at || "";
  due.sort((a, b) => waitingSince(a.g).localeCompare(waitingSince(b.g)) || a.g.name.localeCompare(b.g.name));
  resting.sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  const awaiting = due.length + noPhone.length + resting.length + capped.length;

  return (
    <Modal open={open} onClose={onClose} title="Chase replies" icon={BellRing} maxWidth={680}>
      <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "var(--color-text-muted)", lineHeight: 1.6 }}>
        {awaiting === 0
          ? "Nobody is waiting on a reply — everyone who has been sent their link has answered."
          : `${awaiting} ${awaiting === 1 ? "guest is" : "guests are"} awaiting a reply. Each Send opens their WhatsApp chat with a gentle reminder and their link — you press send. At most ${MAX_REMINDERS} reminders each, ${REMINDER_GAP_DAYS} days apart; after that, a call works better than a third message.`}
      </p>

      <label style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, marginBottom: 16 }}>
        <CalendarClock size={15} color="var(--color-text-muted)" />
        <span>Ask them to reply by</span>
        <input
          type="date"
          style={{ ...input, width: 170 }}
          value={replyBy}
          onChange={(e) => onReplyByChange(e.target.value)}
        />
        {replyBy && (
          <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "4px 10px", fontSize: 12 }} onClick={() => onReplyByChange("")}>
            No date
          </button>
        )}
      </label>

      {!canWrite && awaiting > 0 && (
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--color-warning-fg)" }}>
          You can open the messages, but with view-only access the deck can't record that a reminder went — so
          nobody else will see it here.
        </p>
      )}

      {awaiting > 0 && (
        <Group title={`Ready to remind (${due.length})`} empty="Nobody is due a reminder right now.">
          {due.map(({ g, line }) => (
            <GuestRow key={g.id} g={g} line={line}>
              <button type="button" className="btn-anim" style={{ ...btn, padding: "6px 12px", fontSize: 12.5 }} onClick={() => onSend(g)}>
                <MessageCircle size={13} /> Send
              </button>
            </GuestRow>
          ))}
        </Group>
      )}

      {noPhone.length > 0 && (
        <Group title={`No WhatsApp number (${noPhone.length})`} icon={PhoneOff}>
          {noPhone.map(({ g, line }) => (
            <GuestRow key={g.id} g={g} line={line ? `${line} · no usable number on file` : "no usable number on file"}>
              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "6px 12px", fontSize: 12.5 }} onClick={() => onCopyLink(g)}>
                <Copy size={13} /> Copy link
              </button>
            </GuestRow>
          ))}
        </Group>
      )}

      {resting.length > 0 && (
        <Group title={`Recently invited or reminded (${resting.length})`}>
          {resting.map(({ g, line, dueAt }) => {
            const inDays = Math.max(1, Math.ceil((new Date(dueAt).getTime() - now.getTime()) / 86_400_000));
            return (
              <GuestRow key={g.id} g={g} line={line} muted>
                <span style={{ fontSize: 12, color: "var(--color-text-faint)" }}>
                  due in {inDays} day{inDays === 1 ? "" : "s"}
                </span>
              </GuestRow>
            );
          })}
        </Group>
      )}

      {capped.length > 0 && (
        <Group title={`Reminded twice — give them a call (${capped.length})`}>
          {capped.map(({ g, line }) => (
            <GuestRow key={g.id} g={g} line={line} muted>
              {g.contact ? (
                <a href={`tel:${g.contact.replace(/[^\d+]/g, "")}`} style={{ fontSize: 12.5, color: "var(--color-primary)" }}>
                  {g.contact}
                </a>
              ) : (
                <span style={{ fontSize: 12, color: "var(--color-text-faint)" }}>no number</span>
              )}
            </GuestRow>
          ))}
        </Group>
      )}
    </Modal>
  );
}

function Group({
  title,
  icon: Icon,
  empty,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ size?: number }>;
  empty?: string | null;
  children: React.ReactNode;
}) {
  const hasRows = React.Children.count(children) > 0;
  return (
    <section style={{ marginBottom: 16 }}>
      <h3
        style={{
          margin: "0 0 8px",
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: 0.5,
          textTransform: "uppercase",
          color: "var(--color-text-muted)",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {Icon && <Icon size={13} />}
        {title}
      </h3>
      {hasRows ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{children}</div>
      ) : (
        empty && <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-faint)" }}>{empty}</p>
      )}
    </section>
  );
}

function GuestRow({ g, line, muted, children }: { g: Guest; line: string | null; muted?: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "8px 12px",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-border)",
        background: muted ? "transparent" : "var(--color-surface)",
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: muted ? "var(--color-text-muted)" : "var(--color-text)" }}>
          {g.name}
          {(g.invited_count || 1) > 1 && (
            <span style={{ fontWeight: 400, fontSize: 12, color: "var(--color-text-faint)" }}> · {g.invited_count} people</span>
          )}
        </div>
        {line && <div style={{ fontSize: 12, color: "var(--color-text-faint)", marginTop: 2 }}>{line}</div>}
      </div>
      {children}
    </div>
  );
}
