"use client";

import React, { useEffect, useRef, useState } from "react";
import { InkRule } from "./Parchment";
import { monogramFor, prefersReducedMotion, splitCouple } from "./invitation";

// The opening of the invitation: a parchment scroll, rolled and tied, that the
// guest taps to unroll.
//
//   closed   → the scroll lies rolled across the screen, tied with a thread
//   untie    → the knot loosens; the thread and its tassel fall away
//   unroll   → the rollers travel apart and the parchment opens between them
//   open     → the lines are inked in one after another; "Open invitation"
//   leaving  → the scroll lifts away and the invitation is underneath
//
// The tap that unrolls it is also the gesture that lets the music start —
// browsers refuse to play sound before the visitor has touched the page — so
// `onUnroll` is called synchronously inside that tap.
//
// Everything is CSS: the paper's colour, foxing and grain, the rollers and
// their turning, the thread. No image files, so it arrives with the page and
// takes its colours from the theme.

type Phase = "closed" | "untie" | "unroll" | "open" | "leaving";

const UNTIE_MS = 450;
const UNROLL_MS = 1150;
const LEAVE_MS = 520;

export default function ScrollGate({
  coupleNames,
  dateLine,
  guestName,
  onUnroll,
  onDone,
}: {
  coupleNames: string;
  dateLine: string | null;
  guestName: string | null;
  /** Called inside the unrolling tap — start the music here. */
  onUnroll?: () => void;
  /** The scroll has lifted away; unmount it. */
  onDone: () => void;
}) {
  // Someone who asked for less motion gets the scroll already open, with no
  // roller travel — and "Open invitation" becomes the gesture for the music.
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState<Phase>(reduced ? "open" : "closed");
  const timers = useRef<number[]>([]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const startedMusic = useRef(false);

  // The page underneath doesn't scroll while the scroll is up.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Focus goes to the dialog itself, so a screen reader starts inside it and
  // Tab reaches the scroll next — without drawing a focus ring round the roll
  // for everyone else.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }

  function startMusic() {
    if (startedMusic.current) return;
    startedMusic.current = true;
    onUnroll?.();
  }

  function unroll() {
    if (phase !== "closed") return;
    startMusic();
    setPhase("untie");
    later(() => setPhase("unroll"), UNTIE_MS);
    later(() => setPhase("open"), UNTIE_MS + UNROLL_MS);
  }

  function enter() {
    startMusic();
    setPhase("leaving");
    later(onDone, reduced ? 0 : LEAVE_MS);
  }

  function skip() {
    timers.current.forEach((t) => window.clearTimeout(t));
    onDone();
  }

  const untied = phase !== "closed";
  const unrolled = phase === "unroll" || phase === "open" || phase === "leaving";
  const inked = phase === "open" || phase === "leaving";

  const cls = [
    "scroll-gate",
    untied && "is-untied",
    unrolled && "is-unrolled",
    inked && "is-inked",
    phase === "leaving" && "is-leaving",
    reduced && "is-reduced",
  ]
    .filter(Boolean)
    .join(" ");

  // "Subhadip & Sneha" is written as two names with the ampersand between,
  // the way a printed card sets it, rather than left to wrap wherever it falls.
  const pair = splitCouple(coupleNames);

  let line = 0;
  const ink = (extra = "") => ({ className: `ink-line ${extra}`.trim(), style: { ["--i" as any]: line++ } });

  return (
    <div ref={rootRef} tabIndex={-1} className={cls} role="dialog" aria-modal="true" aria-label="Your invitation">
      <button type="button" className="scroll-gate-skip" onClick={skip}>
        Skip
      </button>

      <div className="scroll">
        <div className="scroll-paper-clip">
          <div className="scroll-paper">
            <div className="scroll-ink" aria-hidden={!inked}>
              <p {...ink("ink-eyebrow")}>Together with their families</p>
              <p {...ink("ink-names")}>
                {pair ? (
                  <>
                    <span className="ink-name">{pair[0]}</span>
                    <span className="ink-amp">&amp;</span>
                    <span className="ink-name">{pair[1]}</span>
                  </>
                ) : (
                  coupleNames
                )}
              </p>
              <span {...ink("ink-rule-wrap")}>
                <InkRule className="ink-rule" />
              </span>
              <p {...ink("ink-request")}>request the pleasure of your company at their wedding</p>
              {dateLine && <p {...ink("ink-date")}>{dateLine}</p>}
              {guestName && (
                <p {...ink("ink-guest")}>
                  <span className="ink-guest-label">for</span>
                  {guestName}
                </p>
              )}
              <span {...ink("ink-enter-wrap")}>
                <button
                  type="button"
                  className="scroll-enter"
                  onClick={enter}
                  tabIndex={inked ? 0 : -1}
                >
                  Open invitation
                </button>
              </span>
            </div>
          </div>
        </div>

        <div className="scroll-roller scroll-roller--top" aria-hidden>
          <span className="scroll-knob scroll-knob--l" />
          <span className="scroll-knob scroll-knob--r" />
        </div>
        <div className="scroll-roller scroll-roller--bottom" aria-hidden>
          <span className="scroll-knob scroll-knob--l" />
          <span className="scroll-knob scroll-knob--r" />
        </div>

        <div className="scroll-monogram" aria-hidden>
          {monogramFor(coupleNames)}
        </div>
        <div className="scroll-tie" aria-hidden>
          <span className="scroll-thread" />
          <span className="scroll-knot" />
          <span className="scroll-tassel" />
        </div>

        {!untied && (
          <button
            type="button"
            className="scroll-tap"
            onClick={unroll}
            aria-label="Unroll your invitation"
          />
        )}
      </div>

      <p className="scroll-gate-hint" aria-hidden={untied}>
        Tap the scroll to unroll your invitation
      </p>
    </div>
  );
}
