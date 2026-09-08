"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BellOff, BellRing, Check, Trash2, Volume2, VolumeX } from "lucide-react";
import {
  playChime,
  readSoundOn,
  readSystemOn,
  requestSystemPermission,
  currentPushSubscription,
  showSystemNotification,
  subscribeToPush,
  subscriptionKeys,
  systemNotificationsSupported,
  systemPermission,
  unlockAudio,
  writeSoundOn,
  writeSystemOn,
  type NoticeTone,
} from "../../lib/notify";

// The bell, its feed, and the machinery that decides something is worth
// ringing it for. Shared by all three surfaces — see lib/notify.ts for why the
// alert has three levels and what each of them costs the reader.

/**
 * How one surface stores and drops a push subscription.
 *
 * Each of the three has a different proof of who it is — a driver session, a
 * guest's link token, an account plus an event — and a different RPC behind it.
 * Passing that in as a pair of functions keeps this file knowing nothing about
 * any of them, which is how it already treats every other difference between
 * the surfaces.
 */
export type PushBinding = {
  save: (endpoint: string, p256dh: string, auth: string) => Promise<unknown>;
  forget: (endpoint: string) => Promise<unknown>;
};

export type Notice = {
  /** Identity of the *thing that happened*, not of the row it happened to:
      `ride:<id>:EN_ROUTE`, not `ride:<id>`. Repeats are dropped, so a poll
      that sees the same state twice rings once. */
  id: string;
  title: string;
  body?: string;
  tone: NoticeTone;
  /** ISO. Written when it happened, kept so the list still reads right after a reload. */
  at: string;
  read?: boolean;
};

export type NoticeFeed = {
  items: Notice[];
  unread: number;
  push: (n: Omit<Notice, "at" | "read"> & { at?: string }) => void;
  markAllRead: () => void;
  clear: () => void;
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
  systemOn: boolean;
  enableSystem: (on: boolean) => void;
  systemState: NotificationPermission | "unsupported";
  /** False until storage has been read, so nothing is written over a reload. */
  ready: boolean;
};

const MAX_ITEMS = 30;
const PANEL_WIDTH = 320;
const VIEWPORT_MARGIN = 8;

function isNoticeArray(v: unknown): v is Notice[] {
  return (
    Array.isArray(v) &&
    v.every((n) => n && typeof n === "object" && typeof (n as Notice).id === "string" && typeof (n as Notice).title === "string")
  );
}

/**
 * The feed itself.
 *
 * Kept in localStorage under the surface's own scope — the account for the
 * deck, the token for a guest or driver link — so a reload doesn't wipe what
 * you hadn't read yet, and so two different guests on the same phone don't
 * share a list. `scope` is null while that id is still unknown, and the feed
 * simply doesn't persist until it isn't.
 */
