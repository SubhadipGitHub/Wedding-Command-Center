// Telling someone something happened, on all three surfaces.
//
// The three screens here are all things people leave open and stop looking at:
// the family's deck on a laptop at the venue, a guest's invitation while they
// wait at arrivals, a driver's phone on a dashboard. Everything already updates
// itself, but silently — so the moment that actually matters (a cab was booked,
// your driver set off, you were given a trip) went unnoticed until someone
// happened to glance down.
//
// Three levels, loudest last, each one off unless the reader has opted in:
//
//   1. The bell in the corner, with a count. Always on, costs nothing.
//   2. A chime. On by default, because that is the point of the feature, and
//      switchable per browser.
//   3. A real operating-system notification, which needs permission from the
//      browser and is therefore strictly opt-in. Only ever fired when the tab
//      is in the background — an alert about something already on screen is
//      just noise.
//
// The chime is synthesised with the Web Audio API rather than shipped as a
// file: no asset to host, nothing to fetch on a hotel wifi, and it works the
// same on the driver's phone with no network at all.

export type NoticeTone = "info" | "success" | "alert";

export const SOUND_KEY = "wcd.sound";
export const SYSTEM_KEY = "wcd.systemNotifications";

// ---- preferences ---------------------------------------------------------
// Per browser, like the theme. A guest link and a driver link have no account
// to hang a preference on, and the family may well want the chime on the
// laptop by the door and not on the one in the bedroom.

/** Whether to chime. On unless this browser has said otherwise. */
export function readSoundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeSoundOn(on: boolean) {
  try {
    window.localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* private browsing — it just won't be remembered */
  }
}

/** Whether the reader asked for operating-system notifications. */
export function readSystemOn(): boolean {
  try {
    return window.localStorage.getItem(SYSTEM_KEY) === "on";
  } catch {
    return false;
  }
}

export function writeSystemOn(on: boolean) {
  try {
    window.localStorage.setItem(SYSTEM_KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

// ---- sound ---------------------------------------------------------------

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

/**
 * Every browser refuses to make a sound until the page has been interacted
 * with, and a context created before that starts life suspended and stays
 * that way. So the surfaces call this from the first tap or key press: it is
 * the gesture itself that grants permission, and after it the chime works even
 * when the alert arrives with nobody touching anything.
 */
export function unlockAudio() {
  const c = audioContext();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

// Two or three notes, a few hundred milliseconds, no percussion — this plays
// in a car and at a wedding, and the one thing it must not sound like is an
// alarm. Rising for something good, falling for something that needs a person.
const TONES: Record<NoticeTone, number[]> = {
  info: [660, 880],
  success: [660, 880, 1174],
  alert: [880, 587, 587],
};

/** Play the chime for a tone. Silent — never throwing — if audio is unavailable. */
export function playChime(tone: NoticeTone = "info") {
  const c = audioContext();
  if (!c) return;
  try {
    if (c.state === "suspended") c.resume().catch(() => {});
    const now = c.currentTime;
    const step = 0.11;
    TONES[tone].forEach((freq, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = now + i * step;
      // A quick swell and a slow tail. A square-edged gain would click.
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + step + 0.22);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + step + 0.25);
    });
  } catch {
    /* an audio device that won't play is not worth an error on screen */
  }
}

// ---- operating-system notifications --------------------------------------

/** Does this browser have the Notification API at all? iOS Safari mostly doesn't. */
export function systemNotificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function systemPermission(): NotificationPermission | "unsupported" {
  if (!systemNotificationsSupported()) return "unsupported";
  try {
    return Notification.permission;
  } catch {
    return "unsupported";
  }
}

/**
 * Ask, once, when the reader turns the switch on — never on page load, which
 * is the prompt everyone denies out of reflex and can then never be asked
 * again. Returns what the browser decided.
 */
export async function requestSystemPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!systemNotificationsSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

/**
 * Fire one, if it was asked for and the reader is looking at something else.
 * `tag` collapses repeats of the same thing into one item in the tray rather
 * than stacking five of them.
 *
 * Goes through the service worker registration rather than `new Notification()`.
 * The bare constructor is not implemented on Android Chrome at all — it throws
 * `Illegal constructor`, which is what the old catch here was quietly swallowing
 * — and Android is the entire point of this. The registration route is also the
 * one the push handler in `public/sw.js` uses, so a notification the page raises
 * and one that arrives while the app is shut look identical and share a `tag`.
 */
export async function showSystemNotification(title: string, body: string, tag?: string) {
  if (!systemNotificationsSupported()) return;
  try {
    if (Notification.permission !== "granted") return;
    if (typeof document !== "undefined" && !document.hidden) return;
    const reg = await navigator.serviceWorker?.ready;
    if (!reg) return;
    await reg.showNotification(title, {
      body,
      tag,
      icon: NOTIFICATION_ICON,
      badge: NOTIFICATION_ICON,
    });
  } catch {
    /* an alert that will not show is not worth an error on screen; the bell still counts it */
  }
}

// ---- the installed app, and push -----------------------------------------
// Everything above works only while a tab is open, which is exactly backwards
// for the surface that matters most: a driver's phone is in a pocket with the
// screen off, and that is its normal state rather than an edge case. Reaching
// it needs a real push subscription, which needs a service worker, which is
// also what makes the app installable to a home screen.

/** Shown beside a notification in the tray. `/favicon.ico` was never shipped. */
const NOTIFICATION_ICON = "/icon-192.png";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

/** Does this browser do push at all, and has the app been given a key to use? */
export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    !!VAPID_PUBLIC_KEY
  );
}

/**
 * Register the worker, once, and hand back its registration.
 *
 * Safe to call from every surface on every load: registering an already-current
 * worker is a no-op, and `updateViaCache: "none"` stops the browser serving the
 * worker from its own HTTP cache, which is the failure that leaves a phone
 * running a version of `sw.js` nobody can reach to fix.
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  } catch {
    return null;
  }
}

/**
 * The VAPID public key arrives as base64url text and `pushManager.subscribe`
 * wants raw bytes.
 */
// Built over an explicit ArrayBuffer rather than `new Uint8Array(length)`,
// because the latter is typed `Uint8Array<ArrayBufferLike>` — which could be a
// SharedArrayBuffer — and `applicationServerKey` will only take a view onto a
// plain ArrayBuffer.
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalised);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** The subscription this browser already has for us, if any. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Subscribe this browser to push. Assumes permission has already been granted —
 * the ask belongs on the reader's own click, not here.
 *
 * `userVisibleOnly: true` is not optional: Chrome refuses any other value, and
 * it is a promise that every push shows the reader something. `public/sw.js`
 * keeps that promise even for a payload it cannot parse.
 */
export async function subscribeToPush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing;
    return await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  } catch {
    return null;
  }
}

/** Drop this browser's subscription. Returns the endpoint it dropped, to forget server-side. */
export async function unsubscribeFromPush(): Promise<string | null> {
  const sub = await currentPushSubscription();
  if (!sub) return null;
  const { endpoint } = sub;
  try {
    await sub.unsubscribe();
  } catch {
    /* already gone as far as the browser is concerned; still worth forgetting */
  }
  return endpoint;
}

/** The two keys a push service needs, pulled off a subscription. */
export function subscriptionKeys(sub: PushSubscription): { p256dh: string; auth: string } | null {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  return p256dh && auth ? { p256dh, auth } : null;
}

/** Is this surface running as an installed app rather than in a browser tab? */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    // What iOS sets instead, since it does not report the display mode.
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}
