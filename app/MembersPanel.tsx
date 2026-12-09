"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Save,
  Send,
  Trash2,
  UserPlus,
  Users2,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { describeNetworkError } from "../lib/request";
import { formatShortDate } from "../lib/format";
import { btn, btnGhost, card, input } from "../lib/ui";
import { DataTable, stickyColStyle } from "./components/ui";
import { useColumnWidths, type ColumnSpec } from "../lib/useColumnWidths";
import {
  ASSIGNABLE_ROLES,
  EventInvitation,
  EventMember,
  EventRole,
  EventSummary,
  ROLE_HELP,
  ROLE_LABELS,
  canAdmin,
  describeAccessError,
  isOwner,
} from "../lib/eventAccess";

// Who can reach this event, and what they may do with it.
//
// Everything here is a thin shell over the database: role changes and removals
// are plain writes to `event_members` (Row Level Security decides whether they
// land), while inviting someone by email goes through invite_to_event()
// because resolving an address to an account needs to read auth.users.

const MEMBER_COLUMNS: ColumnSpec[] = [
  { key: "person", label: "Person", width: 300, min: 160 },
  { key: "role", label: "Can", width: 170, min: 110 },
  { key: "actions", label: "Actions", width: 240, min: 240, resizable: false },
];

export default function MembersPanel({
  event,
  role,
  currentUserId,
  renderAvatar,
  onChanged,
  onLeft,
  onDeleted,
}: {
  event: EventSummary;
  role: EventRole;
  currentUserId: string;
  renderAvatar: (name: string, email: string) => React.ReactNode;
  onChanged: () => void;
  onLeft: () => void;
  onDeleted: () => void;
}) {
  const [members, setMembers] = useState<EventMember[]>([]);
  const [invitations, setInvitations] = useState<EventInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const memberCols = useColumnWidths("members", MEMBER_COLUMNS);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<EventRole, "owner">>("editor");
  const [inviting, setInviting] = useState(false);

  const [editingDetails, setEditingDetails] = useState(false);
  const [eName, setEName] = useState(event.name);
  const [eDate, setEDate] = useState(event.wedding_date || "");
  const [eLocation, setELocation] = useState(event.location || "");
  const [savingDetails, setSavingDetails] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);

  const admin = canAdmin(role);
  const owner = isOwner(role);
  // A refusal or a dropped connection, in the reader's terms rather than
  // Postgres's (the same pair of translations the rest of the deck uses).
  const describe = (err: any) => describeAccessError(describeNetworkError(err, navigator.onLine), role);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [m, i] = await Promise.all([
      supabase.rpc("event_members_list", { p_event: event.id }),
      supabase.from("event_invitations").select("*").eq("event_id", event.id).is("accepted_at", null).order("created_at"),
    ]);
    setLoading(false);
    if (m.error) {
      setError(describe(m.error));
      return;
    }
    setMembers((m.data as EventMember[]) || []);
    // Only admins can read invitations; a viewer just gets an empty list.
    setInvitations(i.error ? [] : ((i.data as EventInvitation[]) || []));
  }, [event.id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setEName(event.name);
    setEDate(event.wedding_date || "");
    setELocation(event.location || "");
  }, [event.id, event.name, event.wedding_date, event.location]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setInviting(true);
    const { data, error } = await supabase.rpc("invite_to_event", {
      p_event: event.id,
      p_email: inviteEmail.trim(),
      p_role: inviteRole,
    });
    setInviting(false);
    if (error) {
      setError(describe(error));
      return;
    }
    const status = (data as any)?.status;
    setNotice(
      status === "added"
        ? `${inviteEmail.trim()} now has ${ROLE_LABELS[inviteRole].toLowerCase()} access — it's there next time they open the deck.`
        : status === "updated"
          ? `${inviteEmail.trim()} is now ${ROLE_LABELS[inviteRole].toLowerCase()} on this event.`
          : `Invitation saved for ${inviteEmail.trim()}. They get access the first time they sign in with that address — send them the link to this app.`
    );
    setInviteEmail("");
    await load();
    onChanged();
  }

  async function changeRole(member: EventMember, next: EventRole) {
    if (next === member.role) return;
    setBusyUserId(member.user_id);
    setError(null);
    setNotice(null);
    const { error } = await supabase
      .from("event_members")
      .update({ role: next })
      .eq("event_id", event.id)
      .eq("user_id", member.user_id);
    setBusyUserId(null);
    if (error) {
      setError(describe(error));
      return;
    }
    await load();
    onChanged();
  }

  async function remove(member: EventMember) {
    const self = member.user_id === currentUserId;
    const question = self
      ? `Leave "${event.name}"? You'll lose access until someone invites you back.`
      : `Remove ${member.display_name || member.email} from "${event.name}"?`;
    if (!window.confirm(question)) return;
    setBusyUserId(member.user_id);
    setError(null);
    const { error } = await supabase
      .from("event_members")
      .delete()
      .eq("event_id", event.id)
      .eq("user_id", member.user_id);
    setBusyUserId(null);
    if (error) {
      setError(describe(error));
      return;
    }
    if (self) onLeft();
    else {
      await load();
      onChanged();
    }
  }

  async function handOver(member: EventMember) {
    if (!window.confirm(`Make ${member.display_name || member.email} the owner of "${event.name}"? You stay on as an admin.`)) return;
    setBusyUserId(member.user_id);
    setError(null);
    const { error } = await supabase.rpc("transfer_event_ownership", { p_event: event.id, p_new_owner: member.user_id });
    setBusyUserId(null);
    if (error) {
      setError(describe(error));
      return;
    }
    await load();
    onChanged();
  }

  async function revoke(inv: EventInvitation) {
    // The button sits inline in the list with nothing between a mis-tap and the
    // delete. Re-inviting is easy, but the invitee's pending link stops working
    // the moment this runs, so it is worth one question.
    if (!window.confirm(`Cancel the invitation to ${inv.email}? Their invitation link stops working straight away.`)) return;
    setError(null);
    const { error } = await supabase.from("event_invitations").delete().eq("id", inv.id);
    if (error) {
      setError(describe(error));
      return;
    }
    await load();
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingDetails(true);
    const { error } = await supabase
      .from("events")
      .update({
        name: eName.trim(),
        wedding_date: eDate || null,
        location: eLocation.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", event.id);
    setSavingDetails(false);
    if (error) {
      setError(describe(error));
      return;
    }
    setEditingDetails(false);
    onChanged();
  }

  async function deleteEvent() {
    setError(null);
    setDeleting(true);
    const { error } = await supabase.from("events").delete().eq("id", event.id);
    setDeleting(false);
    if (error) {
      setError(describe(error));
      return;
    }
    onDeleted();
  }

  return (
    <div key="sharing" className="fade-slide-up">
      {/* ---- the event itself ---- */}
      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 19, fontFamily: "var(--font-heading)", fontWeight: 700 }}>{event.name}</div>
            <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 4 }}>
              {[event.wedding_date ? formatShortDate(event.wedding_date) : null, event.location].filter(Boolean).join(" · ") ||
                "No date or place set yet"}
            </div>
            <div style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 6, display: "flex", alignItems: "center", gap: 6 }}>
              <Crown size={13} color="var(--color-primary)" /> You are {ROLE_LABELS[role].toLowerCase()} here — {ROLE_HELP[role]}
            </div>
          </div>
          {admin && !editingDetails && (
            <button type="button" className="btn-anim" style={btnGhost} onClick={() => setEditingDetails(true)}>
              <Pencil size={14} /> Edit
            </button>
          )}
        </div>

        {editingDetails && (
          <form onSubmit={saveDetails} style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 2, minWidth: 200 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Name</span>
              <input style={input} required value={eName} onChange={(e) => setEName(e.target.value)} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1, minWidth: 140 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Date</span>
              <input style={input} type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1, minWidth: 140 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Where</span>
              <input style={input} value={eLocation} onChange={(e) => setELocation(e.target.value)} />
            </label>
            <button className="btn-anim" style={btn} type="submit" disabled={savingDetails}>
              {savingDetails ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save
            </button>
            <button type="button" className="btn-anim" style={btnGhost} onClick={() => setEditingDetails(false)}>
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* ---- invite ---- */}
      {admin && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <UserPlus size={17} color="var(--color-primary)" />
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16 }}>Share this event</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "6px 0 0", lineHeight: 1.6 }}>
            Everything in this event — every guest, vendor, room and ceremony — becomes visible to whoever you add here.
            Nothing from your other events does.
          </p>

          <form onSubmit={invite} style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, flex: 2, minWidth: 220 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
                <Mail size={13} /> Their email
              </span>
              <input style={input} type="email" required placeholder="them@email.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 150 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>They can</span>
              <select style={input} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as any)}>
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-anim" style={btn} type="submit" disabled={inviting}>
              {inviting ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Share
            </button>
          </form>
          <div style={{ fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 10, lineHeight: 1.6 }}>
            {ROLE_HELP[inviteRole]}
          </div>
        </div>
      )}

      {notice && (
        <div className="fade-slide-down" style={{ ...card, marginBottom: 16, borderColor: "var(--color-success-fg)", color: "var(--color-success-fg)", display: "flex", gap: 8, alignItems: "flex-start" }}>
          <CheckCircle2 size={16} style={{ marginTop: 1, flexShrink: 0 }} /> {notice}
        </div>
      )}
      {error && (
        <div className="fade-slide-down" style={{ ...card, marginBottom: 16, borderColor: "var(--color-danger-fg)", color: "var(--color-danger-fg)", display: "flex", gap: 8, alignItems: "flex-start" }}>
          <AlertCircle size={16} style={{ marginTop: 1, flexShrink: 0 }} /> {error}
        </div>
      )}

      {/* ---- who's in ---- */}
      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Users2 size={17} color="var(--color-primary)" />
          <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16 }}>People with access</span>
        </div>

        {loading ? (
          <div style={{ marginTop: 16 }}>
            <Loader2 size={18} className="spin" color="var(--color-primary)" />
          </div>
        ) : (
          <DataTable label="People with access" columns={MEMBER_COLUMNS} cols={memberCols} pinned={{ person: 0 }}>
            {members.map((m) => {
              const memberIsOwner = m.role === "owner";
              const label = m.display_name || m.email.split("@")[0];
              return (
                <tr key={m.user_id} className="table-row">
                  <td className="sticky-col" style={stickyColStyle(0)} title={`${label} · ${m.email}`}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      {renderAvatar(label, m.email)}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span className="cell-clip" style={{ fontWeight: 600 }}>
                          {label}
                          {m.is_you && <span style={{ color: "var(--color-text-faint)", fontWeight: 400 }}> · you</span>}
                        </span>
                        <span className="cell-sub">{m.email}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    {memberIsOwner || !admin ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13 }}>
                        {memberIsOwner && <Crown size={13} color="var(--color-primary)" />}
                        {ROLE_LABELS[m.role]}
                      </span>
                    ) : (
                      <select
                        style={{ ...input, padding: "5px 8px", fontSize: 13 }}
                        value={m.role}
                        disabled={busyUserId === m.user_id}
                        onChange={(e) => changeRole(m, e.target.value as EventRole)}
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td style={{ textAlign: "right", overflow: "visible" }}>
                    {busyUserId === m.user_id ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <>
                        {owner && !memberIsOwner && (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, marginRight: 6 }}
                            onClick={() => handOver(m)}
                            title="Make this person the owner"
                          >
                            <Crown size={12} /> Make owner
                          </button>
                        )}
                        {m.is_you && !memberIsOwner && (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                            onClick={() => remove(m)}
                          >
                            <LogOut size={12} /> Leave
                          </button>
                        )}
                        {!m.is_you && admin && !memberIsOwner && (
                          <button
                            type="button"
                            className="btn-anim"
                            style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                            onClick={() => remove(m)}
                          >
                            <Trash2 size={12} /> Remove
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </div>

      {/* ---- invited, not signed up yet ---- */}
      {admin && invitations.length > 0 && (
        <div style={{ ...card, marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Mail size={17} color="var(--color-primary)" />
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16 }}>Waiting to join</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "6px 0 0" }}>
            These addresses don't have an account yet. Send them the link to this app — access appears the moment they sign
            in with the same address.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
            {invitations.map((inv) => (
              <div
                key={inv.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 12px",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 13.5, wordBreak: "break-all", flex: 1, minWidth: 160 }}>{inv.email}</span>
                <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{ROLE_LABELS[inv.role]}</span>
                <button
                  type="button"
                  className="btn-anim"
                  style={{ ...btnGhost, padding: "3px 10px", fontSize: 12, color: "var(--color-danger-fg)", borderColor: "var(--color-danger-fg)" }}
                  onClick={() => revoke(inv)}
                >
                  <Trash2 size={12} /> Cancel
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---- the owner's exit ---- */}
      {owner && (
        <div style={{ ...card, borderColor: "var(--color-danger-fg)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--color-danger-fg)" }}>
            <Trash2 size={17} />
            <span style={{ fontFamily: "var(--font-heading)", fontWeight: 700, fontSize: 16 }}>Delete this event</span>
          </div>
          <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "6px 0 0", lineHeight: 1.6 }}>
            Removes the event and everything in it — guests, vendors, hotels, bookings, room assignments and ceremonies —
            for everyone it's shared with. There is no undo. Type <strong>{event.name}</strong> to confirm.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <input
              style={{ ...input, flex: 1, minWidth: 200 }}
              // The placeholder is the event's own name, so it is the thing to
              // type rather than the name of the field — without this the field
              // announces as the event name and reads like it is already filled.
              aria-label={`Type ${event.name} to confirm deleting it`}
              autoComplete="off"
              placeholder={event.name}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
            />
            <button
              type="button"
              className="btn-anim"
              style={{ ...btn, background: "var(--color-danger-fg)" }}
              disabled={deleteConfirm.trim() !== event.name || deleting}
              onClick={deleteEvent}
            >
              {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Delete for everyone
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
