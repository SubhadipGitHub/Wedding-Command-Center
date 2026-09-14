"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  HeartHandshake,
  KeyRound,
  Loader2,
  Mail,
  Sparkles,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../lib/ui";
import ThemeToggle from "./ThemeToggle";
import PasswordField from "./PasswordField";
import {
  MIN_PASSWORD_LENGTH,
  describeWeakPassword,
  rememberWeakPassword,
  weakPasswordReasons,
} from "../lib/passwordPolicy";

// Three ways in, all landing on the same Supabase session:
//
//   Google        one tap, no password to remember. Needs the Google provider
//                 switched on in the Supabase dashboard (Authentication →
//                 Providers) with this app's origin in the redirect allowlist.
//   Email +       the ordinary account. Sign up sends a confirmation mail if
//   password      the project has email confirmation on; sign-in is immediate.
//   Magic link    kept because it is how everyone got in before passwords
//                 existed — nobody is locked out by this change.
//
// Which one someone used doesn't matter afterwards: an event is shared to an
// email address, and Supabase keys the account on that same address.

type Mode = "signin" | "signup" | "reset";

function redirectOrigin() {
  return typeof window !== "undefined" ? window.location.origin : undefined;
}

export default function AuthScreen({ signedOutReason }: { signedOutReason?: string | null }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordOk, setPasswordOk] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<null | "google" | "password" | "magic" | "reset">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function reset(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function signInWithGoogle() {
    setError(null);
    setNotice(null);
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
    setBusy("password");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: redirectOrigin(),
            data: { display_name: name.trim() || null },
          },
        });
        if (error) throw error;
        // With email confirmation on, Supabase returns a user but no session.
        if (!data.session) {
          setNotice(`Account created. Check ${email.trim()} for the confirmation link, then sign in.`);
          setMode("signin");
          setPassword("");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        // A password that no longer meets the project's rules still signs in —
        // Supabase reports it alongside the session rather than refusing. This
        // screen is about to unmount, so the nudge is left for the app to raise.
        if (data.weakPassword?.reasons?.length) rememberWeakPassword(data.weakPassword.reasons);
      }
    } catch (err: any) {
      // The server has the last word on password strength, and it explains
      // itself better than "weak password" does.
      const weak = weakPasswordReasons(err);
      if (weak) {
        setError(describeWeakPassword(weak));
        return;
      }
      const raw = err?.message || String(err);
      setError(
        raw.toLowerCase().includes("invalid login credentials")
          ? "That email and password don't match. If you've only ever used a sign-in link, set a password with “Forgot your password?”."
          : raw
      );
    } finally {
      setBusy(null);
    }
  }

  async function sendMagicLink() {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address first");
      return;
    }
    setBusy("magic");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectOrigin() },
    });
    setBusy(null);
    if (error) setError(error.message);
    else setNotice(`Check ${email.trim()} for a sign-in link.`);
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

  const tab: React.CSSProperties = {
    flex: 1,
    padding: "7px 10px",
    borderRadius: "var(--radius-sm)",
    border: "none",
    background: "transparent",
    color: "var(--color-text-muted)",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  };
  const tabActive: React.CSSProperties = {
    ...tab,
    background: "var(--color-surface)",
    color: "var(--color-text)",
    boxShadow: "var(--shadow-sm)",
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--color-bg)", padding: 20 }}>
      <div className="scale-in" style={{ ...card, width: 380, maxWidth: "100%", position: "relative" }}>
        <div style={{ position: "absolute", top: 12, right: 12 }}>
          <ThemeToggle compact />
        </div>
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "var(--color-accent-light)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 14px",
            }}
          >
            <HeartHandshake size={26} color="var(--color-primary)" />
          </div>
          <h1 style={{ fontSize: 21, marginTop: 0, marginBottom: 6 }}>Wedding Command Deck</h1>
          <p style={{ color: "var(--color-text-muted)", fontSize: 13.5, marginTop: 0 }}>
            {mode === "reset"
              ? "We'll email you a link to set a new password."
              : mode === "signup"
                ? "Create an account, then start your event or open one you've been invited to."
                : "Sign in to your wedding, or to one that's been shared with you."}
          </p>
        </div>

        {signedOutReason && (
          <div
            role="status"
            className="fade-slide-down"
            style={{
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
              background: "var(--color-warning-bg)",
              color: "var(--color-warning-fg)",
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              fontSize: 13,
              lineHeight: 1.5,
              margin: "16px 0 0",
              // The sign-in options follow immediately; without this the notice
              // butts straight into the Google button.
              marginBottom: 16,
            }}
          >
            <Clock3 size={15} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>{signedOutReason}</span>
          </div>
        )}

        {mode !== "reset" && (
          <>
            <button
              type="button"
              className="btn-anim"
              onClick={signInWithGoogle}
              disabled={busy !== null}
              style={{
                ...btnGhost,
                width: "100%",
                justifyContent: "center",
                color: "var(--color-text)",
                borderColor: "var(--color-border)",
                padding: "10px 14px",
              }}
            >
              {busy === "google" ? <Loader2 size={16} className="spin" /> : <GoogleMark />}
              Continue with Google
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0 14px" }}>
              <span style={{ height: 1, background: "var(--color-border)", flex: 1 }} />
              <span style={{ fontSize: 11.5, color: "var(--color-text-faint)", textTransform: "uppercase", letterSpacing: 0.5 }}>or</span>
              <span style={{ height: 1, background: "var(--color-border)", flex: 1 }} />
            </div>

            <div style={{ display: "flex", gap: 4, background: "var(--color-surface-alt)", border: "1px solid var(--color-border)", padding: 4, borderRadius: "var(--radius-sm)", marginBottom: 14 }}>
              <button type="button" style={mode === "signin" ? tabActive : tab} onClick={() => reset("signin")}>
                Sign in
              </button>
              <button type="button" style={mode === "signup" ? tabActive : tab} onClick={() => reset("signup")}>
                Create account
              </button>
            </div>
          </>
        )}

        <form
          onSubmit={mode === "reset" ? sendPasswordReset : submitPassword}
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          {mode === "signup" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Your name</span>
              <input
                style={input}
                autoComplete="name"
                placeholder="e.g. Subhadip Dutta"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}

          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <span style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
              <Mail size={13} /> Email
            </span>
            <input
              style={input}
              type="email"
              required
              autoComplete="email"
              // An address is not prose: the red squiggle under every one of them
              // is noise, and on a phone autocapitalise turns "s" into "S".
              spellCheck={false}
              autoCapitalize="none"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          {mode !== "reset" && (
            // Signing in is not the moment to grade someone's existing
            // password, so the checklist is only shown while creating one.
            <PasswordField
              label="Password"
              value={password}
              onChange={setPassword}
              onValidityChange={setPasswordOk}
              showRules={mode === "signup"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder={mode === "signup" ? `At least ${MIN_PASSWORD_LENGTH} characters` : "••••••••"}
            />
          )}

          <button
            className="btn-anim"
            style={{ ...btn, justifyContent: "center", marginTop: 2 }}
            type="submit"
            disabled={busy !== null || (mode === "signup" && !passwordOk)}
          >
            {busy === "password" || busy === "reset" ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />}
            {mode === "reset" ? "Email me a reset link" : mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </form>

        {mode !== "reset" && (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={sendMagicLink}
              disabled={busy !== null}
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--color-primary)", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              {busy === "magic" ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />} Email me a sign-in link
            </button>
            <button
              type="button"
              onClick={() => reset("reset")}
              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--color-text-muted)", fontSize: 12.5 }}
            >
              Forgot your password?
            </button>
          </div>
        )}

        {mode === "reset" && (
          <button
            type="button"
            onClick={() => reset("signin")}
            style={{ background: "none", border: "none", padding: 0, marginTop: 12, cursor: "pointer", color: "var(--color-primary)", fontSize: 12.5 }}
          >
            ← Back to sign in
          </button>
        )}

        {notice && (
          <div style={{ marginTop: 14, fontSize: 13, color: "var(--color-success-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
            <CheckCircle2 size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {notice}
          </div>
        )}
        {error && (
          <div style={{ marginTop: 14, fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
            <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {error}
          </div>
        )}
      </div>
    </div>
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
