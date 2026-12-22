"use client";

// The Catering tab's rows, and the saved recap: one load shared by the
// Catering tab and the Recap (migration 20261031). Money (catering_rates,
// event_recap_money) is asked for only by a member who sees money, so a viewer
// or coordinator's browser never requests it, and the database would refuse
// them anyway.
//
// A project without the migration just reads as "nothing planned yet": the
// error is kept so the tab can say so instead of an empty card pretending.

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import type { CateringMeal, CateringRates, MenuItem } from "../../lib/catering";
import type { RecapMoney, RecapStats } from "../../lib/recap";

export type SavedRecap = {
  stats: RecapStats;
  notes: string | null;
  saved_at: string;
  saved_by: string | null;
  money: RecapMoney | null;
};

export type CateringData = {
  meals: CateringMeal[];
  items: MenuItem[];
  /** By meal id. Empty for a member who can't see money. */
  rates: Record<string, CateringRates>;
  recap: SavedRecap | null;
  loading: boolean;
  /** Set when the tables can't be read (no migration, or offline). */
  error: string | null;
  reload: () => Promise<void>;
};

export function useCateringData(eventId: string | null, showMoney: boolean, enabled: boolean): CateringData {
  const [meals, setMeals] = useState<CateringMeal[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [rates, setRates] = useState<Record<string, CateringRates>>({});
  const [recap, setRecap] = useState<SavedRecap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!eventId) return;
    const mine = ++seq.current;
    setLoading(true);
    const [m, it, rc, rt, rm] = await Promise.all([
      supabase.from("catering_meals").select("*").eq("event_id", eventId).order("sort_order"),
      supabase.from("catering_menu_items").select("*").eq("event_id", eventId).order("sort_order"),
      supabase.from("event_recaps").select("*").eq("event_id", eventId).maybeSingle(),
      showMoney ? supabase.from("catering_rates").select("*").eq("event_id", eventId) : Promise.resolve({ data: [], error: null }),
      showMoney ? supabase.from("event_recap_money").select("*").eq("event_id", eventId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    if (mine !== seq.current) return;
    setLoading(false);
    const failure = m.error || it.error || rc.error;
    if (failure) {
      console.warn("Catering unavailable:", failure.message);
      setError(failure.message);
      return;
    }
    setError(null);
    setMeals((m.data as CateringMeal[]) || []);
    setItems((it.data as MenuItem[]) || []);
    const byMeal: Record<string, CateringRates> = {};
    // A rates read that fails (no money for this member after all) is just no rates.
    if (!rt.error) ((rt.data as CateringRates[]) || []).forEach((r) => (byMeal[r.meal_id] = r));
    setRates(byMeal);
    const row = rc.data as { stats: RecapStats; notes: string | null; saved_at: string; saved_by: string | null } | null;
    const moneyRow = !rm.error ? (rm.data as { money: RecapMoney } | null) : null;
    setRecap(row ? { ...row, money: moneyRow?.money ?? null } : null);
    setLoadedFor(`${eventId}:${showMoney}`);
  }, [eventId, showMoney]);

  // Load once the tab is opened, and again if the wedding (or whether this
  // member sees money) changes; not on every visit: the tab reloads after
  // its own writes.
  const key = eventId ? `${eventId}:${showMoney}` : null;
  useEffect(() => {
    if (!enabled || !key) return;
    if (loadedFor === key) return;
    void reload();
  }, [enabled, key, loadedFor, reload]);

  // A different wedding: forget the last one's rows at once.
  useEffect(() => {
    setMeals([]);
    setItems([]);
    setRates({});
    setRecap(null);
    setLoadedFor(null);
    setError(null);
  }, [eventId]);

  return { meals, items, rates, recap, loading: loading || (enabled && !!key && loadedFor !== key && !error), error, reload };
}
