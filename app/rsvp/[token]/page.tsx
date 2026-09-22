import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import RsvpForm from "./RsvpForm";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../../lib/supabaseClient";
import type { InvitationRow } from "./invitation";

// The couple's names and hero photo for the link preview. These links travel
// by WhatsApp, where the preview card *is* the first impression, so it should
// say whose wedding it is and show their photo rather than a generic title.
//
// Read with the same anon key and token-gated function the page itself uses,
// so it can see nothing the guest's own browser couldn't. Capped at a second
// and a half: a slow database must never hold up the page for the preview's
// sake, and on any failure the generic title is fine.
async function previewFor(token: string): Promise<InvitationRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  try {
    const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client
      .rpc("rsvp_invitation", { p_token: token })
      .abortSignal(AbortSignal.timeout(1500));
    if (error) return null;
    return ((Array.isArray(data) ? data[0] : data) as InvitationRow) || null;
  } catch {
    return null;
  }
}

// Dynamic only so the manifest link can carry this guest's token — see the
// driver page for the reasoning. Installed, this opens straight onto their own
// invitation rather than onto a sign-in they have no account for.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const inv = await previewFor(token);
  const names = inv?.couple_names?.trim() || inv?.event_name?.trim() || null;
  const title = names ? `${names} — you're invited` : "You're invited";
  const description =
    [inv?.date_line?.trim(), inv?.tagline?.trim()].filter(Boolean).join(" · ") ||
    "Open your invitation and let us know if you can join us.";
  const image = inv?.hero_image_url?.trim() || null;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    manifest: `/rsvp/${encodeURIComponent(token)}/manifest`,
    appleWebApp: { capable: true, title: "Wedding", statusBarStyle: "default" },
    openGraph: {
      title,
      description,
      type: "website",
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description },
  };
}

export default async function RsvpPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RsvpForm token={token} />;
}
