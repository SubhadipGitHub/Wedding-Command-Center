"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, Loader2, Search, Smartphone, UserPlus } from "lucide-react";
import { Modal, Pager, usePagedList } from "./ui";
import { btn, btnGhost, input } from "../../lib/ui";
import { parseVCards, type PhoneContact } from "../../lib/vcard";
import {
  buildContactPlan,
  confidentLinks,
  preferredPhone,
  suggestGuests,
  type ContactChoice,
  type GuestLike,
  type GuestSuggestion,
} from "../../lib/contactMatch";
import type { ImportContext, ImportField, ImportPlan } from "../../lib/bulkImport";
import type { BulkUploadResult } from "./BulkUploadModal";

// Importing the contacts off a phone, and deciding one by one whether each is
// somebody already on the list or somebody new.
//
// The shape of this screen is set by one number: a real phone export holds
// well over a thousand contacts and a wedding has a few dozen guests. So the
// file is never a list to work through — it's something to search. The modal
// opens on the contacts that look like they match a guest, everything else is
// a search away, and every contact starts at "skip" until it is chosen.
//
// Nothing new is written here: the decisions are turned into the same import
// plan a CSV upload produces and handed to the same writer, so a linked number
// and an uploaded one reach the database by exactly the same path.

const PAGE_SIZE = 12;

type Filter = "suggested" | "chosen" | "all";

function Count({ n, label, tone }: { n: number; label: string; tone: "add" | "link" | "problem" }) {
  const tones = {
    add: { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
    link: { bg: "var(--color-accent-light)", fg: "var(--color-warning-fg)" },
    problem: { bg: "var(--color-danger-bg)", fg: "var(--color-danger-fg)" },
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 6,
        padding: "6px 12px",
        borderRadius: 999,
        background: tones.bg,
        color: tones.fg,
        fontSize: 13,
      }}
    >
      <strong style={{ fontSize: 15 }}>{n}</strong>
      {label}
    </span>
  );
}

/** The one line under a contact's name: what else the phone knows about them. */
function contactDetail(c: PhoneContact) {
  return [c.org, c.title, c.emails[0], c.note].filter(Boolean).join(" · ");
}

