import type { Metadata } from "next";
import DriverConsole from "./DriverConsole";

// Dynamic only so the manifest link can carry this driver's token. Installing
// from here has to produce an app that opens *this* console; the root manifest
// would open the family's sign-in screen, which is the one page a driver can
// never get through. Overrides the root manifest because the deepest segment to
// define a metadata field wins.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Driver — Dutta Wedding transport",
    description: "Trip sheet and live tracking for wedding drivers.",
    robots: { index: false, follow: false },
    manifest: `/drive/${encodeURIComponent(token)}/manifest`,
    appleWebApp: { capable: true, title: "Driver", statusBarStyle: "default" },
  };
}

export default async function DrivePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <DriverConsole token={token} />;
}
