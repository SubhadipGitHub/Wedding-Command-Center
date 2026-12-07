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

// ---- planning (20261007) --------------------------------------------------
import {
  estimateHireCost,
  estimateRideMinutes,
  formatAvailability,
  formatRate,
  hireDays,
  isVehicleAvailableAt,
  rideOverlaps,
} from "./transport";

describe("estimateRideMinutes", () => {
  it("matches the SQL twin for the airport to the city (50 min in Postgres)", () => {
    expect(estimateRideMinutes({ lat: 22.6547, lng: 88.4467 }, { lat: 22.5726, lng: 88.3639 })).toBe(50);
  });
  it("never goes under 20 minutes, and is null without both points", () => {
    expect(estimateRideMinutes({ lat: 22.5, lng: 88.3 }, { lat: 22.5, lng: 88.3 })).toBe(20);
    expect(estimateRideMinutes(null, { lat: 1, lng: 1 })).toBeNull();
  });
  it("caps at ten hours", () => {
    expect(estimateRideMinutes({ lat: 22.5, lng: 88.3 }, { lat: 28.6, lng: 77.2 })).toBe(600);
  });
});

describe("rideOverlaps", () => {
  const r = (t: string, m: number | null) => ({ scheduled_time: ist(t).toISOString(), est_duration_minutes: m });
  it("uses each ride's estimate", () => {
    expect(rideOverlaps(r("2026-12-10T10:00", 120), r("2026-12-10T11:30", 30))).toBe(true);
    expect(rideOverlaps(r("2026-12-10T10:00", 60), r("2026-12-10T11:30", 30))).toBe(false);
  });
  it("treats a missing estimate as 90 minutes and touching ends as free", () => {
    expect(rideOverlaps(r("2026-12-10T10:00", null), r("2026-12-10T11:29", 10))).toBe(true);
    expect(rideOverlaps(r("2026-12-10T10:00", null), r("2026-12-10T11:30", 10))).toBe(false);
  });
});

describe("isVehicleAvailableAt", () => {
  const day = { hire_start: "2026-12-09", hire_end: "2026-12-12", avail_from: "08:00:00", avail_to: "20:00:00" };
  it("respects daily hours and hire dates", () => {
    expect(isVehicleAvailableAt(day, ist("2026-12-10T10:00"))).toBe(true);
    expect(isVehicleAvailableAt(day, ist("2026-12-10T20:00"))).toBe(false);
    expect(isVehicleAvailableAt(day, ist("2026-12-13T10:00"))).toBe(false);
  });
  it("handles overnight hours and all-day cars", () => {
    const night = { ...day, avail_from: "22:00", avail_to: "06:00" };
    expect(isVehicleAvailableAt(night, ist("2026-12-10T23:30"))).toBe(true);
    expect(isVehicleAvailableAt(night, ist("2026-12-10T05:59"))).toBe(true);
    expect(isVehicleAvailableAt(night, ist("2026-12-10T12:00"))).toBe(false);
    expect(isVehicleAvailableAt({ ...day, avail_from: null, avail_to: null }, ist("2026-12-10T03:00"))).toBe(true);
  });
  it("formats the window", () => {
    expect(formatAvailability(day)).toBe("08–20");
    expect(formatAvailability({ avail_from: "07:30", avail_to: "21:00" })).toBe("07:30–21");
    expect(formatAvailability({ avail_from: null, avail_to: null })).toBe("24h");
  });
});

describe("estimateHireCost", () => {
  const extras = [
    { label: "Driver bata", amount: 300, basis: "DAY" as const },
    { label: "Airport parking", amount: 100, basis: "TRIP" as const },
    { label: "Permit", amount: 500, basis: "ONCE" as const },
    { label: "Toll", amount: 0, basis: "ACTUALS" as const },
  ];
  const usage = { days: 3, hours: 30, km: 300, trips: 4 };
  it("fixed per day multiplies by days; per hire does not", () => {
    expect(estimateHireCost({ rate_type: "FIXED", rate_amount: 2500, rate_per: "DAY" }, usage).total).toBe(7500);
    expect(estimateHireCost({ rate_type: "FIXED", rate_amount: 9000, rate_per: "HIRE" }, usage).total).toBe(9000);
  });
  it("package bills overage beyond the daily allowance, plus extras", () => {
    const c = estimateHireCost(
      { rate_type: "PACKAGE", rate_amount: 3000, pkg_hours: 8, pkg_km: 80, extra_hour_rate: 250, extra_km_rate: 18, extra_charges: extras },
      usage
    );
    expect(c.base).toBe(9000);
    expect(c.extraHours).toBe(6 * 250);
    expect(c.extraKm).toBe(60 * 18);
    expect(c.extras).toBe(900 + 400 + 500);
    expect(c.actuals).toEqual(["Toll"]);
    expect(c.total).toBe(9000 + 1500 + 1080 + 1800);
  });
  it("counts hire days inclusively", () => {
    expect(hireDays({ hire_start: "2026-12-09", hire_end: "2026-12-12" })).toBe(4);
    expect(hireDays({ hire_start: null, hire_end: null })).toBe(1);
  });
  it("formats the rate compactly", () => {
    expect(formatRate({ rate_type: "FIXED", rate_amount: 2500, rate_per: "DAY" })).toBe("₹2,500/day");
    expect(
      formatRate({ rate_type: "PACKAGE", rate_amount: 3000, pkg_hours: 8, pkg_km: 80, extra_hour_rate: 250, extra_km_rate: 18 })
    ).toBe("8h·80km ₹3,000 +₹250/h +₹18/km");
    expect(formatRate({ rate_type: "FIXED", rate_amount: null })).toBeNull();
  });
});

