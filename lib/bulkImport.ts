// Turning a filled-in CSV into a set of inserts and updates.
//
// Nothing here touches the database or React — it reads the parsed rows,
// checks every cell against the column it is going to, and returns a *plan*
// that the modal shows before anything is written. The rules it encodes:
//
//   * **Name is the identifier.** A name already on the list is an update of
//     that row; a name that isn't is a new one. Matching ignores case and
//     runs of spaces, so "  rina  das " finds "Rina Das".
//   * **A blank cell changes nothing.** On an update the column keeps the
//     value it had, so a sheet filled in with only Name and Phone is a
//     phone-number update and not a wipe of everything else. On a new row a
//     blank takes the same default the Add form would have used.
//   * **A bad cell skips its row, not the file.** The other rows still go in,
//     and the preview says exactly which row and why.

import type { CsvRow } from "./csv";

export type ImportContext = {
  /** The ceremonies this wedding actually has — what "Events invited" accepts. */
  eventOptions: { value: string; label: string }[];
};

export type ParseResult = { value: unknown } | { error: string };

export type ImportField = {
  /** Column heading in the template — what the reader sees. */
  header: string;
  /** Column it writes to. */
  column: string;
  /** Only Name is; everything else may be left blank. */
  required?: boolean;
  /** One line in the "what each column accepts" guide. */
  accepts: string;
  /** The value this column carries in the template's example row. */
  example: string;
  /** Other headings accepted for this column (an older template, an export). */
  aliases?: string[];
  /** What a new row gets when the cell is blank. Absent = leave it to the column's own default. */
  insertDefault?: (ctx: ImportContext) => unknown;
  parse: (raw: string, ctx: ImportContext) => ParseResult;
};

export type RowAction = "create" | "update" | "unchanged" | "skip";

export type PlannedRow = {
  /** Line in the file, so "row 14" means something in their spreadsheet. */
  line: number;
  name: string;
  action: RowAction;
  /** Why this row is being skipped. Empty for every other action. */
  problems: string[];
  /** Columns to write. Blank cells aren't in here at all. */
  payload: Record<string, unknown>;
  /** Set for update/unchanged — the row this one matched. */
  targetId?: string;
  /** Headings shown in the preview as "what this row changes". */
  changes: string[];
};

export type ImportPlan = {
  /** Set when the file can't be used at all — the rest is then empty. */
  fatal?: string;
  /** Headings we didn't recognise. Harmless, but worth saying out loud. */
  ignoredHeaders: string[];
  rows: PlannedRow[];
  creates: PlannedRow[];
  updates: PlannedRow[];
  unchanged: PlannedRow[];
  skipped: PlannedRow[];
};

