import type { Metadata } from "next";
import RsvpForm from "./RsvpForm";

// Dynamic only so the manifest link can carry this guest's token — see the
// driver page for the reasoning. Installed, this opens straight onto their own
// invitation rather than onto a sign-in they have no account for.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "RSVP — Dutta Wedding, Dec 10–13 2026",
    description: "Confirm your attendance for the Dutta wedding in Kolkata.",
    robots: { index: false, follow: false },
    manifest: `/rsvp/${encodeURIComponent(token)}/manifest`,
    appleWebApp: { capable: true, title: "Wedding", statusBarStyle: "default" },
  };
}

export default async function RsvpPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RsvpForm token={token} />;
}
