import { describe, expect, it } from "vitest";
import {
  buildImportPlan,
  insertPayloads,
  nameKey,
  readEventList,
  readMoney,
  readText,
  readWholeNumber,
  readYesNo,
  TEMPLATE_EXAMPLE_NAME,
  type ImportContext,
  type ImportField,
  type ImportTargetRow,
} from "./bulkImport";
import { parseCsv } from "./csv";

const ctx: ImportContext = {
  eventOptions: [
    { value: "haldi", label: "Haldi" },
    { value: "wedding", label: "Wedding ceremony" },
    { value: "reception", label: "Reception" },
  ],
};

// A cut-down guest template: enough columns to exercise every rule.
const fields: ImportField[] = [
  { header: "Name", column: "name", required: true, accepts: "", example: TEMPLATE_EXAMPLE_NAME, parse: readText },
  { header: "Phone", column: "contact", aliases: ["Contact"], accepts: "", example: "", parse: readText },
  {
    header: "Invited",
    column: "invited_count",
    accepts: "",
    example: "2",
    insertDefault: () => 1,
    parse: readWholeNumber("Invited", 1),
  },
  {
    header: "Needs room",
    column: "accommodation_needed",
    accepts: "",
    example: "yes",
    parse: readYesNo("Needs room", true),
  },
  {
    header: "Events",
    column: "events_invited",
    accepts: "",
    example: "all",
    insertDefault: (c) => c.eventOptions.map((o) => o.value),
    parse: readEventList,
  },
];

const existing: ImportTargetRow[] = [
  { id: "g1", name: "Rina Das", contact: "+919800000001", invited_count: 2, accommodation_needed: null, events_invited: ["wedding"] },
  { id: "g2", name: "Arnab Sen", contact: null, invited_count: 1, accommodation_needed: false, events_invited: [] },
  { id: "g3", name: "Twin", contact: null, invited_count: 1 },
  { id: "g4", name: "twin", contact: null, invited_count: 1 },
];

const plan = (csv: string) => buildImportPlan(fields, parseCsv(csv), existing, ctx);

describe("nameKey", () => {
  it("ignores case and runs of spaces", () => {
    expect(nameKey("  rina   DAS ")).toBe(nameKey("Rina Das"));
  });
});

