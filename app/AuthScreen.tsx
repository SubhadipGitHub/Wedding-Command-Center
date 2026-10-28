"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  BedDouble,
  Car,
  CheckCircle2,
  Clock3,
  HeartHandshake,
  KeyRound,
  Loader2,
  Mail,
  Users,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import ThemeToggle from "./ThemeToggle";
import PasswordField from "./PasswordField";
import { describeWeakPassword, rememberWeakPassword, weakPasswordReasons } from "../lib/passwordPolicy";
import { MIN_AGE, readAgeAck, writeAgeAck } from "../lib/ageGate";

// Two ways in, both landing on the same Supabase session:
//
//   Google        one tap, no password to remember, and it creates the account
//                 on first use. Needs the Google provider switched on in the
//                 Supabase dashboard (Authentication → Providers) with this
//                 app's origin in the redirect allowlist.
//   Email +       the ordinary account, for anyone who already has one.
//   password      "Forgot your password?" is how they set a new one.
//
// There is deliberately no sign-up form and no emailed sign-in link here.
// An account arrives through Google, and an event arrives by being shared to
// the address behind it — Supabase keys the account on that same address, so
// which route someone took stops mattering the moment they are in.
//
// Which makes "Continue with Google" the one place an account is *created*,
// and therefore the one place the age declaration sits (lib/ageGate.ts). It is
// asked once per browser and remembered, so it is a first-visit checkbox
// rather than a toll on every sign-in. Password sign-in is not gated: it
// cannot create an account, so there is nobody new behind it to ask.

type Mode = "signin" | "reset";

// Enough to tell "could be an address" from "is still being typed". The
// server is the real judge; this only decides when the field turns green.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function redirectOrigin() {
  return typeof window !== "undefined" ? window.location.origin : undefined;
}

