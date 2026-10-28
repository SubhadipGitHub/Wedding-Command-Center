"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Eye,
  ImagePlus,
  Images,
  Loader2,
  Music,
  Pencil,
  Plus,
  Save,
  ScrollText,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { btn, btnGhost, card, input } from "../lib/ui";
import { EventRole, EventSummary, canAdmin, canWrite, describeAccessError } from "../lib/eventAccess";
import {
  GUEST_CATEGORIES,
  type GalleryItem,
  type GuestCategory,
  type InvitationSettings,
  type QuizAnswerRow,
  type QuizKind,
  type QuizQuestion,
} from "../lib/types";
import { looksLikeHttps, normaliseMediaUrl, type MediaKind } from "../lib/mediaUrl";
import { SectionHeader } from "./components/ui";
import GuestCallOutsCard from "./GuestCallOutsCard";
import ScrollGate from "./rsvp/[token]/ScrollGate";
import { scriptFont } from "./rsvp/[token]/fonts";

// Everything a guest reads on their invitation before they reply: the hero and
// its wording, the music, the gallery and the quiz. The ceremonies themselves
// stay on the Events tab.
//
// All of it is plain reads and writes under Row Level Security (migration
// 20260927): the wording and music live on the event's own row, which only
// admins and the owner may change; the gallery and quiz are ordinary
// event-scoped tables any editor can manage. Guests' quiz answers are
// read-only here — the only writer is the guest's own link.

const EMPTY: InvitationSettings = {
  couple_names: null,
  invite_date_line: null,
  invite_tagline: null,
  hero_image_url: null,
  hero_image_by_category: {},
  music_url: null,
  music_title: null,
  invite_gate_enabled: true,
};

const CATEGORY_LABEL: Record<GuestCategory, string> = {
  family: "Family",
  friends: "Friends",
  colleagues: "Colleagues",
  others: "Everyone else",
};

const labelText: React.CSSProperties = { fontSize: 12, color: "var(--color-text-muted)" };
const hint: React.CSSProperties = { fontSize: 12, color: "var(--color-text-faint)", lineHeight: 1.5 };
const warn: React.CSSProperties = { fontSize: 12, color: "var(--color-warning-fg)", lineHeight: 1.5 };

function Labeled({
  label,
  children,
  note,
  full,
}: {
  label: string;
  children: React.ReactNode;
  note?: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, gridColumn: full ? "1 / -1" : undefined }}>
      <span style={labelText}>{label}</span>
      {children}
      {note}
    </label>
  );
}

function Banner({ tone, children }: { tone: "error" | "success"; children: React.ReactNode }) {
  const error = tone === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      style={{
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        background: error ? "var(--color-danger-bg)" : "var(--color-success-bg)",
        color: error ? "var(--color-danger-fg)" : "var(--color-success-fg)",
        padding: "10px 12px",
        borderRadius: "var(--radius-sm)",
        fontSize: 13.5,
        marginBottom: 14,
      }}
    >
      {error ? <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /> : <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />}
      <span>{children}</span>
    </div>
  );
}

/** A URL field that tidies share links on blur and says what it did. */
function MediaField({
  label,
  value,
  onChange,
  kind,
  placeholder,
  disabled,
  full,
  preview = true,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  kind: MediaKind;
  placeholder?: string;
  disabled?: boolean;
  full?: boolean;
  preview?: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [value]);
  const showPreview = preview && kind === "image" && looksLikeHttps(value) && !broken;
  return (
    <Labeled
      label={label}
      full={full}
      note={
        <>
          {note && <span style={warn}>{note}</span>}
          {preview && kind === "image" && looksLikeHttps(value) && broken && (
            <span style={warn}>That link didn&apos;t load as a picture — guests would see the fallback instead.</span>
          )}
        </>
      }
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <input
          style={{ ...input, width: "100%" }}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => {
            setNote(null);
            onChange(e.target.value);
          }}
          onBlur={() => {
            const r = normaliseMediaUrl(value, kind);
            if (r.url !== value) onChange(r.url);
            setNote(r.warning);
          }}
        />
        {showPreview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value.trim()}
            alt=""
            width={64}
            height={44}
            onError={() => setBroken(true)}
            style={{
              width: 64,
              height: 44,
              flexShrink: 0,
              objectFit: "cover",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
            }}
          />
        )}
      </div>
    </Labeled>
  );
}

type QuizDraft = {
  id: string | null;
  kind: QuizKind;
  prompt: string;
  options: string[];
  correct_index: number | null;
};

