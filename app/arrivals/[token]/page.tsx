import type { Metadata } from "next";
import ArrivalsBoard from "./ArrivalsBoard";

// The hotel front desk's live list. Not indexed, and titled plainly: this link
// goes to hotel staff, often forwarded between shifts, so the tab should say
// what it is. No manifest — a front desk opens it in a browser, it isn't an app
// anybody installs.
export const metadata: Metadata = {
  title: "Guest arrivals — wedding stay",
  description: "Who is arriving, their rooms, nights and meal preferences. Updates itself.",
  robots: { index: false, follow: false },
};

export default async function ArrivalsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ArrivalsBoard token={token} />;
}
