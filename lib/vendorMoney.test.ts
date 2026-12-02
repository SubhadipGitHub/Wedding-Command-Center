import { describe, expect, it } from "vitest";
import { matchesMoneyFocus, unlinkedFleetCost, vendorMoneyById } from "./vendorMoney";

const car = (vendor_id: string | null, total_cost: number | null, amount_paid = 0) => ({ vendor_id, total_cost, amount_paid });

describe("vendorMoneyById", () => {
  it("gives a transport vendor with no total of its own its cars' hire costs", () => {
    const m = vendorMoneyById([{ id: "t", total_cost: null, amount_paid: 0 }], [car("t", 9500), car("t", 9500, 2000), car("t", null)]);
    expect(m.t).toEqual({ cost: 19000, paid: 2000, fromCars: 3 });
  });

  it("keeps a vendor's own total, so its cars are not counted twice", () => {
    const m = vendorMoneyById([{ id: "t", total_cost: 50000, amount_paid: 10000 }], [car("t", 9500, 9500)]);
    expect(m.t).toEqual({ cost: 50000, paid: 10000, fromCars: 0 });
  });

  it("takes the larger of the vendor's and the cars' payments rather than adding them", () => {
    const m = vendorMoneyById([{ id: "t", total_cost: null, amount_paid: 5000 }], [car("t", 20000, 3000)]);
    expect(m.t.paid).toBe(5000);
  });

  it("leaves a vendor whose cars have no cost alone", () => {
    const m = vendorMoneyById([{ id: "t", total_cost: null, amount_paid: 0 }], [car("t", null)]);
    expect(m.t).toEqual({ cost: 0, paid: 0, fromCars: 0 });
  });
});

describe("unlinkedFleetCost", () => {
  it("counts only priced cars with no vendor", () => {
    expect(unlinkedFleetCost([car(null, 4000), car(null, null), car("t", 9000)])).toEqual({ cars: 1, cost: 4000 });
  });
});

describe("matchesMoneyFocus", () => {
  it("sorts a row under each tile", () => {
    expect(matchesMoneyFocus(1000, 400, "due")).toBe(true);
    expect(matchesMoneyFocus(1000, 1000, "due")).toBe(false);
    expect(matchesMoneyFocus(1000, 0, "paid")).toBe(false);
    expect(matchesMoneyFocus(0, 0, "unpriced")).toBe(true);
    expect(matchesMoneyFocus(1000, 0, "priced")).toBe(true);
  });
});
