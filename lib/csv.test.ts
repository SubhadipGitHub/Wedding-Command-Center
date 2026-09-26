import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

const cells = (text: string) => parseCsv(text).map((r) => r.cells);

describe("parseCsv", () => {
  it("reads plain rows, with CRLF or LF", () => {
    expect(cells("Name,Phone\r\nRina,98\r\n")).toEqual([
      ["Name", "Phone"],
      ["Rina", "98"],
    ]);
    expect(cells("a,b\nc,d")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("keeps quoted commas, escaped quotes and embedded newlines inside the field", () => {
    expect(cells('Name,Notes\n"Das, Rina","Said ""yes""\nby phone"')).toEqual([
      ["Name", "Notes"],
      ["Das, Rina", 'Said "yes"\nby phone'],
    ]);
  });

  it("reports the line a record starts on, even after a multi-line field", () => {
    const rows = parseCsv('Name,Notes\n"A","one\ntwo"\nB,x');
    expect(rows.map((r) => r.line)).toEqual([1, 2, 4]);
  });

  it("strips a UTF-8 BOM", () => {
    expect(cells("﻿Name\nRina")[0]).toEqual(["Name"]);
  });

  it("sniffs semicolon- and tab-separated files", () => {
    expect(cells("Name;Phone\nRina;98")[1]).toEqual(["Rina", "98"]);
    expect(cells("Name\tPhone\nRina\t98")[1]).toEqual(["Rina", "98"]);
  });

  it("drops rows that are entirely blank", () => {
    expect(cells("Name,Phone\n,\n\nRina,98\n , \n")).toEqual([
      ["Name", "Phone"],
      ["Rina", "98"],
    ]);
  });
});

describe("toCsv", () => {
  it("quotes only what needs quoting, and round-trips through parseCsv", () => {
    const rows = [
      ["Name", "Notes", "Count"],
      ["Das, Rina", 'She said "yes"', 3],
      ["Plain", null, undefined],
    ];
    const text = toCsv(rows);
    expect(text.split("\r\n")[1]).toBe('"Das, Rina","She said ""yes""",3');
    expect(cells(text)).toEqual([
      ["Name", "Notes", "Count"],
      ["Das, Rina", 'She said "yes"', "3"],
      ["Plain", "", ""],
    ]);
  });
});
