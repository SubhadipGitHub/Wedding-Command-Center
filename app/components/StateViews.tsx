"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, WifiOff, X } from "lucide-react";
import { btn, btnGhost, card, td } from "../../lib/ui";

// The states a screen can be in other than "here is your data".
//
// The app already had good empty states and a good no-results state — every
// long table says what to do next rather than showing a blank box, and
// `NoMatches` in ./ui.tsx handles a search that filters everything away. What
// it did not have was any shared vocabulary for the states around *loading*:
// being offline, being slow, having failed, and having succeeded. Those were
// either missing entirely or written inline, once, on the one screen that
// happened to need them.
//
// They live together here because they are one story told in stages: we are
// fetching (Skeleton), it is taking a while (SlowHint), we can't reach the
// network at all (OfflineBanner), we gave up (ErrorState), it worked (Toast).

// ---------------------------------------------------------------------------
// Offline
// ---------------------------------------------------------------------------

/**
 * A bar that says the network is gone. Sticky rather than fixed so it pushes
 * the page down instead of covering the first row of whatever is underneath —
 * losing signal should not also hide a guest's name.
 *
 * Takes `online` rather than calling `useOnline` itself so a caller that
 * already has the value (most of them do — they gate their writes on it) does
 * not end up with two subscriptions to the same two window events.
 */
