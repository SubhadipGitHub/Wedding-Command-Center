// The service worker. It exists to receive push messages, and for nothing else.
// ---------------------------------------------------------------------------
// Served from the origin root so its scope is `/`, which covers all three
// surfaces — the family's deck, every driver's console, every guest's
// invitation — from one registration and one file.
//
// **What it caches, and what it never will.** The family's deck now works
// without signal (hotel basements, a wedding venue's dead zone): it opens from
// the app shell cached here, shows its last saved copy of the wedding with a
// clear "offline" mark (lib/offlineStore.ts), and queues edits to sync later
// (lib/outbox.ts). So the worker caches:
//
//   /_next/static/* and icons   cache first: content-hashed, never change.
//   the deck page (/), /help    network first, the cached copy only when the
//                               network fails.
//
// It never touches the driver console (/drive), a guest's invitation (/rsvp),
// a hotel's arrivals list (/arrivals), the API, or any other origin (Supabase).
// Those stay live-only on purpose: a driver shown a cached runsheet is a
// driver heading to a trip that was cancelled twenty minutes ago, with no way
// to tell. For them the honest answer to no network is still the browser's
// own failure.
//
// Kept in `public/` as a plain file rather than bundled, so the URL is stable
// and the scope is the origin root without needing a `Service-Worker-Allowed`
// header.

// Take over as soon as a new version is installed rather than waiting for every
// tab to close. There is no cached state for a mixed pair of versions to
// disagree about, so the usual reason for caution does not apply, and a driver
// should not have to fully quit the app to get a fix.
self.addEventListener("install", () => self.skipWaiting());

const SHELL_CACHE = "wcd-shell-v1";
const STATIC_CACHE = "wcd-static-v1";
const STATIC_LIMIT = 250;
const LIVE_ONLY = [/^\/drive(\/|$)/, /^\/rsvp(\/|$)/, /^\/arrivals(\/|$)/, /^\/api(\/|$)/];
const SHELL_PAGES = ["/", "/help"];

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, STATIC_CACHE]);
      for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
      await self.clients.claim();
    })()
  );
});

async function trim(cache, limit) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase and everything else: untouched
  if (LIVE_ONLY.some((r) => r.test(url.pathname))) return;

  // Built assets: content-hashed, so a cached copy is always right.
  if (url.pathname.startsWith("/_next/static/") || /^\/(icon|apple-touch-icon)[^/]*\.(png|svg)$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req, res.clone());
          trim(cache, STATIC_LIMIT);
        }
        return res;
      })()
    );
    return;
  }

  // The deck itself: the network when there is one, the saved shell when not.
  if (req.mode === "navigate" && SHELL_PAGES.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(url.pathname, res.clone());
          return res;
        } catch (err) {
          const hit = (await cache.match(url.pathname)) || (await cache.match("/"));
          if (hit) return hit;
          throw err;
        }
      })()
    );
  }
});

// ---------------------------------------------------------------------------
// A push arrives
// ---------------------------------------------------------------------------
// The payload is written by `rides_push_notify()` in the database and sent by
// `app/api/push/route.ts`. Its `tag` is the same notice id the in-app feed
// dedupes on (`ride:<id>:EN_ROUTE`), so when the app is open the two collapse
// into one line in the tray instead of saying the same thing twice.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // A push whose body will not parse is still a push, and the subscription
    // was made `userVisibleOnly` — showing nothing at all is a promise broken
    // to the browser, which will eventually revoke the subscription for it.
  }

  const title = data.title || "Wedding update";
  const options = {
    body: data.body || "Something changed.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || undefined,
    // Replace rather than stack: three updates about one ride should leave one
    // line in the tray, showing the latest.
    renotify: Boolean(data.tag),
    // A phone in a pocket on a dashboard. Worth a buzz, not worth a siren.
    vibrate: [90, 60, 90],
    data: { url: data.url || "/" },
    timestamp: Date.now(),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ---------------------------------------------------------------------------
// Someone taps it
// ---------------------------------------------------------------------------
// Focus the window that is already showing this surface if there is one, rather
// than opening a second copy — a driver who has the console open behind a maps
// app wants that window brought forward, not a new one alongside it.

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        // Compare paths, not whole URLs: the open console may have a hash or a
        // query on it, and it is still the window we mean.
        if (new URL(client.url).pathname === target.pathname && "focus" in client) {
          // A reminder for the Tasks tab should land on it, not just raise the deck.
          if (target.search && new URL(client.url).search !== target.search && "navigate" in client) {
            return client.navigate(target.href).then((c) => (c || client).focus());
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
