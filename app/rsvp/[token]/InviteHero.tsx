"use client";

import React, { useEffect, useRef, useState } from "react";
import Petals from "./Petals";
import { TornEdge } from "./Parchment";
import { splitCouple } from "./invitation";
import { ArtImage, hasArt } from "./InviteArt";
import { Prajapati } from "./Ornaments";
import ShubhoDrishti, { type DrishtiPhase } from "./ShubhoDrishti";

// The top of the invitation: the couple's photo, their names in the script
// hand, the date, and how long is left. Everything in it comes from the
// wedding's own settings (Invitation tab), falling back to the event's name on
// a database that doesn't have those settings yet — never to a hardcoded
// couple.
//
// Dressed for a Bengali wedding: a shola-lace canopy along the top (once it's
// painted), Prajapati butterflies drifting across, petals of marigold, rose,
// rajanigandha and rice falling, and — the first time a guest arrives — the
// paan leaves of Shubho Drishti parting to show the couple. With no photo set,
// the painted Shubho Drishti scene stands in for it, then the old gradient.

function useCountdown(target: Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    // Minutes are the smallest unit shown, so a quarter-minute tick is plenty.
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [target]);
  if (!target) return null;
  const ms = target.getTime() - now;
  if (ms <= 0) return null;
  const mins = Math.floor(ms / 60000);
  return { days: Math.floor(mins / 1440), hours: Math.floor((mins % 1440) / 60), minutes: mins % 60 };
}

export default function InviteHero({
  coupleNames,
  dateLine,
  tagline,
  imageUrl,
  countdownTo,
  topLeft,
  topRight,
  drishti = "off",
  onDrishtiDone,
}: {
  coupleNames: string;
  dateLine: string | null;
  tagline: string | null;
  imageUrl: string | null;
  /** When the first ceremony starts, as a Date; null hides the countdown. */
  countdownTo: Date | null;
  topLeft?: React.ReactNode;
  topRight?: React.ReactNode;
  /** The paan-leaf reveal: covering the photo, parting, or not there. */
  drishti?: DrishtiPhase;
  onDrishtiDone?: () => void;
}) {
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const url = imageUrl?.trim() || null;
  const showPhoto = !!url && !broken;
  // The painted couple, when there's no photo of the real one.
  const showScene = !showPhoto && hasArt("scene-hero-shubho-drishti");
  const left = useCountdown(countdownTo);
  const pair = splitCouple(coupleNames);

  // Same reasoning as the ceremony photos: a failure during page load fires
  // before React attaches onError.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [url]);

  return (
    <header
      className={[
        "invite-hero",
        showPhoto || showScene ? "has-photo" : "surface-hero",
        drishti === "hold" && "is-veiled",
        drishti === "play" && "is-revealing",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{ margin: "calc(-1 * var(--rsvp-card-pad)) calc(-1 * var(--rsvp-card-pad)) 18px" }}
    >
      {showPhoto && (
        // The largest thing on screen, so it is fetched first rather than lazily.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          className="invite-hero-img"
          src={url!}
          alt=""
          loading="eager"
          fetchPriority="high"
          onError={() => setBroken(true)}
        />
      )}
      {showScene && (
        <ArtImage
          name="scene-hero-shubho-drishti"
          className="invite-hero-img invite-hero-scene"
          sizes="(max-width: 760px) 100vw, 720px"
          priority
        />
      )}
      <div className="invite-hero-scrim" />
      {hasArt("mask-shola-arch") && <span className="invite-hero-crown" aria-hidden />}
      <Petals />
      <div className="hero-butterflies" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span key={n} className={`butterfly-lane butterfly-lane--${n}`}>
            <Prajapati flap tone="light" size={n === 2 ? 26 : 34} />
          </span>
        ))}
      </div>
      <ShubhoDrishti phase={drishti} onDone={() => onDrishtiDone?.()} />

      {topLeft && <div style={{ position: "absolute", top: 12, left: 12, zIndex: 3 }}>{topLeft}</div>}
      {topRight && <div style={{ position: "absolute", top: 12, right: 12, zIndex: 3 }}>{topRight}</div>}

      <div className="invite-hero-content">
        <div className="invite-hero-eyebrow">Together with their families</div>
        <h1 className="invite-hero-names">
          {pair ? (
            <>
              <span>{pair[0]}</span>
              {/* The ampersand travels with the second name, so a narrow
                  screen breaks "Subhadip / & Sneha", never "Subhadip & / Sneha". */}
              <span className="invite-hero-second">
                <span className="invite-hero-amp">&amp;</span> {pair[1]}
              </span>
            </>
          ) : (
            coupleNames
          )}
        </h1>
        {dateLine && <div className="invite-hero-date">{dateLine}</div>}
        {tagline && <p className="invite-hero-tagline">{tagline}</p>}
        {left && (
          <div
            className={`invite-countdown${hasArt("mask-shola-rosette") ? " has-rosette" : ""}`}
            aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes to go`}>
            {(
              [
                [left.days, left.days === 1 ? "day" : "days"],
                [left.hours, left.hours === 1 ? "hour" : "hours"],
                [left.minutes, "min"],
              ] as const
            ).map(([n, unit]) => (
              <div key={unit} className="invite-countdown-cell" aria-hidden>
                <span className="invite-countdown-num">{n}</span>
                <span className="invite-countdown-unit">{unit}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <TornEdge className="invite-hero-edge" />
    </header>
  );
}
