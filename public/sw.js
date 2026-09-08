// The service worker. It exists to receive push messages, and for nothing else.
// ---------------------------------------------------------------------------
// Served from the origin root so its scope is `/`, which covers all three
// surfaces — the family's deck, every driver's console, every guest's
// invitation — from one registration and one file.
//
// **It deliberately does not cache anything.** The usual reason to add a
// service worker is offline support, and here that would be a bug rather than a
// feature: every screen in this app is a live view of something that changes
// under it. A driver shown a cached runsheet is a driver driving to a trip that
// was cancelled twenty minutes ago, and they would have no way of telling. When
// the network is gone the honest thing is the browser's own failure, not a
// confident stale answer. So: no `fetch` handler at all, which also means the
// worker adds nothing to the cost of a page load.
//
// Kept in `public/` as a plain file rather than bundled, so the URL is stable
// and the scope is the origin root without needing a `Service-Worker-Allowed`
// header.

// Take over as soon as a new version is installed rather than waiting for every
// tab to close. There is no cached state for a mixed pair of versions to
// disagree about, so the usual reason for caution does not apply, and a driver
// should not have to fully quit the app to get a fix.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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

  const title = data.title || "Dutta wedding";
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
          return client.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })
  );
});