export function OfflineBanner({ online, detail }: { online: boolean; detail?: string }) {
  if (online) return null;
  return (
    <div
      role="status"
      className="fade-slide-down"
      style={{
        position: "sticky",
        // Below the deck's own sticky top bar, which sets the offset; 0 on
        // the pages that have none.
        top: "var(--sticky-offset, 0px)",
        zIndex: 90, // under .modal-overlay (1000); a modal is the more urgent thing
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "9px 14px",
        marginBottom: 14,
        borderRadius: "var(--radius-sm)",
        background: "var(--color-danger-bg)",
        color: "var(--color-danger-fg)",
        fontSize: 13.5,
        fontWeight: 500,
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <WifiOff size={15} style={{ flexShrink: 0 }} />
      <span>{detail || "You're offline. You can still read what's here — changes will have to wait."}</span>
    </div>
  );
}

/**
 * Shown beside a spinner that has been turning for a while. Its whole job is to
 * tell the reader the app has not frozen, so they wait instead of reloading and
 * starting the slow request over.
 */
export function SlowHint({ show, children }: { show: boolean; children?: React.ReactNode }) {
  if (!show) return null;
  return (
    <span className="fade-in" style={{ fontSize: 12.5, color: "var(--color-text-faint)" }}>
      {children || "Still working — your connection looks slow."}
    </span>
  );
}

/**
 * The chip that says live updates have stopped arriving.
 *
 * Supabase realtime drops its websocket quietly: the map simply stops moving,
 * and a family watching a cab has no way to tell a driver who has parked from a
 * socket that died ten minutes ago. Those are very different situations and
 * only one of them means "reload".
 */
export function LiveStatus({ state }: { state: "live" | "reconnecting" | "off" }) {
  if (state === "live") return null;
  const reconnecting = state === "reconnecting";
  return (
    <span
      role="status"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "2px 9px",
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 600,
        background: reconnecting ? "var(--color-warning-bg)" : "var(--color-danger-bg)",
        color: reconnecting ? "var(--color-warning-fg)" : "var(--color-danger-fg)",
      }}
    >
      {reconnecting ? <Loader2 size={11} className="spin" /> : <WifiOff size={11} />}
      {reconnecting ? "Reconnecting…" : "Live updates off — reload to resume"}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Failure
// ---------------------------------------------------------------------------

/**
 * A load that failed, and the way out of it.
 *
 * The `onRetry` is the point of this component. The app had an error *banner*
 * already, but a banner is a notice — it tells you something went wrong and
 * leaves you on a screen with no data and nothing to press. Every caller of
 * this has a function that can be run again, so the button is required rather
 * than optional: an error state without a way forward is a dead end, and we
 * shipped several of those.
 */
export function ErrorState({
  message,
  onRetry,
  title = "We couldn't load that",
  retryLabel = "Try again",
  busy,
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
  retryLabel?: string;
  busy?: boolean;
}) {
  return (
    <div
      role="alert"
      className="fade-slide-up"
      style={{ ...card, borderColor: "var(--color-danger-fg)", textAlign: "center", padding: "30px 20px" }}
    >
      <AlertCircle size={26} style={{ color: "var(--color-danger-fg)" }} />
      <h2 style={{ fontFamily: "var(--font-heading)", fontSize: 19, margin: "10px 0 6px" }}>{title}</h2>
      <p style={{ color: "var(--color-text-muted)", fontSize: 13.5, margin: "0 auto", maxWidth: 460, lineHeight: 1.55 }}>
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          className="btn-anim"
          style={{ ...btn, marginTop: 16 }}
          onClick={onRetry}
          disabled={busy}
        >
          {busy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
          {retryLabel}
        </button>
      )}
    </div>
  );
}

/**
 * The same failure, sized for a table body rather than a page. Keeps the
 * column headings — and therefore the reader's sense of place — while saying
 * that the rows underneath are missing rather than empty. Those two look
 * identical and mean opposite things.
 */
export function ErrorRow({ colSpan, message, onRetry }: { colSpan: number; message: string; onRetry?: () => void }) {
  return (
    <tr>
      <td style={{ ...td, color: "var(--color-danger-fg)" }} colSpan={colSpan}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <AlertCircle size={14} />
          {message}
          {onRetry && (
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "3px 9px", fontSize: 12 }}
              onClick={onRetry}
            >
              <RefreshCw size={12} /> Retry
            </button>
          )}
        </span>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/**
 * A grey block standing in for content that hasn't arrived.
 *
 * Preferred over a spinner wherever the shape of the answer is already known,
 * which on this app is everywhere: a table has rows, a tile row has tiles. A
 * skeleton keeps the layout from jumping when the data lands, and it tells the
 * reader roughly how much is coming. The spinner stays for the two places where
 * we genuinely don't know yet — checking the session, checking a token.
 */
export function Skeleton({
  width = "100%",
  height = 14,
  radius = 6,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden
      className="skeleton"
      style={{ display: "block", width, height, borderRadius: radius, ...style }}
    />
  );
}

/**
 * A table's worth of placeholder rows, with the whole thing marked
 * `aria-busy`. One `role="status"` line carries the announcement — a screen
 * reader should hear "loading" once, not once per fake cell.
 */
export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div aria-busy="true" style={{ ...card, padding: 0, overflow: "hidden" }}>
      <span role="status" className="sr-only">
        Loading…
      </span>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${cols}, 1fr)`,
            gap: 12,
            padding: "13px 16px",
            borderTop: r === 0 ? "none" : "1px solid var(--color-border)",
          }}
        >
          {Array.from({ length: cols }).map((_, c) => (
            // The first column is a name and the rest are short values, so the
            // widths vary a little. A grid of identical bars reads as a loading
            // *graphic*; uneven ones read as text that hasn't arrived.
            <Skeleton key={c} width={c === 0 ? "85%" : `${45 + ((r + c) % 3) * 15}%`} height={12} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** One KpiGroup card before its numbers exist: a title, then `count` segments. */
export function KpiGroupSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      className="kpi-group"
      style={{ "--kpi-n": count, "--kpi-n-md": count >= 5 ? 3 : count, "--kpi-n-sm": count === 4 ? 2 : Math.min(count, 3) } as React.CSSProperties}
    >
      <div className="kpi-group-head">
        <Skeleton width={110} height={11} />
      </div>
      <div className="kpi-group-row">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="kpi-seg">
            <Skeleton width="60%" height={11} />
            <Skeleton width={48} height={20} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The whole-section version: the tab's KPI cards, then a table. `groups`
 *  is how many segments each card has, matching the tab it stands in for. */
export function SectionSkeleton({ groups = [4], rows = 6, cols = 5 }: { groups?: number[]; rows?: number; cols?: number }) {
  return (
    <div className="fade-in">
      {groups.length > 0 && (
        <div className="kpi-groups">
          {groups.map((n, i) => (
            <KpiGroupSkeleton key={i} count={n} />
          ))}
        </div>
      )}
      <TableSkeleton rows={rows} cols={cols} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Success
// ---------------------------------------------------------------------------

export type ToastTone = "success" | "error" | "info" | "warning" | "offline";

/** A button on the toast itself: Undo, Retry, View. Picking it dismisses. */
export type ToastAction = { label: string; onClick: () => void };

export type Toast = {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
};

export type ToastOptions = {
  action?: ToastAction;
  /** Override how long it stays, in ms. A toast with an action stays longer. */
  duration?: number;
  /** One toast per key: a second with the same key replaces the first. */
  key?: string;
};

/** At most this many toasts on screen; the oldest goes first. */
const MAX_TOASTS = 4;

/**
 * A short-lived confirmation.
 *
 * Most saves in this app were silent: the dialog closed and the row changed,
 * which is *evidence* of success but not an acknowledgement of it — and on a
 * long table where the edited row is off-screen, not even evidence. The
 * existing top-of-page `infoMessage` banner could not do this job from inside a
 * modal, because it sits under `.modal-overlay` (z-index 1000) and is simply
 * not visible there. So these render through a portal above it, the same escape
 * hatch `DropdownMenu` uses to get out of a clipping scroll container.
 */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  // Held so unmounting cancels the pending dismissals rather than leaving
  // timers that fire into a component that has gone.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const keys = useRef(new Map<string, number>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = "success", options: ToastOptions = {}) => {
      const id = next.current++;
      const replaces = options.key ? keys.current.get(options.key) : undefined;
      if (options.key) keys.current.set(options.key, id);
      setToasts((list) => {
        const kept = list.filter((t) => t.id !== replaces);
        return [...kept, { id, message, tone, action: options.action }].slice(-MAX_TOASTS);
      });
      // An error is worth reading twice; a "Saved" is not; an Undo needs time
      // to reach. None is sticky: anything that genuinely needs acting on
      // belongs in an ErrorState, not in a corner that slides away.
      const ms = options.duration ?? (tone === "error" ? 7000 : options.action ? 6500 : tone === "warning" ? 6000 : 4000);
      const timer = setTimeout(() => dismiss(id), ms);
      timers.current.push(timer);
      return id;
    },
    [dismiss]
  );

  return { toasts, toast, dismiss };
}

const TOAST_TONES: Record<ToastTone, { bg: string; fg: string }> = {
  success: { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
  error: { bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" },
  info: { bg: "var(--color-surface-alt)", fg: "var(--color-text)" },
  warning: { bg: "var(--color-warning-bg)", fg: "var(--color-warning-fg)" },
  offline: { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" },
};

export function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  // `document` is absent during the server render.
  if (typeof document === "undefined") return null;
  // The container stays mounted even with nothing in it, and it — not each toast
  // — is the live region. A live region has to be in the DOM *before* its content
  // changes for a screen reader to announce the change; with the region and its
  // text arriving in the same tick, as they did when this returned null on an
  // empty list, the announcement is simply missed.
  return createPortal(
    <div
      aria-live="polite"
      aria-atomic="false"
      // `bottom` lives in globals.css (.toast-stack): on a phone it has to sit
      // above the deck's floating tab bar, which a toast used to cover.
      className="toast-stack"
      style={{
        position: "fixed",
        right: 18,
        left: 18,
        zIndex: 2000, // deliberately above .modal-overlay (1000)
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: 8,
        pointerEvents: "none",
      }}
    >
      {toasts.map((t) => {
        const tone = TOAST_TONES[t.tone];
        return (
          <div
            key={t.id}
            // An error interrupts; a "Saved" waits its turn in the polite region
            // on the container. `role="alert"` is the one live region that is
            // reliably announced when the node carrying it is inserted, which is
            // exactly what happens to a toast.
            role={t.tone === "error" ? "alert" : undefined}
            className="fade-slide-up"
            style={{
              pointerEvents: "auto",
              display: "flex",
              alignItems: "center",
              gap: 9,
              maxWidth: 420,
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              background: tone.bg,
              color: tone.fg,
              fontSize: 13.5,
              fontWeight: 500,
              boxShadow: "var(--shadow-md)",
            }}
          >
            {t.tone === "error" || t.tone === "warning" ? (
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
            ) : t.tone === "offline" ? (
              <WifiOff size={15} style={{ flexShrink: 0 }} />
            ) : (
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            )}
            <span style={{ flex: 1, minWidth: 0 }}>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="btn-anim"
                onClick={() => {
                  onDismiss(t.id);
                  t.action!.onClick();
                }}
                style={{
                  border: "1px solid currentColor",
                  background: "transparent",
                  color: "inherit",
                  borderRadius: "var(--radius-sm)",
                  padding: "3px 9px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => onDismiss(t.id)}
              style={{ border: "none", background: "none", cursor: "pointer", color: "inherit", padding: 2, opacity: 0.7 }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// Form errors
// ---------------------------------------------------------------------------

/**
 * The reason a form refused to save, shown inside the form.
 *
 * This is the fix for the worst of the state bugs: every modal in the deck sent
 * its save failure to the page-level error banner, which lives in `.app-main`,
 * underneath `.modal-overlay`. A save that failed therefore looked *exactly*
 * like a save that did nothing — the dialog stayed open, no message appeared,
 * and the only way to find out why was to close the dialog you had just been
 * told nothing about.
 *
 * `role="alert"` so it is announced when it appears, and it scrolls itself into
 * view because a long form can push it off the top of the dialog's scroll area.
 */
export function FormError({ message }: { message: string | null }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (message) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [message]);

  if (!message) return null;
  return (
    <div
      ref={ref}
      role="alert"
      className="fade-slide-down"
      style={{
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        background: "var(--color-danger-bg)",
        color: "var(--color-danger-fg)",
        padding: "10px 12px",
        borderRadius: "var(--radius-sm)",
        fontSize: 13.5,
        lineHeight: 1.5,
        marginBottom: 14,
      }}
    >
      <AlertCircle size={15} style={{ marginTop: 1, flexShrink: 0 }} />
      <span>{message}</span>
    </div>
  );
}

/**
 * One field's complaint, under that field.
 *
 * The browser's own bubble from `required` is fine for "you left this blank",
 * which is why the forms keep using it. It cannot say "that's more people than
 * the room holds" or "your departure is before your arrival", and those are the
 * mistakes worth catching before a submit.
 */
export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <span
      style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--color-danger-fg)" }}
    >
      <AlertCircle size={12} style={{ flexShrink: 0 }} />
      {message}
    </span>
  );
}
