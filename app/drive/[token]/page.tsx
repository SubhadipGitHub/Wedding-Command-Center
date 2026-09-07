import type { Metadata } from "next";
import DriverConsole from "./DriverConsole";

export const metadata: Metadata = {
  title: "Driver — Dutta Wedding transport",
  description: "Trip sheet and live tracking for wedding drivers.",
  robots: { index: false, follow: false },
};

export default async function DrivePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <DriverConsole token={token} />;
}