describe("isoToIstLocal", () => {
  it("round-trips with istLocalToIso", async () => {
    const { isoToIstLocal } = await import("./transport");
    expect(isoToIstLocal(istLocalToIso("2026-12-10T07:05")!)).toBe("2026-12-10T07:05");
  });
});

import { carDriverFor, isManual, vehicleFit, type DriverShift as Shift } from "./transport";

describe("manual rides: booking a car by hand", () => {
  const car = { id: "car1", seats: 4, hire_start: "2026-12-08", hire_end: "2026-12-16", avail_from: null, avail_to: null };
  const at = "2026-12-10T06:00:00.000Z"; // 11:30 IST
  const probe = { ride_id: "new", scheduled_time: at, est_duration_minutes: 60 };

  it("a free car fits", () => {
    expect(vehicleFit(car, [], probe, 3)).toBe("free");
  });

  it("refuses too few seats before anything else", () => {
    expect(vehicleFit(car, [], probe, 5)).toBe("small");
  });

  it("refuses a car outside its hire dates", () => {
    expect(vehicleFit({ ...car, hire_end: "2026-12-09" }, [], probe, 2)).toBe("off");
  });

  it("refuses a car another live ride holds at an overlapping time", () => {
    const other = { ride_id: "r2", vehicle_id: "car1", status: "SCHEDULED" as const, scheduled_time: "2026-12-10T06:30:00.000Z", est_duration_minutes: 45 };
    expect(vehicleFit(car, [other], probe, 2)).toBe("busy");
    expect(vehicleFit(car, [{ ...other, status: "CANCELLED" as const }], probe, 2)).toBe("free");
    expect(vehicleFit(car, [{ ...other, vehicle_id: "car2" }], probe, 2)).toBe("free");
    // The ride being re-pointed does not block itself.
    expect(vehicleFit(car, [{ ...other, ride_id: "new" }], probe, 2)).toBe("free");
  });

  it("the ride follows whoever drives the car, on duty first, then longest-serving", () => {
    const drivers = [
      { driver_id: "late", vehicle_id: "car1", is_active: true, created_at: "2026-11-02" },
      { driver_id: "early", vehicle_id: "car1", is_active: true, created_at: "2026-11-01" },
      { driver_id: "other", vehicle_id: "car2", is_active: true, created_at: "2026-10-01" },
      { driver_id: "gone", vehicle_id: "car1", is_active: false, created_at: "2026-10-01" },
    ];
    expect(carDriverFor("car1", drivers, {}, new Date(at))).toBe("early");
    // "early" is rostered for another day only, so "late" is the one on duty.
    const offShift: Shift = { driver_id: "early", work_date: "2026-12-11", start_time: "08:00", end_time: "20:00" } as Shift;
    expect(carDriverFor("car1", drivers, { early: [offShift] }, new Date(at))).toBe("late");
    expect(carDriverFor("car3", drivers, {}, new Date(at))).toBeNull();
    expect(carDriverFor(null, drivers, {}, new Date(at))).toBeNull();
  });

  it("only MANUAL is manual; a ride from before the column is AUTO", () => {
    expect(isManual({ dispatch_mode: "MANUAL" })).toBe(true);
    expect(isManual({ dispatch_mode: "AUTO" })).toBe(false);
    expect(isManual({})).toBe(false);
  });
});

import { availabilityNote, availableCars } from "./transport";

