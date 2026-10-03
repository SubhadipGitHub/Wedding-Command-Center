"use client";

import React, { useEffect, useRef } from "react";
import { ArtImage, hasArt } from "./InviteArt";
import { PaanLeaf } from "./Ornaments";

// Shubho Drishti — the moment at a Bengali wedding when the bride lowers the
// two betel leaves she has been hiding behind and the couple see each other.
// Here it is the hero's opening: two paan leaves cover the couple's photo
// while the scroll is up ("hold"), then part to show them ("play").
//
// One-shot and once per link per session (RsvpForm decides, with the same
// key as the scroll), and never for anyone who asked for less motion — they
// just see the photo.

export type DrishtiPhase = "off" | "hold" | "play";

const PLAY_MS = 2100;

export default function ShubhoDrishti({ phase, onDone }: { phase: DrishtiPhase; onDone: () => void }) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (phase !== "play") return;
    const t = window.setTimeout(() => doneRef.current(), PLAY_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === "off") return null;
  const painted = hasArt("obj-paan-left") && hasArt("obj-paan-right");

  return (
    <div className={`drishti${phase === "play" ? " is-parting" : ""}`} aria-hidden>
      <div className="drishti-veil" />
      <div className="drishti-leaf drishti-leaf--l">
        {painted ? (
          <ArtImage name="obj-paan-left" sizes="(max-width: 760px) 70vw, 420px" priority className="drishti-art" />
        ) : (
          <PaanLeaf className="drishti-art" />
        )}
      </div>
      <div className="drishti-leaf drishti-leaf--r">
        {painted ? (
          <ArtImage name="obj-paan-right" sizes="(max-width: 760px) 70vw, 420px" priority className="drishti-art" />
        ) : (
          <PaanLeaf className="drishti-art drishti-art--mirror" />
        )}
      </div>
    </div>
  );
}
