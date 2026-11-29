"use client";

import React, { useEffect } from "react";
import { CheckCircle2, Circle, Lightbulb, Rocket, Sparkles, X } from "lucide-react";
import { btnGhost, card } from "../../lib/ui";
import { useStickyState } from "../../lib/sticky";
import { ROLE_HELP, ROLE_LABELS, type EventRole } from "../../lib/eventAccess";
import type { ToastOptions, ToastTone } from "./StateViews";

// Help for someone new, that gets out of the way of someone who isn't.
//
//   GettingStarted   the owner's and admins' checklist, worked out from the
//                    wedding's own data (nothing to tick by hand), gone once
//                    everything is done or it's dismissed.
//   RoleWelcome      once per member per wedding: what your role can do.
//   TabTip           one line on a tab's first visit; dismissed for good.
//   useWhatsNew      one toast per release, per account.
//
// All of it is remembered in this browser (lib/sticky.ts), keyed by account
// and, where it matters, by wedding.

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export type SetupStep = { key: string; label: string; done: boolean; action?: { label: string; run: () => void } };

export function GettingStarted({ steps, userId, eventId }: { steps: SetupStep[]; userId: string | null; eventId: string }) {
  const [dismissed, setDismissed] = useStickyState<boolean>(userId ? `wcd.onboard.${userId}.${eventId}` : null, false, isBool);
  const done = steps.filter((s) => s.done).length;
  if (dismissed || done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  return (
    <div style={{ ...card, marginBottom: 18 }} className="onboard">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Rocket size={18} color="var(--color-primary)" aria-hidden />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontFamily: "var(--font-heading)", fontSize: 16 }}>Getting started</div>
          <div style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
            {done} of {steps.length} done{next ? ` · next: ${next.label.toLowerCase()}` : ""}
          </div>
        </div>
        <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5, border: "none" }} onClick={() => setDismissed(true)} aria-label="Hide getting started">
          <X size={15} />
        </button>
      </div>
      <div className="task-progress" style={{ maxWidth: "none", margin: "10px 0 6px" }} aria-hidden>
        <span style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="onboard-steps">
        {steps.map((s) => (
          <li key={s.key} className={s.done ? "is-done" : ""}>
            {s.done ? <CheckCircle2 size={15} color="var(--color-success-fg)" aria-hidden /> : <Circle size={15} aria-hidden />}
            <span style={{ flex: 1 }}>{s.label}</span>
            {!s.done && s.action && (
              <button type="button" className="btn-anim" style={{ ...btnGhost, padding: "3px 10px", fontSize: 12 }} onClick={s.action.run}>
                {s.action.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RoleWelcome({
  role,
  userId,
  eventId,
  eventName,
  tips,
}: {
  role: EventRole;
  userId: string | null;
  eventId: string;
  eventName: string;
  /** Where to start, for this role. */
  tips: { label: string; run: () => void }[];
}) {
  const [seen, setSeen] = useStickyState<boolean>(userId ? `wcd.welcome.${userId}.${eventId}` : null, false, isBool);
  if (seen || role === "owner") return null;
  return (
    <div style={{ ...card, marginBottom: 18, borderColor: "var(--color-primary)" }} className="onboard" role="status">
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <Sparkles size={18} color="var(--color-primary)" aria-hidden style={{ marginTop: 2 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontFamily: "var(--font-heading)", fontSize: 16 }}>
            Welcome to {eventName}: you&apos;re {role === "admin" || role === "editor" ? "an" : "a"} {ROLE_LABELS[role]}
          </div>
          <div style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 3 }}>{ROLE_HELP[role]}</div>
          {tips.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
              {tips.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  className="btn-anim"
                  style={{ ...btnGhost, padding: "4px 11px", fontSize: 12.5 }}
                  onClick={() => {
                    setSeen(true);
                    t.run();
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="btn-anim" style={{ ...btnGhost, padding: 5, border: "none" }} onClick={() => setSeen(true)} aria-label="Got it">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

/** A one-line tip on a tab's first visit. Dismissed per account, for good. */
export function TabTip({ id, userId, children }: { id: string; userId: string | null; children: React.ReactNode }) {
  const [seen, setSeen] = useStickyState<string[]>(userId ? `wcd.tips.${userId}` : null, [], isStrings);
  if (!userId || seen.includes(id)) return null;
  return (
    <div className="tab-tip fade-slide-down" role="note">
      <Lightbulb size={14} aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
      <span style={{ flex: 1 }}>{children}</span>
      <button type="button" className="link-button" onClick={() => setSeen([...seen, id])}>
        Got it
      </button>
    </div>
  );
}

// What's new: bump `id` with a release worth announcing.
export const WHATS_NEW = {
  id: "2026-11-rituals-tasks",
  message: "New: rituals by tradition, a task list with reminders, and Your day on the Overview.",
  action: "Show me",
};

/** Once per account per release, a moment after the deck has loaded. */
export function useWhatsNew(
  userId: string | null,
  ready: boolean,
  toast: (msg: string, tone?: ToastTone, options?: ToastOptions) => void,
  onShow: () => void
) {
  const [last, setLast] = useStickyState<string>(userId ? `wcd.whatsnew.${userId}` : null, "", (v): v is string => typeof v === "string");
  useEffect(() => {
    if (!userId || !ready || last === WHATS_NEW.id) return;
    const t = setTimeout(() => {
      toast(WHATS_NEW.message, "info", { duration: 9000, key: "whats-new", action: { label: WHATS_NEW.action, onClick: onShow } });
      setLast(WHATS_NEW.id);
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, ready, last]);
}
