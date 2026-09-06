"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { btn, card, input } from "../../lib/ui";

// Where the "set a new password" email lands. Supabase puts a recovery session
// in the URL, which the client picks up (detectSessionInUrl), so by the time
// this renders the user is signed in just long enough to change their password.

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setHasSession(!!data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(!!session);
      setReady(true);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match");
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) setError(error.message);
    else setDone(true);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--color-bg)", padding: 20 }}>
      <div className="scale-in" style={{ ...card, width: 380, maxWidth: "100%" }}>
        <h1 style={{ fontSize: 20, marginTop: 0, marginBottom: 6 }}>Set a new password</h1>

        {!ready ? (
          <Loader2 size={20} className="spin" color="var(--color-primary)" />
        ) : done ? (
          <>
            <p style={{ fontSize: 13.5, color: "var(--color-success-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
              <CheckCircle2 size={15} style={{ marginTop: 1, flexShrink: 0 }} /> Password updated. You're signed in.
            </p>
            <a className="btn-anim" style={{ ...btn, textDecoration: "none", justifyContent: "center", width: "100%" }} href="/">
              Open the deck
            </a>
          </>
        ) : !hasSession ? (
          <>
            <p style={{ fontSize: 13.5, color: "var(--color-text-muted)", marginTop: 0 }}>
              This link has expired or was already used. Ask for a fresh one from the sign-in screen.
            </p>
            <a className="btn-anim" style={{ ...btn, textDecoration: "none", justifyContent: "center", width: "100%" }} href="/">
              Back to sign in
            </a>
          </>
        ) : (
          <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
                <Lock size={13} /> New password
              </span>
              <input
                style={input}
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Confirm</span>
              <input
                style={input}
                type="password"
                required
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            <button className="btn-anim" style={{ ...btn, justifyContent: "center" }} type="submit" disabled={saving}>
              {saving ? <Loader2 size={14} className="spin" /> : <Lock size={14} />} Save password
            </button>
            {error && (
              <div style={{ fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {error}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
