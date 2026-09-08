"use client";

// "Add this to your home screen."
// ---------------------------------------------------------------------------
// Registers the service worker — which every surface needs before it can hold a
// push subscription — and, when the surface is being read in a browser rather
// than as an installed app, offers to install it.
//
// Two different offers, because the two platforms work differently:
//
//   Android / desktop Chrome  fire `beforeinstallprompt`, which can be held and
//                             replayed on a tap. So there is a real button, and
//                             it only appears once the browser has said the app
//                             is installable — no button that might do nothing.
//   iOS Safari                has no such event and never will. All that can be
//                             done is to describe where the Share button is.
//
// Dismissal sticks, per browser. Someone who has decided not to install should
// not be asked again every time they open their invitation.

import { useCallback, useEffect, useState } from "react";
import { Share, X } from "lucide-react";
import { isStandalone, registerServiceWorker } from "../../lib/notify";
import { useStickyState } from "../../lib/sticky";

// The event is still not in the DOM lib, because it is not in any standard.
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const isBool = (v: unknown): v is boolean => typeof v === "boolean";

export function InstallPrompt({
  /** Scopes the dismissal. A driver saying no to installing their console
      should not also silence the offer on the family's deck. */
  surface,
  label = "Install this app",
  hint = "Get it on your home screen, and alerts when it is closed.",
}: {
  surface: string;
  label?: string;
  hint?: string;
}) {
  const [dismissed, setDismissed] = useStickyState<boolean>(
    `wcd.install.dismissed.${surface}`,
    false,
    isBool
  );
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [standalone, setStandalone] = useState(true); // assume installed until proven otherwise, so nothing flashes
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // Registered on every load of every surface, installed or not: this is what
    // carries push, and a reader who turns notifications on later needs the
    // worker to already be there.
    registerServiceWorker();

    setStandalone(isStandalone());
    const ua = window.navigator.userAgent;
    setIos(/iPad|iPhone|iPod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream);

    const onPrompt = (e: Event) => {
      // Holding on to it is the whole point: unprevented, the browser shows its
      // own banner at a moment of its choosing, and the event cannot be replayed
      // afterwards.
      e.preventDefault();
      setDeferred(e as InstallEvent);
    };
    const onInstalled = () => {
      setStandalone(true);
      setDeferred(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    // Spent either way — the event cannot be prompted twice.
    setDeferred(null);
    if (outcome === "dismissed") setDismissed(true);
  }, [deferred, setDismissed]);

  if (standalone || dismissed) return null;
  // Nothing useful to say on a browser that neither offers the event nor is iOS.
  if (!deferred && !ios) return null;

  return (
    <div className="install-bar fade-slide-down" role="note">
      <div className="install-copy">
        <strong>{label}</strong>
        <span>
          {ios ? (
            <>
              Tap <Share size={13} aria-label="the Share button" style={{ verticalAlign: "-2px" }} />{" "}
              below, then <b>Add to Home Screen</b>.
            </>
          ) : (
            hint
          )}
        </span>
      </div>

      {deferred && (
        <button type="button" className="btn-anim install-go" onClick={install}>
          Install
        </button>
      )}

      <button
        type="button"
        className="install-dismiss"
        onClick={() => setDismissed(true)}
        aria-label="Don't show this again"
      >
        <X size={15} />
      </button>
    </div>
  );
}
