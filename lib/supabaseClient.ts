import { createClient } from "@supabase/supabase-js";

// These are the Supabase project URL and *publishable* (anon) key for the
// wedding-command-deck project. The publishable key is safe to ship to the
// client by design — all real access control is enforced server-side by
// Postgres Row Level Security (see the family_members allowlist + RLS
// policies applied via the Supabase migration), not by keeping this key secret.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://chyuonjrkiozevgweizd.supabase.co";
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_lvebb3k_O0RDZ6FAMlqNIQ_ukh0g_Nj";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