export function useNotificationFeed(
  scope: string | null,
  pushBinding?: PushBinding | null
): NoticeFeed {
  const key = scope ? `wcd.notices.${scope}` : null;
  // Held in a ref so a surface can rebuild its binding every render — which it
  // will, since the binding closes over a session token or an event id — without
  // re-creating `enableSystem` and every watcher downstream of it.
  const pushRef = useRef<PushBinding | null | undefined>(pushBinding);
  pushRef.current = pushBinding;
  const [items, setItems] = useState<Notice[]>([]);
  // Which key the restore below has run for — not a boolean. The scope is null
  // until the account, event or token behind it is known, and with a boolean
  // the write effect would fire in the same flush the key first appears in,
  // saving an empty feed over the stored one before the restore's state
  // update had a render to land.
  const [readyFor, setReadyFor] = useState<string | null | false>(false);
  const ready = readyFor === key;
  const [soundOn, setSoundOnState] = useState(true);
  const [systemOn, setSystemOnState] = useState(false);
  const [systemState, setSystemState] = useState<NotificationPermission | "unsupported">("default");

  // Restore. Same shape as lib/sticky.ts and for the same reason: reading
  // storage during the first render would not match what the server rendered.
  useEffect(() => {
    setSoundOnState(readSoundOn());
    setSystemOnState(readSystemOn());
    setSystemState(systemPermission());
    if (!key) {
      setReadyFor(null);
      return;
    }
    let restored: Notice[] = [];
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      if (isNoticeArray(parsed)) restored = parsed.slice(0, MAX_ITEMS);
    } catch {
      /* nothing worth showing an error for */
    }
    setItems(restored);
    setReadyFor(key);
  }, [key]);

  useEffect(() => {
    if (!key || !ready) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(items.slice(0, MAX_ITEMS)));
    } catch {
      /* ignore */
    }
  }, [key, ready, items]);

  // The chime reads its switch through a ref: `push` is a dependency of every
  // watcher below, and rebuilding it whenever the reader flips the toggle would
  // re-seed those watchers and lose their baseline.
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  // Same, for the pop-up switch. Browser permission is not the answer on its
  // own: someone who granted it and later switched pop-ups back off has
  // permission still granted, and would keep getting them.
  const systemRef = useRef(systemOn);
  systemRef.current = systemOn;

  // What has already been announced. A ref rather than a read of `items`,
  // because React does not run a state updater synchronously — deciding
  // "have we said this?" inside `setItems` would leave the chime and the
  // pop-up firing before the answer was known, and twice in strict mode.
  const announced = useRef<Set<string>>(new Set());
  useEffect(() => {
    announced.current = new Set(items.map((n) => n.id));
  }, [items]);

  const push = useCallback<NoticeFeed["push"]>((n) => {
    if (announced.current.has(n.id)) return; // already said
    announced.current.add(n.id);
    const notice: Notice = { ...n, at: n.at || new Date().toISOString(), read: false };
    setItems((prev) => (prev.some((p) => p.id === notice.id) ? prev : [notice, ...prev].slice(0, MAX_ITEMS)));
    if (soundRef.current) playChime(notice.tone);
    if (systemRef.current) showSystemNotification(notice.title, notice.body || "", notice.id);
  }, []);

  const markAllRead = useCallback(() => {
    setItems((prev) => (prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const setSoundOn = useCallback((on: boolean) => {
    setSoundOnState(on);
    writeSoundOn(on);
    // Play the thing being switched on, so "on" is audibly different from "on
    // but the phone is silenced" — which is otherwise indistinguishable.
    if (on) {
      unlockAudio();
      playChime("info");
    }
  }, []);

  // One switch, not two. "Alerts on my phone" is a single idea to the reader,
  // and splitting it into a permission toggle and a separate subscribe button
  // would leave people who granted permission wondering why nothing arrives
  // when the app is shut. So this does the whole sequence: ask, register the
  // worker, subscribe, and hand the subscription to the surface to store.
  const enableSystem = useCallback(
    (on: boolean) => {
      if (!on) {
        setSystemOnState(false);
        writeSystemOn(false);
        // Forget the row, but leave the browser's own subscription alone.
        //
        // There is one service worker at scope `/`, so a browser has exactly
        // one push subscription shared by all three surfaces — calling
        // `pushManager.unsubscribe()` here would silence a driver console
        // because somebody turned alerts off on the family's deck in the same
        // browser. The surface's `forget` deletes only its own audience, which
        // is what actually stops the pushes; a live subscription nobody sends
        // to costs nothing, and switching back on simply reuses it.
        currentPushSubscription().then((sub) => {
          if (sub) pushRef.current?.forget(sub.endpoint).catch(() => {});
        });
        return;
      }
      // Asked for only here, on the reader's own click — never on load, which is
      // the prompt everyone dismisses and can then never be shown again.
      requestSystemPermission().then(async (result) => {
        setSystemState(result);
        const granted = result === "granted";
        setSystemOnState(granted);
        writeSystemOn(granted);
        if (!granted) return;

        // Permission alone only buys notifications while a tab is open. The
        // subscription is what reaches a phone with the app closed, and it is
        // allowed to fail — an unsupported browser, or a surface that has not
        // been given a binding — without costing the reader the rest.
        const binding = pushRef.current;
        if (!binding) return;
        const sub = await subscribeToPush();
        if (!sub) return;
        const keys = subscriptionKeys(sub);
        if (!keys) return;
        await binding.save(sub.endpoint, keys.p256dh, keys.auth).catch(() => {});
      });
    },
    []
  );

  // Re-confirm what this browser holds, once the surface knows who it is.
  //
  // A push endpoint is not stable: browsers rotate them, and they do it without
  // telling the page or the server. A row stored six weeks ago can be pointing
  // at an endpoint its own push service has since forgotten, and nothing about
  // the app looks wrong — the reader has the switch on, and the notifications
  // silently stop. Re-saving whatever the browser currently has repairs that,
  // and refreshes `last_seen_at`, which is the column the 90-day prune reads.
  //
  // Keyed on `scope` because that is what turns non-null once the driver
  // session, guest token or event id behind the binding is known.
  useEffect(() => {
    if (!systemOn || !scope) return;
    let cancelled = false;
    (async () => {
      const sub = await currentPushSubscription();
      if (cancelled || !sub) return;
      const keys = subscriptionKeys(sub);
      if (!keys) return;
      await pushRef.current?.save(sub.endpoint, keys.p256dh, keys.auth).catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, [systemOn, scope]);

  const unread = useMemo(() => items.filter((n) => !n.read).length, [items]);

  return {
    items,
    unread,
    push,
    markAllRead,
    clear,
    soundOn,
    setSoundOn,
    systemOn,
    enableSystem,
    systemState,
    ready,
  };
}

/**
 * Watch a list and ring for what changed.
 *
 * The first list it sees is a *baseline*: it is recorded and nothing is
 * announced. That is what stops a reload from replaying every status a ride has
 * ever been in — the page already shows the current state, and an alert for it
 * would be a lie about when it happened.
 *
 * @param enabled  False while the data hasn't loaded, or the surface isn't ready
 *                 to be noisy. Flipping it back on re-baselines rather than
 *                 firing everything that changed while it was off.
 */
export function useChangeAlerts<T>({
  items,
  keyOf,
  signatureOf,
  describe,
  describeRemoved,
  onNotice,
  enabled = true,
}: {
  items: T[] | null;
  keyOf: (item: T) => string;
  /** What "unchanged" means. Usually the status, sometimes status + assignee. */
  signatureOf: (item: T) => string;
  /** `previous` is null for a row that wasn't there before. Return null to stay quiet. */
  describe: (item: T, previous: string | null) => Omit<Notice, "at" | "read"> | null;
  /** Called for a row that has vanished — a ride the family cancelled, say. */
  describeRemoved?: (key: string, previous: string) => Omit<Notice, "at" | "read"> | null;
  onNotice: NoticeFeed["push"];
  enabled?: boolean;
}) {
  const seen = useRef<Map<string, string> | null>(null);

  useEffect(() => {
    if (!enabled) {
      seen.current = null; // re-baseline when it comes back
      return;
    }
    if (!items) return;

    const next = new Map<string, string>();
    items.forEach((it) => next.set(keyOf(it), signatureOf(it)));

    const previous = seen.current;
    seen.current = next;
    if (!previous) return; // baseline pass — record, say nothing

    items.forEach((it) => {
      const k = keyOf(it);
      const sig = signatureOf(it);
      const was = previous.get(k) ?? null;
      if (was === sig) return;
      const notice = describe(it, was);
      if (notice) onNotice(notice);
    });

    if (describeRemoved) {
      previous.forEach((sig, k) => {
        if (next.has(k)) return;
        const notice = describeRemoved(k, sig);
        if (notice) onNotice(notice);
      });
    }
    // The callbacks are redefined on every render at every call site; depending
    // on them would re-run this on every render and diff a list against itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, enabled]);
}

/**
 * Grant the page permission to make a sound, at the first tap or key press.
 *
 * Browsers won't play audio until the reader has interacted with the page at
 * least once, and an AudioContext created before that stays suspended for good.
 * One listener, removed as soon as it has fired.
 */
export function useAudioUnlock() {
  useEffect(() => {
    const go = () => unlockAudio();
    window.addEventListener("pointerdown", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, []);
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
}

const TONE_COLORS: Record<NoticeTone, string> = {
  info: "var(--color-primary)",
  success: "var(--color-success-fg)",
  alert: "var(--color-danger-fg)",
};

/**
 * The bell.
 *
 * Positioned through a portal for the same reason `DropdownMenu` is: the
 * surfaces that host it sit inside headers and cards that clip, and a panel
 * clipped by an overflow ancestor cannot be rescued with a z-index.
 */
export function NotificationBell({
  feed,
  align = "right",
  label = "Notifications",
}: {
  feed: NoticeFeed;
  align?: "left" | "right";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(PANEL_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const below = vh - r.bottom - 6 - VIEWPORT_MARGIN;
    const rawLeft = align === "right" ? r.right - width : r.left;
    const left = Math.min(Math.max(rawLeft, VIEWPORT_MARGIN), vw - width - VIEWPORT_MARGIN);
    setPos({ top: r.bottom + 6, left, maxHeight: Math.max(below, 200) });
  }, [align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onMove = () => place();
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, place]);

  // Opening the panel is reading it. Anything that arrives while it is open
  // stays unread until it is next opened, which is what keeps the count honest.
  useEffect(() => {
    if (open) feed.markAllRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const Icon = feed.unread > 0 ? BellRing : feed.soundOn ? Bell : BellOff;

  const panel = (
    <div
      ref={panelRef}
      className="notice-panel fade-slide-down"
      role="dialog"
      aria-label={label}
      style={{
        position: "fixed",
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: Math.min(PANEL_WIDTH, typeof window !== "undefined" ? window.innerWidth - 16 : PANEL_WIDTH),
        maxHeight: pos?.maxHeight,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="notice-head">
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{label}</span>
        {feed.items.length > 0 && (
          <button type="button" className="notice-link" onClick={feed.clear}>
            <Trash2 size={12} /> Clear
          </button>
        )}
      </div>

      <div className="notice-list">
        {feed.items.length === 0 ? (
          <div className="notice-empty">
            Nothing yet. You&apos;ll hear about it here the moment something changes.
          </div>
        ) : (
          feed.items.map((n) => (
            <div key={n.id} className="notice-item">
              <span className="notice-dot" style={{ background: TONE_COLORS[n.tone] }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 600 }}>{n.title}</span>
                {n.body && (
                  <span style={{ display: "block", fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 2 }}>
                    {n.body}
                  </span>
                )}
                <span style={{ display: "block", fontSize: 11, color: "var(--color-text-faint)", marginTop: 3 }}>
                  {relativeTime(n.at)}
                </span>
              </span>
            </div>
          ))
        )}
      </div>

      <div className="notice-foot">
        <button
          type="button"
          className="notice-switch"
          aria-pressed={feed.soundOn}
          onClick={() => feed.setSoundOn(!feed.soundOn)}
        >
          {feed.soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
          {feed.soundOn ? "Sound on" : "Sound off"}
        </button>
        {systemNotificationsSupported() && (
          <button
            type="button"
            className="notice-switch"
            aria-pressed={feed.systemOn && feed.systemState === "granted"}
            disabled={feed.systemState === "denied"}
            title={
              feed.systemState === "denied"
                ? "Your browser is blocking notifications for this site — turn them back on in its site settings."
                : "Show these even when this tab is in the background"
            }
            onClick={() => feed.enableSystem(!feed.systemOn)}
          >
            {feed.systemOn && feed.systemState === "granted" ? <Check size={13} /> : <Bell size={13} />}
            {feed.systemState === "denied"
              ? "Blocked by browser"
              : feed.systemOn && feed.systemState === "granted"
              ? "Pop-ups on"
              : "Pop-ups off"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div ref={anchorRef} style={{ display: "inline-block", position: "relative" }}>
      <button
        type="button"
        className="btn-anim notice-bell"
        aria-label={feed.unread > 0 ? `${label} — ${feed.unread} new` : label}
        onClick={() => {
          setPos(null);
          setOpen((o) => !o);
        }}
      >
        <Icon size={16} />
        {feed.unread > 0 && <span className="notice-badge">{feed.unread > 9 ? "9+" : feed.unread}</span>}
      </button>
      {open && typeof document !== "undefined" && createPortal(panel, document.body)}
    </div>
  );
}
