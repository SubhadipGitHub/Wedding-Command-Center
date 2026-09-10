// CSV in and out, with no dependency.
//
// The "out" half started life inside app/page.tsx as the Export buttons'
// helper. It moved here when bulk upload needed the same escaping to build a
// blank template, and brought the "in" half along with it.

export type CsvCell = string | number | null | undefined;

/** One record from a parsed file, with the physical line it started on so an
 *  error can point at a row number the reader can find in their spreadsheet. */
export type CsvRow = { line: number; cells: string[] };

function escapeCell(v: CsvCell) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCsv(rows: CsvCell[][]) {
  return rows.map((r) => r.map(escapeCell).join(",")).join("\r\n");
}

/** Hands the browser a .csv file. The BOM is what makes Excel open a UTF-8
 *  file as UTF-8 rather than as the local codepage. */
export function downloadCSV(filename: string, rows: CsvCell[][]) {
  const blob = new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Excel on a machine with a comma decimal separator writes semicolons, and
// anyone who exported from Sheets as TSV has tabs. Guessing from the header
// line costs nothing and saves a confusing "everything is in one column".
function sniffDelimiter(text: string) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const counts: [string, number][] = [
    [",", (firstLine.match(/,/g) || []).length],
    [";", (firstLine.match(/;/g) || []).length],
    ["\t", (firstLine.match(/\t/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/**
 * RFC 4180 reader: double quotes group a field, `""` is a literal quote inside
 * one, and a newline inside quotes belongs to the field rather than ending the
 * record. Rows that are entirely blank are dropped — trailing newlines and the
 * empty rows a spreadsheet leaves behind shouldn't read as empty guests.
 */
export function parseCsv(text: string): CsvRow[] {
  const src = text.replace(/^﻿/, "");
  const delimiter = sniffDelimiter(src);
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  let line = 1;
  let recordLine = 1;

  const endRecord = () => {
    cells.push(field);
    field = "";
    rows.push({ line: recordLine, cells });
    cells = [];
  };

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      if (ch === "\n") line++;
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      cells.push(field);
      field = "";
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      endRecord();
      if (ch === "\r" && src[i + 1] === "\n") i++;
      i++;
      line++;
      recordLine = line;
      continue;
    }
    field += ch;
    i++;
  }
  if (field !== "" || cells.length > 0) endRecord();

  return rows.filter((r) => r.cells.some((c) => c.trim() !== ""));
}
