"use client";

import React, { useEffect, useRef, useState } from "react";
import { InkRule } from "./Parchment";
import { monogramFor, prefersReducedMotion, splitCouple } from "./invitation";
import { ArtImage, artVars, hasArt } from "./InviteArt";
import { AlpanaCorner, AlpanaMandala, Diya, Prajapati, ToranPattern } from "./Ornaments";
import Petals from "./Petals";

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
// The scroll itself is CSS: the paper's colour, foxing and grain, the rollers
// and their turning, the thread. It arrives with the page and takes its
// colours from the theme. Around it is a Bengali wedding room: a marigold
// toran strung across the top, an alpana turning in the lamplight behind and
// another drawn on the floor (it draws itself outward as the scroll opens),
// diyas lit one by one along the floor, and marigold petals thrown as the
// paper opens. On the paper, a laal-paar border runs down each edge like a
// sari's, and alpana corners are inked in with the words. The painted
// Prajapati sealing the roll beats its wings and flies off as the thread
// falls; banana plants stand either side, and once the scroll is open the
// groom and bride step in beside it. Each of those uses its painted piece when
// there is one, and the hand-drawn SVG — or nothing — when there isn't.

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
  pending = false,
  slow = false,
}: {
  coupleNames: string;
  dateLine: string | null;
  guestName: string | null;
  /** Called inside the unrolling tap — start the music here. */
  onUnroll?: () => void;
  /** The scroll has lifted away; unmount it. */
  onDone: () => void;
  /**
   * The invitation is still loading: the room and the rolled scroll show (it
   * is the page's first paint), but it can't be unrolled until there is
   * something written on it.
   */
  pending?: boolean;
  /** Still pending, long enough to say the connection looks slow. */
  slow?: boolean;
}) {
  // Someone who asked for less motion gets the scroll already open, with no
  // roller travel — and "Open invitation" becomes the gesture for the music.
  // Decided after mount: the scroll is server-rendered as the page's first
  // paint, and the server can't know.
  const [reduced, setReduced] = useState(false);
  const [phase, setPhase] = useState<Phase>("closed");
  useEffect(() => {
    if (prefersReducedMotion()) {
      setReduced(true);
      setPhase("open");
    }
  }, []);
  // The diyas are lit one by one once the room has been seen dark.
  const [lit, setLit] = useState(false);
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

  // Two frames, so the unlit room is painted before the flames' transition
  // starts.
  useEffect(() => {
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setLit(true));
    });
    return () => cancelAnimationFrame(raf);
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
    if (phase !== "closed" || pending) return;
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

  // While the invitation loads the scroll stays rolled, even for someone who
  // gets it already open: there is nothing written on it yet.
  const shown: Phase = pending ? "closed" : phase;
  const untied = shown !== "closed";
  const unrolled = shown === "unroll" || shown === "open" || shown === "leaving";
  const inked = shown === "open" || shown === "leaving";

  const cls = [
    "scroll-gate",
    lit && "is-lit",
    pending && "is-pending",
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

  const paintedMandala = hasArt("mask-alpana-mandala");
  const paintedToran = hasArt("obj-toran");
  const paintedDiya = hasArt("obj-diya");
  const maskCorner = hasArt("mask-alpana-corner");

  return (
    // The art properties are set here as well as on the page's room, because
    // the deck's Invitation tab previews this scroll on its own.
    <div
      ref={rootRef}
      tabIndex={-1}
      className={cls}
      style={artVars()}
      role="dialog"
      aria-modal="true"
      aria-label="Your invitation"
      aria-busy={pending}
    >
      {paintedMandala ? (
        <span className="scroll-gate-mandala is-painted" aria-hidden />
      ) : (
        <AlpanaMandala className="scroll-gate-mandala" />
      )}
      <div className="scroll-gate-floor" aria-hidden>
        {paintedMandala ? <span className="scroll-gate-floor-art is-painted" /> : <AlpanaMandala className="scroll-gate-floor-art" />}
      </div>
      <div className="scroll-gate-diyas" aria-hidden>
        <Diya painted={paintedDiya} />
        <Diya painted={paintedDiya} />
        <Diya painted={paintedDiya} />
        <Diya painted={paintedDiya} />
      </div>
      {/* Banana plants either side, as at the corners of a wedding canopy;
          and the couple, who step in beside the scroll once it is open. */}
      {hasArt("obj-kola-gachh") && (
        <>
          <span className="scroll-gate-plant scroll-gate-plant--l" aria-hidden />
          <span className="scroll-gate-plant scroll-gate-plant--r" aria-hidden />
        </>
      )}
      {hasArt("obj-groom") && hasArt("obj-bride") && (
        <>
          <span className="scroll-gate-figure scroll-gate-figure--groom" aria-hidden />
          <span className="scroll-gate-figure scroll-gate-figure--bride" aria-hidden />
        </>
      )}
      <div className={`scroll-gate-toran${paintedToran ? " is-painted" : ""}`} aria-hidden>
        {!paintedToran && <ToranPattern className="scroll-gate-toran-svg" />}
      </div>
      {/* Thrown as the paper opens, once — not a loop. */}
      {unrolled && !reduced && <Petals burst heads={hasArt("obj-marigold")} />}

      <button type="button" className="scroll-gate-skip" onClick={skip}>
        Skip
      </button>

      <div className="scroll">
        <div className="scroll-paper-clip">
          <div className={`scroll-paper${hasArt("tex-pat-paper") ? " has-paper" : ""}`}>
            {(["l", "r"] as const).map((s) => (
              <span
                key={s}
                className={`scroll-paar scroll-paar--${s}${hasArt("mask-laal-paar") ? " has-motif" : ""}`}
                aria-hidden
              />
            ))}
            {(["tl", "tr", "bl", "br"] as const).map((c) => (
              <span key={c} className={`scroll-corner scroll-corner--${c}`} aria-hidden>
                {maskCorner ? <span className="scroll-corner-mask" /> : <AlpanaCorner className="scroll-corner-svg" />}
              </span>
            ))}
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

        {hasArt("obj-prajapati-wing") ? (
          // Two painted wings about a drawn body, so they can beat: now and
          // then while it waits, and fast as it takes off when the thread falls.
          <div className="scroll-seal is-winged" aria-hidden>
            <span className="seal-wing seal-wing--l" />
            <span className="seal-wing seal-wing--r" />
            <svg className="seal-body" viewBox="0 0 12 40">
              <path d="M6 9 Q3 2 1 1 M6 9 Q9 2 11 1" fill="none" stroke="var(--parchment-ink)" strokeWidth="0.9" strokeLinecap="round" />
              <circle cx="1" cy="1" r="1" fill="var(--color-gold-leaf)" />
              <circle cx="11" cy="1" r="1" fill="var(--color-gold-leaf)" />
              <circle cx="6" cy="10.5" r="2.4" fill="var(--parchment-ink)" />
              <ellipse cx="6" cy="24" rx="2.3" ry="11" fill="var(--parchment-ink)" />
            </svg>
          </div>
        ) : (
          <div className="scroll-seal" aria-hidden>
            <ArtImage name="obj-prajapati" sizes="80px" priority fallback={<Prajapati size={54} />} />
          </div>
        )}
        <div className="scroll-monogram" aria-hidden>
          {pending ? null : monogramFor(coupleNames)}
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
            disabled={pending}
            aria-label="Unroll your invitation"
          />
        )}
      </div>

      <p className="scroll-gate-hint" aria-hidden={untied} aria-live="polite">
        {!pending
          ? "Tap the scroll to unroll your invitation"
          : slow
            ? "Still loading — your connection looks slow. Hang on."
            : "Preparing your invitation…"}
      </p>
    </div>
  );
}
