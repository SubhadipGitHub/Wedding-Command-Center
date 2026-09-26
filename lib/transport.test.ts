import { describe, expect, it } from "vitest";
import {
  datesBetween,
  dutyState,
  formatShift,
  formatSince,
  isFixFresh,
  isOnDutyAt,
  istLocalToIso,
  nextShiftAfter,
  shiftCovering,
  type DriverShift,
} from "./transport";

/** A moment given as Kolkata wall clock (IST is a fixed +05:30). */
const ist = (wallClock: string) => new Date(`${wallClock}:00+05:30`);

const shift = (work_date: string, start_time: string, end_time: string, id = work_date + start_time): DriverShift => ({
  id,
  driver_id: "d1",
  work_date,
  start_time,
  end_time,
  notes: null,
});

describe("istLocalToIso", () => {
  it("reads a datetime-local value as Kolkata time, whatever the browser's zone", () => {
    expect(istLocalToIso("2026-12-10T14:00")).toBe("2026-12-10T08:30:00.000Z");
    expect(istLocalToIso("2026-12-11T02:15")).toBe("2026-12-10T20:45:00.000Z");
  });

  it("refuses what isn't one", () => {
    expect(istLocalToIso("")).toBeNull();
    expect(istLocalToIso("10/12/2026 2pm")).toBeNull();
  });
});

describe("shift coverage", () => {
  it("covers a day shift from its start up to (not including) its end", () => {
    const s = [shift("2026-12-10", "06:00:00", "14:00:00")];
    expect(isOnDutyAt(s, ist("2026-12-10T06:00"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-10T13:59"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-10T14:00"))).toBe(false);
    expect(isOnDutyAt(s, ist("2026-12-11T07:00"))).toBe(false);
  });

  it("carries an overnight shift into the next morning", () => {
    const s = [shift("2026-12-10", "22:00:00", "06:00:00")];
    expect(isOnDutyAt(s, ist("2026-12-10T21:59"))).toBe(false);
    expect(isOnDutyAt(s, ist("2026-12-10T23:30"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-11T03:00"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-11T06:00"))).toBe(false);
    // The small hours *before* the shift's own date are not part of it.
    expect(isOnDutyAt(s, ist("2026-12-10T03:00"))).toBe(false);
  });

  it("treats 00:00 → 24:00 as the whole day", () => {
    const s = [shift("2026-12-10", "00:00:00", "24:00:00")];
    expect(isOnDutyAt(s, ist("2026-12-10T00:00"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-10T23:59"))).toBe(true);
    expect(isOnDutyAt(s, ist("2026-12-11T00:00"))).toBe(false);
  });

  it("puts a driver with no hours at all on duty around the clock", () => {
    expect(isOnDutyAt([], ist("2026-12-10T03:00"))).toBe(true);
    expect(shiftCovering([], ist("2026-12-10T03:00"))).toBeNull();
  });

  it("says stood down before anything about hours", () => {
    const s = [shift("2026-12-10", "06:00:00", "14:00:00")];
    expect(dutyState({ is_active: false }, [], ist("2026-12-10T08:00"))).toBe("STOOD_DOWN");
    expect(dutyState({ is_active: true }, s, ist("2026-12-10T08:00"))).toBe("ON_DUTY");
    expect(dutyState({ is_active: true }, s, ist("2026-12-10T20:00"))).toBe("OFF_SHIFT");
  });

  it("finds the next shift to start", () => {
    const s = [
      shift("2026-12-11", "06:00:00", "14:00:00", "later"),
      shift("2026-12-10", "18:00:00", "23:00:00", "tonight"),
      shift("2026-12-10", "06:00:00", "12:00:00", "earlier"),
    ];
    expect(nextShiftAfter(s, ist("2026-12-10T13:00"))?.id).toBe("tonight");
    expect(nextShiftAfter(s, ist("2026-12-11T09:00"))).toBeNull();
  });
});

describe("formatShift", () => {
  it("labels an overnight shift", () => {
    expect(formatShift("06:00:00", "23:00:00")).toBe("06:00 – 23:00");
    expect(formatShift("22:00:00", "06:00:00")).toBe("22:00 – 06:00 (next morning)");
    expect(formatShift("00:00:00", "24:00:00")).toBe("00:00 – 24:00");
  });
});

describe("datesBetween", () => {
  it("is inclusive and capped", () => {
    expect(datesBetween("2026-12-30", "2027-01-01")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(datesBetween("2026-01-01", "2030-01-01", 5)).toHaveLength(5);
    expect(datesBetween("", "2026-01-01")).toEqual([]);
  });
});

describe("position freshness", () => {
  const now = new Date("2026-12-10T10:00:00Z");

  it("counts a fix as live for ten minutes, like dispatch does", () => {
    expect(isFixFresh("2026-12-10T09:51:00Z", now)).toBe(true);
    expect(isFixFresh("2026-12-10T09:50:00Z", now)).toBe(false);
    expect(isFixFresh(null, now)).toBe(false);
    expect(isFixFresh("not a date", now)).toBe(false);
  });

  it("says how stale it is in words", () => {
    expect(formatSince("2026-12-10T09:59:40Z", now)).toBe("just now");
    expect(formatSince("2026-12-10T09:54:00Z", now)).toBe("6 min ago");
    expect(formatSince("2026-12-10T07:00:00Z", now)).toBe("3 h ago");
    expect(formatSince("2026-12-09T10:00:00Z", now)).toBe("1 day ago");
    expect(formatSince(null, now)).toBe("never");
  });
});
