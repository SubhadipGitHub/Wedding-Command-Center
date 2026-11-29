// Reading the three tables whose rows carry money (migration 20261015).
//
// Cost columns on vendors, room_bookings and fleet_vehicles aren't readable
// from the base tables any more: a coordinator must not see them, and a
// column privilege can't follow the event role. So each table is read twice,
// the plain columns from the table and the money from its view, which
// returns rows only to members who may see money. They're merged by id.
//
// A database that hasn't run the column migrations yet doesn't know some of
// the names below; then the plain `*` read is used, money included, exactly
// as before. That keeps the deck working whichever order the database and
// the code are updated in.

import { supabase } from "./supabaseClient";

export const VENDOR_COLUMNS_READ =
  "id,name,category,platform,contact_name,contact_phone,booking_link,notes,created_at,updated_at,event_id,created_by";
export const BOOKING_COLUMNS_READ =
  "id,hotel_id,vendor_id,start_date,end_date,rooms_booked,booking_confirmation,notes,created_at,updated_at,room_capacity,event_id,created_by,max_kids";
export const FLEET_COLUMNS_READ =
  "id,event_id,vendor_id,vehicle_name,vehicle_plate,seats,hire_start,hire_end,notes,created_at,rate_type,rate_per,pkg_hours,pkg_km,avail_from,avail_to,created_by";

type MoneyTable = "vendors" | "room_bookings" | "fleet_vehicles";

const VIEW: Record<MoneyTable, string> = {
  vendors: "vendor_money",
  room_bookings: "room_booking_money",
  fleet_vehicles: "fleet_vehicle_money",
};

const COLUMNS: Record<MoneyTable, string> = {
  vendors: VENDOR_COLUMNS_READ,
  room_bookings: BOOKING_COLUMNS_READ,
  fleet_vehicles: FLEET_COLUMNS_READ,
};

/** What a row reads as when its money can't be seen: no cost, nothing paid. */
const NO_MONEY: Record<MoneyTable, Record<string, unknown>> = {
  vendors: { total_cost: null, amount_paid: 0 },
  room_bookings: { total_cost: null, amount_paid: 0, payment_status: null },
  fleet_vehicles: { total_cost: null, amount_paid: 0, rate_amount: null, extra_hour_rate: null, extra_km_rate: null, extra_charges: [] },
};

function unknownColumn(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "42703" || err.code === "PGRST204" || /column .* does not exist|could not find .* column/i.test(err.message || "");
}

/**
 * One event's rows of a money table, with their money where the caller may
 * see it. Resolves like a Supabase query: `{ data, error }`.
 */
export async function selectWithMoney<T>(
  table: MoneyTable,
  eventId: string,
  order: string
): Promise<{ data: T[] | null; error: { message: string; code?: string } | null }> {
  const plain = await supabase.from(table).select(COLUMNS[table]).eq("event_id", eventId).order(order);
  if (unknownColumn(plain.error)) {
    // An older database: everything is still readable from the table itself.
    const all = await supabase.from(table).select("*").eq("event_id", eventId).order(order);
    return { data: (all.data as T[]) ?? null, error: all.error };
  }
  if (plain.error) return { data: null, error: plain.error };

  const money = await supabase.from(VIEW[table]).select("*").eq("event_id", eventId);
  const byId: Record<string, Record<string, unknown>> = {};
  if (!money.error) (money.data || []).forEach((m: any) => (byId[m.id] = m));
  const rows = ((plain.data as unknown as Record<string, unknown>[]) || []).map((r) => {
    const m = byId[r.id as string];
    if (!m) return { ...r, ...NO_MONEY[table] };
    const { id: _id, event_id: _ev, ...cash } = m;
    return { ...r, ...cash };
  });
  return { data: rows as T[], error: null };
}