export default function AuthScreen({ signedOutReason }: { signedOutReason?: string | null }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<null | "google" | "password" | "reset">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Set only once the server has actually refused the pair, so a field turns
  // red for a wrong password rather than for a half-typed one.
  const [refused, setRefused] = useState(false);
  // Whether this browser has declared its age before. Starts false on both the
  // server and the first client render — reading storage during render is the
  // hydration mismatch lib/sticky.ts documents — and the effect below corrects
  // it a frame later, before anyone has had time to click anything.
  const [ageAcked, setAgeAcked] = useState(false);
  // The checkbox itself, for a browser that has not declared yet.
  const [ageChecked, setAgeChecked] = useState(false);

  useEffect(() => {
    if (readAgeAck()) setAgeAcked(true);
  }, []);

  // Anyone who already declared on this browser is through; everyone else has
  // to tick the box first.
  const mayCreateAccount = ageAcked || ageChecked;

  function reset(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setRefused(false);
  }

  function editEmail(v: string) {
    setEmail(v);
    setRefused(false);
  }

  function editPassword(v: string) {
    setPassword(v);
    setRefused(false);
  }

  async function signInWithGoogle() {
    setError(null);
    setNotice(null);
    // The button is disabled without this, so reaching here means something
    // drove the handler directly. Refuse rather than trust the disabled attr.
    if (!mayCreateAccount) {
      setError(`Please confirm you are ${MIN_AGE} or older before continuing.`);
      return;
    }
    // Recorded before the redirect, not after: on success the browser leaves
    // this page and never comes back to run the line that would have saved it.
    if (!ageAcked) {
      writeAgeAck();
      setAgeAcked(true);
    }
    setBusy("google");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: redirectOrigin(),
        queryParams: { prompt: "select_account" },
      },
    });
    // On success the browser navigates away, so this only runs on failure.
    if (error) {
      setBusy(null);
      setError(
        error.message.toLowerCase().includes("provider")
          ? "Google sign-in isn't switched on for this project yet. Use your email and password below, or ask the owner to enable it."
          : error.message
      );
    }
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setRefused(false);
    setBusy("password");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      // A password that no longer meets the project's rules still signs in —
      // Supabase reports it alongside the session rather than refusing. This
      // screen is about to unmount, so the nudge is left for the app to raise.
      if (data.weakPassword?.reasons?.length) rememberWeakPassword(data.weakPassword.reasons);
    } catch (err: any) {
      // The server has the last word on password strength, and it explains
      // itself better than "weak password" does.
      const weak = weakPasswordReasons(err);
      if (weak) {
        setError(describeWeakPassword(weak));
        return;
      }
      const raw = err?.message || String(err);
      if (raw.toLowerCase().includes("invalid login credentials")) {
        setRefused(true);
        setError(
          "That email and password don't match. If you've only ever signed in with Google, use the button above — or set a password with “Forgot your password?”."
        );
        return;
      }
      setError(raw);
    } finally {
      setBusy(null);
    }
  }

  async function sendPasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("reset");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${redirectOrigin()}/reset-password`,
    });
    setBusy(null);
    if (error) setError(error.message);
    else setNotice(`Check ${email.trim()} for a link to set a new password.`);
  }

  const resetting = mode === "reset";
  const emailState = refused ? "error" : EMAIL_RE.test(email.trim()) ? "ok" : undefined;

  return (
    <div className="auth-stage deck-scope">
      <div className="auth-sky" aria-hidden="true">
        <span className="auth-orb auth-orb-1" />
        <span className="auth-orb auth-orb-2" />
        <span className="auth-orb auth-orb-3" />
        <span className="auth-orb auth-orb-4" />
      </div>

      <div className="auth-shell scale-in">
        <div className="auth-panel">
          <div className="auth-theme">
            <ThemeToggle compact />
          </div>

          <div className="auth-brand auth-rise">
            <span className="auth-brand-mark">
              <HeartHandshake size={18} />
            </span>
            Wedding Command Deck
          </div>

          <h1 className="auth-title auth-rise" style={{ "--rise-delay": "60ms" } as React.CSSProperties}>
            {resetting ? "Reset password" : "Sign in"}
          </h1>
          <p className="auth-sub auth-rise" style={{ "--rise-delay": "100ms" } as React.CSSProperties}>
            {resetting
              ? "We'll email you a link to set a new one."
              : "Welcome back. Open your wedding, or one that's been shared with you."}
          </p>

          {signedOutReason && (
            <div role="status" className="auth-notice fade-slide-down">
              <Clock3 size={15} style={{ marginTop: 1, flexShrink: 0 }} />
              <span>{signedOutReason}</span>
            </div>
          )}

          {!resetting && !ageAcked && (
            <label
              className="auth-rise"
              style={{
                "--rise-delay": "120ms",
                display: "flex",
                alignItems: "flex-start",
                gap: 9,
                margin: "0 0 12px",
                fontSize: 13,
                lineHeight: 1.5,
                color: "var(--color-text-muted)",
                cursor: "pointer",
              } as React.CSSProperties}
            >
              <input
                type="checkbox"
                checked={ageChecked}
                onChange={(e) => setAgeChecked(e.target.checked)}
                style={{ marginTop: 2, flexShrink: 0 }}
              />
              <span>
                I confirm I am {MIN_AGE} or older. This deck is for the people organising a wedding —
                guests and drivers do not need an account.
              </span>
            </label>
          )}

          {!resetting && (
            <>
              <button
                type="button"
                className="auth-btn-alt btn-anim auth-rise"
                style={{ "--rise-delay": "140ms" } as React.CSSProperties}
                onClick={signInWithGoogle}
                disabled={busy !== null || !mayCreateAccount}
                aria-describedby={mayCreateAccount ? undefined : "age-gate-hint"}
              >
                {busy === "google" ? <Loader2 size={16} className="spin" /> : <GoogleMark />}
                Continue with Google
              </button>
              {!mayCreateAccount && (
                <p
                  id="age-gate-hint"
                  style={{ fontSize: 12.5, color: "var(--color-text-faint)", margin: "8px 0 0", lineHeight: 1.5 }}
                >
                  Tick the box above to continue with Google — it is what creates the account.
                </p>
              )}
              <div className="auth-or auth-rise" style={{ "--rise-delay": "180ms" } as React.CSSProperties}>
                or
              </div>
            </>
          )}

          <form className="auth-form" onSubmit={resetting ? sendPasswordReset : submitPassword}>
            <label
              className="auth-field auth-rise"
              data-state={emailState}
              style={{ "--rise-delay": "220ms" } as React.CSSProperties}
            >
              <span className="auth-label">
                <Mail size={13} /> Email
              </span>
              <span className="auth-input-wrap">
                <input
                  className="auth-input"
                  type="email"
                  required
                  autoComplete="email"
                  // An address is not prose: the red squiggle under every one of
                  // them is noise, and on a phone autocapitalise turns "s" into "S".
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="you@email.com"
                  value={email}
                  onChange={(e) => editEmail(e.target.value)}
                />
                {emailState === "ok" && <CheckCircle2 className="auth-field-mark" size={15} aria-hidden="true" />}
                {emailState === "error" && <AlertCircle className="auth-field-mark" size={15} aria-hidden="true" />}
              </span>
            </label>

            {!resetting && (
              <div
                className="auth-field auth-rise"
                data-state={refused ? "error" : undefined}
                style={{ "--rise-delay": "260ms" } as React.CSSProperties}
              >
                {/* Signing in is not the moment to grade someone's existing
                    password, so the checklist stays off here. */}
                <PasswordField
                  label="Password"
                  className="auth-input"
                  value={password}
                  onChange={editPassword}
                  showRules={false}
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
              </div>
            )}

            <button
              className="auth-btn btn-anim auth-rise"
              style={{ "--rise-delay": "300ms" } as React.CSSProperties}
              type="submit"
              disabled={busy !== null}
            >
              {busy === "password" || busy === "reset" ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />}
              {resetting ? "Email me a reset link" : "Sign in"}
            </button>
          </form>

          <div
            className="auth-rise"
            style={{ "--rise-delay": "340ms", marginTop: 12 } as React.CSSProperties}
          >
            {resetting ? (
              <button type="button" className="auth-link" onClick={() => reset("signin")}>
                ← Back to sign in
              </button>
            ) : (
              <button type="button" className="auth-link auth-link-muted" onClick={() => reset("reset")}>
                Forgot your password?
              </button>
            )}
          </div>

          {notice && (
            <div className="auth-message" style={{ color: "var(--color-success-fg)" }}>
              <CheckCircle2 size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {notice}
            </div>
          )}
          {error && (
            <div role="alert" className="auth-message" style={{ color: "var(--color-danger-fg)" }}>
              <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {error}
            </div>
          )}

          {!resetting && (
            <p className="auth-foot auth-rise" style={{ "--rise-delay": "380ms" } as React.CSSProperties}>
              First time here? Continue with Google — it makes your account as you go. An event someone has shared with
              you is waiting the moment you sign in with that address.
            </p>
          )}
        </div>

        <aside className="auth-art">
          <div className="auth-art-copy">
            <h2>Everything the wedding needs, on one deck.</h2>
            <p>Rooms, guests, vendors and cabs — kept in one place and shared with whoever is helping.</p>
          </div>

          <div className="auth-art-scene" aria-hidden="true">
            <InvitationScene />
          </div>

          <ul className="auth-art-list">
            <li>
              <BedDouble size={15} /> Every room, and who is in it
            </li>
            <li>
              <Users size={15} /> Who has replied, and who hasn&apos;t
            </li>
            <li>
              <Car size={15} /> Cabs from the airport, dispatched for you
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

// The card on the gradient panel: an invitation, two rings and some confetti.
// Drawn here rather than fetched — it is the only image on the first screen
// anyone sees, and an inline SVG costs no request and scales to any panel.
function InvitationScene() {
  return (
    <svg viewBox="0 0 240 200" fill="none" aria-hidden="true">
      <circle cx="120" cy="96" r="76" fill="rgba(255,250,247,0.10)" />
      <circle cx="120" cy="96" r="54" fill="rgba(255,250,247,0.08)" />

      <g transform="rotate(-6 120 100)">
        <rect x="74" y="40" width="92" height="120" rx="13" fill="rgba(255,250,247,0.96)" />
        <rect x="80" y="46" width="80" height="108" rx="9" fill="none" stroke="rgba(168,29,46,0.22)" />
        {/* the seal */}
        <path
          d="M120 88c-8.4-5.6-15-10.6-15-17a7.6 7.6 0 0 1 15-3.4A7.6 7.6 0 0 1 135 71c0 6.4-6.6 11.4-15 17z"
          fill="#c2410c"
        />
        {/* what's written on it */}
        <rect x="94" y="100" width="52" height="5" rx="2.5" fill="rgba(168,29,46,0.30)" />
        <rect x="102" y="112" width="36" height="4" rx="2" fill="rgba(168,29,46,0.18)" />
        <rect x="98" y="122" width="44" height="4" rx="2" fill="rgba(168,29,46,0.18)" />
        <rect x="104" y="136" width="32" height="12" rx="6" fill="rgba(232,183,58,0.55)" />
      </g>

      {/* the rings */}
      <circle cx="158" cy="150" r="15" stroke="#e8b73a" strokeWidth="4" />
      <circle cx="176" cy="156" r="13" stroke="rgba(232,183,58,0.75)" strokeWidth="3.5" />

      {/* confetti */}
      <g fill="rgba(255,250,247,0.9)">
        <path className="auth-spark" d="M46 52 48 58 54 60 48 62 46 68 44 62 38 60 44 58Z" />
        <path className="auth-spark auth-spark-2" d="M196 44 198 50 204 52 198 54 196 60 194 54 188 52 194 50Z" />
        <circle className="auth-spark auth-spark-3" cx="54" cy="128" r="4" />
        <circle className="auth-spark auth-spark-4" cx="186" cy="102" r="3" />
        <circle className="auth-spark auth-spark-2" cx="70" cy="22" r="2.5" />
      </g>
    </svg>
  );
}

// Google's mark, inline so the page pulls nothing from a third-party host.
function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.7 30.2.5 24 .5 14.6.5 6.5 5.9 2.6 13.7l7.8 6.1C12.3 13.7 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.4 28.2c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-7.8-6.1C.9 16.3 0 20 0 23.7s.9 7.4 2.6 10.6l7.8-6.1z" />
      <path fill="#34A853" d="M24 47.5c6.2 0 11.5-2 15.4-5.6l-7.5-5.8c-2.1 1.4-4.8 2.2-7.9 2.2-6.4 0-11.7-4.2-13.6-9.9l-7.8 6.1C6.5 42.1 14.6 47.5 24 47.5z" />
    </svg>
  );
}
