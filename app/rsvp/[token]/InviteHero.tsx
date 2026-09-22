"use client";

import React, { useEffect, useRef, useState } from "react";
import Petals from "./Petals";
import { TornEdge } from "./Parchment";
import { splitCouple } from "./invitation";

// The top of the invitation: the couple's photo, their names in the script
// hand, the date, and how long is left. Everything in it comes from the
// wedding's own settings (Invitation tab), falling back to the event's name on
// a database that doesn't have those settings yet — never to a hardcoded
// couple.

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
}: {
  coupleNames: string;
  dateLine: string | null;
  tagline: string | null;
  imageUrl: string | null;
  /** When the first ceremony starts, as a Date; null hides the countdown. */
  countdownTo: Date | null;
  topLeft?: React.ReactNode;
  topRight?: React.ReactNode;
}) {
  const [broken, setBroken] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const url = imageUrl?.trim() || null;
  const showPhoto = !!url && !broken;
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
      className={`invite-hero${showPhoto ? " has-photo" : " surface-hero"}`}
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
      <div className="invite-hero-scrim" />
      <Petals />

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
          <div className="invite-countdown" aria-label={`${left.days} days, ${left.hours} hours and ${left.minutes} minutes to go`}>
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
