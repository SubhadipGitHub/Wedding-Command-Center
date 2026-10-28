"use client";

import React, { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { prefersReducedMotion } from "./invitation";

// One question of the reply at a time. The whole form on one screen was the
// longest thing on the page — a guest's grandmother had to scroll past a
// ceremony carousel, two rows of chips and a room block to find Send — so
// the reply is now a few short steps with a progress line, and Back always
// keeps what they've chosen.
//
// Purely the frame: RsvpForm owns the answers, decides which steps apply and
// what each one holds.
export default function ReplyStep({
  index,
  total,
  title,
  hint,
  children,
  onBack,
  last,
  hideNext,
  nextDisabled,
  saving,
  submitLabel,
  footer,
}: {
  /** Zero-based. */
  index: number;
  total: number;
  title: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  /** Null on the first step. */
  onBack: (() => void) | null;
  /**
   * The last step sends; every other one goes on. Both are the form's own
   * submit, so Enter in a field does the same as the button — the form's
   * onSubmit tells the two apart.
   */
  last: boolean;
  /** For a question whose answers move on by themselves — the first one. */
  hideNext?: boolean;
  nextDisabled?: boolean;
  saving: boolean;
  submitLabel: string;
  /** Under the buttons: "Back without changing anything" while editing. */
  footer?: React.ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const first = useRef(true);

  // A new step takes focus to its own question, so a screen reader announces
  // it and the next Tab starts inside it. Not on first render: landing on the
  // page must not drag the guest down to the form.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const h = headingRef.current;
    if (!h) return;
    h.focus({ preventScroll: true });
    h.closest("form")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }, [index]);

  const pct = Math.round(((index + 1) / total) * 100);

  return (
    // The whole step, not just its buttons, keeps the phone's bottom bar away:
    // while any of the form is on screen, the form is the thing to press.
    <div className="reply-step" data-actionbar-hide>
      <div className="reply-step-progress">
        <span>
          Step {index + 1} of {total}
        </span>
        <span className="reply-step-bar" aria-hidden>
          <span style={{ width: `${pct}%` }} />
        </span>
      </div>
      <h2 className="reply-step-title" ref={headingRef} tabIndex={-1}>
        {title}
      </h2>
      {hint && <p className="reply-step-hint">{hint}</p>}

      <div key={index} className="reply-step-body fade-in">
        {children}
      </div>

      {!(hideNext && !onBack) && (
      <div className="reply-step-actions">
        {onBack && (
          <button type="button" className="reply-step-back btn-anim" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden /> Back
          </button>
        )}
        {last ? (
          <button type="submit" className="reply-step-next btn-anim" disabled={saving || nextDisabled}>
            {saving ? <Loader2 size={16} className="spin" /> : <CheckCircle2 size={16} />}
            {saving ? "Sending…" : submitLabel}
          </button>
        ) : hideNext ? null : (
          <button type="submit" className="reply-step-next btn-anim" disabled={nextDisabled}>
            Next <ArrowRight size={16} aria-hidden />
          </button>
        )}
      </div>
      )}
      {footer}
    </div>
  );
}
