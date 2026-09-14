import type { Metadata } from "next";
import HelpContent from "./HelpContent";

// Public and unauthenticated on purpose: half of what this page explains is for
// people who have no account and never will — a guest holding an invitation
// link, a driver holding a console link. A help page they have to sign in to
// read would be no help to either.

export const metadata: Metadata = {
  title: "Help — Wedding Command Deck",
  description: "Guides and answers for the wedding deck, guest invitations and driver consoles.",
};

export default function HelpPage() {
  return <HelpContent />;
}
