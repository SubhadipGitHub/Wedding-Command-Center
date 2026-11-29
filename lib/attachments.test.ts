import { describe, expect, it } from "vitest";
import { attachmentType, formatBytes, previewKind, safeFileName } from "./attachments";

describe("attachments", () => {
  it("knows how to show each kind of file", () => {
    expect(previewKind("image/jpeg", "a.jpg")).toBe("image");
    expect(previewKind(null, "Receipt.PNG")).toBe("image");
    expect(previewKind("application/pdf", "x")).toBe("pdf");
    expect(previewKind("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "q.xlsx")).toBe("sheet");
    expect(previewKind("application/octet-stream", "old.xls")).toBe("sheet");
    expect(previewKind("text/csv", "list.csv")).toBe("csv");
    expect(previewKind("application/msword", "letter.doc")).toBe("none");
  });

  it("takes only what the bucket accepts, falling back on the extension", () => {
    expect(attachmentType({ name: "a.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(attachmentType({ name: "quote.xlsx", type: "" })).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(attachmentType({ name: "logo.svg", type: "image/svg+xml" })).toBeNull();
    expect(attachmentType({ name: "page.html", type: "text/html" })).toBeNull();
  });

  it("makes a name safe for a storage path", () => {
    expect(safeFileName("Hotel quote (final) 2.PDF")).toBe("Hotel-quote-final-2.pdf");
    expect(safeFileName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeFileName("")).toBe("file");
  });

  it("says a size in words", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatBytes(null)).toBe("");
  });
});