describe("buildImportPlan", () => {
  it("matches an existing name as an update, case- and space-insensitively", () => {
    const p = plan("Name,Phone\n  rina   das ,+919800000009");
    expect(p.updates).toHaveLength(1);
    expect(p.updates[0].targetId).toBe("g1");
    expect(p.updates[0].changes).toEqual(["Phone"]);
    // …and keeps the spelling on file rather than renaming her to what was typed.
    expect(p.updates[0].payload).not.toHaveProperty("name");
  });

  it("creates a row for a name that isn't there, with its spaces tidied", () => {
    const p = plan("Name,Invited\nNew   Guest,3");
    expect(p.creates).toHaveLength(1);
    expect(p.creates[0].payload).toEqual({ name: "New Guest", invited_count: 3 });
  });

  it("leaves a blank cell alone rather than wiping the column", () => {
    const p = plan("Name,Phone,Invited\nRina Das,,5");
    expect(p.updates[0].payload).not.toHaveProperty("contact");
    expect(p.updates[0].changes).toEqual(["Invited"]);
  });

  it("reports a row that changes nothing as unchanged", () => {
    const p = plan("Name,Invited,Events\nRina Das,2,Wedding ceremony");
    expect(p.unchanged).toHaveLength(1);
    expect(p.updates).toHaveLength(0);
  });

  it("skips a bad row with its line number and still takes the rest", () => {
    const p = plan("Name,Invited\nGood One,2\nBad One,two\nGood Two,1");
    expect(p.creates.map((r) => r.name)).toEqual(["Good One", "Good Two"]);
    expect(p.skipped).toHaveLength(1);
    expect(p.skipped[0].line).toBe(3);
    expect(p.skipped[0].problems[0]).toMatch(/isn't a number/);
  });

  it("uses the first of two rows with the same name", () => {
    const p = plan("Name,Invited\nSame Name,1\nsame  name,2");
    expect(p.creates).toHaveLength(1);
    expect(p.skipped[0].problems[0]).toMatch(/row 2/);
  });

  it("won't guess between two existing rows with one name", () => {
    const p = plan("Name,Phone\nTWIN,+919800000002");
    expect(p.skipped).toHaveLength(1);
    expect(p.skipped[0].problems[0]).toMatch(/no telling which/);
  });

  it("skips the template's own example row", () => {
    const p = plan(`Name,Invited\n${TEMPLATE_EXAMPLE_NAME},2`);
    expect(p.creates).toHaveLength(0);
    expect(p.skipped).toHaveLength(1);
  });

  it("needs a blank Name filled in", () => {
    const p = plan("Name,Invited\n,2");
    expect(p.skipped[0].problems[0]).toMatch(/Name is blank/);
  });

  it("refuses a file with no Name column", () => {
    const p = plan("Phone,Invited\n98,2");
    expect(p.fatal).toMatch(/no Name column/);
    expect(p.rows).toHaveLength(0);
  });

  it("names the columns it ignores, and accepts aliases", () => {
    const p = plan("Name,Contact,Room assigned\nArnab Sen,+919800000003,Room 4");
    expect(p.ignoredHeaders).toEqual(["Room assigned"]);
    expect(p.updates[0].payload.contact).toBe("+919800000003");
  });

  it("says the file is empty", () => {
    expect(plan("").fatal).toMatch(/empty/);
  });
});

describe("insertPayloads", () => {
  it("gives every row the same keys, so PostgREST keeps every column", () => {
    const p = plan("Name,Phone\nA New,+919800000004\nB New,");
    const rows = insertPayloads(fields, p.creates, ctx);
    expect(rows.map((r) => Object.keys(r).sort())).toEqual([
      ["accommodation_needed", "contact", "events_invited", "invited_count", "name"],
      ["accommodation_needed", "contact", "events_invited", "invited_count", "name"],
    ]);
    expect(rows[1]).toEqual({
      name: "B New",
      contact: null,
      invited_count: 1,
      accommodation_needed: null,
      events_invited: ["haldi", "wedding", "reception"],
    });
  });
});

describe("cell readers", () => {
  it("reads yes/no words, and unknown only where allowed", () => {
    expect(readYesNo("x")("Yes")).toEqual({ value: true });
    expect(readYesNo("x")("local")).toEqual({ value: false });
    expect(readYesNo("x", true)("TBC")).toEqual({ value: null });
    expect(readYesNo("x")("TBC")).toHaveProperty("error");
  });

  it("reads rupee amounts however they were typed", () => {
    expect(readMoney("Cost")("₹ 1,20,000")).toEqual({ value: 120000 });
    expect(readMoney("Cost")("120000.50")).toEqual({ value: 120000.5 });
    expect(readMoney("Cost")("-5")).toHaveProperty("error");
    expect(readMoney("Cost")("lots")).toHaveProperty("error");
  });

  it("reads whole numbers with a floor", () => {
    expect(readWholeNumber("Invited", 1)("1,000")).toEqual({ value: 1000 });
    expect(readWholeNumber("Invited", 1)("2.5")).toHaveProperty("error");
    expect(readWholeNumber("Invited", 1)("0")).toHaveProperty("error");
  });

  it("reads ceremonies by slug or name, 'all' and 'none', and names the unknown", () => {
    expect(readEventList("haldi; Reception", ctx)).toEqual({ value: ["haldi", "reception"] });
    expect(readEventList("all", ctx)).toEqual({ value: ["haldi", "wedding", "reception"] });
    expect(readEventList("none", ctx)).toEqual({ value: [] });
    expect(readEventList("haldi, haldi", ctx)).toEqual({ value: ["haldi"] });
    const bad = readEventList("sangeet", ctx);
    expect(bad).toHaveProperty("error");
    expect((bad as { error: string }).error).toMatch(/sangeet/);
  });
});