const NEW_QUESTION: QuizDraft = { id: null, kind: "trivia", prompt: "", options: ["", ""], correct_index: 0 };

export default function InvitationPanel({
  event,
  role,
  guestLink,
  cabBookingOn,
  onSetCabBooking,
  savingCabBooking,
}: {
  event: EventSummary;
  role: EventRole;
  /** Any one guest's invitation link, for "Open a guest's invitation". */
  guestLink: string | null;
  /** The guest cab switch, owned by the page (it rides on my_events). */
  cabBookingOn: boolean;
  onSetCabBooking: (enabled: boolean) => void;
  savingCabBooking: boolean;
}) {
  const admin = canAdmin(role);
  const writer = canWrite(role);

  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [settings, setSettings] = useState<InvitationSettings>(EMPTY);
  const [saved, setSaved] = useState<InvitationSettings>(EMPTY);
  const [savingSettings, setSavingSettings] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [newPhotos, setNewPhotos] = useState("");
  const [addingPhotos, setAddingPhotos] = useState(false);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<QuizAnswerRow[]>([]);
  const [guestNames, setGuestNames] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<QuizDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [ev, gal, qs] = await Promise.all([
      supabase
        .from("events")
        .select(
          "couple_names, invite_date_line, invite_tagline, hero_image_url, hero_image_by_category, music_url, music_title, invite_gate_enabled"
        )
        .eq("id", event.id)
        .single(),
      supabase.from("event_gallery").select("*").eq("event_id", event.id).order("sort_order").order("created_at"),
      supabase.from("event_quiz_questions").select("*").eq("event_id", event.id).order("sort_order").order("created_at"),
    ]);
    // A database without migration 20260927: say which file to run rather
    // than showing Postgres's column-not-found message.
    const firstError = ev.error || gal.error || qs.error;
    if (firstError) {
      const m = firstError.message.toLowerCase();
      if (m.includes("does not exist") || m.includes("could not find") || m.includes("schema cache")) {
        setMissing(true);
      } else {
        setError(describeAccessError(firstError.message, role));
      }
      setLoading(false);
      return;
    }
    const row = ev.data as unknown as InvitationSettings;
    const s: InvitationSettings = { ...EMPTY, ...row, hero_image_by_category: row.hero_image_by_category || {} };
    setSettings(s);
    setSaved(s);
    setGallery((gal.data as GalleryItem[]) || []);
    const qRows = (qs.data as QuizQuestion[]) || [];
    setQuestions(qRows);

    if (qRows.length > 0) {
      const [ans, names] = await Promise.all([
        supabase
          .from("guest_quiz_answers")
          .select("guest_id, question_id, choice, answered_at")
          .in(
            "question_id",
            qRows.map((q) => q.id)
          ),
        supabase.from("guests").select("id, name").eq("event_id", event.id),
      ]);
      setAnswers((ans.data as QuizAnswerRow[]) || []);
      const map: Record<string, string> = {};
      for (const g of (names.data as { id: string; name: string }[]) || []) map[g.id] = g.name;
      setGuestNames(map);
    } else {
      setAnswers([]);
    }
    setLoading(false);
  }, [event.id, role]);

  useEffect(() => {
    load();
  }, [load]);

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice((n) => (n === message ? null : n)), 3500);
  }

  // ---- hero, wording, music -------------------------------------------------

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

  function set<K extends keyof InvitationSettings>(key: K, value: InvitationSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  function setCategoryHero(cat: GuestCategory, url: string) {
    setSettings((s) => {
      const next = { ...s.hero_image_by_category };
      if (url.trim()) next[cat] = url;
      else delete next[cat];
      return { ...s, hero_image_by_category: next };
    });
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const media = (v: string | null, kind: MediaKind) => {
      const r = normaliseMediaUrl(v || "", kind);
      return r.url || null;
    };
    const byCategory: Partial<Record<GuestCategory, string>> = {};
    for (const cat of GUEST_CATEGORIES) {
      const u = media(settings.hero_image_by_category[cat] || null, "image");
      if (u) byCategory[cat] = u;
    }
    const payload = {
      couple_names: clean(settings.couple_names),
      invite_date_line: clean(settings.invite_date_line),
      invite_tagline: clean(settings.invite_tagline),
      hero_image_url: media(settings.hero_image_url, "image"),
      hero_image_by_category: byCategory,
      music_url: media(settings.music_url, "audio"),
      music_title: clean(settings.music_title),
      invite_gate_enabled: settings.invite_gate_enabled,
    };
    const bad = [payload.hero_image_url, payload.music_url, ...Object.values(byCategory)].find(
      (u) => u && !/^https:\/\//i.test(u)
    );
    if (bad) {
      setError(`“${bad}” isn't a link we can use — links must start with https://.`);
      return;
    }
    setSavingSettings(true);
    const { error: err } = await supabase
      .from("events")
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq("id", event.id);
    setSavingSettings(false);
    if (err) {
      setError(describeAccessError(err.message, role));
      return;
    }
    const next = { ...payload } as InvitationSettings;
    setSettings(next);
    setSaved(next);
    flash("Saved — every guest's invitation shows this on its next load.");
  }

  // ---- gallery --------------------------------------------------------------

  async function addPhotos() {
    const lines = newPhotos
      .split(/\s*\n\s*/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const good: string[] = [];
    const rejected: string[] = [];
    for (const l of lines) {
      const r = normaliseMediaUrl(l, "image");
      if (/^https:\/\//i.test(r.url) && !/photos\.(app\.goo\.gl|google\.com)/i.test(r.url)) good.push(r.url);
      else rejected.push(l);
    }
    setError(null);
    if (good.length > 0) {
      setAddingPhotos(true);
      const base = gallery.reduce((m, g) => Math.max(m, g.sort_order), 0);
      const { error: err } = await supabase
        .from("event_gallery")
        .insert(good.map((image_url, i) => ({ event_id: event.id, image_url, sort_order: base + (i + 1) * 10 })));
      setAddingPhotos(false);
      if (err) {
        setError(describeAccessError(err.message, role));
        return;
      }
    }
    setNewPhotos(rejected.join("\n"));
    if (rejected.length > 0) {
      setError(
        `${rejected.length === 1 ? "One link wasn't" : `${rejected.length} links weren't`} added — they need to be https:// links to a single picture (Google Photos album links don't work). They're left in the box.`
      );
    }
    if (good.length > 0) flash(`${good.length} ${good.length === 1 ? "photo" : "photos"} added.`);
    await load();
  }

  async function updatePhoto(item: GalleryItem, patch: Partial<GalleryItem>) {
    setGallery((list) => list.map((g) => (g.id === item.id ? { ...g, ...patch } : g)));
    const { error: err } = await supabase.from("event_gallery").update(patch).eq("id", item.id);
    if (err) {
      setError(describeAccessError(err.message, role));
      await load();
    }
  }

  async function removePhoto(item: GalleryItem) {
    if (!window.confirm("Remove this photo from the invitation?")) return;
    const { error: err } = await supabase.from("event_gallery").delete().eq("id", item.id);
    if (err) setError(describeAccessError(err.message, role));
    await load();
  }

  // Swap sort orders with the neighbour. Re-numbered first, so rows that came
  // in with the same number still move.
  async function movePhoto(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= gallery.length) return;
    const list = gallery.map((g, i) => ({ ...g, sort_order: (i + 1) * 10 }));
    [list[index], list[j]] = [list[j], list[index]];
    const renumbered = list.map((g, i) => ({ ...g, sort_order: (i + 1) * 10 }));
    setGallery(renumbered);
    const results = await Promise.all(
      renumbered.map((g) => supabase.from("event_gallery").update({ sort_order: g.sort_order }).eq("id", g.id))
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      setError(describeAccessError(failed.error.message, role));
      await load();
    }
  }

  // ---- quiz -----------------------------------------------------------------

  async function saveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const options = draft.options.map((o) => o.trim());
    if (!draft.prompt.trim()) {
      setError("Write the question first.");
      return;
    }
    if (options.some((o) => !o)) {
      setError("Every answer needs some text — remove the empty ones or fill them in.");
      return;
    }
    if (draft.kind === "trivia" && (draft.correct_index === null || draft.correct_index >= options.length)) {
      setError("Pick which answer is right.");
      return;
    }
    setError(null);
    setSavingDraft(true);
    const payload = {
      kind: draft.kind,
      prompt: draft.prompt.trim(),
      options,
      correct_index: draft.kind === "trivia" ? draft.correct_index : null,
    };
    const { error: err } = draft.id
      ? await supabase.from("event_quiz_questions").update(payload).eq("id", draft.id)
      : await supabase.from("event_quiz_questions").insert({
          ...payload,
          event_id: event.id,
          sort_order: questions.reduce((m, q) => Math.max(m, q.sort_order), 0) + 10,
        });
    setSavingDraft(false);
    if (err) {
      setError(describeAccessError(err.message, role));
      return;
    }
    setDraft(null);
    flash(draft.id ? "Question updated." : "Question added.");
    await load();
  }

  async function setActive(q: QuizQuestion, active: boolean) {
    setQuestions((list) => list.map((x) => (x.id === q.id ? { ...x, active } : x)));
    const { error: err } = await supabase.from("event_quiz_questions").update({ active }).eq("id", q.id);
    if (err) {
      setError(describeAccessError(err.message, role));
      await load();
    }
  }

  async function removeQuestion(q: QuizQuestion) {
    const n = answers.filter((a) => a.question_id === q.id).length;
    const msg = n
      ? `Delete this question? The ${n} ${n === 1 ? "answer" : "answers"} guests have given go with it. Switching it off keeps them.`
      : "Delete this question?";
    if (!window.confirm(msg)) return;
    const { error: err } = await supabase.from("event_quiz_questions").delete().eq("id", q.id);
    if (err) setError(describeAccessError(err.message, role));
    await load();
  }

  async function moveQuestion(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= questions.length) return;
    const list = [...questions];
    [list[index], list[j]] = [list[j], list[index]];
    const renumbered = list.map((q, i) => ({ ...q, sort_order: (i + 1) * 10 }));
    setQuestions(renumbered);
    const results = await Promise.all(
      renumbered.map((q) => supabase.from("event_quiz_questions").update({ sort_order: q.sort_order }).eq("id", q.id))
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      setError(describeAccessError(failed.error.message, role));
      await load();
    }
  }

  const results = useMemo(() => {
    const byQuestion = new Map<string, number[]>();
    for (const q of questions) byQuestion.set(q.id, q.options.map(() => 0));
    for (const a of answers) {
      const counts = byQuestion.get(a.question_id);
      if (counts && a.choice < counts.length) counts[a.choice]++;
    }
    const players = new Set(answers.map((a) => a.guest_id)).size;
    // The trivia table: right answers per guest, ties broken by who finished first.
    const trivia = new Map(questions.filter((q) => q.kind === "trivia").map((q) => [q.id, q.correct_index]));
    const score = new Map<string, { right: number; last: string }>();
    for (const a of answers) {
      if (!trivia.has(a.question_id)) continue;
      const s = score.get(a.guest_id) || { right: 0, last: a.answered_at };
      if (trivia.get(a.question_id) === a.choice) s.right++;
      if (a.answered_at > s.last) s.last = a.answered_at;
      score.set(a.guest_id, s);
    }
    const board = Array.from(score.entries())
      .map(([guest, s]) => ({ guest, ...s }))
      .sort((x, y) => y.right - x.right || x.last.localeCompare(y.last))
      .slice(0, 10);
    return { byQuestion, players, board, triviaCount: trivia.size };
  }, [questions, answers]);

  // ---- render ---------------------------------------------------------------

  if (loading) {
    return (
      <div key="invitation" className="fade-slide-up" style={{ ...card, color: "var(--color-text-muted)", display: "flex", gap: 8, alignItems: "center" }}>
        <Loader2 size={16} className="spin" /> Loading the invitation…
      </div>
    );
  }

  if (missing) {
    return (
      <div key="invitation" className="fade-slide-up" style={card}>
        <SectionHeader icon={Sparkles} title="Invitation" />
        <p style={{ fontSize: 14, color: "var(--color-text-muted)", lineHeight: 1.6, margin: "8px 0 0" }}>
          This needs the database update <code>20260927_invitation_experience.sql</code>. Run it in the Supabase SQL
          editor (see <em>Migrations</em> in the README), then reload this tab. Until then guests see the invitation
          exactly as before.
        </p>
      </div>
    );
  }

  const heroEditable = admin;
  const previewNames = settings.couple_names?.trim() || event.name;

  return (
    <div key="invitation" className="fade-slide-up" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {error && <Banner tone="error">{error}</Banner>}
      {notice && <Banner tone="success">{notice}</Banner>}

      {/* ---- hero, wording and music ---- */}
      <form style={card} onSubmit={saveSettings}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <SectionHeader
            icon={ScrollText}
            title="The invitation"
            help="What every guest sees at the top of their RSVP link: the scroll they open, the couple's names, the photo and the music. Changes reach every guest on their next load — no new link needed."
          />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn-anim" style={btnGhost} onClick={() => setPreviewing(true)}>
              <Eye size={14} /> Preview opening
            </button>
            {guestLink && (
              <a className="btn-anim" style={{ ...btnGhost, textDecoration: "none" }} href={guestLink} target="_blank" rel="noreferrer">
                Open a guest&apos;s invitation
              </a>
            )}
          </div>
        </div>
        {!heroEditable && (
          <p style={{ ...hint, margin: "6px 0 0" }}>Only admins and the owner can change this part. You can manage the gallery and quiz below.</p>
        )}

        <fieldset disabled={!heroEditable} style={{ border: 0, padding: 0, margin: "14px 0 0" }}>
          <div className="form-grid" style={{ alignItems: "start" }}>
            <Labeled label="The couple's names" note={<span style={hint}>Written in script on the scroll and the hero. “Subhadip &amp; Sneha”.</span>}>
              <input
                style={{ ...input, width: "100%" }}
                value={settings.couple_names || ""}
                placeholder={event.name}
                onChange={(e) => set("couple_names", e.target.value)}
              />
            </Labeled>
            <Labeled label="Date line" note={<span style={hint}>Left blank, it&apos;s the wedding date and place from Sharing.</span>}>
              <input
                style={{ ...input, width: "100%" }}
                value={settings.invite_date_line || ""}
                placeholder="10–13 December 2026 · Kolkata"
                onChange={(e) => set("invite_date_line", e.target.value)}
              />
            </Labeled>
            <Labeled label="A line under the names" full>
              <input
                style={{ ...input, width: "100%" }}
                value={settings.invite_tagline || ""}
                placeholder="Four days of colour, music and far too much food."
                maxLength={160}
                onChange={(e) => set("invite_tagline", e.target.value)}
              />
            </Labeled>
            <MediaField
              label="Hero photo"
              full
              kind="image"
              value={settings.hero_image_url || ""}
              onChange={(v) => set("hero_image_url", v)}
              placeholder="https://…/couple.jpg"
              preview={false}
            />
          </div>

          {settings.hero_image_url && looksLikeHttps(settings.hero_image_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.hero_image_url}
              alt=""
              style={{
                display: "block",
                width: "100%",
                maxWidth: 420,
                aspectRatio: "4 / 3",
                objectFit: "cover",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                marginTop: 12,
              }}
            />
          )}

          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: "var(--color-primary)" }}>
              A different photo per guest group
              {Object.keys(settings.hero_image_by_category).length > 0 &&
                ` (${Object.keys(settings.hero_image_by_category).length} set)`}
            </summary>
            <p style={{ ...hint, margin: "8px 0 10px" }}>
              Optional. A guest in a group with its own photo sees that one; everyone else sees the hero photo above.
            </p>
            <div className="form-grid" style={{ alignItems: "start" }}>
              {GUEST_CATEGORIES.map((cat) => (
                <MediaField
                  key={cat}
                  label={CATEGORY_LABEL[cat]}
                  kind="image"
                  value={settings.hero_image_by_category[cat] || ""}
                  onChange={(v) => setCategoryHero(cat, v)}
                  placeholder="Same as the hero photo"
                />
              ))}
            </div>
          </details>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              marginTop: 18,
              padding: "12px 14px",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              background: "var(--color-surface-alt)",
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Open with the parchment scroll</div>
              <div style={{ ...hint, marginTop: 2 }}>
                Guests tap a rolled scroll to unroll their invitation (once per visit), which is also what starts the music.
                Off, they land straight on the page.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.invite_gate_enabled}
              aria-label="Open with the parchment scroll"
              className="feature-switch"
              onClick={() => set("invite_gate_enabled", !settings.invite_gate_enabled)}
            />
          </div>

          <h3 style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, margin: "22px 0 10px", fontFamily: "var(--font-heading)" }}>
            <Music size={16} /> Music
          </h3>
          <div className="form-grid" style={{ alignItems: "start" }}>
            <MediaField
              label="Track link"
              kind="audio"
              value={settings.music_url || ""}
              onChange={(v) => set("music_url", v)}
              placeholder="https://…/our-song.mp3"
            />
            <Labeled label="What it is (shown on the button)">
              <input
                style={{ ...input, width: "100%" }}
                value={settings.music_title || ""}
                placeholder="Tum Se Hi — instrumental"
                onChange={(e) => set("music_title", e.target.value)}
              />
            </Labeled>
          </div>
          {looksLikeHttps(settings.music_url) && (
            <audio controls preload="none" src={settings.music_url || undefined} style={{ width: "100%", maxWidth: 420, marginTop: 10 }} />
          )}
          <p style={{ ...hint, margin: "8px 0 0" }}>
            A direct link to an .mp3 plays best. It only starts when a guest taps the scroll, and they can turn it off.
            Use a track you have the right to share — you&apos;re publishing it to every guest.
          </p>
        </fieldset>

        {heroEditable && (
          <div style={{ display: "flex", gap: 10, marginTop: 18, alignItems: "center" }}>
            <button className="btn-anim" style={btn} type="submit" disabled={savingSettings || !dirty}>
              {savingSettings ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Save invitation
            </button>
            {dirty && (
              <button type="button" className="btn-anim" style={{ ...btnGhost, border: "1px solid var(--color-border)", color: "var(--color-text-muted)" }} onClick={() => setSettings(saved)}>
                Discard changes
              </button>
            )}
          </div>
        )}
      </form>

      {/* ---- reply, cab and call: the call-outs under the hero ---- */}
      <GuestCallOutsCard
        eventId={event.id}
        role={role}
        cabBookingOn={cabBookingOn}
        onSetCabBooking={onSetCabBooking}
        savingCabBooking={savingCabBooking}
      />

      {/* ---- gallery ---- */}
      <div style={card}>
        <SectionHeader
          icon={Images}
          title={`Gallery${gallery.length ? ` · ${gallery.length}` : ""}`}
          help="“Our moments” on every guest's invitation: photos they swipe through and can open full screen. Paste links to single pictures; a link that stops working simply drops out for guests."
        />
        {gallery.length === 0 ? (
          <p style={{ ...hint, margin: "8px 0 0" }}>No photos yet — the section is hidden from guests until there is one.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
            {gallery.map((g, i) => (
              <div
                key={g.id}
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "center",
                  padding: 8,
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={g.image_url}
                  alt=""
                  loading="lazy"
                  width={72}
                  height={54}
                  style={{ width: 72, height: 54, objectFit: "cover", borderRadius: "var(--radius-sm)", flexShrink: 0, background: "var(--color-surface-alt)" }}
                />
                <input
                  style={{ ...input, flex: 1, minWidth: 0 }}
                  defaultValue={g.caption || ""}
                  placeholder="Caption (optional)"
                  aria-label="Caption"
                  disabled={!writer}
                  onBlur={(e) => {
                    const v = e.target.value.trim() || null;
                    if (v !== (g.caption || null)) updatePhoto(g, { caption: v });
                  }}
                />
                {writer && (
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <IconBtn label="Move up" onClick={() => movePhoto(i, -1)} disabled={i === 0}>
                      <ArrowUp size={14} />
                    </IconBtn>
                    <IconBtn label="Move down" onClick={() => movePhoto(i, 1)} disabled={i === gallery.length - 1}>
                      <ArrowDown size={14} />
                    </IconBtn>
                    <IconBtn label="Remove photo" onClick={() => removePhoto(g)} danger>
                      <Trash2 size={14} />
                    </IconBtn>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {writer && (
          <div style={{ marginTop: 14 }}>
            <Labeled
              label="Add photos — one link per line"
              note={<span style={hint}>Drive and Dropbox share links are converted for you. Google Photos album links don&apos;t work.</span>}
            >
              <textarea
                style={{ ...input, width: "100%", minHeight: 70, resize: "vertical", fontFamily: "var(--font-body)" }}
                value={newPhotos}
                placeholder={"https://…/first-trip.jpg\nhttps://…/engagement.jpg"}
                onChange={(e) => setNewPhotos(e.target.value)}
              />
            </Labeled>
            <button type="button" className="btn-anim" style={{ ...btn, marginTop: 10 }} onClick={addPhotos} disabled={addingPhotos || !newPhotos.trim()}>
              {addingPhotos ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />} Add to gallery
            </button>
          </div>
        )}
      </div>

      {/* ---- quiz ---- */}
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
          <SectionHeader
            icon={Sparkles}
            title={`Quiz${questions.length ? ` · ${questions.length}` : ""}`}
            help="“How well do you know us?” on every guest's invitation. Trivia has a right answer that's revealed once they pick; a poll is just for fun. Guests see how everyone answered as percentages — never who said what. An answer can't be changed once given."
          />
          {writer && !draft && (
            <button type="button" className="btn-anim" style={btn} onClick={() => setDraft({ ...NEW_QUESTION, options: ["", ""] })}>
              <Plus size={14} /> Add a question
            </button>
          )}
        </div>

        {draft && (
          <QuestionEditor
            draft={draft}
            onChange={setDraft}
            onCancel={() => setDraft(null)}
            onSave={saveDraft}
            saving={savingDraft}
            answered={draft.id ? answers.some((a) => a.question_id === draft.id) : false}
          />
        )}

        {questions.length === 0 && !draft ? (
          <p style={{ ...hint, margin: "8px 0 0" }}>
            No questions yet — the quiz is hidden from guests until there is one. Try “Where did we first meet?” as trivia, or
            “Who cries first at the pheras?” as a poll.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
            {questions.map((q, i) => {
              const counts = results.byQuestion.get(q.id) || [];
              const total = counts.reduce((a, b) => a + b, 0);
              return (
                <div
                  key={q.id}
                  style={{
                    padding: "12px 14px",
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-md)",
                    opacity: q.active ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: q.kind === "trivia" ? "var(--color-primary)" : "var(--color-text-muted)" }}>
                        {q.kind === "trivia" ? "Trivia" : "Poll"}
                        {!q.active && " · hidden from guests"}
                        {` · ${total} ${total === 1 ? "answer" : "answers"}`}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 14.5, marginTop: 3 }}>{q.prompt}</div>
                    </div>
                    {writer && (
                      <div style={{ display: "flex", gap: 4, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <IconBtn label="Move up" onClick={() => moveQuestion(i, -1)} disabled={i === 0}>
                          <ArrowUp size={14} />
                        </IconBtn>
                        <IconBtn label="Move down" onClick={() => moveQuestion(i, 1)} disabled={i === questions.length - 1}>
                          <ArrowDown size={14} />
                        </IconBtn>
                        <IconBtn
                          label="Edit question"
                          onClick={() =>
                            setDraft({ id: q.id, kind: q.kind, prompt: q.prompt, options: [...q.options], correct_index: q.correct_index })
                          }
                        >
                          <Pencil size={14} />
                        </IconBtn>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={q.active}
                          aria-label={q.active ? "Shown to guests — hide it" : "Hidden — show it to guests"}
                          title={q.active ? "Shown to guests" : "Hidden from guests"}
                          className="feature-switch"
                          onClick={() => setActive(q, !q.active)}
                        />
                        <IconBtn label="Delete question" onClick={() => removeQuestion(q)} danger>
                          <Trash2 size={14} />
                        </IconBtn>
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 10 }}>
                    {q.options.map((opt, k) => {
                      const share = total ? Math.round((counts[k] / total) * 100) : 0;
                      const right = q.kind === "trivia" && q.correct_index === k;
                      return (
                        <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                          <div
                            style={{
                              position: "relative",
                              flex: 1,
                              minWidth: 0,
                              padding: "5px 9px",
                              borderRadius: "var(--radius-sm)",
                              border: `1px solid ${right ? "var(--color-success-fg)" : "var(--color-border)"}`,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                position: "absolute",
                                inset: 0,
                                width: `${share}%`,
                                background: right ? "var(--color-success-bg)" : "var(--color-accent-light)",
                              }}
                            />
                            <span style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 5 }}>
                              {right && <CheckCircle2 size={13} color="var(--color-success-fg)" />}
                              {opt}
                            </span>
                          </div>
                          <span style={{ width: 70, textAlign: "right", color: "var(--color-text-muted)", fontVariantNumeric: "tabular-nums" }}>
                            {counts[k] || 0} · {share}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {answers.length > 0 && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--color-border)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, fontSize: 14 }}>
              <BarChart3 size={15} /> {results.players} {results.players === 1 ? "guest has" : "guests have"} played
            </div>
            {results.triviaCount > 0 && results.board.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: 0.5, fontWeight: 600 }}>
                  <Trophy size={13} color="var(--color-accent)" /> Who knows you best — only you can see this
                </div>
                <ol style={{ margin: "8px 0 0", paddingLeft: 22, fontSize: 13.5, lineHeight: 1.8 }}>
                  {results.board.map((b) => (
                    <li key={b.guest}>
                      {guestNames[b.guest] || "A guest"}{" "}
                      <span style={{ color: "var(--color-text-muted)" }}>
                        — {b.right} of {results.triviaCount}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </div>

      {previewing && (
        <div className={scriptFont.variable}>
          <ScrollGate
            coupleNames={previewNames}
            dateLine={settings.invite_date_line?.trim() || [event.wedding_date, event.location].filter(Boolean).join(" · ") || null}
            guestName="A guest's name"
            onDone={() => setPreviewing(false)}
          />
        </div>
      )}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className="btn-anim"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        width: 30,
        height: 30,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "var(--radius-sm)",
        border: "1px solid var(--color-border)",
        background: "var(--color-surface)",
        color: danger ? "var(--color-danger-fg)" : "var(--color-text-muted)",
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

function QuestionEditor({
  draft,
  onChange,
  onCancel,
  onSave,
  saving,
  answered,
}: {
  draft: QuizDraft;
  onChange: (d: QuizDraft) => void;
  onCancel: () => void;
  onSave: (e: React.FormEvent) => void;
  saving: boolean;
  answered: boolean;
}) {
  const setOption = (i: number, v: string) => onChange({ ...draft, options: draft.options.map((o, k) => (k === i ? v : o)) });
  const removeOption = (i: number) => {
    const options = draft.options.filter((_, k) => k !== i);
    let correct = draft.correct_index;
    if (correct !== null) correct = correct === i ? 0 : correct > i ? correct - 1 : correct;
    onChange({ ...draft, options, correct_index: correct });
  };

  return (
    <form
      onSubmit={onSave}
      style={{
        marginTop: 14,
        padding: 14,
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-primary)",
        background: "var(--color-surface-alt)",
      }}
    >
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }} role="radiogroup" aria-label="Kind of question">
        {(["trivia", "poll"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={draft.kind === k}
            className="btn-anim"
            onClick={() => onChange({ ...draft, kind: k, correct_index: k === "trivia" ? draft.correct_index ?? 0 : null })}
            style={{
              flex: 1,
              padding: "8px 10px",
              borderRadius: "var(--radius-sm)",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
              border: `1px solid ${draft.kind === k ? "var(--color-primary)" : "var(--color-border)"}`,
              background: draft.kind === k ? "var(--gradient-primary)" : "var(--color-surface)",
              color: draft.kind === k ? "var(--color-on-primary)" : "var(--color-text)",
            }}
          >
            {k === "trivia" ? "Trivia — has a right answer" : "Poll — just for fun"}
          </button>
        ))}
      </div>

      <Labeled label="Question">
        <input
          style={{ ...input, width: "100%" }}
          value={draft.prompt}
          maxLength={200}
          autoFocus
          placeholder={draft.kind === "trivia" ? "Where did we first meet?" : "Who will cry first at the pheras?"}
          onChange={(e) => onChange({ ...draft, prompt: e.target.value })}
        />
      </Labeled>

      <div style={{ ...labelText, margin: "12px 0 6px" }}>
        Answers{draft.kind === "trivia" ? " — tick the right one" : ""}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {draft.options.map((opt, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {draft.kind === "trivia" && (
              <input
                type="radio"
                name="correct"
                aria-label={`Answer ${i + 1} is right`}
                checked={draft.correct_index === i}
                onChange={() => onChange({ ...draft, correct_index: i })}
              />
            )}
            <input
              style={{ ...input, flex: 1, minWidth: 0 }}
              value={opt}
              maxLength={80}
              placeholder={`Answer ${i + 1}`}
              aria-label={`Answer ${i + 1}`}
              onChange={(e) => setOption(i, e.target.value)}
            />
            {draft.options.length > 2 && (
              <IconBtn label={`Remove answer ${i + 1}`} onClick={() => removeOption(i)}>
                <X size={14} />
              </IconBtn>
            )}
          </div>
        ))}
      </div>
      {draft.options.length < 6 && (
        <button
          type="button"
          className="btn-anim"
          style={{ ...btnGhost, marginTop: 8, padding: "5px 10px", fontSize: 13 }}
          onClick={() => onChange({ ...draft, options: [...draft.options, ""] })}
        >
          <Plus size={13} /> Another answer
        </button>
      )}
      {answered && (
        <p style={{ ...warn, margin: "10px 0 0" }}>
          Guests have already answered this. Changing the answers&apos; order or the right one changes what their answers mean.
        </p>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button className="btn-anim" style={btn} type="submit" disabled={saving}>
          {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} {draft.id ? "Save question" : "Add question"}
        </button>
        <button type="button" className="btn-anim" style={{ ...btnGhost, border: "1px solid var(--color-border)", color: "var(--color-text-muted)" }} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
