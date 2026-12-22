// What each vendor actually costs, and the Money tiles' filters.
//
// A transport vendor's bill is usually entered car by car on the Transport
// tab's fleet (each car carries its own hire cost and what's been paid), not
// as one figure on the vendor. Left alone, that money never reached the Money
// totals. So a vendor whose own total is blank takes its linked cars' hire
// costs instead. A vendor with its own total keeps it: the cars are then an
// itemised part of that figure, the same rule an expense tied to a vendor
// follows, and nothing is counted twice.

export type FleetMoneyRow = {
  vendor_id: string | null;
  total_cost: number | null;
  amount_paid: number | null;
};

export type VendorMoney = {
  cost: number;
  paid: number;
  /** Cars whose hire cost stands in for the vendor's blank total; 0 otherwise. */
  fromCars: number;
};

export function vendorMoneyById(
  vendors: { id: string; total_cost: number | null; amount_paid: number | null }[],
  fleet: FleetMoneyRow[]
): Record<string, VendorMoney> {
  const cars: Record<string, { n: number; cost: number; paid: number }> = {};
  fleet.forEach((f) => {
    if (!f.vendor_id) return;
    const c = (cars[f.vendor_id] ||= { n: 0, cost: 0, paid: 0 });
    c.n += 1;
    c.cost += Number(f.total_cost) || 0;
    c.paid += Number(f.amount_paid) || 0;
  });
  const out: Record<string, VendorMoney> = {};
  vendors.forEach((v) => {
    const own = Number(v.total_cost) || 0;
    const ownPaid = Number(v.amount_paid) || 0;
    const c = cars[v.id];
    if (own > 0 || !c || c.cost <= 0) {
      out[v.id] = { cost: own, paid: ownPaid, fromCars: 0 };
      return;
    }
    // A payment can be recorded on the vendor or on its cars; whichever says
    // more is taken, rather than adding the two and risking the same advance
    // being counted twice.
    out[v.id] = { cost: c.cost, paid: Math.max(ownPaid, c.paid), fromCars: c.n };
  });
  return out;
}

export type PaymentTotals = {
  totalCost: number;
  totalPaid: number;
  remaining: number;
  byCategory: Record<string, { cost: number; paid: number }>;
};

/**
 * The wedding's money, by vendor category. Money is tracked on vendors (each
 * room booking's cost lives on its accommodation vendor); pass them as
 * `pricedVendors`, with any car costs already standing in for a blank total.
 * An expense tied to a vendor is an itemised part of that vendor's cost, so
 * only the unlinked ones are added, under `misc`: nothing is counted twice.
 */
export function paymentTotals(
  pricedVendors: { category: string; total_cost: number | null; amount_paid: number | null }[],
  expenses: { vendor_id: string | null; amount: number | null; amount_paid: number | null }[]
): PaymentTotals {
  const byCategory: Record<string, { cost: number; paid: number }> = {};
  let totalCost = 0;
  let totalPaid = 0;
  pricedVendors.forEach((v) => {
    const c = (byCategory[v.category] ||= { cost: 0, paid: 0 });
    c.cost += v.total_cost || 0;
    c.paid += v.amount_paid || 0;
    totalCost += v.total_cost || 0;
    totalPaid += v.amount_paid || 0;
  });
  let miscCost = 0;
  let miscPaid = 0;
  expenses.forEach((e) => {
    if (e.vendor_id) return;
    miscCost += Number(e.amount) || 0;
    miscPaid += Number(e.amount_paid) || 0;
  });
  if (miscCost > 0 || miscPaid > 0) byCategory.misc = { cost: miscCost, paid: miscPaid };
  totalCost += miscCost;
  totalPaid += miscPaid;
  return { totalCost, totalPaid, remaining: totalCost - totalPaid, byCategory };
}

/** Hire cost on cars with no vendor: counted nowhere until they're linked. */
export function unlinkedFleetCost(fleet: FleetMoneyRow[]): { cars: number; cost: number } {
  let cars = 0;
  let cost = 0;
  fleet.forEach((f) => {
    if (f.vendor_id || !(Number(f.total_cost) > 0)) return;
    cars += 1;
    cost += Number(f.total_cost) || 0;
  });
  return { cars, cost };
}

// ---- the Money tiles' filters ----

export type MoneyFocus = "priced" | "paid" | "due" | "unpriced";

/** The tile each filter belongs to, as its label reads. */
export const MONEY_FOCUS_LABELS: Record<MoneyFocus, string> = {
  priced: "Total cost",
  paid: "Paid so far",
  due: "Left to pay",
  unpriced: "No cost yet",
};

/** Whether a vendor or expense with this cost and payment belongs under a tile. */
export function matchesMoneyFocus(cost: number, paid: number, focus: MoneyFocus): boolean {
  switch (focus) {
    case "priced":
      return cost > 0;
    case "paid":
      return paid > 0;
    case "due":
      return cost - paid > 0;
    case "unpriced":
      return !(cost > 0);
  }
}