function ContactRow({
  contact,
  suggestions,
  guests,
  choice,
  phone,
  onChoice,
  onPhone,
}: {
  contact: PhoneContact;
  suggestions: GuestSuggestion[];
  guests: GuestLike[];
  choice: ContactChoice;
  phone: string;
  onChoice: (c: ContactChoice) => void;
  onPhone: (e164: string) => void;
}) {
  const detail = contactDetail(contact);
  const top = suggestions[0];
  const linkedId = choice.kind === "link" ? choice.guestId : "";

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) auto",
        gap: 12,
        alignItems: "start",
        padding: "11px 0",
        borderTop: "1px solid var(--color-border)",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, overflowWrap: "anywhere" }}>
          {contact.name || <em style={{ color: "var(--color-text-faint)" }}>No name on this card</em>}
        </div>
        {detail && (
          <div style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 1, overflowWrap: "anywhere" }}>{detail}</div>
        )}

        {contact.phones.length > 1 ? (
          <select
            aria-label={`Which number for ${contact.name}`}
            style={{ ...input, marginTop: 6, width: "auto", maxWidth: "100%", fontSize: 12.5, padding: "4px 8px" }}
            value={phone}
            onChange={(e) => onPhone(e.target.value)}
          >
            {contact.phones.map((p) => (
              <option key={p.e164} value={p.e164}>
                {p.e164}
                {p.kind ? ` · ${p.kind}` : ""}
                {p.superseded ? " · old" : ""}
              </option>
            ))}
          </select>
        ) : (
          <div style={{ fontSize: 12.5, marginTop: 3, fontVariantNumeric: "tabular-nums", color: "var(--color-text-muted)" }}>
            {contact.phones[0]?.e164 || "No number that can be dialled"}
          </div>
        )}

        {top && choice.kind === "skip" && (
          <div style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 5 }}>
            Looks like <strong style={{ color: "var(--color-text)" }}>{top.guestName}</strong> — {top.because}
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "stretch", minWidth: 172 }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="btn-anim"
            style={{
              ...(choice.kind === "link" ? btn : btnGhost),
              padding: "5px 9px",
              fontSize: 12,
              flex: 1,
              justifyContent: "center",
            }}
            onClick={() =>
              onChoice(
                choice.kind === "link"
                  ? { kind: "skip" }
                  : { kind: "link", guestId: top ? top.guestId : guests[0]?.id || "" }
              )
            }
            disabled={guests.length === 0}
            aria-pressed={choice.kind === "link"}
          >
            <Link2 size={12} /> Link
          </button>
          <button
            type="button"
            className="btn-anim"
            style={{
              ...(choice.kind === "add" ? btn : btnGhost),
              padding: "5px 9px",
              fontSize: 12,
              flex: 1,
              justifyContent: "center",
            }}
            onClick={() => onChoice(choice.kind === "add" ? { kind: "skip" } : { kind: "add" })}
            aria-pressed={choice.kind === "add"}
          >
            <UserPlus size={12} /> Add
          </button>
        </div>

        {choice.kind === "link" && (
          <select
            aria-label={`Which guest ${contact.name} is`}
            style={{ ...input, fontSize: 12.5, padding: "5px 8px", width: "100%" }}
            value={linkedId}
            onChange={(e) => onChoice({ kind: "link", guestId: e.target.value })}
          >
            {suggestions.length > 0 && (
              <optgroup label="Looks like">
                {suggestions.map((s) => (
                  <option key={s.guestId} value={s.guestId}>
                    {s.guestName}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Everyone on the list">
              {guests.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </optgroup>
          </select>
        )}
      </div>
    </div>
  );
}

export function ContactImportModal({
  open,
  onClose,
  guests,
  fields,
  ctx,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  guests: GuestLike[];
  fields: ImportField[];
  ctx: ImportContext;
  onApply: (plan: ImportPlan, onProgress: (done: number) => void) => Promise<BulkUploadResult>;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [contacts, setContacts] = useState<PhoneContact[] | null>(null);
  const [choices, setChoices] = useState<Map<number, ContactChoice>>(new Map());
  const [phones, setPhones] = useState<Map<number, string>>(new Map());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("suggested");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkUploadResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Matching every contact against every guest is the expensive part, so it
  // happens once per file rather than on every keystroke.
  const suggestions = useMemo(() => {
    const map = new Map<number, GuestSuggestion[]>();
    (contacts || []).forEach((c) => map.set(c.index, suggestGuests(c, guests)));
    return map;
  }, [contacts, guests]);

  function reset() {
    setFileName(null);
    setContacts(null);
    setChoices(new Map());
    setPhones(new Map());
    setQuery("");
    setFilter("suggested");
    setError(null);
    setResult(null);
    setProgress(0);
    if (fileInput.current) fileInput.current.value = "";
  }

  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  const readFile = useCallback(
    async (file: File) => {
      setError(null);
      setResult(null);
      setContacts(null);
      setFileName(file.name);
      if (!/\.(vcf|vcard)$/i.test(file.name)) {
        setError(
          `“${file.name}” isn't a contact file. On the phone, open Contacts → Settings → Export, which writes a .vcf — that's the file to drop here.`
        );
        return;
      }
      try {
        const parsed = parseVCards(await file.text());
        if (parsed.length === 0) {
          setError("No contacts could be read out of that file.");
          return;
        }
        // Pre-tick only the unmistakable ones — a full-name match where the
        // contact and the guest are each other's only good answer. Two
        // contacts wanting the same guest are both left alone: which number he
        // answers is the one thing only the reader knows.
        setContacts(parsed);
        setChoices(confidentLinks(parsed, guests));
      } catch (err: any) {
        setError(err?.message || "That file couldn't be read.");
      }
    },
    [guests]
  );

  const plan = useMemo(() => {
    if (!contacts) return null;
    return buildContactPlan({ contacts, choices, phoneOverrides: phones, guests, fields, ctx });
  }, [contacts, choices, phones, guests, fields, ctx]);

  const writeCount = plan ? plan.creates.length + plan.updates.length : 0;

  const visible = useMemo(() => {
    if (!contacts) return [];
    const q = query.trim().toLowerCase();
    return contacts.filter((c) => {
      if (q) {
        const hay = `${c.name} ${c.org} ${c.title} ${c.emails.join(" ")} ${c.phones.map((p) => p.e164).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const choice = choices.get(c.index);
      if (filter === "chosen") return !!choice && choice.kind !== "skip";
      if (filter === "suggested") return (suggestions.get(c.index) || []).length > 0 || (!!choice && choice.kind !== "skip");
      return true;
    });
  }, [contacts, query, filter, choices, suggestions]);

  const paged = usePagedList(visible, PAGE_SIZE);

  function setChoice(index: number, choice: ContactChoice) {
    setChoices((prev) => {
      const next = new Map(prev);
      if (choice.kind === "skip") next.delete(index);
      else next.set(index, choice);
      return next;
    });
  }

  async function apply() {
    if (!plan || writeCount === 0) return;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      setResult(await onApply(plan, setProgress));
    } catch (err: any) {
      setContacts(null);
      setError(
        `${err?.message || String(err)} — the list has been refreshed. Drop the file in again to carry on from where it stopped.`
      );
    } finally {
      setBusy(false);
    }
  }

  const suggestedCount = useMemo(
    () => (contacts || []).filter((c) => (suggestions.get(c.index) || []).length > 0).length,
    [contacts, suggestions]
  );

  return (
    <Modal open={open} onClose={close} title="Import contacts from a phone" icon={Smartphone} maxWidth={820}>
      {result ? (
        <div style={{ textAlign: "center", padding: "18px 0 6px" }}>
          <CheckCircle2 size={34} color="var(--color-success-fg)" />
          <p style={{ fontSize: 15, margin: "12px 0 0" }}>
            {result.created > 0 && <strong>{result.created} added to the guest list</strong>}
            {result.created > 0 && result.updated > 0 && ", "}
            {result.updated > 0 && <strong>{result.updated} linked to a number</strong>}
            {result.created === 0 && result.updated === 0 && <strong>Nothing needed changing</strong>}.
          </p>
        </div>
      ) : !contacts ? (
        <>
          <p style={{ fontSize: 13, color: "var(--color-text-muted)", margin: "0 0 14px", lineHeight: 1.55 }}>
            Export your contacts from the phone — <strong>Contacts → Settings → Export → .vcf</strong> on Android,{" "}
            <strong>share a contact group as a vCard</strong> on an iPhone — then drop the file here. Nothing leaves this
            browser: the file is read on the spot and only the numbers you pick are saved.
          </p>
          <label
            htmlFor="vcf-input"
            style={{
              display: "block",
              border: "1.5px dashed var(--color-border)",
              borderRadius: 12,
              padding: "26px 18px",
              textAlign: "center",
              cursor: "pointer",
              background: "var(--color-surface-alt)",
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) readFile(f);
            }}
          >
            <Smartphone size={26} color="var(--color-text-faint)" />
            <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 8 }}>Drop a .vcf file, or choose one</div>
            <div style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 3 }}>
              A whole phone book is fine — you pick who counts.
            </div>
            <input
              id="vcf-input"
              ref={fileInput}
              type="file"
              accept=".vcf,.vcard,text/vcard"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFile(f);
              }}
            />
          </label>
          {error && (
            <p
              style={{
                marginTop: 14,
                fontSize: 12.5,
                color: "var(--color-danger-fg)",
                background: "var(--color-danger-bg)",
                padding: "9px 11px",
                borderRadius: 8,
                display: "flex",
                gap: 8,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </p>
          )}
        </>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
            <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
              <strong style={{ color: "var(--color-text)" }}>{contacts.length}</strong> contacts in {fileName} ·{" "}
              {suggestedCount} look like someone on the list
            </span>
            <button
              type="button"
              className="btn-anim"
              style={{ ...btnGhost, padding: "4px 10px", fontSize: 12, marginLeft: "auto" }}
              onClick={reset}
            >
              Use a different file
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 4 }}>
            <div style={{ position: "relative", flex: "1 1 200px" }}>
              <Search
                size={13}
                style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "var(--color-text-faint)" }}
              />
              <input
                style={{ ...input, paddingLeft: 27, fontSize: 12.5, width: "100%" }}
                placeholder="Search every contact by name, number or company…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search contacts"
              />
            </div>
            {(["suggested", "chosen", "all"] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                className="btn-anim"
                style={{ ...(filter === f ? btn : btnGhost), padding: "5px 11px", fontSize: 12 }}
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
              >
                {f === "suggested" ? "Likely matches" : f === "chosen" ? `Chosen (${choices.size})` : `All ${contacts.length}`}
              </button>
            ))}
          </div>

          <div style={{ maxHeight: 380, overflowY: "auto", marginTop: 4 }}>
            {visible.length === 0 ? (
              <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", padding: "18px 0", textAlign: "center" }}>
                {query ? `No contact matches “${query}”.` : "Nothing in this view."}
              </p>
            ) : (
              paged.pageItems.map((c) => (
                <ContactRow
                  key={c.index}
                  contact={c}
                  suggestions={suggestions.get(c.index) || []}
                  guests={guests}
                  choice={choices.get(c.index) || { kind: "skip" }}
                  phone={phones.get(c.index) || preferredPhone(c)?.e164 || ""}
                  onChoice={(choice) => setChoice(c.index, choice)}
                  onPhone={(e164) =>
                    setPhones((prev) => {
                      const next = new Map(prev);
                      next.set(c.index, e164);
                      return next;
                    })
                  }
                />
              ))
            )}
          </div>
          <Pager
            page={paged.page}
            totalPages={paged.totalPages}
            totalItems={paged.totalItems}
            pageSize={PAGE_SIZE}
            onPageChange={paged.setPage}
          />


          {plan && plan.skipped.length > 0 && (
            <div
              style={{
                marginTop: 12,
                fontSize: 12,
                background: "var(--color-danger-bg)",
                color: "var(--color-danger-fg)",
                borderRadius: 8,
                padding: "9px 11px",
              }}
            >
              <strong>
                {plan.skipped.length} choice{plan.skipped.length === 1 ? "" : "s"} can't be written:
              </strong>
              <ul style={{ margin: "5px 0 0", paddingLeft: 17 }}>
                {plan.skipped.slice(0, 4).map((r) => (
                  <li key={r.line}>
                    {r.name || "Unnamed contact"} — {r.problems[0]}
                  </li>
                ))}
                {plan.skipped.length > 4 && <li>…and {plan.skipped.length - 4} more.</li>}
              </ul>
            </div>
          )}

          {error && (
            <p
              style={{
                marginTop: 12,
                fontSize: 12.5,
                color: "var(--color-danger-fg)",
                background: "var(--color-danger-bg)",
                padding: "9px 11px",
                borderRadius: 8,
              }}
            >
              {error}
            </p>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "center",
              marginTop: 14,
              paddingTop: 13,
              borderTop: "1px solid var(--color-border)",
            }}
          >
            {plan && plan.creates.length > 0 && <Count n={plan.creates.length} label="to add" tone="add" />}
            {plan && plan.updates.length > 0 && <Count n={plan.updates.length} label="to link" tone="link" />}
            {plan && plan.unchanged.length > 0 && (
              <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>
                {plan.unchanged.length} already have that number
              </span>
            )}
            <button
              type="button"
              className="btn-anim"
              style={{ ...btn, marginLeft: "auto", opacity: writeCount === 0 || busy ? 0.55 : 1 }}
              disabled={writeCount === 0 || busy}
              onClick={apply}
            >
              {busy ? (
                <>
                  <Loader2 size={14} className="spin" /> Writing {progress}/{writeCount}…
                </>
              ) : (
                <>
                  Import {writeCount} {writeCount === 1 ? "contact" : "contacts"}
                </>
              )}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
