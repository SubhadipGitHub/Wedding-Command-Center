// The one thing in this app that runs on a server.
// ---------------------------------------------------------------------------
// Everything else talks to Postgres directly from the browser and lets Row
// Level Security decide what it may see. Web Push cannot work that way: the
// payload has to be encrypted to each subscription and signed with a VAPID
// private key, and a private key in a browser bundle is not private.
//
// So: `rides_push_notify()` in the database gathers the subscriptions it wants
// to reach, and posts them here through `pg_net`. This route encrypts and
// sends. That split is deliberate — **this route has no database access at
// all**. It holds no Supabase key, service-role or otherwise, and can read
// nothing. Everything it acts on arrives in the request body, so the worst a
// stolen shared secret buys is the ability to send notifications to endpoints
// the attacker already knew.
//
// Not a Server Action, though the Next PWA guide reaches for one, because the
// caller is Postgres rather than a React component: a plain POST with a shared
// secret is something `pg_net` can express and a Server Action is not.

import webpush, { type PushSubscription, type WebPushError } from "web-push";

// Node, not Edge: `web-push` needs Node's crypto for the ECDH and HKDF that
// aes128gcm requires.
export const runtime = "nodejs";
// Nothing here is cacheable and every request has a body.
export const dynamic = "force-dynamic";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const SHARED_SECRET = process.env.PUSH_SHARED_SECRET;
// A contact address is required by the VAPID spec so a push service has
// somebody to complain to when a sender misbehaves.
const CONTACT = process.env.PUSH_CONTACT || "mailto:hello@example.com";

type Incoming = {
  endpoint: string;
  keys?: { p256dh?: string; auth?: string };
  p256dh?: string;
  auth?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
};

/**
 * Length-independent comparison, so a wrong secret cannot be recovered a byte
 * at a time by measuring how long the rejection took.
 */
function secretMatches(given: string | null): boolean {
  if (!SHARED_SECRET || !given) return false;
  if (given.length !== SHARED_SECRET.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i += 1) {
    diff |= given.charCodeAt(i) ^ SHARED_SECRET.charCodeAt(i);
  }
  return diff === 0;
}

export async function POST(request: Request) {
  // Misconfiguration is refused rather than half-attempted. Without the keys
  // this can only produce sends that fail one at a time, and a 503 says so once.
  if (!PUBLIC_KEY || !PRIVATE_KEY || !SHARED_SECRET) {
    return Response.json(
      { error: "push is not configured on this deployment" },
      { status: 503 }
    );
  }

  if (!secretMatches(request.headers.get("x-push-secret"))) {
    return Response.json({ error: "not authorised" }, { status: 401 });
  }

  let payload: { notifications?: Incoming[] };
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "body was not json" }, { status: 400 });
  }

  const notifications = Array.isArray(payload?.notifications) ? payload.notifications : [];
  if (notifications.length === 0) {
    return Response.json({ sent: 0, failed: 0, gone: [] });
  }

  webpush.setVapidDetails(CONTACT, PUBLIC_KEY, PRIVATE_KEY);

  // Endpoints whose subscription the push service says no longer exists. Handed
  // back rather than acted on here — this route cannot reach the database, by
  // design — so the caller can forget them.
  const gone: string[] = [];
  let sent = 0;
  let failed = 0;

  // In parallel: these are independent HTTP calls to two or three push services,
  // and a wedding's worth of them is a handful, not a flood.
  await Promise.all(
    notifications.map(async (n) => {
      const p256dh = n.keys?.p256dh ?? n.p256dh;
      const auth = n.keys?.auth ?? n.auth;
      if (!n?.endpoint || !p256dh || !auth) {
        failed += 1;
        return;
      }

      const subscription: PushSubscription = {
        endpoint: n.endpoint,
        keys: { p256dh, auth },
      };

      const body = JSON.stringify({
        title: n.title || "Wedding update",
        body: n.body || "",
        url: n.url || "/",
        tag: n.tag,
      });

      try {
        await webpush.sendNotification(subscription, body, {
          // Long enough to survive a phone that is off for a while, short
          // enough that nobody is told about a trip that has already happened.
          TTL: 3600,
          urgency: "high",
        });
        sent += 1;
      } catch (err) {
        const status = (err as WebPushError)?.statusCode;
        // 404: the push service never heard of it. 410: it is definitively
        // gone — the app was uninstalled, or permission was revoked. Both mean
        // stop trying, and are the only two that justify deleting a row; a 429
        // or a 500 is the service having a bad day and the subscription is fine.
        if (status === 404 || status === 410) {
          gone.push(n.endpoint);
        }
        failed += 1;
      }
    })
  );

  return Response.json({ sent, failed, gone });
}