/** The match key: case-insensitive, and runs of whitespace count as one space. */
export function nameKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function normaliseHeader(h: string) {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

// ---- cell readers, shared by both templates ----

export const readText = (raw: string): ParseResult => ({ value: raw.trim() });

export function readChoice(
  options: { value: string; label: string }[],
  what: string
): (raw: string) => ParseResult {
  return (raw) => {
    const want = normaliseHeader(raw);
    const hit = options.find((o) => normaliseHeader(o.value) === want || normaliseHeader(o.label) === want);
    if (!hit) return { error: `“${raw.trim()}” isn't a ${what}. Use one of: ${options.map((o) => o.value).join(", ")}.` };
    return { value: hit.value };
  };
}

const TRUTHY = ["yes", "y", "true", "1", "needed", "required", "outofstation", "travelling", "traveling"];
const FALSY = ["no", "n", "false", "0", "notneeded", "local", "none"];

export function readYesNo(what: string, unknownAllowed = false): (raw: string) => ParseResult {
  return (raw) => {
    const v = normaliseHeader(raw);
    if (TRUTHY.includes(v)) return { value: true };
    if (FALSY.includes(v)) return { value: false };
    if (unknownAllowed && (v === "unknown" || v === "notsure" || v === "tbc")) return { value: null };
    return { error: `${what} reads “${raw.trim()}”. Write yes or no${unknownAllowed ? " (or unknown)" : ""}.` };
  };
}

export function readWholeNumber(what: string, min: number): (raw: string) => ParseResult {
  return (raw) => {
    const cleaned = raw.trim().replace(/[,\s]/g, "");
    const n = Number(cleaned);
    if (!cleaned || !Number.isFinite(n)) return { error: `${what} reads “${raw.trim()}”, which isn't a number.` };
    if (!Number.isInteger(n)) return { error: `${what} has to be a whole number, not ${n}.` };
    if (n < min) return { error: `${what} can't be less than ${min}.` };
    return { value: n };
  };
}

export function readMoney(what: string): (raw: string) => ParseResult {
  return (raw) => {
    // ₹ 1,20,000 and 120000.50 both mean the same thing to whoever typed it.
    const cleaned = raw.trim().replace(/[₹$€£,\s]/g, "");
    const n = Number(cleaned);
    if (!cleaned || !Number.isFinite(n)) return { error: `${what} reads “${raw.trim()}”, which isn't an amount.` };
    if (n < 0) return { error: `${what} can't be negative.` };
    return { value: n };
  };
}

/** A semicolon-separated list of ceremonies, given as slugs or as their names. */
export function readEventList(raw: string, ctx: ImportContext): ParseResult {
  const parts = raw
    .split(/[;,|]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { value: [] };
  const out: string[] = [];
  const unknown: string[] = [];
  for (const p of parts) {
    const want = normaliseHeader(p);
    if (want === "all") {
      ctx.eventOptions.forEach((o) => out.push(o.value));
      continue;
    }
    if (want === "none") continue;
    const hit = ctx.eventOptions.find((o) => normaliseHeader(o.value) === want || normaliseHeader(o.label) === want);
    if (hit) out.push(hit.value);
    else unknown.push(p);
  }
  if (unknown.length) {
    return {
      error: `No ceremony called ${unknown.map((u) => `“${u}”`).join(", ")}. This wedding has: ${
        ctx.eventOptions.map((o) => o.value).join(", ") || "none yet"
      }.`,
    };
  }
  return { value: Array.from(new Set(out)) };
}

// ---- the template ----

/**
 * The Name on the template's example row.
 *
 * The example is there so nobody has to guess what a filled-in row looks like,
 * and it says to delete itself because plenty of people won't. `buildImportPlan`
 * skips it by name too, so forgetting costs a line in the preview rather than a
 * guest called "Example row".
 */
export const TEMPLATE_EXAMPLE_NAME = "Example row — delete me";

function isTemplateExample(name: string) {
  return nameKey(name) === nameKey(TEMPLATE_EXAMPLE_NAME);
}

/** Header row plus one example row, ready for downloadCSV. */
export function templateRows(fields: ImportField[]): string[][] {
  return [fields.map((f) => f.header), fields.map((f) => f.example)];
}

// ---- the plan ----

function sameValue(a: unknown, b: unknown) {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  // null and "" both mean "nothing here" once a column is written.
  if ((a === null || a === "") && (b === null || b === undefined || b === "")) return true;
  return a === b;
}

/** A row already in the table: its id, its name, and whatever else it carries
 *  (read to work out whether an update would actually change anything). */
export type ImportTargetRow = { id: string; name: string; [column: string]: unknown };

export function buildImportPlan(
  fields: ImportField[],
  rows: CsvRow[],
  existing: ImportTargetRow[],
  ctx: ImportContext
): ImportPlan {
  const empty: ImportPlan = { ignoredHeaders: [], rows: [], creates: [], updates: [], unchanged: [], skipped: [] };
  if (rows.length === 0) return { ...empty, fatal: "That file is empty." };

  // --- headings ---
  const header = rows[0];
  const columnOf = new Map<number, ImportField>();
  const ignoredHeaders: string[] = [];
  header.cells.forEach((cell, idx) => {
    const want = normaliseHeader(cell);
    if (!want) return;
    const hit = fields.find(
      (f) =>
        normaliseHeader(f.header) === want ||
        normaliseHeader(f.column) === want ||
        (f.aliases || []).some((a) => normaliseHeader(a) === want)
    );
    if (hit) columnOf.set(idx, hit);
    else ignoredHeaders.push(cell.trim());
  });

  const nameField = fields.find((f) => f.column === "name")!;
  if (![...columnOf.values()].includes(nameField)) {
    return {
      ...empty,
      ignoredHeaders,
      fatal: "That file has no Name column, so there's nothing to match rows on. Download the template and fill that in instead.",
    };
  }

  // --- what's already here ---
  const byKey = new Map<string, ImportTargetRow>();
  const ambiguous = new Set<string>();
  existing.forEach((row) => {
    const key = nameKey(row.name);
    if (byKey.has(key)) ambiguous.add(key);
    else byKey.set(key, row);
  });

  const seen = new Map<string, number>();
  const planned: PlannedRow[] = [];

  for (const row of rows.slice(1)) {
    const problems: string[] = [];
    const payload: Record<string, unknown> = {};
    const cellAt = (idx: number) => (row.cells[idx] ?? "").trim();

    let name = "";
    columnOf.forEach((field, idx) => {
      const raw = cellAt(idx);
      if (field === nameField) name = raw;
      if (!raw) {
        if (field.required) problems.push(`${field.header} is blank — every row needs one.`);
        return; // blank = leave this column alone
      }
      const out = field.parse(raw, ctx);
      if ("error" in out) problems.push(out.error);
      else payload[field.column] = out.value;
    });

    const key = nameKey(name);
    if (isTemplateExample(name)) {
      planned.push({
        line: row.line,
        name,
        action: "skip",
        problems: ["This is the template's example row — delete it from the file and it stops showing up here."],
        payload,
        changes: [],
      });
      continue;
    }
    if (name && seen.has(key)) {
      problems.push(`The same name is on row ${seen.get(key)} — that row is the one used.`);
    } else if (name) {
      seen.set(key, row.line);
    }
    if (name && ambiguous.has(key)) {
      problems.push(`Two rows here are already called “${name.trim()}”, so there's no telling which to update. Rename one first.`);
    }

    if (problems.length > 0) {
      planned.push({ line: row.line, name, action: "skip", problems, payload, changes: [] });
      continue;
    }

    const match = byKey.get(key);
    // The name is the key, not a field to edit: a matched row keeps the
    // spelling it has, so "  rina   das " finds "Rina Das" without renaming
    // her to that. A new row gets its spaces tidied. Renaming someone is the
    // edit form's job.
    if (match) delete payload.name;
    else if (typeof payload.name === "string") payload.name = payload.name.replace(/\s+/g, " ");
    if (!match) {
      planned.push({
        line: row.line,
        name,
        action: "create",
        problems: [],
        payload,
        changes: Object.keys(payload)
          .filter((c) => c !== "name")
          .map((c) => fields.find((f) => f.column === c)?.header || c),
      });
      continue;
    }

    const before: ImportTargetRow = match;
    const changes = Object.entries(payload)
      .filter(([column, value]) => !sameValue(value, before[column]))
      .map(([column]) => fields.find((f) => f.column === column)?.header || column);
    planned.push({
      line: row.line,
      name,
      action: changes.length === 0 ? "unchanged" : "update",
      problems: [],
      payload,
      targetId: match.id,
      changes,
    });
  }

  return {
    ignoredHeaders,
    rows: planned,
    creates: planned.filter((r) => r.action === "create"),
    updates: planned.filter((r) => r.action === "update"),
    unchanged: planned.filter((r) => r.action === "unchanged"),
    skipped: planned.filter((r) => r.action === "skip"),
  };
}

/**
 * Insert rows, every one carrying the same set of keys.
 *
 * PostgREST reads the column list off the first object in a bulk insert, so a
 * batch where one row happens to have a Notes cell and the next doesn't is a
 * batch where half the notes are silently dropped. Filling every column here —
 * from the cell, else the field's default, else null — is what makes a bulk
 * insert safe.
 */
export function insertPayloads(fields: ImportField[], rows: PlannedRow[], ctx: ImportContext) {
  return rows.map((r) => {
    const out: Record<string, unknown> = {};
    fields.forEach((f) => {
      if (f.column in r.payload) out[f.column] = r.payload[f.column];
      else out[f.column] = f.insertDefault ? f.insertDefault(ctx) : null;
    });
    return out;
  });
}
