"use client";

import React, { useMemo, useState } from "react";
import { ArrowRight, Check, Loader2, PartyPopper, RotateCcw, X } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import Confetti from "./Confetti";
import { InkRule } from "./Parchment";
import type { QuizRow } from "./invitation";
import { ArtImage } from "./InviteArt";
import { AlpanaCorner } from "./Ornaments";

// The fun bit: the couple's own questions, one at a time.
//
// Trivia ("Where did we first meet?") has a right answer and says whether the
// guest got it; a poll ("Who cries first?") doesn't. Either way, once a guest
// picks, they see how everyone else answered — as percentages, never names.
// The server holds the right answer and the counts back until this guest has
// answered, and an answer is final, so the reveal is a reveal.

function pct(n: number, total: number) {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}

export default function Quiz({ token, initial }: { token: string; initial: QuizRow[] }) {
  const [rows, setRows] = useState<QuizRow[]>(initial);
  const firstOpen = useMemo(() => {
    const i = initial.findIndex((q) => q.my_choice === null);
    return i >= 0 ? i : initial.length; // all answered → the summary
  }, [initial]);
  const [view, setView] = useState<number>(firstOpen);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);

  if (rows.length === 0) return null;

  const trivia = rows.filter((q) => q.kind === "trivia");
  const answeredTrivia = trivia.filter((q) => q.my_choice !== null);
  const right = answeredTrivia.filter((q) => q.my_choice === q.correct_index).length;
  const done = rows.every((q) => q.my_choice !== null);

  async function answer(q: QuizRow, choice: number) {
    if (q.my_choice !== null || saving !== null) return;
    setSaving(choice);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rsvp_quiz_answer", {
      p_token: token,
      p_question: q.question_id,
      p_choice: choice,
    });
    setSaving(null);
    const updated: QuizRow | undefined = Array.isArray(data) ? data[0] : data;
    if (rpcError || !updated) {
      setError("We couldn't save that answer. Please try again.");
      return;
    }
    setRows((prev) => prev.map((r) => (r.question_id === q.question_id ? updated : r)));
  }

  function next() {
    // Looking back over a finished quiz just walks forward through it.
    if (done) {
      const t = view + 1;
      setView(t);
      if (t === rows.length) setBurst((b) => b + 1);
      return;
    }
    const after = rows.findIndex((q, i) => i > view && q.my_choice === null);
    const before = rows.findIndex((q) => q.my_choice === null);
    const target = after >= 0 ? after : before >= 0 ? before : rows.length;
    setView(target);
    if (target === rows.length) setBurst((b) => b + 1);
  }

  const q = view < rows.length ? rows[view] : null;
  const revealed = !!q && q.my_choice !== null;
  const total = q?.counts?.reduce((a, b) => a + b, 0) ?? 0;

  return (
    <section className="invite-section reveal" aria-labelledby="quiz-title">
      <InkRule />
      <div className="invite-eyebrow">Before the big day</div>
      <h2 id="quiz-title" className="invite-section-title">
        How well do you know us?
      </h2>

      <div className="quiz-card">
        <AlpanaCorner className="quiz-alpana" />
        <Confetti fire={burst} />

        {q ? (
          <div key={q.question_id} className="quiz-question fade-in">
            <div className="quiz-meta">
              <span className={`quiz-kind is-${q.kind}`}>{q.kind === "trivia" ? "Trivia" : "Your prediction"}</span>
              <span className="quiz-progress">
                {view + 1} / {rows.length}
              </span>
            </div>
            <h3 className="quiz-prompt">{q.prompt}</h3>

            <div className="quiz-options" role="group" aria-label="Answers">
              {q.options.map((opt, i) => {
                const mine = q.my_choice === i;
                const correct = revealed && q.kind === "trivia" && q.correct_index === i;
                const wrongPick = revealed && q.kind === "trivia" && mine && !correct;
                const share = revealed ? pct(q.counts?.[i] ?? 0, total) : 0;
                return (
                  <button
                    key={i}
                    type="button"
                    className={[
                      "quiz-option",
                      revealed && "is-revealed",
                      mine && "is-mine",
                      correct && "is-correct",
                      wrongPick && "is-wrong",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => answer(q, i)}
                    disabled={revealed || saving !== null}
                    aria-pressed={mine}
                  >
                    {revealed && <span className="quiz-bar" style={{ width: `${share}%` }} aria-hidden />}
                    <span className="quiz-option-text">
                      {saving === i ? <Loader2 size={14} className="spin" /> : null}
                      {opt}
                    </span>
                    {revealed && (
                      <span className="quiz-option-stat">
                        {correct && <Check size={14} aria-label="Right answer" />}
                        {wrongPick && <X size={14} aria-label="Your answer" />}
                        {share}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {error && (
              <p role="alert" className="quiz-error">
                {error}
              </p>
            )}

            {revealed && (
              <div className="quiz-after fade-in" role="status">
                <span>
                  {q.kind === "trivia"
                    ? q.my_choice === q.correct_index
                      ? "Spot on!"
                      : `Not quite — it's “${q.options[q.correct_index ?? 0]}”.`
                    : `${total} ${total === 1 ? "guest has" : "guests have"} answered so far.`}
                </span>
                <button type="button" className="quiz-next btn-anim" onClick={next}>
                  {done && view === rows.length - 1 ? "See how you did" : done ? "Next" : "Next question"} <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="quiz-summary fade-in" role="status">
            {/* The Kalighat cat with its prawn, looking pleased with itself;
                the party popper until it is painted. */}
            <ArtImage
              name="obj-kalighat-cat"
              className="quiz-cat"
              sizes="120px"
              fallback={<PartyPopper size={28} className="quiz-summary-icon" aria-hidden />}
            />
            {trivia.length > 0 ? (
              <>
                <div className="quiz-score">
                  {right} <span>of</span> {trivia.length}
                </div>
                <p>
                  {right === trivia.length
                    ? "Every one right — you clearly know us best."
                    : right >= trivia.length / 2
                      ? "Not bad at all. We'll fill you in on the rest at the wedding."
                      : "Plenty to catch up on — come and ask us in person!"}
                </p>
              </>
            ) : (
              <p>Thanks for playing — we'll see who called it right on the day.</p>
            )}
            <button type="button" className="quiz-next btn-anim" onClick={() => setView(0)}>
              <RotateCcw size={14} /> Look back at the answers
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
