import { describe, expect, it } from "vitest";
import { attachmentProblem, attachmentType, describeAttachmentError, formatBytes, previewKind, safeFileName } from "./attachments";

describe("attachments", () => {
  it("refuses a file before upload with a reason a person can act on", () => {
    expect(attachmentProblem({ name: "quote.pdf", type: "application/pdf", size: 1000 })).toBeNull();
    expect(attachmentProblem({ name: "IMG_1.HEIC", type: "image/heic", size: 1000 })).toMatch(/HEIC photo.*JPEG/);
    expect(attachmentProblem({ name: "logo.svg", type: "image/svg+xml", size: 1000 })).toMatch(/can't be attached\. Only photos/);
    expect(attachmentProblem({ name: "blank.txt", type: "text/plain", size: 0 })).toMatch(/is empty/);
    expect(attachmentProblem({ name: "big.pdf", type: "application/pdf", size: 20 * 1024 * 1024 })).toMatch(/up to 15 MB/);
  });

  it("turns storage and database failures into plain words", () => {
    expect(describeAttachmentError(new TypeError("Failed to fetch"), "add", true)).toMatch(/couldn't reach the server/);
    expect(describeAttachmentError(null, "add", false)).toMatch(/offline/);
    expect(describeAttachmentError({ message: "new row violates row-level security policy" }, "add", true)).toMatch(/doesn't allow adding files/);
    expect(describeAttachmentError({ message: "new row violates row-level security policy" }, "open", true)).toMatch(/doesn't include its files/);
    expect(describeAttachmentError({ message: "Bucket not found" }, "add", true)).toMatch(/isn't set up/);
    expect(describeAttachmentError({ message: "jwt expired" }, "add", true)).toMatch(/sign-in has expired/);
    expect(describeAttachmentError({ message: "mime type image/svg+xml is not supported" }, "add", true)).toMatch(/kind of file/);
    expect(describeAttachmentError({ message: "The object exceeded the maximum allowed size" }, "add", true)).toMatch(/15 MB/);
    expect(
      describeAttachmentError({ message: 'insert or update on table "attachments" violates foreign key constraint "attachments_vendor_id_fkey"' }, "add", true)
    ).toMatch(/no longer exists/);
    expect(describeAttachmentError({ message: "That file belongs to a different wedding." }, "add", true)).toMatch(/no longer exists/);
  });

  it("never shows a raw developer message", () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(describeAttachmentError({ message: "duplicate key value violates unique constraint" }, "add", true)).toBe(
        "Something went wrong saving the file. Please try again."
      );
      expect(describeAttachmentError({ message: "weird" }, "delete", true)).toMatch(/deleting the file/);
    } finally {
      console.warn = warn;
    }
  });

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
