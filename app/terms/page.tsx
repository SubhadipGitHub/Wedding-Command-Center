import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { PageShell, ReviewNotice, Section } from "../components/PageShell";

// The rules for using this, written for what it actually is: a private tool a
// family runs for one wedding, not a product with customers. Most standard
// terms boilerplate — subscriptions, refunds, acceptable-use for user-generated
// content at scale — has nothing to attach to here, so it is left out rather
// than included for the look of it.
//
// The clauses that do matter are the ones about who owns the guest data (the
// family, not this software), what a personal link is and is not, and that
// there is no warranty behind any of it.

const UPDATED = "2026-09-14";

export const metadata: Metadata = {
  title: "Terms of Service — Wedding Command Deck",
  description: "The rules for using the wedding deck, a guest invitation link, or a driver console.",
};

export default function TermsPage() {
  return (
    <PageShell
      title="Terms of Service"
      subtitle="The short version: this is a private tool for one wedding, run by the family. Use it for that, look after the links you're sent, and expect nothing more of it than it promises."
      updated={UPDATED}
    >
      <ReviewNotice>
        <strong>Draft — not yet reviewed by a lawyer.</strong> These terms describe how this software is
        meant to be used and what it does not promise. They have not been checked against the law of any
        particular place. Have them reviewed before relying on them.
      </ReviewNotice>

      <Section title="1. What this is">
        <p>
          Wedding Command Deck is planning software run privately by a family for their own wedding. It
          is not a commercial service, there is no company behind it, nothing is charged for it, and
          there is no support desk. Using it means these terms apply to you.
        </p>
        <p>
          Three ways in, three different sets of expectations: an <strong>organiser</strong> signs in
          with an account and can change the wedding&apos;s data; a <strong>guest</strong> opens a
          personal invitation link and can see and change their own reply; a <strong>driver</strong>{" "}
          opens a console link and unlocks it with a PIN.
        </p>
      </Section>

      <Section title="2. Your link is personal">
        <p>
          An invitation link and a driver console link each carry a long unguessable token, and that
          token <em>is</em> the sign-in. There is no password behind an invitation link. Anyone holding
          it can see and change that reply.
        </p>
        <p>
          So: <strong>do not forward your link</strong>, do not post it anywhere public, and do not
          include it in a screenshot. If you think someone else has it, tell the family and they will
          issue a new one — the old one stops working immediately.
        </p>
        <p>
          A driver&apos;s PIN is yours and should not be shared. It exists so that a phone left on a
          seat is not a way into the console.
        </p>
      </Section>

      <Section title="3. Use it for the wedding">
        <p>Do not:</p>
        <ul>
          <li>try to reach another guest&apos;s details, or the guest list, through your own link;</li>
          <li>
            probe, scan or attack the app, or try to get around the permissions on your account or your
            link;
          </li>
          <li>
            use anyone&apos;s details from here for anything other than this wedding — no marketing, no
            adding people to lists, no passing them on;
          </li>
          <li>upload anything unlawful, or a photograph of someone who has not agreed to it;</li>
          <li>
            automate against it. It is sized for one wedding&apos;s worth of people using it by hand.
          </li>
        </ul>
        <p>
          Access can be withdrawn at any time by the family — an invitation link reissued, a driver
          taken off duty, an organiser removed from the event — and does not need a reason.
        </p>
      </Section>

      <Section title="4. Whose data it is">
        <p>
          The guest list, the vendors, the bookings and everything else in an event belong to the family
          running that event. This software holds it for them; it does not own it, does not use it for
          anything of its own, and does not share it. The family decides what is kept and what is
          deleted, and they are who to ask about anything held about you.
        </p>
        <p>
          If you are the family: the people in your guest list are real people who gave you their
          details for a wedding. Treating that as a mailing list later is not something this software
          can stop you doing, and is not something these terms permit.
        </p>
        <p>
          What is held about each kind of person, and for how long, is set out in the{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </Section>

      <Section title="5. What it doesn't promise">
        <p>
          This app is provided as it is, with no warranty of any kind. It is not promised to be
          available, correct, or free of faults. In particular it is <strong>not</strong> a safety
          system: a live map of a car is a convenience, not a guarantee that a car is coming or that
          anyone is being watched over. Do not rely on it for anyone&apos;s safety, and do not rely on
          it as the only record of anything that matters.
        </p>
        <p>
          Nobody involved in building or running it is liable for anything that follows from using it or
          from it failing — a booking missed, a message that did not arrive, a car that did not show. If
          something is going wrong, phone somebody.
        </p>
      </Section>

      <Section title="6. Things outside it">
        <p>
          Maps, notifications and sign-in involve other services, each with their own terms — they are
          named in the <Link href="/privacy">Privacy Policy</Link>. What they do is theirs, not ours.
        </p>
      </Section>

      <Section title="7. Changes">
        <p>
          These terms can change; the date at the top moves when they do. Carrying on using the app
          after that means the new version applies.
        </p>
      </Section>

      <Section title="Related">
        <p style={{ marginBottom: 0 }}>
          <Link href="/privacy">Privacy Policy</Link> · <Link href="/help">Help</Link>
        </p>
      </Section>
    </PageShell>
  );
}
