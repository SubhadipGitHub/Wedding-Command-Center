"use client";

// Two cards on the Profile tab that look after themselves: the display name
// and the password. Each owns its own form state and its own save, because
// nothing else in the deck reads either half-typed value — the page only
// needs to hear about the result.
//
// Moved out of app/page.tsx as they were.

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock, Save, ShieldAlert, UserCircle } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabaseClient";
import { btn, card, input } from "../../lib/ui";
import {
  checkPassword,
  clearWeakPassword,
  describeWeakPassword,
  describeWeakPasswordInUse,
  weakPasswordReasons,
} from "../../lib/passwordPolicy";
import PasswordField from "../PasswordField";
import { SectionHeader } from "./ui";

/**
 * Display name lives in Supabase auth user_metadata, so it survives across
 * devices without needing a profiles table.
 */
export function DisplayNameCard({
  currentName,
  onSaved,
  onError,
}: {
  /** What the account's metadata says now; the field resets to it when it changes. */
  currentName: string;
  /** The updated user, so the page can refresh the name it shows everywhere. */
  onSaved: (user: User) => void;
  /** A failed save, reported through the page's usual error banner (null clears it). */
  onError: (message: string | null) => void;
}) {
  const [profileName, setProfileName] = useState(currentName);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setProfileName(currentName);
  }, [currentName]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileSaved(false);
    onError(null);
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: profileName.trim() || null } });
    setProfileSaving(false);
    if (error) {
      onError(error.message);
      return;
    }
    if (data?.user) onSaved(data.user);
    setProfileSaved(true);
  }

  return (
    <div style={{ ...card, marginBottom: 20 }}>
      <SectionHeader
        icon={UserCircle}
        title="Display name"
        help="Shown in the sidebar and anywhere this deck needs to name you. Stored on your account, so it follows you across devices."
      />
      <form onSubmit={saveProfile} style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
        <input
          style={{ ...input, minWidth: 240, flex: 1 }}
          aria-label="Your display name"
          autoComplete="name"
          placeholder="e.g. Subhadip Dutta"
          value={profileName}
          onChange={(e) => {
            setProfileName(e.target.value);
            setProfileSaved(false);
          }}
        />
        <button className="btn-anim" style={btn} type="submit" disabled={profileSaving}>
          {profileSaving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
          {profileSaving ? "Saving…" : "Save"}
        </button>
        {profileSaved && (
          <span style={{ fontSize: 12.5, color: "var(--color-success-fg)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <CheckCircle2 size={14} /> Saved
          </span>
        )}
      </form>
    </div>
  );
}

/**
 * Setting or changing the account password from inside the app, rather than
 * only through the emailed reset link.
 */
export function PasswordCard({
  weakPassword,
  onPasswordChanged,
}: {
  /** Why the password used to sign in is now too weak, when Supabase said so. */
  weakPassword: string[] | null;
  /** A new password went in, so whatever was weak about the old one is gone. */
  onPasswordChanged: () => void;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordOk, setNewPasswordOk] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);
    const check = checkPassword(newPassword);
    if (!check.ok) {
      setPasswordError(`That password still needs ${check.missing}.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The two passwords don't match.");
      return;
    }
    setPasswordSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPasswordSaving(false);
    if (error) {
      const weak = weakPasswordReasons(error);
      setPasswordError(weak ? describeWeakPassword(weak) : error.message);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPasswordSaved(true);
    // Whatever was weak about the old password is no longer true.
    clearWeakPassword();
    onPasswordChanged();
  }

  return (
    <div style={{ ...card, marginBottom: 20, borderColor: weakPassword ? "var(--color-warning-fg)" : undefined }}>
      <SectionHeader
        icon={Lock}
        title="Password"
        help="Sets the password for signing in with your email. Google sign-in and the emailed link keep working either way — an account can use all three."
      />
      {weakPassword && (
        <div style={{ marginTop: 12, fontSize: 13, color: "var(--color-warning-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
          <ShieldAlert size={14} style={{ marginTop: 1, flexShrink: 0 }} />
          {describeWeakPasswordInUse(weakPassword)}
        </div>
      )}
      <form onSubmit={savePassword} style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14, maxWidth: 380 }}>
        <PasswordField
          label="New password"
          value={newPassword}
          onChange={(v) => {
            setNewPassword(v);
            setPasswordSaved(false);
            setPasswordError(null);
          }}
          onValidityChange={setNewPasswordOk}
        />
        <PasswordField
          label="Confirm"
          value={confirmPassword}
          onChange={(v) => {
            setConfirmPassword(v);
            setPasswordSaved(false);
            setPasswordError(null);
          }}
          showRules={false}
        />
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn-anim" style={btn} type="submit" disabled={passwordSaving || !newPasswordOk}>
            {passwordSaving ? <Loader2 size={14} className="spin" /> : <Lock size={14} />}
            {passwordSaving ? "Saving…" : "Set password"}
          </button>
          {passwordSaved && (
            <span style={{ fontSize: 12.5, color: "var(--color-success-fg)", display: "inline-flex", alignItems: "center", gap: 5 }}>
              <CheckCircle2 size={14} /> Password updated
            </span>
          )}
        </div>
        {passwordError && (
          <div style={{ fontSize: 13, color: "var(--color-danger-fg)", display: "flex", gap: 6, alignItems: "flex-start" }}>
            <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} /> {passwordError}
          </div>
        )}
      </form>
    </div>
  );
}
