import { describe, expect, it } from "vitest";
import { describeReminders, formatReplyBy, MAX_REMINDERS, reminderMessage, reminderState } from "./reminders";

const now = new Date("2026-10-20T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

describe("reminderState", () => {
  it("only chases guests awaiting a reply", () => {
    for (const s of ["draft", "confirmed", "declined"] as const) {
      expect(reminderState({ rsvp_status: s }, now).kind).toBe("not-awaiting");
    }
    expect(reminderState({ rsvp_status: null }, now).kind).toBe("not-awaiting"); // null reads as draft
  });

  it("is due for a pending guest with no history (sent before the stamp existed)", () => {
    expect(reminderState({ rsvp_status: "pending" }, now)).toEqual({ kind: "due", count: 0, lastAt: null });
  });

  it("lets a fresh invitation be read before the first nudge", () => {
    const s = reminderState({ rsvp_status: "pending", invite_sent_at: daysAgo(1) }, now);
    expect(s.kind).toBe("resting");
    expect(reminderState({ rsvp_status: "pending", invite_sent_at: daysAgo(3) }, now).kind).toBe("due");
  });

  it("rests for three days after a reminder, counting from the reminder", () => {
    const g = { rsvp_status: "pending" as const, invite_sent_at: daysAgo(20), last_reminded_at: daysAgo(2), reminder_count: 1 };
    const s = reminderState(g, now);
    expect(s).toEqual({ kind: "resting", count: 1, lastAt: g.last_reminded_at, dueAt: new Date(now.getTime() + 86_400_000).toISOString() });
    expect(reminderState({ ...g, last_reminded_at: daysAgo(4) }, now).kind).toBe("due");
  });

  it("stops at two reminders", () => {
    expect(MAX_REMINDERS).toBe(2);
    const s = reminderState({ rsvp_status: "pending", last_reminded_at: daysAgo(30), reminder_count: 2 }, now);
    expect(s.kind).toBe("capped");
  });
});

describe("describeReminders", () => {
  it("says where a pending guest stands", () => {
    expect(describeReminders({ rsvp_status: "pending" }, now)).toBe("not reminded yet");
    expect(describeReminders({ rsvp_status: "pending", invite_sent_at: daysAgo(6) }, now)).toBe("invited 6 days ago, not reminded yet");
    expect(describeReminders({ rsvp_status: "pending", reminder_count: 1, last_reminded_at: daysAgo(1) }, now)).toBe(
      "reminded once, yesterday"
    );
    expect(describeReminders({ rsvp_status: "pending", reminder_count: 2, last_reminded_at: daysAgo(0) }, now)).toBe(
      "reminded twice, today — call instead"
    );
  });

  it("says nothing for anyone not awaiting a reply", () => {
    expect(describeReminders({ rsvp_status: "confirmed", reminder_count: 1 }, now)).toBeNull();
  });
});

describe("reminderMessage", () => {
  const link = "https://example.com/rsvp/abc";

  it("names the guest, puts the link on its own line, and keeps no as a fine answer", () => {
    const msg = reminderMessage({ name: " Rina ", link, dateLine: "10–13 December 2026 · Kolkata", replyBy: "2026-11-15", signOff: "Subhadip & Sneha" });
    const lines = msg.split("\n");
    expect(lines[0]).toBe("Hi Rina, a gentle reminder from us — we know how busy things get. 🙏");
    expect(lines[2]).toBe(
      "We'd love to know whether you can join us for the wedding (10–13 December 2026 · Kolkata). Could you let us know by Sunday, 15 November? Your personal link:"
    );
    expect(lines[3]).toBe(link);
    expect(msg).toMatch(/Yes or no, either answer helps us plan\./);
    expect(lines[lines.length - 1]).toBe("— Subhadip & Sneha");
  });

  it("reads cleanly with every optional part missing", () => {
    const msg = reminderMessage({ name: "Rina", link });
    expect(msg).toContain("join us for the wedding. Could you let us know when you get a moment?");
    expect(msg).not.toMatch(/undefined|null|\(\)|—\s*$/);
    expect(msg.trim().split("\n").pop()).toBe("Yes or no, either answer helps us plan.");
  });

  it("stays within a WhatsApp-friendly length", () => {
    const words = reminderMessage({ name: "Rina", link, dateLine: "10–13 December 2026 · Kolkata", replyBy: "2026-11-15", signOff: "Subhadip & Sneha" })
      .split(/\s+/)
      .filter(Boolean).length;
    expect(words).toBeLessThanOrEqual(60);
  });
});

describe("formatReplyBy", () => {
  it("reads a date the way a relative would say it", () => {
    expect(formatReplyBy("2026-11-15")).toBe("Sunday, 15 November");
  });
});
