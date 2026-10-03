"use client";

import React, { useEffect, useMemo, useState } from "react";
import { artVars, hasArt } from "./InviteArt";
import { AlpanaCorner, AlpanaMandala, Diya, ToranPattern } from "./Ornaments";

// The room the invitation is opened in. On a phone it is little more than
// the paper and a marigold toran strung across the top; as the screen widens
// it gains alpana in the corners, lamps along the floor, and on a laptop the
// bridal tray and the dressed-up tattva fish in the margins either side of
// the card. Which of those appear is decided in globals.css (.invite-room),
// by width, so a phone never downloads what it never shows.
//
// Every piece is decoration: aria-hidden, untouchable, behind the card. The
// painted versions come from artManifest.ts when they exist; until then each
// slot draws its SVG, or nothing.

export default function InviteRoom({
  children,
  className,
  roomRef,
}: {
  children: React.ReactNode;
  className?: string;
  roomRef?: React.Ref<HTMLDivElement>;
}) {
  // The manifest is fixed for the life of the page.
  const vars = useMemo(artVars, []);
  const [hidden, setHidden] = useState(false);

  // Nothing in here needs to move while nobody is looking at it.
  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const paintedToran = hasArt("obj-toran");
  const maskCorner = hasArt("mask-alpana-corner");
  const paintedDiya = hasArt("obj-diya");

  return (
    <div
      ref={roomRef}
      className={["invite-room", hidden && "is-paused", className].filter(Boolean).join(" ")}
      style={vars}
    >
      <div className="room-decor" aria-hidden>
        <div className="room-paper" />

        {(["tl", "tr", "bl", "br"] as const).map((c) => (
          <div key={c} className={`room-corner room-corner--${c}`}>
            {maskCorner ? <span className="room-corner-mask" /> : <AlpanaCorner className="room-corner-svg" />}
          </div>
        ))}

        <div className="room-margin room-margin--l">
          {hasArt("obj-bridal-tray") ? (
            <span className="room-vignette room-vignette--tray" />
          ) : (
            <AlpanaMandala className="room-mandala" />
          )}
        </div>
        <div className="room-margin room-margin--r">
          {hasArt("obj-tattva-fish") ? (
            <span className="room-vignette room-vignette--fish" />
          ) : (
            <AlpanaMandala className="room-mandala" />
          )}
        </div>

        {hasArt("mask-howrah-skyline") && <div className="room-skyline" />}

        <div className="room-diyas room-diyas--l">
          <Diya painted={paintedDiya} />
          <Diya painted={paintedDiya} />
          <Diya painted={paintedDiya} />
        </div>
        <div className="room-diyas room-diyas--r">
          <Diya painted={paintedDiya} />
          <Diya painted={paintedDiya} />
        </div>
      </div>

      {/* Pinned to the top of the page rather than the screen: it hangs over
          the card's top edge and scrolls away with it, so it never sits over
          the form. */}
      <div className={`room-toran${paintedToran ? " is-painted" : ""}`} aria-hidden>
        {!paintedToran && <ToranPattern className="room-toran-svg" />}
      </div>

      {children}
    </div>
  );
}
