import type { Metadata } from "next";
import RsvpForm from "./RsvpForm";

export const metadata: Metadata = {
  title: "RSVP — Dutta Wedding, Dec 10–13 2026",
  description: "Confirm your attendance for the Dutta wedding in Kolkata.",
  robots: { index: false, follow: false },
};

export default async function RsvpPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RsvpForm token={token} />;
}