describe("the car list offers only cars free for the ride", () => {
  const base = { hire_start: "2026-12-08", hire_end: "2026-12-16", avail_from: null, avail_to: null };
  const cars = [
    { id: "innova", vehicle_name: "Innova", seats: 6, ...base },
    { id: "dzire", vehicle_name: "Dzire", seats: 4, ...base },
    { id: "late", vehicle_name: "Ertiga", seats: 6, ...base, hire_start: "2026-12-12" },
    { id: "booked", vehicle_name: "Crysta", seats: 7, ...base },
  ];
  const at = "2026-12-10T06:00:00.000Z";
  const rides = [
    { ride_id: "r1", vehicle_id: "booked", status: "SCHEDULED" as const, scheduled_time: "2026-12-10T06:30:00.000Z", est_duration_minutes: 60 },
  ];

  it("lists the free ones A–Z and counts the rest by reason", () => {
    const { free, hidden } = availableCars(cars, rides, at, 60, 5);
    expect(free.map((v) => v.id)).toEqual(["innova"]);
    expect(hidden).toEqual({ small: 1, off: 1, busy: 1 });
    expect(availabilityNote(free.length, hidden, true)).toBe("1 free · 1 booked then, 1 not hired then, 1 too few seats");
  });

  it("a ride's own booking doesn't hide its car", () => {
    expect(availableCars(cars, rides, at, 60, 2, "r1").free.map((v) => v.id)).toEqual(["booked", "dzire", "innova"]);
  });

  it("without a time only seats count, and says so", () => {
    const { free, hidden } = availableCars(cars, rides, null, 60, 5);
    expect(free.map((v) => v.id)).toEqual(["booked", "late", "innova"]);
    expect(availabilityNote(free.length, hidden, false)).toBe("3 free — pick a time to check bookings · 1 too few seats");
  });

  it("says plainly when nothing is free", () => {
    expect(availabilityNote(0, { busy: 2 }, true)).toBe("No car is free then · 2 booked then");
  });
});

import { friendlyRideError, guestClash, isHiredOn, formatRideWindow } from "./transport";

describe("no guest in two rides at once", () => {
  const at = "2026-12-10T05:00:00.000Z"; // 10:30 IST
  const rides = [
    { ride_id: "a", status: "SCHEDULED" as const, scheduled_time: at, est_duration_minutes: 45 },
    { ride_id: "b", status: "CANCELLED" as const, scheduled_time: at, est_duration_minutes: 45 },
    { ride_id: "c", status: "PENDING_DISPATCH" as const, scheduled_time: "2026-12-10T08:00:00.000Z", est_duration_minutes: 30 },
  ];
  const links = [
    { ride_id: "a", guest_id: "asha" },
    { ride_id: "b", guest_id: "ravi" },
    { ride_id: "c", guest_id: "ravi" },
  ];

  it("finds the guest already on an overlapping live ride", () => {
    const hit = guestClash(["ravi", "asha"], rides, links, { scheduled_time: "2026-12-10T05:30:00.000Z", est_duration_minutes: 30 });
    expect(hit?.guestId).toBe("asha");
    expect(hit?.ride.ride_id).toBe("a");
  });

  it("ignores cancelled rides, the ride itself, and rides that only touch", () => {
    expect(guestClash(["ravi"], rides, links, { scheduled_time: at, est_duration_minutes: 30 })).toBeNull();
    expect(guestClash(["asha"], rides, links, { ride_id: "a", scheduled_time: at, est_duration_minutes: 45 })).toBeNull();
    // a ends 11:15 IST; a ride starting then is fine.
    expect(guestClash(["asha"], rides, links, { scheduled_time: "2026-12-10T05:45:00.000Z", est_duration_minutes: 30 })).toBeNull();
  });

  it("counts a queued request: the guest is still waiting for it", () => {
    expect(guestClash(["ravi"], rides, links, { scheduled_time: "2026-12-10T08:15:00.000Z", est_duration_minutes: 30 })?.ride.ride_id).toBe("c");
  });

  it("formats a ride's window in Kolkata time", () => {
    expect(formatRideWindow(rides[0])).toBe("10:30–11:15");
  });
});

describe("refusals in plain words", () => {
  const guestErr = {
    message: "Asha Rao already has a ride 10:30–11:15 on 10 Dec (Airport → Hotel). Nobody can be in two cars at once — change the time, or cancel the other ride first.",
    hint: "RIDE_GUEST_OVERLAP",
  };

  it("the family reads the database's sentence as it is", () => {
    expect(friendlyRideError(guestErr, "family")).toBe(guestErr.message);
  });

  it("a guest is spoken to directly, with the time they already have", () => {
    expect(friendlyRideError(guestErr, "guest")).toBe(
      "You already have a cab booked for 10:30–11:15 on 10 Dec. Cancel that one first, or choose a time after it ends."
    );
  });

  it("a guest never reads about another guest's car", () => {
    const carErr = { message: "Innova (WB 1234) is already booked 10:30–11:15 on 10 Dec for Asha Rao.", hint: "RIDE_CAR_OVERLAP" };
    expect(friendlyRideError(carErr, "guest")).not.toMatch(/Asha/);
  });

  it("anything else passes through", () => {
    expect(friendlyRideError({ message: "Pick a time between 8 and 16 December 2026" }, "guest")).toBe("Pick a time between 8 and 16 December 2026");
  });
});

describe("timeline: cars hired on a day", () => {
  it("is inside the hire dates, inclusive, or open when none are set", () => {
    const v = { hire_start: "2026-12-08", hire_end: "2026-12-12" };
    expect(isHiredOn(v, "2026-12-08")).toBe(true);
    expect(isHiredOn(v, "2026-12-12")).toBe(true);
    expect(isHiredOn(v, "2026-12-13")).toBe(false);
    expect(isHiredOn(v, "2026-12-07")).toBe(false);
    expect(isHiredOn({ hire_start: null, hire_end: null }, "2026-01-01")).toBe(true);
  });
});
